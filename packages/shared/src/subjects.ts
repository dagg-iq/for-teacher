/**
 * أكثر من مادة للمدرّس وللصف وللشعبة.
 * المادة اسم (لا جدول مستقل): classes.subject هي الأساسية، و more_subjects ما أُضيف إليها.
 * في السجلات والحصص والتحضير والنشاطات: subject = null معناه «المادة الأساسية للصف»،
 * لذلك كل البيانات القديمة صحيحة كما هي بلا أي ترحيل.
 * الطلاب والحضور والملاحظات للشعبة نفسها، مشتركة بين كل موادها.
 */
import type { SchoolClass, Section } from './types';
import { normalizeArabic } from './voice';

export const normSubject = (s: string | null | undefined) => normalizeArabic(s ?? '');
export const sameSubject = (a: string | null | undefined, b: string | null | undefined) => normSubject(a) === normSubject(b);
export const cleanSubject = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** بلا فراغات ولا تكرار («الرياضيات» = «الرياضيّات»)، وأول كتابة تبقى */
export function uniqueSubjects(list: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of list) {
    const name = cleanSubject(x);
    const key = normSubject(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

type ClassLike = Pick<SchoolClass, 'subject' | 'more_subjects'>;

/** مواد الصف: الأساسية أولاً */
export function classSubjects(k: ClassLike | null | undefined): string[] {
  return k ? uniqueSubjects([k.subject, ...(k.more_subjects ?? [])]) : [];
}

/** مواد الشعبة: ما اختير لها، أو كل مواد صفها — ومعها أي مادة لها بيانات فعلاً (كي لا تختفي بيانات) */
export function sectionSubjects(k: ClassLike | null | undefined, s: Pick<Section, 'subjects'> | null | undefined, used: (string | null | undefined)[] = []): string[] {
  const all = classSubjects(k);
  const own = uniqueSubjects(s?.subjects ?? []);
  const wanted = own.length ? all.filter((x) => own.some((y) => sameSubject(x, y))) : all;
  const base = wanted.length ? wanted : all;
  const usedNames = uniqueSubjects(used.map((u) => subjectName(k, u)));
  // بترتيب الصف، ثم ما ليس في الصف
  return uniqueSubjects([...all.filter((x) => [...base, ...usedNames].some((y) => sameSubject(x, y))), ...usedNames]);
}

/** ما يُخزَّن: null إن كانت المادة الأساسية (أو فارغة)، وإلا الاسم */
export function subjectKey(k: ClassLike | null | undefined, subject: string | null | undefined): string | null {
  const name = cleanSubject(subject);
  if (!name || sameSubject(name, k?.subject)) return null;
  return classSubjects(k).find((x) => sameSubject(x, name)) ?? name;
}

/** ما يُعرض: اسم المادة من القيمة المخزّنة */
export function subjectName(k: ClassLike | null | undefined, key: string | null | undefined): string {
  return cleanSubject(key) || cleanSubject(k?.subject);
}

/** «الرياضيات والفيزياء»، «الرياضيات، الفيزياء والعلوم» */
export function subjectsLabel(list: string[]): string {
  if (list.length < 2) return list[0] ?? '';
  return `${list.slice(0, -1).join('، ')} و${list[list.length - 1]}`;
}

/** كل مواد المدرّس */
export function teacherSubjects(p: { subject?: string; subjects?: string[] } | null | undefined): string[] {
  return uniqueSubjects([p?.subject, ...(p?.subjects ?? [])]);
}
