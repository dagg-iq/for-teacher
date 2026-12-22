import { buildYearSet, defaultBoost, gradeId, schoolYear, SECOND_ROUND, secondRoundBook, subjectKey, uuid, type Gradebook, type GradeMark, type YearPlan } from '@nahj/shared';
import { get, getSettings, insert, insertMany, updateMany, upsert, where } from './db';
import { sectionClass } from './queries';

/** يكتب درجة طالب في عمود (value = null يمسحها) */
export function setGrade(bookId: string, studentId: string, columnId: string, value: number | null, mark: GradeMark | null = null) {
  return upsert('grades', gradeId(bookId, studentId, columnId), { gradebook_id: bookId, student_id: studentId, column_id: columnId, value, mark });
}

export function getGrade(bookId: string, studentId: string, columnId: string) {
  return get('grades', gradeId(bookId, studentId, columnId));
}

/** سجلات السنة لشعبة أو أكثر في مادة (بلا تحديد = المادة الأساسية) */
export function createYearSet(sectionIds: string[], plan: YearPlan, subject?: string | null): string[] {
  const first: string[] = [];
  for (const sid of sectionIds) {
    const specs = buildYearSet(plan);
    const group = uuid();
    insertMany('gradebooks', specs.map((b) => ({
      id: b.id, section_id: sid, subject: subjectKey(sectionClass(sid), subject), title: b.title, template: 'year', columns: b.columns, result: b.result, year: schoolYear(),
      group_id: group, role: b.role, ord: b.ord,
    })));
    first.push(specs[0].id);
  }
  return first;
}

/** سجلات مجموعة السنة: السعي السنوي، والنهائي، والدور الثاني إن وُجدت */
export function yearParts(groupId: string) {
  const books = where('gradebooks', (b) => b.group_id === groupId);
  const second = books.find((b) => b.template === SECOND_ROUND) ?? null;
  const annual = books.find((b) => b.role === 'annual') ?? null;
  const final = books.find((b) => b.role === 'final' && b.template !== SECOND_ROUND) ?? null;
  return { books, annual, final, second };
}

/** يضيف سجل «الدور الثاني» لمجموعة سنة (مرة واحدة) — يُرجع معرّفه */
export function addSecondRound(groupId: string): string | null {
  const { books, annual, final, second } = yearParts(groupId);
  if (second) return second.id;
  const decider = (b: Gradebook | null) => (b ? b.columns.find((c) => c.id === b.result.column_id) ?? null : null);
  const ac = decider(annual);
  if (!annual || !ac) return null;
  const fc = decider(final);
  const prefs = getSettings().prefs;
  const spec = secondRoundBook({ id: annual.id, column: ac }, final && fc ? { id: final.id, column: fc } : null, {
    pass: annual.result.pass, boostBelow: ac.boost ? prefs.criticalBelow ?? 3 : 0, round: ac.round,
  });
  const b = insert('gradebooks', {
    section_id: annual.section_id, subject: annual.subject ?? null, title: 'الدور الثاني', template: SECOND_ROUND, columns: spec.columns, result: spec.result,
    year: annual.year ?? schoolYear(), group_id: groupId, role: 'final', ord: Math.max(0, ...books.map((x) => x.ord ?? 0)) + 1,
  });
  return b.id;
}

/**
 * يطبّق قواعد الدرجات على سجلات موجودة: حد النجاح، ونطاق الدرجات الحرجة في الأعمدة المحسوبة التي فيها تنبيه
 * (below = ٠ يلغي التنبيه). الدرجات نفسها لا تتغير — فقط الحكم (ناجح/راسب) والتنبيه.
 */
export function applyGradeRules(books: Gradebook[], rules: { pass: number; below: number }) {
  updateMany('gradebooks', books.map((b) => ({
    id: b.id,
    patch: {
      result: { ...b.result, pass: rules.pass },
      columns: b.columns.map((c) => {
        // التنبيه في السعي والأعمدة التي كان فيها تنبيه (لا نضيفه لأعمدة الإدخال)
        const eligible = c.kind === 'formula' && (!!c.boost || (b.group_id && b.role !== 'month' && b.role !== 'mid' && c.id === b.result.column_id));
        if (!eligible) return c;
        return { ...c, boost: rules.below > 0 ? defaultBoost(c.max, rules.pass, rules.below) : null };
      }),
    },
  })));
}

/** يرفع (أو يعيد) درجات حرجة: تعديل يدوي على عمود محسوب، أو حذفه للعودة إلى الحساب */
export function setOverride(bookId: string, studentId: string, columnId: string, value: number | null) {
  return setGrade(bookId, studentId, columnId, value, null);
}
