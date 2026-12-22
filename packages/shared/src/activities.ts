/**
 * منطق النشاطات ونقاط المشاركة (بلا واجهة، مختبر):
 * قراءة الدرجة المكتوبة، إحصاء النشاط، مجموع الطالب، ونقل المجموع إلى عمود في سجل الدرجات.
 */
import { parseNumber } from './format';
import { roundHalfUp } from './formula';
import type { Activity, ActivityMark, ActivityMarkKind, GradeMark, PointEvent } from './types';
import { normalizeArabic } from './voice';

export const activityMarkId = (activityId: string, studentId: string) => `${activityId}|${studentId}`;

/** يزيل بقايا الكسور العشرية (٠٫١ + ٠٫٢) */
const tidy = (n: number) => roundHalfUp(n, 4);

export type MarkInput = { ok: true; value: number | null; mark: ActivityMarkKind | null } | { ok: false; reason: 'nan' | 'over' };

/** «٧٫٥»، «8»، «غ»، «معفى»، «لم يسلّم»… الفارغ = مسح */
export function parseMarkInput(text: string, max: number): MarkInput {
  const raw = text.trim();
  if (!raw) return { ok: true, value: null, mark: null };
  const w = normalizeArabic(raw);
  if (['غ', 'غائب', 'غايب'].includes(w)) return { ok: true, value: null, mark: 'absent' };
  if (['م', 'معفي', 'مجاز'].includes(w)) return { ok: true, value: null, mark: 'exempt' };
  if (raw === '-' || raw === '–' || ['لم يسلم', 'لم يسلمه', 'ما سلم'].includes(w)) return { ok: true, value: null, mark: 'missing' };
  const n = parseNumber(raw);
  if (n == null || n < 0) return { ok: false, reason: 'nan' };
  if (n > max) return { ok: false, reason: 'over' };
  return { ok: true, value: n, mark: null };
}

type MarkLike = Pick<ActivityMark, 'value' | 'mark'> | null | undefined;

/** قيمة الدرجة في الحساب: معفى = لا يُحسب (null)، غائب/لم يسلّم = ٠، فارغ = لم يُدخل (undefined) */
export function markValue(m: MarkLike): number | null | undefined {
  if (!m) return undefined;
  if (m.mark === 'exempt') return null;
  if (m.mark === 'absent' || m.mark === 'missing') return 0;
  return m.value ?? undefined;
}

export interface ActivityStats { entered: number; total: number; missing: number; absent: number; avg: number | null; pct: number | null }

export function activityStats(a: Pick<Activity, 'max'>, marks: Map<string, MarkLike>, studentIds: string[]): ActivityStats {
  let entered = 0; let missing = 0; let absent = 0; let sum = 0; let n = 0;
  for (const id of studentIds) {
    const m = marks.get(id);
    const v = markValue(m);
    if (v === undefined) continue;
    entered++;
    if (m?.mark === 'missing') missing++;
    if (m?.mark === 'absent') absent++;
    if (v !== null) { sum += v; n++; }
  }
  const avg = n ? tidy(sum / n) : null;
  return { entered, total: studentIds.length, missing, absent, avg, pct: avg == null || !a.max ? null : tidy((avg / a.max) * 100) };
}

export interface ActivityTotal {
  got: number; max: number; pct: number | null;
  /** نشاطات لها درجة أو علامة */
  entered: number; blank: number; missing: number; exempt: number;
}

/** مجموع طالب في نشاطات: من ما أُدخل له فقط، والمعفى خارج الحساب */
export function studentActivityTotal(activities: Pick<Activity, 'id' | 'max'>[], marks: (activityId: string) => MarkLike): ActivityTotal {
  const t: ActivityTotal = { got: 0, max: 0, pct: null, entered: 0, blank: 0, missing: 0, exempt: 0 };
  for (const a of activities) {
    const m = marks(a.id);
    const v = markValue(m);
    if (v === undefined) { t.blank++; continue; }
    t.entered++;
    if (v === null) { t.exempt++; continue; }
    if (m?.mark === 'missing') t.missing++;
    t.got += v;
    t.max += a.max;
  }
  t.got = tidy(t.got);
  t.pct = t.max ? tidy((t.got / t.max) * 100) : null;
  return t;
}

export interface PointsTotal { total: number; answers: number; asked: number; count: number }

/** مجموع نقاط: «سُئل» = أجاب + لم يُجب */
export function pointsSummary(events: Pick<PointEvent, 'value' | 'reason'>[]): PointsTotal {
  const t: PointsTotal = { total: 0, answers: 0, asked: 0, count: events.length };
  for (const e of events) {
    t.total += e.value;
    if (e.reason === 'answer') t.answers++;
    if (e.reason === 'answer' || e.reason === 'missed') t.asked++;
  }
  t.total = tidy(t.total);
  return t;
}

// ------------------------------------------------------------------ النقل إلى سجل الدرجات
export type CarryPolicy = 'blank' | 'higher' | 'replace';
export type CarryRound = 'int' | 'half' | '1dp';
export type CarryStatus =
  /** خلية فارغة تُملأ */ | 'new'
  /** درجة موجودة تتغيّر */ | 'change'
  /** درجة موجودة تبقى حسب الاختيار */ | 'keep'
  /** الدرجة نفسها */ | 'same'
  /** غائب/معفى/غش: لا تُمسّ أبداً */ | 'protected'
  /** نقاط بلا أي درجة نشاط */ | 'incomplete'
  /** لا بيانات للطالب */ | 'none';

export interface CarryInput {
  students: string[];
  activities: Pick<Activity, 'id' | 'max'>[];
  mark: (activityId: string, studentId: string) => MarkLike;
  /** null = بلا نقاط مشاركة؛ وإلا مجموع نقاط من سُجّل له شيء */
  points: Map<string, number> | null;
  /** نصيب النشاطات ونصيب المشاركة من درجة العمود */
  maxActivities: number;
  maxPoints: number;
  /** each: كل نقطة = perPoint درجة · top: صاحب أعلى نقاط يأخذ النصيب كاملاً */
  pointsMode: 'each' | 'top';
  perPoint: number;
  round: CarryRound;
  /** ما لم يُدخل يُحسب صفراً (وإلا يُستبعد) */
  blankAsZero: boolean;
  policy: CarryPolicy;
  current: (studentId: string) => { value: number | null; mark?: GradeMark | null } | null | undefined;
}

export interface CarryRow {
  studentId: string;
  /** القيمة المحسوبة (null = لا قيمة) */
  value: number | null;
  old: number | null;
  oldMark: GradeMark | null;
  blank: number;
  status: CarryStatus;
  /** هل ستُكتب؟ */
  write: boolean;
}

export function roundCarry(n: number, mode: CarryRound): number {
  if (mode === 'half') return roundHalfUp(n * 2, 0) / 2;
  return roundHalfUp(n, mode === 'int' ? 0 : 1);
}

export function carryValues(i: CarryInput): CarryRow[] {
  const useA = i.activities.length > 0 && i.maxActivities > 0;
  const useP = !!i.points && i.maxPoints > 0;
  const top = i.points ? Math.max(0, ...i.points.values()) : 0;
  return i.students.map((id) => {
    const cur = i.current(id);
    const old = cur?.value ?? null;
    const oldMark = cur?.mark ?? null;
    const base = { studentId: id, old, oldMark };
    const t = studentActivityTotal(i.activities, (a) => i.mark(a, id));
    const blank = useA ? t.blank : 0;
    let got = t.got;
    let max = t.max;
    if (i.blankAsZero) max = tidy(max + i.activities.filter((a) => markValue(i.mark(a.id, id)) === undefined).reduce((s, a) => s + a.max, 0));
    if (!max) got = 0;
    const hasA = useA && max > 0;
    // معفى من كل النشاطات: لا نخترع له درجة
    const allExempt = useA && !max && t.exempt > 0;
    const hasP = useP && i.points!.has(id);
    let value: number | null = null;
    let status: CarryStatus = 'none';
    if (useA && !hasA) {
      status = hasP && !allExempt ? 'incomplete' : 'none';
    } else if (hasA || hasP || (useP && i.blankAsZero)) {
      const a = hasA ? (i.maxActivities * got) / max : 0;
      const raw = i.points?.get(id) ?? 0;
      const p = !useP ? 0 : i.pointsMode === 'top' ? (top > 0 ? (i.maxPoints * raw) / top : 0) : raw * i.perPoint;
      const limit = (useA ? i.maxActivities : 0) + (useP ? i.maxPoints : 0);
      value = Math.max(0, Math.min(limit, roundCarry(tidy(a + Math.max(0, Math.min(i.maxPoints, p))), i.round)));
      if (oldMark) status = 'protected';
      else if (old == null) status = 'new';
      else if (old === value) status = 'same';
      else if (i.policy === 'replace' || (i.policy === 'higher' && value > old)) status = 'change';
      else status = 'keep';
    }
    return { ...base, value, blank, status, write: status === 'new' || status === 'change' };
  });
}
