/**
 * إدارة مواد الصف. المادة اسم داخل الصف، فأي تغيير (تسمية، تبديل الأساسية، حذف) يمرّ من applySubjects
 * الذي يعيد كتابة كل ما يخص المادة: السجلات والحصص والتحضير والنشاطات والنقاط واختيار الشعب.
 * لا شيء هنا يحذف بيانات.
 */
import { cleanSubject, classSubjects, normSubject, sameSubject, subjectKey, subjectName, type SchoolClass } from '@nahj/shared';
import { capture, get, update, updateMany, where, type Snapshot } from './db';
import { sectionClass, subjectOf } from './queries';

const TABLES = ['gradebooks', 'slots', 'activities', 'points'] as const;

export interface SubjectUsage { books: number; activities: number; points: number; slots: number; plans: number; total: number }

/** كم سجلاً ونشاطاً وحصة لمادة في صف */
export function subjectUsage(classId: string, name: string): SubjectUsage {
  const k = get('classes', classId);
  const mine = (r: { section_id?: string | null; subject?: string | null }) => {
    const s = get('sections', r.section_id);
    return s?.class_id === classId && sameSubject(subjectName(k, r.subject), name);
  };
  const u = {
    books: where('gradebooks', mine).length, activities: where('activities', mine).length, points: where('points', mine).length, slots: where('slots', mine).length,
    plans: where('lesson_plans', (p) => p.class_id === classId && sameSubject(subjectName(k, p.subject), name)).length,
  };
  return { ...u, total: u.books + u.activities + u.points + u.slots + u.plans };
}

/** from = الاسم الحالي للمادة (فارغ لمادة جديدة) */
export interface SubjectDraft { from?: string; name: string }

/** ما يمنع الحفظ، أو null */
export function subjectsProblem(classId: string | null, list: SubjectDraft[]): string | null {
  const names = list.map((x) => cleanSubject(x.name));
  if (list.length > 1 && names.some((n) => !n)) return 'اكتب اسم كل مادة';
  const seen = new Set<string>();
  for (const n of names) { if (!n) continue; const key = normSubject(n); if (seen.has(key)) return `«${n}» مكررة`; seen.add(key); }
  const k = classId ? get('classes', classId) : undefined;
  if (!k) return null;
  for (const old of classSubjects(k)) {
    if (list.some((x) => x.from !== undefined && sameSubject(x.from, old))) continue;
    if (subjectUsage(k.id, old).total) return `«${old}» لها بيانات ولا تُزال من الصف`;
  }
  return null;
}

/** يحفظ مواد صف: الأولى هي الأساسية. تُنقل البيانات مع الاسم الجديد. يُرجع لقطة للتراجع */
export function applySubjects(classId: string, list: SubjectDraft[]): Snapshot {
  const k = get('classes', classId);
  if (!k) return [];
  const renamed = new Map(list.filter((x) => x.from !== undefined).map((x) => [normSubject(x.from), cleanSubject(x.name)]));
  const next = (cur: string) => renamed.get(normSubject(cur)) ?? cur;
  const names = list.map((x) => cleanSubject(x.name)).filter(Boolean);
  const nk: Pick<SchoolClass, 'subject' | 'more_subjects'> = { subject: names[0] ?? '', more_subjects: names.length > 1 ? names.slice(1) : null };
  const snap: Snapshot = [];
  const sections = where('sections', (s) => s.class_id === classId);
  const ids = new Set(sections.map((s) => s.id));

  for (const t of TABLES) {
    const patches = where(t, (r) => !!r.section_id && ids.has(r.section_id)).flatMap((r) => {
      const key = subjectKey(nk, next(subjectName(k, r.subject)));
      return key === (r.subject ?? null) ? [] : [{ id: r.id, patch: { subject: key } }];
    });
    if (patches.length) { snap.push(...capture(t, patches.map((p) => p.id))); updateMany(t, patches); }
  }
  const plans = where('lesson_plans', (p) => p.class_id === classId).flatMap((p) => {
    const key = subjectKey(nk, next(subjectName(k, p.subject)));
    return key === (p.subject ?? null) ? [] : [{ id: p.id, patch: { subject: key } }];
  });
  if (plans.length) { snap.push(...capture('lesson_plans', plans.map((p) => p.id))); updateMany('lesson_plans', plans); }
  const secs = sections.flatMap((s) => {
    if (!s.subjects?.length) return [];
    const kept = s.subjects.map(next).filter((x) => names.some((n) => sameSubject(n, x)));
    const value = kept.length && kept.length < names.length ? kept : null;
    return JSON.stringify(value) === JSON.stringify(s.subjects) ? [] : [{ id: s.id, patch: { subjects: value } }];
  });
  if (secs.length) { snap.push(...capture('sections', secs.map((s) => s.id))); updateMany('sections', secs); }
  snap.push(...capture('classes', [classId]));
  update('classes', classId, nk);
  return snap;
}

/** ينقل سجلات إلى مادة أخرى (سجلات السنة تنتقل كلها معاً لأنها مترابطة) */
export function moveBooksToSubject(bookId: string, subject: string): Snapshot {
  const b = get('gradebooks', bookId);
  if (!b || sameSubject(subjectOf(b), subject)) return [];
  const ids = b.group_id ? where('gradebooks', (x) => x.group_id === b.group_id).map((x) => x.id) : [bookId];
  const snap = capture('gradebooks', ids);
  updateMany('gradebooks', ids.map((id) => ({ id, patch: { subject: subjectKey(sectionClass(b.section_id), subject) } })));
  return snap;
}
