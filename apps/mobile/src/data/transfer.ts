/**
 * نقل طالب إلى شعبة أخرى نقلاً كاملاً:
 *  - درجاته: كل سجل في شعبته القديمة يُطابَق بنظيره في الشعبة الجديدة (نفس دور سجل السنة وترتيبه، أو نفس العنوان)،
 *    وكل عمود إدخال أو معادلة (قرار رفع الدرجة الحرجة) يُطابَق بالاسم؛ الدرجة تُنقل وتُحذف من القديم. ما لا نظير له يبقى محفوظاً في القديم.
 *  - المادة محفوظة: درجات الفيزياء لا تنتقل إلا إلى سجل فيزياء.
 *  - نقاط مشاركته تنتقل، ودرجات نشاطاته تُنقل إلى النشاط المقابل (نفسه أُنشئ للشعبتين، أو نفس العنوان والتاريخ والمادة).
 *  - حضوره وغياباته تنتقل معه، وملاحظاته تبقى (مرتبطة بالطالب).
 *  - يُسجَّل في ملفه «منقول من …» بالتاريخ.
 */
import { activityMarkId, gradeId, isoDay, sameSubject, subjectKey, type Activity, type Gradebook, type StudentTransfer } from '@nahj/shared';
import { get, removeMany, update, updateMany, upsertMany, where } from './db';
import { attendanceId, nextSeq, sectionClass, sectionLabel, subjectOf } from './queries';

const norm = (s: string) => s.replace(/[ً-ْـ]/g, '').replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();

/**
 * يطابق كل سجل بنظير واحد، ولا يُستعمل النظير مرتين (كانت ثلاثة سجلات خاصة تنتهي في سجل واحد وتُمحى درجات اثنين).
 *  - نفس المادة والعام الدراسي وحالة الأرشفة (لا تُكتب درجات هذه السنة في سجل مؤرشف).
 *  - سجلات السنة: بدورها وترتيبها. السجلات الخاصة: بالعنوان فقط. ما لا نظير له تبقى درجاته في سجله.
 */
export function matchBooks(from: Gradebook[], to: Gradebook[]): Map<string, Gradebook | undefined> {
  const used = new Set<string>();
  const out = new Map<string, Gradebook | undefined>(from.map((b) => [b.id, undefined]));
  const year = (b: Gradebook) => b.year ?? '';
  const free = (src: Gradebook) => to.filter((t) => !used.has(t.id) && year(t) === year(src) && !!t.archived === !!src.archived && sameSubject(subjectOf(t), subjectOf(src)));
  const pass = (pick: (src: Gradebook, targets: Gradebook[]) => Gradebook | undefined) => {
    for (const src of from) {
      if (out.get(src.id)) continue;
      const t = pick(src, free(src));
      if (t) { used.add(t.id); out.set(src.id, t); }
    }
  };
  const isYear = (b: Gradebook) => !!b.role && b.role !== 'custom';
  pass((s, ts) => ts.find((t) => t.role === s.role && (t.ord ?? 0) === (s.ord ?? 0) && norm(t.title) === norm(s.title)));
  pass((s, ts) => (isYear(s) ? ts.find((t) => t.role === s.role && (t.ord ?? 0) === (s.ord ?? 0) && (t.template ?? '') === (s.template ?? '')) : undefined));
  pass((s, ts) => ts.find((t) => norm(t.title) === norm(s.title)));
  return out;
}

function matchActivity(src: Activity, all: Activity[]): Activity | undefined {
  return all.find((t) => !!src.batch_id && t.batch_id === src.batch_id && sameSubject(subjectOf(t), subjectOf(src)))
    ?? all.find((t) => t.date === src.date && t.max === src.max && norm(t.title) === norm(src.title) && sameSubject(subjectOf(t), subjectOf(src)));
}

export interface TransferResult { grades: number; kept: number; attendance: number; books: number; points: number; activities: number }

/** يعرض ما سيحدث قبل النقل (للتأكيد) */
export function previewTransfer(studentId: string, toSectionId: string): TransferResult {
  return run(studentId, toSectionId, true);
}

export function transferStudent(studentId: string, toSectionId: string): TransferResult {
  return run(studentId, toSectionId, false);
}

function run(studentId: string, toSectionId: string, dry: boolean): TransferResult {
  const s = get('students', studentId);
  const res: TransferResult = { grades: 0, kept: 0, attendance: 0, books: 0, points: 0, activities: 0 };
  if (!s || s.section_id === toSectionId) return res;
  const from = s.section_id;
  const fromBooks = where('gradebooks', (b) => b.section_id === from);
  const toBooks = where('gradebooks', (b) => b.section_id === toSectionId);
  const bookMap = matchBooks(fromBooks, toBooks);
  res.books = [...bookMap.values()].filter(Boolean).length;

  // الدرجات
  const moves: { id: string; data: { gradebook_id: string; student_id: string; column_id: string; value: number | null; mark: string | null } }[] = [];
  const drop: string[] = [];
  for (const g of where('grades', (x) => x.student_id === studentId && bookMap.has(x.gradebook_id))) {
    if (g.value == null && !g.mark) continue;
    const src = fromBooks.find((b) => b.id === g.gradebook_id)!;
    const target = bookMap.get(g.gradebook_id);
    const col = src.columns.find((c) => c.id === g.column_id);
    // الأعمدة المتشابهة الاسم: نطابق بترتيبها بين نظيراتها
    // أعمدة الإدخال (الدرجات)، والمحسوبة أيضاً: قيمتها المخزّنة قرار رفع درجة حرجة (٤٨ ← ٥٠)
    // يُنقل معه، ويسقط تلقائياً إن لم تعد الدرجة في النطاق الحرج هناك
    const same = col ? src.columns.filter((c) => c.kind === col.kind && norm(c.name) === norm(col.name)) : [];
    const k = col ? same.findIndex((c) => c.id === col.id) : -1;
    const tcol = target && col && col.kind !== 'link' ? target.columns.filter((c) => c.kind === col.kind && norm(c.name) === norm(col.name))[k] : undefined;
    if (!target || !tcol) { res.kept++; continue; }
    moves.push({ id: gradeId(target.id, studentId, tcol.id), data: { gradebook_id: target.id, student_id: studentId, column_id: tcol.id, value: g.value, mark: g.mark ?? null } });
    drop.push(g.id);
    res.grades++;
  }

  // الحضور
  const att = where('attendance', (a) => a.student_id === studentId && a.section_id === from);
  res.attendance = att.length;

  // النشاطات والمشاركة
  const points = where('points', (p) => p.student_id === studentId && p.section_id === from);
  res.points = points.length;
  const toActs = where('activities', (a) => a.section_id === toSectionId);
  const marks = where('activity_marks', (m) => m.student_id === studentId && (m.value != null || !!m.mark)).flatMap((m) => {
    const src = get('activities', m.activity_id);
    const t = src && src.section_id === from ? matchActivity(src, toActs) : undefined;
    // النشاط نفسه بعظمى مختلفة في الشعبة الجديدة: درجة أكبر منها لا تُنقل
    return t && (m.value == null || m.value <= t.max) ? [{ m, t }] : [];
  });
  res.activities = marks.length;
  if (dry) return res;

  const kTo = sectionClass(toSectionId);
  if (points.length) updateMany('points', points.map((p) => ({ id: p.id, patch: { section_id: toSectionId, subject: subjectKey(kTo, subjectOf(p)) } })));
  if (marks.length) {
    upsertMany('activity_marks', marks.map(({ m, t }) => ({ id: activityMarkId(t.id, studentId), data: { activity_id: t.id, student_id: studentId, value: m.value, mark: m.mark ?? null, note: m.note ?? null } })));
    removeMany('activity_marks', marks.map(({ m }) => m.id));
  }

  if (moves.length) upsertMany('grades', moves as never);
  if (drop.length) removeMany('grades', drop);
  if (att.length) {
    upsertMany('attendance', att.map((a) => ({ id: attendanceId(toSectionId, a.date, studentId), data: { section_id: toSectionId, student_id: studentId, date: a.date, status: a.status, note: a.note ?? null } })) as never);
    removeMany('attendance', att.map((a) => a.id));
  }
  const entry: StudentTransfer = { from_section_id: from, from: sectionLabel(from), to: sectionLabel(toSectionId), date: isoDay() };
  const seq = nextSeq(toSectionId);
  update('students', studentId, { section_id: toSectionId, number: seq, sort: seq, history: [...(s.history ?? []), entry] });
  return res;
}
