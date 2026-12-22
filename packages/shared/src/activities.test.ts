import { describe, expect, it } from 'vitest';
import { activityStats, carryValues, parseMarkInput, pointsSummary, studentActivityTotal, type CarryInput } from './activities';
import type { ActivityMark } from './types';

type M = Pick<ActivityMark, 'value' | 'mark'>;
const v = (value: number | null, mark: M['mark'] = null): M => ({ value, mark });

describe('قراءة الدرجة', () => {
  it('أرقام وعلامات', () => {
    expect(parseMarkInput('٧٫٥', 10)).toEqual({ ok: true, value: 7.5, mark: null });
    expect(parseMarkInput('7.5', 10)).toEqual({ ok: true, value: 7.5, mark: null });
    expect(parseMarkInput('', 10)).toEqual({ ok: true, value: null, mark: null });
    expect(parseMarkInput('غ', 10)).toMatchObject({ mark: 'absent' });
    expect(parseMarkInput('معفى', 10)).toMatchObject({ mark: 'exempt' });
    expect(parseMarkInput('-', 10)).toMatchObject({ mark: 'missing' });
    expect(parseMarkInput('لم يسلّم', 10)).toMatchObject({ mark: 'missing' });
    expect(parseMarkInput('12', 10)).toEqual({ ok: false, reason: 'over' });
    expect(parseMarkInput('-3', 10)).toEqual({ ok: false, reason: 'nan' });
    expect(parseMarkInput('كلام', 10)).toEqual({ ok: false, reason: 'nan' });
  });
});

describe('المجاميع', () => {
  const acts = [{ id: 'a', max: 10 }, { id: 'b', max: 20 }, { id: 'c', max: 5 }];
  const total = (m: Record<string, M>) => studentActivityTotal(acts, (id) => m[id]);
  it('غائب ولم يسلّم = صفر، معفى خارج الحساب، الفارغ لم يُدخل', () => {
    expect(total({ a: v(8), b: v(null, 'missing') })).toMatchObject({ got: 8, max: 30, blank: 1, missing: 1, entered: 2 });
    expect(total({ a: v(8), b: v(null, 'exempt') })).toMatchObject({ got: 8, max: 10, pct: 80, exempt: 1 });
    expect(total({ a: v(null, 'exempt'), b: v(null, 'exempt'), c: v(null, 'exempt') }).pct).toBeNull();
    expect(total({}).pct).toBeNull();
  });
  it('لا بقايا كسور', () => {
    expect(total({ a: v(0.1), b: v(0.2) }).got).toBe(0.3);
    expect(pointsSummary([{ value: 0.1, reason: 'answer' }, { value: 0.2, reason: 'answer' }]).total).toBe(0.3);
  });
  it('إحصاء النشاط', () => {
    const m = new Map<string, M>([['1', v(8)], ['2', v(null, 'missing')], ['3', v(null, 'exempt')], ['x', v(10)]]);
    expect(activityStats({ max: 10 }, m, ['1', '2', '3', '4'])).toEqual({ entered: 3, total: 4, missing: 1, absent: 0, avg: 4, pct: 40 });
  });
  it('النقاط: سُئل = أجاب + لم يُجب، والسالب يُطرح', () => {
    expect(pointsSummary([{ value: 1, reason: 'answer' }, { value: 0, reason: 'missed' }, { value: -1, reason: 'behavior' }, { value: 2, reason: 'board' }]))
      .toEqual({ total: 2, answers: 1, asked: 2, count: 4 });
  });
});

describe('النقل إلى سجل الدرجات', () => {
  const marks: Record<string, M> = { 'a|1': v(8), 'b|1': v(20), 'a|2': v(5) };
  const input = (o: Partial<CarryInput> = {}): CarryInput => ({
    students: ['1', '2', '3'], activities: [{ id: 'a', max: 10 }, { id: 'b', max: 20 }], mark: (a, s) => marks[`${a}|${s}`],
    points: null, maxActivities: 30, maxPoints: 0, pointsMode: 'each', perPoint: 1, round: 'int', blankAsZero: false, policy: 'blank', current: () => null, ...o,
  });
  const vals = (o?: Partial<CarryInput>) => carryValues(input(o)).map((r) => [r.value, r.status]);
  it('تحويل النسبة، ومن لا بيانات له لا يأخذ صفراً', () => {
    expect(vals()).toEqual([[28, 'new'], [15, 'new'], [null, 'none']]);
    expect(carryValues(input())[1].blank).toBe(1);
    expect(vals({ blankAsZero: true })).toEqual([[28, 'new'], [5, 'new'], [0, 'new']]);
  });
  it('الدرجة الموجودة لا تتغيّر إلا باختيار، والغائب/المعفى/الغش محفوظ دائماً', () => {
    const current = (s: string) => (s === '1' ? { value: 29 } : s === '2' ? { value: 0, mark: 'absent' as const } : null);
    expect(vals({ current })).toEqual([[28, 'keep'], [15, 'protected'], [null, 'none']]);
    expect(vals({ current, policy: 'higher' })[0][1]).toBe('keep');
    expect(vals({ current, policy: 'replace' })).toEqual([[28, 'change'], [15, 'protected'], [null, 'none']]);
    expect(vals({ current: () => ({ value: 10 }), policy: 'higher' })[0]).toEqual([28, 'change']);
    expect(vals({ current: () => ({ value: 28 }), policy: 'replace' })[0]).toEqual([28, 'same']);
    // من لا قيمة له لا تُمسح درجته الموجودة حتى مع الاستبدال
    expect(carryValues(input({ current: () => ({ value: 9 }), policy: 'replace' }))[2]).toMatchObject({ status: 'none', write: false });
  });
  it('المشاركة: حدّ أعلى، والسالب صفر، ومن له نقاط بلا نشاطات ناقص', () => {
    const points = new Map([['1', 50], ['2', -3], ['3', 4]]);
    expect(vals({ points, maxActivities: 20, maxPoints: 10 })).toEqual([[29, 'new'], [10, 'new'], [null, 'incomplete']]);
    expect(vals({ points, activities: [], maxActivities: 0, maxPoints: 10 })).toEqual([[10, 'new'], [0, 'new'], [4, 'new']]);
    expect(vals({ points, activities: [], maxActivities: 0, maxPoints: 10, pointsMode: 'top' })).toEqual([[10, 'new'], [0, 'new'], [1, 'new']]);
    expect(vals({ points: new Map([['1', 0]]), activities: [], maxActivities: 0, maxPoints: 10, pointsMode: 'top' })[0]).toEqual([0, 'new']);
  });
  it('المعفى من كل النشاطات لا يأخذ درجة', () => {
    expect(vals({ mark: () => v(null, 'exempt'), points: new Map([['1', 3]]), maxPoints: 5, maxActivities: 25, blankAsZero: true })[0]).toEqual([null, 'none']);
  });
  it('التقريب', () => {
    const one = (round: CarryInput['round']) => carryValues(input({ activities: [{ id: 'a', max: 10 }], maxActivities: 9, round, mark: () => v(7.5) }))[0].value;
    expect([one('int'), one('half'), one('1dp')]).toEqual([7, 7, 6.8]);
  });
});
