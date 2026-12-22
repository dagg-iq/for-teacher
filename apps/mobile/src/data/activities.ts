/** قراءة وكتابة النشاطات ودرجاتها ونقاط المشاركة. السجل اليتيم (شعبته أو طالبه محذوف من جهاز أقدم) يُتجاهل دائماً */
import {
  activityMarkId, isoDay, pointsSummary, sameSubject, schoolYear, studentActivityTotal, subjectKey, uuid,
  type Activity, type ActivityMark, type ActivityMarkKind, type ActivityTotal, type PointEvent, type PointReason, type PointsTotal, type Student,
} from '@nahj/shared';
import { get, insert, insertMany, removeMany, upsert, where, type Snapshot } from './db';
import { sectionClass, studentsOf, subjectOf } from './queries';

export interface Range { from: string; to: string }
export type RangeKey = 'month' | '30' | 'year';
export const RANGE_LABEL: Record<RangeKey, string> = { month: 'هذا الشهر', 30: 'آخر 30 يوماً', year: 'كل السنة' };

/** السنة الدراسية تبدأ في آب، ونهاية المدة مفتوحة (نشاط بموعد قادم يظهر) */
export function rangeOf(key: RangeKey, now = new Date()): Range {
  const today = isoDay(now);
  if (key === 'month') return { from: `${today.slice(0, 8)}01`, to: '9999' };
  if (key === '30') return { from: isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)), to: '9999' };
  return { from: `${schoolYear(now).slice(0, 4)}-08-01`, to: '9999' };
}
const inRange = (d: string, r?: Range) => !r || (d >= r.from && d <= r.to);

/** نشاطات شعبة (في مادة)، الأحدث أولاً */
export function activitiesOf(sectionId: string, subject?: string, range?: Range): Activity[] {
  return where('activities', (a) => a.section_id === sectionId && inRange(a.date, range) && (subject === undefined || sameSubject(subjectOf(a), subject)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
}

/** درجات عدة نشاطات بمرور واحد: نشاط ← طالب ← درجة */
export function marksByActivity(ids: string[]): Map<string, Map<string, ActivityMark>> {
  const out = new Map(ids.map((id) => [id, new Map<string, ActivityMark>()]));
  for (const m of where('activity_marks', (x) => out.has(x.activity_id))) out.get(m.activity_id)!.set(m.student_id, m);
  return out;
}

export const marksOf = (activityId: string) => marksByActivity([activityId]).get(activityId)!;

export function setMark(activityId: string, studentId: string, value: number | null, mark: ActivityMarkKind | null = null) {
  return upsert('activity_marks', activityMarkId(activityId, studentId), { activity_id: activityId, student_id: studentId, value, mark });
}

export type ActivityInput = Pick<Activity, 'title' | 'kind' | 'max' | 'date' | 'due' | 'note' | 'counted'> & { subject: string };

/** ينشئ النشاط لشعبة أو أكثر (مرتبطة بـ batch_id) */
export function createActivity(sectionIds: string[], d: ActivityInput): Activity[] {
  const batch = sectionIds.length > 1 ? uuid() : null;
  return insertMany('activities', sectionIds.map((sid) => ({ ...d, section_id: sid, subject: subjectKey(sectionClass(sid), d.subject), batch_id: batch })));
}

// ------------------------------------------------------------------ المشاركة
export function addPoint(p: { studentId: string; sectionId: string; subject: string; value: number; reason: PointReason; note?: string | null; date?: string }): PointEvent {
  return insert('points', {
    student_id: p.studentId, section_id: p.sectionId, subject: subjectKey(sectionClass(p.sectionId), p.subject),
    date: p.date ?? isoDay(), value: p.value, reason: p.reason, note: p.note?.trim() || null,
  });
}

export const removePoint = (id: string): Snapshot => removeMany('points', [id]);

/** نقاط شعبة (في مادة)، الأحدث أولاً */
export function pointsOf(sectionId: string, subject?: string, range?: Range): PointEvent[] {
  return where('points', (p) => p.section_id === sectionId && inRange(p.date, range) && (subject === undefined || sameSubject(subjectOf(p), subject)))
    .filter((p) => get('students', p.student_id)?.section_id === sectionId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
}

export function groupByStudent(points: PointEvent[]): Map<string, PointEvent[]> {
  const m = new Map<string, PointEvent[]>();
  for (const p of points) { const l = m.get(p.student_id); if (l) l.push(p); else m.set(p.student_id, [p]); }
  return m;
}

// ------------------------------------------------------------------ المجاميع
export interface TotalRow { student: Student; activities: ActivityTotal; points: PointsTotal }
export interface SectionActivity {
  list: Activity[];
  marks: Map<string, Map<string, ActivityMark>>;
  rows: TotalRow[];
  /** نشاط يدخل في المجموع */
  counted: Activity[];
  points: PointEvent[];
  empty: boolean;
}

/** كل ما يخص نشاطات شعبة ومشاركتها في مدة: للمجموع والتقارير والطباعة وExcel */
export function sectionActivity(sectionId: string, subject?: string, range?: Range): SectionActivity {
  const list = activitiesOf(sectionId, subject, range);
  const counted = list.filter((a) => a.counted !== false);
  const marks = marksByActivity(list.map((a) => a.id));
  const points = pointsOf(sectionId, subject, range);
  const by = groupByStudent(points);
  const rows = studentsOf(sectionId).map((student) => ({
    student,
    activities: studentActivityTotal(counted, (a) => marks.get(a)?.get(student.id)),
    points: pointsSummary(by.get(student.id) ?? []),
  }));
  return { list, marks, rows, counted, points, empty: !list.length && !points.length };
}

export interface StudentActivity {
  subject: string;
  total: ActivityTotal;
  points: PointsTotal;
  items: { activity: Activity; mark: ActivityMark | undefined }[];
  events: PointEvent[];
}

/** نشاطات طالب ومشاركته لكل مادة. ما بقي من شعبته السابقة يظهر إن كانت له فيه درجة */
export function studentActivity(studentId: string): StudentActivity[] {
  const s = get('students', studentId);
  if (!s) return [];
  const mine = new Map(where('activity_marks', (m) => m.student_id === studentId && (m.value != null || !!m.mark)).map((m) => [m.activity_id, m]));
  const acts = where('activities', (a) => a.section_id === s.section_id || mine.has(a.id));
  const events = where('points', (p) => p.student_id === studentId);
  const out = new Map<string, StudentActivity>();
  const slot = (name: string) => {
    let x = out.get(name);
    if (!x) { x = { subject: name, total: studentActivityTotal([], () => null), points: pointsSummary([]), items: [], events: [] }; out.set(name, x); }
    return x;
  };
  for (const a of acts) slot(subjectOf(a)).items.push({ activity: a, mark: mine.get(a.id) });
  for (const p of events) slot(subjectOf(p)).events.push(p);
  for (const x of out.values()) {
    x.items.sort((a, b) => b.activity.date.localeCompare(a.activity.date) || b.activity.created_at.localeCompare(a.activity.created_at));
    x.events.sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
    x.total = studentActivityTotal(x.items.map((i) => i.activity).filter((a) => a.counted !== false), (id) => mine.get(id));
    x.points = pointsSummary(x.events);
  }
  return [...out.values()].sort((a, b) => a.subject.localeCompare(b.subject, 'ar'));
}
