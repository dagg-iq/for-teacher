/** بيانات تجريبية واقعية (لتجربة التطبيق ولقطات الموقع) */
import { COMPONENT_PRESETS, DEFAULT_TIMETABLE, gradeId, isoDay, schoolYear, sortArabic, TEMPLATES, uuid, type AttendanceStatus } from '@nahj/shared';
import { get, insert, insertMany, setSettings, update, upsertMany, where } from './db';
import { createYearSet } from './grades';
import { addPoint, createActivity } from './activities';
import { attendanceId, studentsOf } from './queries';
import { applySubjects } from './subjects';

const FIRST = ['أحمد', 'علي', 'حسين', 'محمد', 'مصطفى', 'عباس', 'حسن', 'زيد', 'يوسف', 'كرار', 'مرتضى', 'عبد الله', 'سجاد', 'أمير', 'حيدر', 'منتظر', 'باقر', 'جعفر', 'ياسر', 'عمر', 'إبراهيم', 'قاسم', 'سيف', 'مهدي', 'محمد رضا', 'أنور', 'فاضل', 'نور الدين'];
const FATHER = ['جاسم', 'كاظم', 'عادل', 'كريم', 'ناصر', 'فاضل', 'قاسم', 'سعد', 'رحيم', 'هادي', 'صباح', 'ماجد', 'رياض', 'نبيل', 'خالد', 'سلمان', 'عدنان', 'طالب', 'جبار', 'فلاح'];
const GRAND = ['حسين', 'محمد', 'علي', 'عبد الحسين', 'جواد', 'مهدي', 'عباس', 'كاظم', 'حمزة', 'صالح'];

function rng(seed: number) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

export function seedDemo() {
  const r = rng(7);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  setSettings({
    profile: { name: 'محمد حازم', school: 'إعدادية الرافدين للبنين', subject: 'الفيزياء', governorate: 'بغداد', gender: 'm', year: schoolYear() },
    timetable: DEFAULT_TIMETABLE,
  });
  const classes = [
    insert('classes', { name: 'الخامس العلمي', stage: 'preparatory', subject: 'الفيزياء', hue: 0, sort: 0 }),
    insert('classes', { name: 'الرابع العلمي', stage: 'preparatory', subject: 'الفيزياء', hue: 1, sort: 1 }),
  ];
  const sections = [
    insert('sections', { class_id: classes[0].id, name: 'أ', room: 'القاعة 3', sort: 0 }),
    insert('sections', { class_id: classes[0].id, name: 'ب', room: 'القاعة 4', sort: 1 }),
    insert('sections', { class_id: classes[1].id, name: 'أ', room: 'القاعة 7', sort: 0 }),
    insert('sections', { class_id: classes[1].id, name: 'ج', room: 'المختبر', sort: 1 }),
  ];
  const sizes = [26, 24, 28, 22];
  sections.forEach((sec, si) => {
    const used = new Set<string>();
    const names: string[] = [];
    while (names.length < sizes[si]) {
      const n = `${pick(FIRST)} ${pick(FATHER)} ${pick(GRAND)}`;
      if (!used.has(n)) { used.add(n); names.push(n); }
    }
    const students = insertMany('students', sortArabic(names).map((name, i) => ({ section_id: sec.id, name, number: i + 1, sort: i, parent_phone: r() > 0.5 ? `077${Math.floor(10000000 + r() * 89999999)}` : null })));
    // سجلات السنة: الفصل الأول ونصف السنة مدخلة (وفيها درجات حرجة لتجربة المراجعة)
    const [firstId] = createYearSet([sec.id], { components: COMPONENT_PRESETS[si % 2 ? 1 : 0].items });
    const first = get('gradebooks', firstId)!;
    const books = ['الشهر الأول — الفصل الأول', 'الشهر الثاني — الفصل الأول', 'نصف السنة'];
    const grades: { id: string; data: { gradebook_id: string; student_id: string; column_id: string; value: number | null; mark: null | 'absent' } }[] = [];
    const level = new Map(students.map((s) => [s.id, 0.3 + r() * 0.65]));
    for (const title of books) {
      const book = insertedBook(first.group_id!, title);
      if (!book) continue;
      for (const s of students) {
        for (const col of book.columns.filter((x) => x.kind === 'input')) {
          const absent = r() < 0.015;
          const v = Math.max(0, Math.min(col.max, Math.round(col.max * (level.get(s.id)! + (r() - 0.5) * 0.18))));
          grades.push({ id: gradeId(book.id, s.id, col.id), data: { gradebook_id: book.id, student_id: s.id, column_id: col.id, value: absent ? null : v, mark: absent ? 'absent' : null } });
        }
      }
    }
    upsertMany('grades', grades);
    if (si === 0) {
      const m = TEMPLATES.find((t) => t.key === 'single')!.build();
      const quiz = insert('gradebooks', { section_id: sec.id, title: 'اختبار قصير — الحركة', template: 'single', columns: m.columns, result: m.result, year: schoolYear(), role: 'custom' });
      upsertMany('grades', students.map((s) => ({
        id: gradeId(quiz.id, s.id, m.columns[0].id),
        data: { gradebook_id: quiz.id, student_id: s.id, column_id: m.columns[0].id, value: Math.round(30 + r() * 70), mark: null },
      })));
    }
    // حضور آخر 5 أيام دوام
    const days: string[] = [];
    const d = new Date();
    while (days.length < 5) {
      d.setDate(d.getDate() - 1);
      if (DEFAULT_TIMETABLE.days.includes(d.getDay())) days.push(isoDay(d));
    }
    const att: { id: string; data: { section_id: string; student_id: string; date: string; status: AttendanceStatus } }[] = [];
    for (const day of days) for (const s of students) {
      const x = r();
      const status: AttendanceStatus = x < 0.07 ? 'absent' : x < 0.1 ? 'late' : 'present';
      att.push({ id: attendanceId(sec.id, day, s.id), data: { section_id: sec.id, student_id: s.id, date: day, status } });
    }
    upsertMany('attendance', att);
  });
  // الجدول: كل شعبة 3 حصص أسبوعياً
  const slots: { day: number; period: number; section_id: string; room: string | null }[] = [];
  const plan: [number, number, number][] = [[0, 0, 0], [0, 2, 1], [0, 4, 2], [1, 1, 3], [1, 3, 0], [2, 0, 1], [2, 2, 2], [2, 5, 3], [3, 1, 0], [3, 3, 1], [4, 0, 2], [4, 2, 3]];
  for (const [day, period, s] of plan) slots.push({ day, period, section_id: sections[s].id, room: sections[s].room ?? null });
  insertMany('slots', slots);
  const soon = (days: number, h: number) => { const t = new Date(); t.setDate(t.getDate() + days); t.setHours(h, 0, 0, 0); return t.toISOString(); };
  insertMany('tasks', [
    { title: 'امتحان الشهر الثاني — الخامس أ', kind: 'exam', due: soon(3, 8), remind: 1440, section_id: sections[0].id, note: 'الفصل الثاني: الشغل والطاقة' },
    { title: 'تسليم درجات الشهر الأول للإدارة', kind: 'task', due: soon(1, 12), remind: 60 },
    { title: 'اجتماع أولياء الأمور', kind: 'meeting', due: soon(6, 10), remind: 120 },
  ]);
  insert('lesson_plans', {
    date: isoDay(), class_id: classes[0].id, section_ids: [sections[0].id, sections[1].id], title: 'قانون نيوتن الثاني',
    objectives: 'أن يعرّف الطالب القوة المحصلة.\nأن يطبّق العلاقة ق = ك × ت في مسائل.',
    materials: 'السبورة، عربة المختبر، أثقال', method: 'الاستجواب والتجربة العملية',
    steps: 'مراجعة القانون الأول (5 د)\nالتجربة العملية (15 د)\nاستنتاج العلاقة وحل مثالين (20 د)',
    evaluation: 'سؤالان شفهيان وتمرين على السبورة', homework: 'أسئلة الفصل 1–4 صفحة 42',
  });
  seedSubjects(classes[0].id, sections[0].id, sections[1].id, r);
  return { classes: classes.length, sections: sections.length };
}

/** مادة ثانية لشعبة واحدة، ونشاطات بدرجاتها ونقاط مشاركة (بعد كل ما سبق كي لا تتغير أرقامه) */
function seedSubjects(classId: string, sectionId: string, otherId: string, r: () => number) {
  applySubjects(classId, [{ from: 'الفيزياء', name: 'الفيزياء' }, { name: 'الرياضيات' }]);
  update('sections', otherId, { subjects: ['الفيزياء'] });
  const students = studentsOf(sectionId);
  const [mathId] = createYearSet([sectionId], { components: COMPONENT_PRESETS[1].items }, 'الرياضيات');
  const math = get('gradebooks', mathId)!;
  upsertMany('grades', students.flatMap((s) => math.columns.filter((x) => x.kind === 'input').map((col) => ({
    id: gradeId(math.id, s.id, col.id), data: { gradebook_id: math.id, student_id: s.id, column_id: col.id, value: Math.round(col.max * (0.4 + r() * 0.6)), mark: null },
  }))));
  insert('slots', { day: 1, period: 5, section_id: sectionId, subject: 'الرياضيات', room: 'القاعة 3' });
  const ago = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return isoDay(d); };
  const acts = [
    { title: 'حل تمارين الفصل الأول', kind: 'homework' as const, max: 10, date: ago(9), due: ago(6) },
    { title: 'تقرير عن قوانين الحركة', kind: 'report' as const, max: 20, date: ago(5), due: null },
    { title: 'تجربة السطح المائل', kind: 'activity' as const, max: 10, date: ago(2), due: null },
  ].map((a) => createActivity([sectionId], { ...a, note: null, counted: true, subject: 'الفيزياء' })[0]);
  upsertMany('activity_marks', acts.flatMap((a, ai) => students.slice(0, ai === 2 ? 15 : students.length).map((s) => {
    const x = r();
    const mark = x < 0.07 ? 'missing' as const : null;
    return { id: `${a.id}|${s.id}`, data: { activity_id: a.id, student_id: s.id, value: mark ? null : Math.round(a.max * (0.5 + r() * 0.5)), mark } };
  })));
  for (let i = 0; i < 25; i++) {
    const good = r() > 0.25;
    addPoint({ studentId: students[Math.floor(r() * students.length)].id, sectionId, subject: 'الفيزياء', value: good ? 1 : 0, reason: good ? 'answer' : 'missed', date: ago(Math.floor(r() * 8)) });
  }
}

function insertedBook(group: string, title: string) {
  return where('gradebooks', (b) => b.group_id === group && b.title === title)[0];
}

/** ينشئ معرفاً جديداً — لإعادة الاستخدام في الاختبارات */
export const newId = uuid;
