/** حالات من فحص ديسمبر ٢٠٢٦: كل واحدة كانت خطأً حقيقياً */
import { describe, expect, it } from 'vitest';
import { roundHalfUp } from './formula';
import { displayToFormula, evaluate, evaluateRow } from './formula';
import { buildSheet, monthBook, retuneSecondRound, secondRoundBook, statValues, verdictFor } from './grading';
import { inMinutes } from './schedule';
import { detectLayout, matchSheet } from './sheet-import';
import { compareArabic, csvCell, iraqiPhone, parseNameList } from './text';
import type { Grade, GradeColumn, Student } from './types';
import { parseCommand, parseSpokenNumber } from './voice';

const t = '2026-01-01T00:00:00Z';
const st = (id: string, name: string): Student => ({ id, name, sort: 0, section_id: 's', created_at: t, updated_at: t });
const g = (student_id: string, column_id: string, value: number | null, mark: Grade['mark'] = null): Grade => ({ id: `${student_id}${column_id}`, gradebook_id: 'b', student_id, column_id, value, mark, created_at: t, updated_at: t });

describe('الدرجة غير المكتملة', () => {
  const m = monthBook([{ name: 'التحريري', max: 60 }, { name: 'الشفهي', max: 40 }]);
  const book = { id: 'b', columns: m.columns, result: m.result };
  const [w, o] = m.columns;
  const row = (grades: Grade[]) => buildSheet(book, [st('a', 'أ')], grades)[0];
  it('الشفهي وحده لا يجعل الطالب راسباً', () => {
    const r = row([g('a', o.id, 38)]);
    expect(r.values[m.total.id]).toBe(38);
    expect(r.verdict).toBeNull();
    expect(r.pending).toBe(true);
    expect(statValues([r], m.total.id, m.total.id)).toEqual([null]);
  });
  it('راسب إن اكتملت، أو إن كان الناقص لا يكفي', () => {
    expect(row([g('a', o.id, 20), g('a', w.id, 10)]).verdict?.pass).toBe(false);
    expect(row([g('a', w.id, 5)]).verdict?.pass).toBe(false);
    expect(row([g('a', o.id, 20), g('a', w.id, null, 'absent')]).verdict?.pass).toBe(false);
  });
  it('ناجح منذ أن تصل الدرجة إلى النجاح', () => expect(row([g('a', w.id, 55)]).verdict?.pass).toBe(true));
  it('المعدل الجاري حكمه كما هو', () => {
    const cols: GradeColumn[] = [{ id: 'q1', name: '1', kind: 'input', max: 100 }, { id: 'q2', name: '2', kind: 'input', max: 100 }, { id: 'v', name: 'م', kind: 'formula', max: 100, formula: 'معدل({q1}، {q2})', round: 'int' }];
    expect(buildSheet({ id: 'b', columns: cols, result: { column_id: 'v', pass: 50, bands: [] } }, [st('a', 'أ')], [g('a', 'q1', 30)])[0].verdict?.pass).toBe(false);
  });
});

describe('الدرجات', () => {
  it('٤٩٫٩٦ تُعرض ٥٠ فحكمها ناجح', () => {
    expect(verdictFor(49.96, 100, { pass: 50 })?.pass).toBe(true);
    expect(verdictFor(49.9, 100, { pass: 50 })?.pass).toBe(false);
  });
  it('الرفع يسقط إن تغيّرت الدرجة ولو أُلغي التنبيه', () => {
    const cols: GradeColumn[] = [{ id: 'x', name: 'x', kind: 'input', max: 100 }, { id: 'f', name: 'f', kind: 'formula', max: 100, formula: '{x}', round: 'int', boost: null }];
    const b = { id: 'b', columns: cols, result: { column_id: 'f', pass: 50, bands: [] } };
    expect(buildSheet(b, [st('a', 'أ')], [g('a', 'x', 25), g('a', 'f', 50)])[0].values.f).toBe(25);
    expect(buildSheet(b, [st('a', 'أ')], [g('a', 'x', 48), g('a', 'f', 50)])[0].values.f).toBe(50);
  });
  it('الدور الثاني يتبع حد النجاح الجديد', () => {
    const ann: GradeColumn = { id: 'an', name: 'السعي', kind: 'formula', max: 100, formula: '1' };
    const s2 = secondRoundBook({ id: 'A', column: ann }, null, { pass: 50 });
    const cols = retuneSecondRound(s2.columns, 60);
    const [la, ex, res] = cols;
    expect(evaluateRow(cols, { [la.id]: 55, [ex.id]: 100 })[res.id]).toBe(78);
    expect(evaluateRow(s2.columns, { [la.id]: 55, [ex.id]: 100 })[res.id]).toBe(55);
  });
  it('معفى مع القسمة على رقم', () => {
    const v = evaluate('{a}/2+{b}/2', (id) => (id === 'a' ? 80 : null), { exempt: new Set(['b']), max: () => 100 });
    expect(roundHalfUp(v ?? 0, 2)).toBe(80);
  });
  it('اسم عمود مكرر لا يبدّل المعادلة بصمت', () => {
    const cols: GradeColumn[] = [{ id: 'x1', name: 'واجب', kind: 'input', max: 10 }, { id: 'x2', name: 'واجب', kind: 'input', max: 10 }];
    expect(() => displayToFormula('[واجب]*2', cols)).toThrow(/أكثر من عمود/);
  });
});

describe('الاستيراد والنصوص', () => {
  it('رقم ثم اسم من Excel', () => {
    expect(parseNameList('ت\tاسم الطالب\n1\tأحمد علي\n٢\tحسن كاظم\t0770')).toEqual(['أحمد علي', 'حسن كاظم']);
    expect(parseNameList('أحمد علي\t85\nزيد')).toEqual(['أحمد علي', 'زيد']);
  });
  it('عنوان السجل فوق صف العناوين', () => {
    const l = detectLayout([['إعدادية الرافدين للبنين', null], ['اسم الطالب', 'الدرجة'], ['أحمد علي', 50], ['حسن كاظم', 51], ['زيد ماجد', 52]]);
    expect(l).toEqual({ headerRow: 1, nameCol: 0, numeric: [{ col: 1, title: 'الدرجة' }] });
  });
  it('غ و م و غش في الملف', () => {
    const rows = [['اسم الطالب', 'الدرجة'], ['أحمد علي', 'غ'], ['حسن كاظم', 'م'], ['زيد ماجد', 40]];
    const l = detectLayout(rows)!;
    expect(matchSheet(rows, l, [st('1', 'أحمد علي'), st('2', 'حسن كاظم'), st('3', 'زيد ماجد')]).map((r) => [r.values[1], r.marks[1]])).toEqual([[null, 'absent'], [null, 'exempt'], [40, undefined]]);
  });
  it('الترتيب والهاتف والوقت وCSV', () => {
    expect(compareArabic('گوران', 'لؤي')).toBeLessThan(0);
    expect(compareArabic('کریم', 'كريم علي')).toBeLessThan(0);
    expect(iraqiPhone('9640770 123 4567')).toBe('9647701234567');
    expect(inMinutes(660)).toContain('ساعة');
    expect(inMinutes(300)).toContain('ساعات');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell(-5)).toBe('-5');
  });
});

describe('الصوت', () => {
  it('العشرات ثم الآحاد', () => {
    expect(parseSpokenNumber('ستين وخمسة')).toBe(65);
    expect(parseSpokenNumber('خمسة وستين')).toBe(65);
    expect(parseSpokenNumber('سبعين وثلاثة')).toBe(73);
    expect(parseSpokenNumber('تسعين ونص')).toBe(90.5);
    expect(parseSpokenNumber('ستين')).toBe(60);
  });
  it('غش وما حاضر', () => {
    const list = [st('1', 'أحمد علي'), st('2', 'حسن كاظم')];
    expect(parseCommand('أحمد غش', list)).toMatchObject({ type: 'mark', mark: 'cheat' });
    expect(parseCommand('غش', list)).toEqual({ type: 'cheat' });
    expect(parseCommand('ما حاضر', list)).toEqual({ type: 'absent' });
    expect(parseCommand('أحمد مو موجود', list)).toMatchObject({ type: 'mark', mark: 'absent' });
  });
});
