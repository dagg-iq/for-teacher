import { describe, expect, it } from 'vitest';
import {
  buildSheet, buildYearSet, secondRoundBook, cloneBookSet, cloneColumns, columnStats, COMPONENT_PRESETS, gradeId, monthBook, TEMPLATES, verdictFor,
  type BookSpec, type SheetRow,
} from './grading';
import type { Grade, Student } from './types';

const now = new Date().toISOString();
const st = (id: string, name: string): Student => ({ id, name, section_id: 's', sort: 0, created_at: now, updated_at: now });
const g = (book: string, s: string, c: string, v: number | null, mark?: Grade['mark']): Grade => ({
  id: gradeId(book, s, c), gradebook_id: book, student_id: s, column_id: c, value: v, mark, created_at: now, updated_at: now,
});

/** يحسب سجلات السنة كلها بالترتيب، ويمرّر قيم السجلات المصدر للأعمدة المرتبطة */
function computeSet(specs: BookSpec[], students: Student[], grades: Grade[]) {
  const sheets = new Map<string, SheetRow[]>();
  const byId = new Map(specs.map((s) => [s.id, s]));
  const sheet = (id: string): SheetRow[] => {
    if (sheets.has(id)) return sheets.get(id)!;
    const b = byId.get(id)!;
    const rows = buildSheet(b, students, grades, (col) => {
      const src = col.source!;
      const srcRows = sheet(src.book_id);
      return new Map(srcRows.map((r) => [r.student.id, r.exempt[src.column_id] ? 'exempt' as const : r.values[src.column_id]]));
    });
    sheets.set(id, rows);
    return rows;
  };
  for (const s of specs) sheet(s.id);
  return sheets;
}

describe('verdicts', () => {
  it('pass / fail only (no grade labels)', () => {
    const rule = { pass: 50 };
    expect(verdictFor(95, 100, rule)?.label).toBe('ناجح');
    expect(verdictFor(50, 100, rule)?.pass).toBe(true);
    expect(verdictFor(49.9, 100, rule)?.label).toBe('راسب');
    expect(verdictFor(5, 10, rule)?.pass).toBe(true);
    expect(verdictFor(null, 100, rule)).toBeNull();
  });
});

describe('monthly exam with components', () => {
  it('english: written 60 + essay 10 + oral 30 = total 100', () => {
    const b = monthBook(COMPONENT_PRESETS[0].items);
    const [w, e, o, total] = b.columns;
    expect(total.max).toBe(100);
    const rows = buildSheet({ id: 'b', ...b }, [st('a', 'أ')], [g('b', 'a', w.id, 45), g('b', 'a', e.id, 7), g('b', 'a', o.id, 25.5)]);
    expect(rows[0].values[total.id]).toBe(77.5);
    expect(rows[0].verdict?.pass).toBe(true);
    expect(b.result.column_id).toBe(total.id);
  });
});

describe('year set (linked books)', () => {
  const specs = buildYearSet({ components: COMPONENT_PRESETS[0].items });
  const by = (title: string) => specs.find((s) => s.title === title)!;
  const comps = (title: string) => by(title).columns.filter((c) => c.kind === 'input');
  const students = [st('x', 'أحمد'), st('y', 'علي')];
  // كل امتحان: التحريري + الإنشاء + الشفهي
  const exam = (title: string, s: string, vals: [number, number, number]) => comps(title).map((c, i) => g(by(title).id, s, c.id, vals[i]));

  it('creates the iraqi year: 4 months, two terms, mid-year, annual', () => {
    expect(specs.map((s) => s.title)).toEqual([
      'الشهر الأول — الفصل الأول', 'الشهر الثاني — الفصل الأول', 'سعي الفصل الأول', 'نصف السنة',
      'الشهر الأول — الفصل الثاني', 'الشهر الثاني — الفصل الثاني', 'سعي الفصل الثاني', 'السعي السنوي',
    ]);
    expect(specs.map((s) => s.ord)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('term = (month1 + month2) / 2 and annual = (t1 + mid + t2) / 3, through the links', () => {
    const mid = by('نصف السنة');
    const grades = [
      ...exam('الشهر الأول — الفصل الأول', 'x', [50, 8, 22]), // 80
      ...exam('الشهر الثاني — الفصل الأول', 'x', [40, 7, 24]), // 71 → term 75.5 → 76
      g(mid.id, 'x', mid.columns[0].id, 60),
      ...exam('الشهر الأول — الفصل الثاني', 'x', [55, 9, 26]), // 90
      ...exam('الشهر الثاني — الفصل الثاني', 'x', [50, 9, 22]), // 81 → 85.5 → 86
    ];
    const sheets = computeSet(specs, students, grades);
    const t1 = by('سعي الفصل الأول');
    const annual = by('السعي السنوي');
    expect(sheets.get(t1.id)![0].values[t1.result.column_id!]).toBe(76);
    expect(sheets.get(annual.id)![0].values[annual.result.column_id!]).toBe(74); // (76+60+86)/3 = 74
    expect(sheets.get(annual.id)![1].values[annual.result.column_id!]).toBeNull();
  });

  it('flags critical totals (47–49) and lets the teacher raise them to 50', () => {
    const t1 = by('سعي الفصل الأول');
    const total = t1.columns.find((c) => c.id === t1.result.column_id)!;
    expect(total.boost).toEqual({ from: 47, to: 50 });
    const grades = [
      ...exam('الشهر الأول — الفصل الأول', 'x', [30, 5, 13]), // 48
      ...exam('الشهر الثاني — الفصل الأول', 'x', [30, 5, 12]), // 47 → 47.5 → 48
      ...exam('الشهر الأول — الفصل الأول', 'y', [20, 5, 10]), // 35
      ...exam('الشهر الثاني — الفصل الأول', 'y', [20, 5, 10]), // 35
    ];
    let row = computeSet(specs, students, grades).get(t1.id)![0];
    expect(row.values[total.id]).toBe(48);
    expect(row.critical[total.id]).toBe(true);
    expect(row.verdict?.pass).toBe(false);
    expect(computeSet(specs, students, grades).get(t1.id)![1].critical[total.id]).toBeUndefined();
    // بعد موافقة المدرس: تعديل يدوي على العمود المحسوب
    row = computeSet(specs, students, [...grades, g(t1.id, 'x', total.id, 50)]).get(t1.id)![0];
    expect(row.values[total.id]).toBe(50);
    expect(row.raw[total.id]).toBe(48);
    expect(row.overridden[total.id]).toBe(true);
    expect(row.critical[total.id]).toBeUndefined();
    expect(row.verdict?.pass).toBe(true);
  });

  it('a raise is dropped when the months are corrected out of the critical range', () => {
    const t1 = by('سعي الفصل الأول');
    const total = t1.columns.find((c) => c.id === t1.result.column_id)!;
    const raised = g(t1.id, 'x', total.id, 50);
    // صُحّح الشهر الأول من ٤٨ إلى ٨٠: السعي الصحيح ٦٤ لا ٥٠
    const fixed = [
      ...exam('الشهر الأول — الفصل الأول', 'x', [60, 8, 12]), // 80
      ...exam('الشهر الثاني — الفصل الأول', 'x', [30, 5, 12]), // 47 → (80+47)/2 = 63.5 → 64
      raised,
    ];
    const row = computeSet(specs, students, fixed).get(t1.id)![0];
    expect(row.values[total.id]).toBe(64);
    expect(row.overridden[total.id]).toBeUndefined();
    expect(row.verdict?.pass).toBe(true);
    // وإن هبط تحت النطاق (٣٥) يظهر راسباً بدرجته الحقيقية لا ٥٠
    const low = [...exam('الشهر الأول — الفصل الأول', 'x', [20, 5, 10]), ...exam('الشهر الثاني — الفصل الأول', 'x', [20, 5, 10]), raised];
    const r2 = computeSet(specs, students, low).get(t1.id)![0];
    expect(r2.values[total.id]).toBe(35);
    expect(r2.verdict?.pass).toBe(false);
  });

  it('absent counts as zero; links survive cloning the set for another section', () => {
    const clone = cloneBookSet(specs);
    const ids = new Set(clone.map((s) => s.id));
    for (const b of clone) {
      expect(specs.some((s) => s.id === b.id)).toBe(false);
      for (const c of b.columns) if (c.kind === 'link') {
        expect(ids.has(c.source!.book_id)).toBe(true);
        const src = clone.find((s) => s.id === c.source!.book_id)!;
        expect(src.columns.some((x) => x.id === c.source!.column_id)).toBe(true);
      }
    }
    const mid = specs.find((s) => s.role === 'mid')!;
    const rows = buildSheet(mid, students, [g(mid.id, 'y', mid.columns[0].id, null, 'absent')]);
    expect(rows[1].values[mid.columns[0].id]).toBe(0);
  });

  it('optional final exam: (annual + final) / 2', () => {
    const set = buildYearSet({ components: [{ name: 'الدرجة', max: 100 }], withFinal: true });
    expect(set[set.length - 1].title).toBe('النتيجة النهائية');
    expect(set[set.length - 1].columns.map((c) => c.kind)).toEqual(['link', 'input', 'formula']);
  });
});

describe('templates', () => {
  it('every template builds valid columns', () => {
    for (const t of TEMPLATES) {
      const b = t.build();
      expect(b.columns.length).toBeGreaterThan(0);
      expect(b.columns.some((c) => c.id === b.result.column_id)).toBe(true);
      expect(buildSheet({ id: 'b', ...b }, [st('a', 'أ')], [])).toHaveLength(1);
    }
  });
  it('clone keeps formulas pointing to new ids', () => {
    const tpl = TEMPLATES[0].build();
    const c = cloneColumns(tpl.columns, tpl.result);
    const newIds = new Set(c.columns.map((x) => x.id));
    for (const col of c.columns) {
      expect(tpl.columns.some((o) => o.id === col.id)).toBe(false);
      for (const m of (col.formula ?? '').matchAll(/\{([^}]+)\}/g)) expect(newIds.has(m[1])).toBe(true);
    }
    expect(newIds.has(c.result.column_id!)).toBe(true);
  });
});

describe('stats', () => {
  it('computes summary', () => {
    const s = columnStats([90, 40, 60, null, 50], 100, { pass: 50 });
    expect(s.count).toBe(4);
    expect(s.total).toBe(5);
    expect(s.avg).toBe(60);
    expect(s.max).toBe(90);
    expect(s.min).toBe(40);
    expect(s.median).toBe(55);
    expect(s.passCount).toBe(3);
    expect(s.passRate).toBe(75);
  });
  it('empty', () => {
    const s = columnStats([], 100, { pass: 50 });
    expect(s.avg).toBeNull();
    expect(s.passRate).toBeNull();
  });
});

describe('exempt (معفى) leaves the calculation and its weight is redistributed', () => {
  it('written 60/70 with oral exempt gives 85.71 of 100, not 60', () => {
    const b = monthBook([{ name: 'التحريري', max: 70 }, { name: 'الشفهي', max: 30 }]);
    const [w, o] = b.columns;
    const rows = buildSheet({ id: 'b', ...b }, [st('a', 'أ')], [g('b', 'a', w.id, 60), g('b', 'a', o.id, null, 'exempt')]);
    expect(rows[0].values[b.total.id]).toBeCloseTo(85.714, 2);
    expect(rows[0].verdict?.pass).toBe(true);
    expect(rows[0].exempt[o.id]).toBe(true);
  });

  it('absent still counts as zero', () => {
    const b = monthBook([{ name: 'التحريري', max: 70 }, { name: 'الشفهي', max: 30 }]);
    const [w, o] = b.columns;
    const rows = buildSheet({ id: 'b', ...b }, [st('a', 'أ')], [g('b', 'a', w.id, 60), g('b', 'a', o.id, null, 'absent')]);
    expect(rows[0].values[b.total.id]).toBe(60);
  });

  it('an exempt month: the term effort is the other month, the whole year still computes', () => {
    const specs = buildYearSet({ components: [{ name: 'الدرجة', max: 100 }] });
    const by = (t: string) => specs.find((s) => s.title === t)!;
    const one = (t: string, v: number | null, mark?: Grade['mark']) => g(by(t).id, 'x', by(t).columns[0].id, v, mark);
    const grades = [
      one('الشهر الأول — الفصل الأول', null, 'exempt'),
      one('الشهر الثاني — الفصل الأول', 70),
      one('نصف السنة', 60),
      one('الشهر الأول — الفصل الثاني', 80),
      one('الشهر الثاني — الفصل الثاني', 90),
    ];
    const sheets = computeSet(specs, [st('x', 'أحمد')], grades);
    const val = (t: string) => { const b = by(t); return sheets.get(b.id)![0].values[b.result.column_id!]; };
    expect(val('سعي الفصل الأول')).toBe(70);
    expect(val('سعي الفصل الثاني')).toBe(85);
    expect(val('السعي السنوي')).toBe(72); // (70 + 60 + 85) / 3 = 71.67
  });

  it('a whole exempt term propagates; the annual uses the rest', () => {
    const specs = buildYearSet({ components: [{ name: 'الدرجة', max: 100 }] });
    const by = (t: string) => specs.find((s) => s.title === t)!;
    const one = (t: string, v: number | null, mark?: Grade['mark']) => g(by(t).id, 'x', by(t).columns[0].id, v, mark);
    const grades = [
      one('الشهر الأول — الفصل الأول', null, 'exempt'),
      one('الشهر الثاني — الفصل الأول', null, 'exempt'),
      one('نصف السنة', 60),
      one('الشهر الأول — الفصل الثاني', 80),
      one('الشهر الثاني — الفصل الثاني', 90),
    ];
    const sheets = computeSet(specs, [st('x', 'أحمد')], grades);
    const t1 = by('سعي الفصل الأول');
    expect(sheets.get(t1.id)![0].exempt[t1.result.column_id!]).toBe(true);
    const an = by('السعي السنوي');
    expect(sheets.get(an.id)![0].values[an.result.column_id!]).toBe(73); // (60 + 85) / 2 = 72.5
  });

  it('a missing (not exempt) month still leaves the term empty', () => {
    const specs = buildYearSet({ components: [{ name: 'الدرجة', max: 100 }] });
    const by = (t: string) => specs.find((s) => s.title === t)!;
    const sheets = computeSet(specs, [st('x', 'أحمد')], [g(by('الشهر الثاني — الفصل الأول').id, 'x', by('الشهر الثاني — الفصل الأول').columns[0].id, 70)]);
    const t1 = by('سعي الفصل الأول');
    expect(sheets.get(t1.id)![0].values[t1.result.column_id!]).toBeNull();
  });
});

describe('second round (الدور الثاني)', () => {
  it('keeps the result of those who passed and recomputes the failing from annual + second exam', () => {
    const specs = buildYearSet({ components: [{ name: 'الدرجة', max: 100 }], withFinal: true });
    const annual = specs.find((b) => b.role === 'annual')!;
    const final = specs.find((b) => b.role === 'final')!;
    const sr = secondRoundBook(
      { id: annual.id, column: annual.columns.find((c) => c.id === annual.result.column_id)! },
      { id: final.id, column: final.columns.find((c) => c.id === final.result.column_id)! },
    );
    const book: BookSpec = { id: 'sr', title: 'الدور الثاني', role: 'final', ord: 99, ...sr };
    const all = [...specs, book];
    const one = (b: BookSpec, s: string, v: number) => g(b.id, s, b.columns.find((c) => c.kind === 'input')!.id, v);
    const months = specs.filter((b) => b.role === 'month' || b.role === 'mid');
    const grades = [
      ...months.map((b) => one(b, 'p', 80)), one(final, 'p', 70), // ناجح: (80 + 70) / 2 = 75
      ...months.map((b) => one(b, 'f', 40)), one(final, 'f', 30), // راسب: (40 + 30) / 2 = 35
      ...months.map((b) => one(b, 'w', 40)), one(final, 'w', 20), // راسب بلا دور ثانٍ بعد
      one(book, 'f', 70), // الدور الثاني: (40 + 70) / 2 = 55
    ];
    const sheets = computeSet(all, [st('p', 'أ'), st('f', 'ب'), st('w', 'ج')], grades);
    const rows = sheets.get('sr')!;
    const res = (id: string) => rows.find((r) => r.student.id === id)!;
    expect(res('p').values[sr.result.column_id!]).toBe(75);
    expect(res('f').values[sr.result.column_id!]).toBe(55);
    expect(res('f').verdict?.pass).toBe(true);
    expect(res('w').values[sr.result.column_id!]).toBeNull();
  });
});
