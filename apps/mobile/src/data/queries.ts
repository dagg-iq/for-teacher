/** استعلامات جاهزة فوق قاعدة البيانات المحلية */
import {
  buildSheet, columnStats, statValues, compareArabic, gradeId, isoDay, normSubject, sameSubject, sectionSubjects, subjectName,
  type Attendance, type Gradebook, type GradeColumn, type SchoolClass, type Section, type SheetRow, type Student,
} from '@nahj/shared';
import { all, get, getSettings, onAnyChange, setPrefs, where } from './db';

export function classesSorted(): SchoolClass[] {
  return all('classes').sort((a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at));
}

export function sectionsOf(classId: string): Section[] {
  return where('sections', (s) => s.class_id === classId).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'ar'));
}

/** كل الشعب مرتبة حسب الصف ثم الشعبة */
export function allSections(): Section[] {
  const order = new Map(classesSorted().map((c, i) => [c.id, i]));
  return all('sections')
    .filter((s) => order.has(s.class_id))
    .sort((a, b) => (order.get(a.class_id)! - order.get(b.class_id)!) || a.sort - b.sort || a.name.localeCompare(b.name, 'ar'));
}

/**
 * طلاب الشعبة بالترتيب المعتمد في كل مكان (القائمة، السجلات، الحضور، الصوت، الطباعة، Excel).
 * رقم الطالب «ت» = مكانه في هذا الترتيب (١، ٢، ٣…) — لا رقم مخزّن يتعارض مع الترتيب.
 *  - أبجدي: حسب الاسم (الطالب الجديد يأخذ مكانه الأبجدي).
 *  - حسب التسلسل: حسب ترتيب الإضافة أو الترتيب اليدوي (الطالب الجديد يأتي آخراً).
 */
/** ترتيب شعبة: إعدادها الخاص، وإلا الإعداد العام */
export function orderOf(sectionId: string): 'alpha' | 'number' {
  const p = getSettings().prefs;
  return p.sectionOrder?.[sectionId] ?? p.studentOrder;
}

/** يغيّر ترتيب شعبة واحدة فقط — أرقام طلاب الشعب الأخرى لا تتغير */
export function setSectionOrder(sectionId: string, order: 'alpha' | 'number') {
  const p = getSettings().prefs;
  setPrefs({ sectionOrder: { ...(p.sectionOrder ?? {}), [sectionId]: order } });
}

/** تغيير الإعداد العام: يُثبَّت ترتيب الشعب الموجودة كما هو، والجديد ينطبق على الشعب الجديدة فقط */
export function setDefaultOrder(order: 'alpha' | 'number') {
  const p = getSettings().prefs;
  const map = { ...(p.sectionOrder ?? {}) };
  for (const s of where('sections', () => true)) if (!map[s.id]) map[s.id] = p.studentOrder;
  setPrefs({ sectionOrder: map, studentOrder: order });
}

export function studentsOf(sectionId: string): Student[] {
  const order = orderOf(sectionId);
  const list = where('students', (s) => s.section_id === sectionId);
  if (order === 'number') {
    return list.sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9) || a.created_at.localeCompare(b.created_at) || compareArabic(a.name, b.name));
  }
  return list.sort((a, b) => compareArabic(a.name, b.name) || a.created_at.localeCompare(b.created_at));
}

/** رقم الطالب في قائمة شعبته (١ = الأول) */
export function studentNo(studentId: string): number | null {
  const s = get('students', studentId);
  if (!s) return null;
  const i = studentsOf(s.section_id).findIndex((x) => x.id === studentId);
  return i < 0 ? null : i + 1;
}

/** آخر رقم تسلسل في الشعبة (لإضافة طالب في آخر القائمة) */
export function nextSeq(sectionId: string): number {
  return where('students', (s) => s.section_id === sectionId).reduce((m, s) => Math.max(m, s.number ?? 0), 0) + 1;
}

/** «الخامس العلمي / أ» */
export function sectionLabel(sectionId: string | null | undefined, short = false): string {
  const s = get('sections', sectionId);
  if (!s) return '';
  const c = get('classes', s.class_id);
  if (!c) return s.name;
  return short ? `${c.name} ${s.name}` : `${c.name} / ${s.name}`;
}

export function sectionClass(sectionId: string | null | undefined): SchoolClass | undefined {
  const s = get('sections', sectionId);
  return s ? get('classes', s.class_id) : undefined;
}

// ------------------------------------------------------------------ المواد
// المواد المستعملة فعلاً في كل شعبة، تُجمع بمرور واحد وتُحفظ حتى أي تعديل
let usedCache: Map<string, Set<string | null>> | null = null;
const subjectsCache = new Map<string, string[]>();
onAnyChange(() => { usedCache = null; subjectsCache.clear(); });

function usedSubjects(sectionId: string): (string | null)[] {
  if (!usedCache) {
    const m = new Map<string, Set<string | null>>();
    const add = (r: { section_id?: string | null; subject?: string | null }) => {
      if (!r.section_id) return;
      const set = m.get(r.section_id) ?? new Set<string | null>();
      set.add(r.subject ?? null);
      m.set(r.section_id, set);
    };
    // (النقاط لا تُعدّ: طالب منقول بنقاط مادة أخرى لا يضيف مادة إلى شعبته الجديدة)
    all('gradebooks').forEach(add); all('slots').forEach(add); all('activities').forEach(add);
    usedCache = m;
  }
  return [...(usedCache.get(sectionId) ?? [])];
}

/** مواد الشعبة بترتيب صفها */
export function subjectsOf(sectionId: string): string[] {
  const hit = subjectsCache.get(sectionId);
  if (hit) return hit;
  const list = sectionSubjects(sectionClass(sectionId), get('sections', sectionId), usedSubjects(sectionId));
  subjectsCache.set(sectionId, list);
  return list;
}

/** أكثر من مادة؟ (بمادة واحدة لا يظهر أي شيء عن المواد في الواجهة) */
export const hasSubjects = (sectionId: string | null | undefined) => !!sectionId && subjectsOf(sectionId).length > 1;

/** اسم مادة سجل أو حصة أو نشاط (الفارغ = المادة الأساسية للصف) */
export function subjectOf(row: { section_id?: string | null; subject?: string | null }): string {
  return subjectName(sectionClass(row.section_id), row.subject);
}

/** «الرابع العلمي / أ — الفيزياء» إن كانت للشعبة أكثر من مادة */
export function sectionSubjectLabel(row: { section_id?: string | null; subject?: string | null }, short = false): string {
  const label = sectionLabel(row.section_id, short);
  const name = subjectOf(row);
  return label && name && hasSubjects(row.section_id) ? `${label} — ${name}` : label;
}

const inSubject = (row: { section_id?: string | null; subject?: string | null }, subject?: string) => subject === undefined || sameSubject(subjectOf(row), subject);

export function gradebooksOf(sectionId?: string, subject?: string): Gradebook[] {
  return where('gradebooks', (b) => (!sectionId || b.section_id === sectionId) && inSubject(b, subject))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updated_at.localeCompare(a.updated_at));
}

/** سجلات شعبة مرتبة: سجلات السنة بترتيبها (الشهر الأول … السعي السنوي) ثم السجلات المخصصة */
/** subject: سجلات مادة واحدة (بلا تحديد = كل المواد) */
export function booksOfSection(sectionId: string, archived = false, subject?: string) {
  const books = where('gradebooks', (b) => b.section_id === sectionId && !!b.archived === archived && inSubject(b, subject));
  const groups = new Map<string, Gradebook[]>();
  const loose: Gradebook[] = [];
  for (const b of books) {
    if (b.group_id) { const g = groups.get(b.group_id) ?? []; g.push(b); groups.set(b.group_id, g); } else loose.push(b);
  }
  const sets = [...groups.entries()].map(([id, list]) => ({
    id, year: list[0]?.year ?? null, books: list.sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0)),
  })).sort((a, b) => (b.year ?? '').localeCompare(a.year ?? ''));
  loose.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.created_at.localeCompare(a.created_at));
  return { sets, loose };
}

export function gradesOf(bookId: string) {
  return where('grades', (g) => g.gradebook_id === bookId);
}

// حساب السجلات مخزّن مؤقتاً حتى أي تعديل: السجلات المرتبطة (السعي) تُحسب من سجلاتها مرة واحدة
const sheetCache = new Map<string, SheetRow[]>();
onAnyChange(() => sheetCache.clear());

/** جدول السجل محسوباً، والأعمدة المرتبطة تأخذ قيمها من السجلات المصدر (مع حماية من الدوران) */
export function sheetOf(book: Gradebook, visiting: Set<string> = new Set()): SheetRow[] {
  const cached = sheetCache.get(book.id);
  if (cached) return cached;
  visiting.add(book.id);
  const rows = buildSheet(book, studentsOf(book.section_id), gradesOf(book.id), (col) => {
    const src = col.source ? get('gradebooks', col.source.book_id) : undefined;
    if (!src || visiting.has(src.id)) return null;
    const srcRows = sheetOf(src, visiting);
    const cid = col.source!.column_id;
    return new Map(srcRows.map((r) => [r.student.id, r.exempt[cid] ? 'exempt' as const : r.values[cid] ?? null]));
  });
  visiting.delete(book.id);
  sheetCache.set(book.id, rows);
  return rows;
}

/** وصف مصدر عمود مرتبط: «المجموع — الشهر الأول — الفصل الأول» */
export function linkLabel(col: GradeColumn): string {
  if (col.kind !== 'link' || !col.source) return '';
  const b = get('gradebooks', col.source.book_id);
  if (!b) return 'السجل المصدر محذوف';
  const c = b.columns.find((x) => x.id === col.source!.column_id);
  return c ? `${c.name} — ${b.title}` : b.title;
}

/** عدد الدرجات الحرجة التي تنتظر قرار المدرس في سجل */
export function criticalCount(book: Gradebook, rows = sheetOf(book)): number {
  let n = 0;
  for (const r of rows) n += Object.keys(r.critical).length;
  return n;
}

export function deciderOf(book: Gradebook): GradeColumn | null {
  return book.columns.find((c) => c.id === book.result.column_id) ?? null;
}

/** عدد الدرجات المدخلة في سجل من أصل المطلوب (أعمدة الإدخال × الطلاب) */
export function bookProgress(book: Gradebook): { filled: number; total: number; computed: boolean } {
  const students = studentsOf(book.section_id).length;
  const inputs = book.columns.filter((c) => c.kind === 'input');
  if (!inputs.length) {
    // سجل محسوب بالكامل (السعي): التقدّم = عدد الطلاب الذين اكتمل حسابهم
    const rows = sheetOf(book);
    const dec = deciderOf(book);
    return { filled: dec ? rows.filter((r) => r.values[dec.id] != null).length : 0, total: students, computed: true };
  }
  const ids = new Set(inputs.map((c) => c.id));
  const live = new Set(where('students', (s) => s.section_id === book.section_id).map((s) => s.id));
  let filled = 0;
  for (const g of gradesOf(book.id)) if (ids.has(g.column_id) && live.has(g.student_id) && (g.value != null || g.mark)) filled++;
  return { filled, total: students * inputs.length, computed: false };
}

/**
 * العمود الأنسب للإحصاء: عمود النتيجة إن كانت فيه درجات،
 * وإلا آخر عمود فيه درجات (مثلاً في بداية السنة: الشهر الأول قبل أن يُحسب السعي).
 */
export function statsColumn(book: Gradebook, rows: ReturnType<typeof sheetOf>): GradeColumn | null {
  const has = (id: string) => rows.some((r) => r.values[id] != null);
  const decider = deciderOf(book);
  if (decider && has(decider.id)) return decider;
  for (let i = book.columns.length - 1; i >= 0; i--) if (has(book.columns[i].id)) return book.columns[i];
  return decider ?? book.columns[book.columns.length - 1] ?? null;
}

export function bookStats(book: Gradebook, columnId?: string) {
  const rows = sheetOf(book);
  const col = (columnId ? book.columns.find((c) => c.id === columnId) : null) ?? statsColumn(book, rows);
  if (!col) return null;
  return { column: col, rows, stats: columnStats(statValues(rows, col.id, book.result.column_id), col.max, { pass: book.result.pass }) };
}

/**
 * إحصاء عمود النتيجة فقط (لا عمود آخر): لا تظهر نسبة نجاح لسجل لم يُحسب بعد.
 * shown = أُدخل لعدد كافٍ من الطلاب (إعداد «متى تظهر نسبة النجاح»).
 */
export function resultStats(book: Gradebook) {
  const dec = deciderOf(book);
  if (!dec) return null;
  const rows = sheetOf(book);
  const stats = columnStats(statValues(rows, dec.id, dec.id), dec.max, { pass: book.result.pass });
  const min = getSettings().prefs.rateMinFilled ?? 50;
  const shown = stats.count > 0 && (stats.total === 0 || (stats.count / stats.total) * 100 + 1e-9 >= min);
  return { column: dec, stats, shown };
}

export function gradeValue(bookId: string, studentId: string, columnId: string) {
  return get('grades', gradeId(bookId, studentId, columnId));
}

// ------------------------------------------------------------------ الحضور
export function attendanceId(sectionId: string, date: string, studentId: string) {
  return `${sectionId}|${date}|${studentId}`;
}

export function attendanceOn(sectionId: string, date: string): Map<string, Attendance> {
  const m = new Map<string, Attendance>();
  for (const a of where('attendance', (x) => x.section_id === sectionId && x.date === date)) m.set(a.student_id, a);
  return m;
}

export function absencesOf(studentId: string) {
  const rows = where('attendance', (a) => a.student_id === studentId);
  const excused = rows.filter((a) => a.status === 'excused').length;
  const absent = rows.filter((a) => a.status === 'absent').length;
  return {
    /** الغيابات المحسوبة للتنبيه (تشمل المجاز إن اختار المدرس ذلك) */
    count: absent + (getSettings().prefs.excusedCounts ? excused : 0),
    absent,
    late: rows.filter((a) => a.status === 'late').length,
    excused: rows.filter((a) => a.status === 'excused').length,
    days: rows.length,
    rows: rows.sort((a, b) => b.date.localeCompare(a.date)),
  };
}

export interface DayLog {
  date: string;
  sectionId: string;
  absent: Student[];
  late: Student[];
  excused: Student[];
  /** عدد من سُجّل لهم ذلك اليوم */
  marked: number;
}

/**
 * سجل الغياب: لكل يوم ولكل شعبة من غاب ومن تأخر ومن أُجيز (بالأسماء)، الأحدث أولاً.
 * sectionId = null لكل الشعب. يمرّ على سجلات الحضور مرة واحدة.
 */
export function attendanceLog(sectionId: string | null): DayLog[] {
  const byKey = new Map<string, DayLog>();
  const students = new Map(all('students').map((s) => [s.id, s]));
  for (const a of where('attendance', (x) => !sectionId || x.section_id === sectionId)) {
    const st = students.get(a.student_id);
    if (!st) continue;
    const key = `${a.section_id}|${a.date}`;
    let d = byKey.get(key);
    if (!d) { d = { date: a.date, sectionId: a.section_id, absent: [], late: [], excused: [], marked: 0 }; byKey.set(key, d); }
    d.marked++;
    if (a.status === 'absent') d.absent.push(st);
    else if (a.status === 'late') d.late.push(st);
    else if (a.status === 'excused') d.excused.push(st);
  }
  const byName = (x: Student, y: Student) => compareArabic(x.name, y.name);
  return [...byKey.values()]
    .map((d) => ({ ...d, absent: d.absent.sort(byName), late: d.late.sort(byName), excused: d.excused.sort(byName) }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.sectionId.localeCompare(b.sectionId));
}

/** أيام سُجّل فيها حضور لشعبة (الأحدث أولاً) */
export function attendanceDays(sectionId: string): string[] {
  const days = new Set<string>();
  for (const a of where('attendance', (x) => x.section_id === sectionId)) days.add(a.date);
  return [...days].sort().reverse();
}

// ------------------------------------------------------------------ الرئيسية
export function dashboard() {
  const sections = allSections();
  const students = all('students').filter((s) => sections.some((x) => x.id === s.section_id));
  const books = gradebooksOf().filter((b) => !b.archived);
  // آخر سجل تغيّرت درجاته
  // (من السجلات الحالية فقط: لا سجل مؤرشف ولا محذوف)
  const live = new Set(books.map((b) => b.id));
  const lastGrade = all('grades').reduce<{ at: string; book: string } | null>((best, g) => (
    live.has(g.gradebook_id) && (g.value != null || g.mark) && (!best || g.updated_at > best.at) ? { at: g.updated_at, book: g.gradebook_id } : best
  ), null);
  const lastBook = (lastGrade ? books.find((b) => b.id === lastGrade.book) : undefined) ?? books[0];
  let last: ReturnType<typeof bookStats> & { book: Gradebook } | null = null;
  if (lastBook) {
    const st = bookStats(lastBook);
    if (st) last = { ...st, book: lastBook };
  }
  // يحتاجون متابعة: لكل طالب آخر مرحلة في السنة ظهرت له فيها نتيجة (بترتيب السنة: الأشهر، السعي، النصف… السنوي)؛
  // راسب فيها = يحتاج متابعة. لكل مادة على حدة: النجاح في مادة لا يخفي الرسوب في الأخرى. (لا نعدّ الرسوب في كل سجل: الراسب في الشهر الأول ليس «راسباً في ٥»)
  const latest = new Map<string, { student: Student; book: Gradebook; pass: boolean; score: number; value: number | null }>();
  let pass = 0;
  let graded = 0;
  for (const b of books) {
    const dec = deciderOf(b);
    if (!dec) continue;
    const rows = sheetOf(b);
    const score = b.group_id ? (b.ord ?? 0) : 0;
    const subj = normSubject(subjectOf(b));
    for (const r of rows) {
      if (!r.verdict) continue;
      const key = `${r.student.id}|${subj}`;
      const cur = latest.get(key);
      if (!cur || score > cur.score || (score === cur.score && b.updated_at > cur.book.updated_at)) {
        latest.set(key, { student: r.student, book: b, pass: r.verdict.pass, score, value: r.values[dec.id] });
      }
    }
  }
  for (const x of latest.values()) { graded++; if (x.pass) pass++; }
  const weak = [...latest.values()].filter((x) => !x.pass).sort((a, b) => (a.value ?? 0) - (b.value ?? 0));
  const today = isoDay();
  const attendanceToday = where('attendance', (a) => a.date === today);
  const criticalBooks = getSettings().prefs.criticalAlerts === false ? [] : books.map((b) => ({ b, n: criticalCount(b) })).filter((x) => x.n);
  return {
    classes: classesSorted().length,
    sections: sections.length,
    students: students.length,
    books: books.length,
    passRate: graded ? Math.round((pass / graded) * 1000) / 10 : null,
    graded,
    last,
    weak: weak.slice(0, 6),
    weakCount: new Set(weak.map((x) => x.student.id)).size,
    absentToday: attendanceToday.filter((a) => a.status === 'absent').length,
    /** عدد الشعب التي سُجّل حضورها اليوم (صفر = لم يُسجَّل بعد، لا «لا غياب») */
    takenToday: new Set(attendanceToday.map((a) => a.section_id)).size,
    critical: criticalBooks.reduce((n, x) => n + x.n, 0),
    criticalBook: criticalBooks[0]?.b ?? null,
    tasks: where('tasks', (t) => !t.done).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9')).slice(0, 4),
  };
}

/** عنوان الحصة في الجدول، أو null إن كانت شعبتها محذوفة (فلا تظهر في الويدجت ولا التذكير) */
export function slotTitle(slot: { section_id?: string | null; label?: string | null; subject?: string | null }, short = true): string | null {
  if (slot.section_id) return sectionSubjectLabel(slot, short) || null;
  return slot.label?.trim() || null;
}

// ------------------------------------------------------------------ التقارير
/** تقرير شعبة: إحصاء كل سجل بترتيب السنة، والراسبون، والسجل الشامل لكل طالب، والغياب */
export function sectionReport(sectionId: string, subject?: string) {
  const { sets, loose } = booksOfSection(sectionId, false, subject);
  const books = [...sets.flatMap((x) => x.books), ...loose];
  const students = studentsOf(sectionId);
  const stages = books.map((book) => {
    const rows = sheetOf(book);
    const dec = deciderOf(book);
    const stats = dec ? columnStats(statValues(rows, dec.id, dec.id), dec.max, { pass: book.result.pass }) : null;
    const failing = dec ? rows.filter((r) => r.verdict && !r.verdict.pass).map((r) => ({ student: r.student, value: r.values[dec.id] })) : [];
    return { book, decider: dec, rows, stats, failing, critical: criticalCount(book, rows) };
  });
  const matrix = students.map((st) => {
    const values = stages.map((s) => (s.decider ? s.rows.find((r) => r.student.id === st.id)?.values[s.decider.id] ?? null : null));
    const fails = stages.map((s) => { const r = s.rows.find((x) => x.student.id === st.id); return !!(r?.verdict && !r.verdict.pass); });
    return { student: st, values, fails, absent: absencesOf(st.id).absent };
  });
  const absences = students.map((st) => ({ student: st, ...absencesOf(st.id) })).filter((a) => a.absent || a.late)
    .sort((a, b) => b.absent - a.absent || b.late - a.late);
  return { stages, matrix, absences, students: students.length };
}

/** مقارنة شعب الصف نفسه في المادة نفسها: كل مرحلة ظهرت نتيجتها في شعبتين فأكثر */
export function compareSections(sectionId: string, subject?: string) {
  const k = sectionClass(sectionId);
  if (!k) return [];
  const min = getSettings().prefs.rateMinFilled ?? 50;
  const out = new Map<string, { title: string; ord: number; rows: { section: Section; passRate: number | null; avg: number | null; max: number; count: number; total: number }[] }>();
  for (const s of sectionsOf(k.id)) {
    const set = booksOfSection(s.id, false, subject).sets[0];
    for (const b of set?.books ?? []) {
      const r = resultStats(b);
      if (!r || !r.stats.count || (r.stats.count / Math.max(1, r.stats.total)) * 100 + 1e-9 < min) continue;
      const key = `${b.role}|${b.ord}|${b.title}`;
      const x = out.get(key) ?? { title: b.title, ord: b.ord ?? 0, rows: [] };
      x.rows.push({ section: s, passRate: r.stats.passRate, avg: r.stats.avg, max: r.column.max, count: r.stats.count, total: r.stats.total });
      out.set(key, x);
    }
  }
  return [...out.values()].filter((x) => x.rows.length > 1).sort((a, b) => a.ord - b.ord);
}
