import {
  arDigits, bookDeps, countGrades, roundHalfUp, sameSubject, defaultBoost, displayToFormula, evaluateRow, formatScore, formulaToDisplay, FUNCTION_HELP,
  quickFormula, uuid, validateFormula, type GradeColumn, type Gradebook } from '@nahj/shared';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Icon } from '@/components/icon';
import { Group, Pill, Stepper, ToggleRow } from '@/components/kit';
import { PressScale } from '@/components/motion';
import { Sheet } from '@/components/sheet';
import { Button, Card, Chip, Empty, Field, Header, IconButton, Row, Screen, Segmented, SectionTitle, T } from '@/components/ui';
import { get, removeColumn, update, useQuery, where } from '@/data/db';
import { applyGradeRules } from '@/data/grades';
import { booksOfSection, linkLabel, sheetOf, subjectOf } from '@/data/queries';
import { Alert } from '@/lib/dialog';
import { useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';

/** الأعمدة والمعادلات وقاعدة النجاح */
export default function Columns() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const book = useQuery(() => get('gradebooks', id), [id]);
  const [editing, setEditing] = useState<GradeColumn | 'new-input' | 'new-formula' | 'new-link' | null>(null);
  if (!book) return <Screen><Header /><Empty title="السجل غير موجود" /></Screen>;

  const save = (columns: GradeColumn[], result = book.result) => update('gradebooks', book.id, { columns, result });
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= book.columns.length) return;
    const next = book.columns.slice();
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
  };
  const del = (col: GradeColumn) => {
    const users = book.columns.filter((x) => x.formula?.includes(`{${col.id}}`));
    // سجلات أخرى تأخذ قيمة هذا العمود (مثل سعي الفصل من مجموع الشهر)
    const linkedFrom = where('gradebooks', (b) => b.id !== book.id && b.columns.some((x) => x.kind === 'link' && x.source?.book_id === book.id && x.source.column_id === col.id));
    const count = where('grades', (g) => g.gradebook_id === book.id && g.column_id === col.id).length;
    const lines = [
      count ? `ستُحذف ${countGrades(count)} مسجلة في هذا العمود.` : 'لا توجد درجات مسجلة في هذا العمود.',
      users.length ? `⚠️ أعمدة تعتمد عليه ستصبح فارغة حتى تعدّل معادلاتها: ${users.map((u) => u.name).join('، ')}.` : '',
      linkedFrom.length ? `⚠️ سجلات تأخذ قيمته ستصبح فارغة: ${linkedFrom.map((b) => b.title).join('، ')}.` : '',
      book.result.column_id === col.id ? '⚠️ هذا عمود النتيجة: لن يظهر ناجح/راسب ولا الترتيب حتى تختار عمود نتيجة آخر.' : '',
    ].filter(Boolean);
    Alert.alert(`حذف «${col.name}»؟`, lines.join('\n\n'), [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: () => {
        removeColumn(book.id, col.id, book.columns.filter((x) => x.id !== col.id), book.result.column_id === col.id ? { ...book.result, column_id: null } : book.result);
        toast(`حُذف «${col.name}»`, { icon: 'trash' });
      } },
    ]);
  };

  return (
    <Screen>
      <Header title="الأعمدة والمعادلات" subtitle={book.title} />
      <Card style={{ paddingVertical: 4 }}>
        {book.columns.map((col, i) => (
          <View key={col.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
            <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: col.kind === 'input' ? c.soft : c.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={col.kind === 'formula' ? 'formula' : col.kind === 'link' ? 'link' : 'edit'} size={17} color={col.kind === 'input' ? c.accent : c.accentInk} />
            </View>
            <PressScale style={{ flex: 1 }} onPress={() => setEditing(col)} scaleTo={0.98}>
              <Row gap={6}>
                <T weight="bold" size={15} lines={1} style={{ flexShrink: 1 }}>{arDigits(col.name)}</T>
                {book.result.column_id === col.id ? <Pill small label="النتيجة" tone="info" /> : null}
                {col.boost ? <Pill small label={`حرجة ${arDigits(col.boost.from)}–${arDigits(col.boost.to)}`} tone="warn" /> : null}
                {col.hidden ? <Pill small label="مخفي" /> : null}
              </Row>
              <T dim size={12} lines={1}>
                {col.kind === 'formula' ? safeDisplay(col.formula ?? '', book.columns) : col.kind === 'link' ? `من سجل: ${linkLabel(col)}` : `إدخال · من ${arDigits(col.max)}`}
              </T>
            </PressScale>
            <View style={{ gap: 2 }}>
              <IconButton name="up" label="لأعلى" size={30} onPress={() => move(i, -1)} />
              <IconButton name="down" label="لأسفل" size={30} onPress={() => move(i, 1)} />
            </View>
            <IconButton name="trash" label={`حذف ${col.name}`} size={34} onPress={() => del(col)} />
          </View>
        ))}
      </Card>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Button title="حقل إدخال" icon="plus" variant="secondary" small style={{ flexGrow: 1 }} onPress={() => setEditing('new-input')} />
        <Button title="معادلة" icon="formula" small style={{ flexGrow: 1 }} onPress={() => setEditing('new-formula')} />
        <Button title="من سجل آخر" icon="link" variant="secondary" small style={{ flexGrow: 1 }} onPress={() => setEditing('new-link')} />
      </Row>
      <T dim size={12}>«حقل إدخال» تكتب فيه الدرجات (تحريري، شفهي…)، و«معادلة» تُحسب من الحقول، و«من سجل آخر» تأخذ درجة محسوبة من سجل ثانٍ للشعبة نفسها (مثل مجموع الشهر الأول).</T>

      <ResultRuleEditor book={book} onChange={(result) => {
        if (result.pass === book.result.pass) { save(book.columns, result); return; }
        // حد النجاح تغيّر: نطاق الدرجات الحرجة (ومعادلة الدور الثاني) يتبعه بنفس العدد
        const b = book.columns.find((x) => x.boost);
        applyGradeRules([book], { pass: result.pass, below: b?.boost ? ((b.boost.to - b.boost.from) / b.max) * 100 : 0 });
      }} />

      {editing ? (
        <ColumnEditor book={book} col={typeof editing === 'string' ? null : editing} kind={editing === 'new-input' ? 'input' : editing === 'new-formula' ? 'formula' : editing === 'new-link' ? 'link' : (editing as GradeColumn).kind}
          onClose={() => setEditing(null)}
          onSave={(col) => {
            const exists = book.columns.some((x) => x.id === col.id);
            const commit = () => {
              save(exists ? book.columns.map((x) => (x.id === col.id ? col : x)) : [...book.columns, col]);
              setEditing(null);
              toast('حُفظ العمود', { icon: 'check' });
            };
            // تخفيض العظمى تحت درجات مسجلة: تنبيه قبل الحفظ (تلك الدرجات تصبح أكبر من العظمى)
            const over = exists && col.kind === 'input'
              ? where('grades', (g) => g.gradebook_id === book.id && g.column_id === col.id && g.value != null && g.value > col.max + 1e-9)
              : [];
            if (!over.length) return commit();
            const top = Math.max(...over.map((g) => g.value ?? 0));
            Alert.alert('درجات أكبر من العظمى الجديدة',
              `${countGrades(over.length)} في «${col.name}» أكبر من ${arDigits(col.max)} (أعلاها ${formatScore(top)}). ستبقى كما هي لكن النسب والنتيجة ستتأثر. راجعها بعد الحفظ.`, [
                { text: 'إلغاء', style: 'cancel' },
                { text: 'حفظ على أي حال', style: 'destructive', onPress: commit },
              ]);
          }} />
      ) : null}
    </Screen>
  );
}

function safeDisplay(f: string, cols: GradeColumn[]) {
  try { return `= ${formulaToDisplay(f, cols)}`; } catch { return 'معادلة غير صحيحة'; }
}

type Op = 'avg' | 'sum' | 'max' | 'min' | 'weighted' | 'scale' | 'free';
const OPS: { key: Op; label: string; hint: string }[] = [
  { key: 'avg', label: 'معدل', hint: 'معدل الأعمدة المختارة' },
  { key: 'sum', label: 'مجموع', hint: 'مجموع الأعمدة المختارة' },
  { key: 'weighted', label: 'مرجّح', hint: 'لكل عمود وزن (نسبة) مختلف' },
  { key: 'max', label: 'الأعلى', hint: 'أعلى درجة بين الأعمدة' },
  { key: 'min', label: 'الأدنى', hint: 'أدنى درجة بين الأعمدة' },
  { key: 'scale', label: 'تحويل', hint: 'تحويل الدرجة إلى عظمى أخرى (مثل من 10 إلى 100)' },
  { key: 'free', label: 'معادلة حرة', hint: 'اكتب المعادلة بنفسك' },
];

/** محرر عمود: الاسم، العظمى، ومنشئ المعادلة مع معاينة فورية */
function ColumnEditor({ book, col, kind, onClose, onSave }: {
  book: Gradebook; col: GradeColumn | null; kind: GradeColumn['kind']; onClose: () => void; onSave: (c: GradeColumn) => void;
}) {
  const { c, tone } = useTheme();
  const [colId] = useState(col?.id ?? uuid());
  const [name, setName] = useState(col?.name ?? (kind === 'formula' ? 'المعدل' : ''));
  const [max, setMaxOnly] = useState(col?.max ?? 100);
  // نطاق الدرجات الحرجة يتبع العظمى بالنسبة نفسها
  const setMax = (m: number) => { setBoostFrom((f) => roundHalfUp((f * m) / Math.max(1, max), 1)); setMaxOnly(m); };
  const [round, setRound] = useState<NonNullable<GradeColumn['round']>>(col?.round ?? (kind === 'formula' ? 'int' : 'none'));
  const [hidden, setHidden] = useState(!!col?.hidden);
  const others = book.columns.filter((x) => x.id !== colId);
  const [op, setOp] = useState<Op>(col?.formula ? 'free' : 'avg');
  const [picked, setPicked] = useState<string[]>([]);
  const [weights, setWeights] = useState<Record<string, number>>({});
  const [scaleFrom, setScaleFrom] = useState(10);
  const [free, setFree] = useState(() => (col?.formula ? safeFree(col.formula, book.columns) : ''));
  const [boostOn, setBoostOn] = useState(!!col?.boost);
  const [boostFrom, setBoostFrom] = useState(col?.boost?.from ?? defaultBoost(col?.max ?? 100, book.result.pass).from);
  // العمود المرتبط: سجل آخر للشعبة نفسها وعمود منه
  const [src, setSrc] = useState<{ book_id: string; column_id: string } | null>(col?.source ?? null);
  const sourceBooks = useMemo(() => {
    const { sets, loose } = booksOfSection(book.section_id);
    const list = [...sets.flatMap((x) => x.books), ...loose].filter((b) => b.id !== book.id);
    // سجل يحسب من هذا السجل (مباشرة أو بواسطة غيره) لا يصلح مصدراً له: حلقة تُفرغ الاثنين
    const usesThis = (b: Gradebook, seen = new Set<string>()): boolean => bookDeps(b).some((d) => {
      if (d === book.id) return true;
      if (seen.has(d)) return false;
      seen.add(d);
      const next = get('gradebooks', d);
      return !!next && usesThis(next, seen);
    });
    // سجلات المادة نفسها أولاً
    const same = (b: Gradebook) => sameSubject(subjectOf(b), subjectOf(book));
    return list.filter((b) => !usesThis(b)).sort((a, b) => Number(same(b)) - Number(same(a)));
  }, [book.section_id, book.id]);
  const srcBook = sourceBooks.find((b) => b.id === src?.book_id);

  const formula = useMemo(() => {
    if (kind !== 'formula') return '';
    try {
      switch (op) {
        case 'avg': return picked.length ? quickFormula.avg(picked) : '';
        case 'sum': return picked.length ? quickFormula.sum(picked) : '';
        case 'max': return picked.length ? quickFormula.max(picked) : '';
        case 'min': return picked.length ? quickFormula.min(picked) : '';
        case 'weighted': return picked.length ? quickFormula.weighted(picked.map((p) => ({ id: p, weight: weights[p] ?? 1 }))) : '';
        case 'scale': return picked[0] ? quickFormula.scale(picked[0], scaleFrom, max) : '';
        case 'free': return col?.formula && free === safeFree(col.formula, book.columns) ? col.formula : free.trim() ? displayToFormula(free, [...others, { id: colId, name, kind: 'formula', max }]) : '';
      }
    } catch (e) {
      return `!${e instanceof Error ? e.message : ''}`;
    }
    return '';
  }, [kind, op, picked, weights, scaleFrom, max, free, others, colId, name]);

  const dup = name.trim() !== col?.name.trim() && others.some((x) => x.name.trim() === name.trim());
  const error = kind === 'formula'
    ? (!formula ? 'اختر الأعمدة أو اكتب المعادلة' : formula.startsWith('!') ? formula.slice(1) : validateFormula(formula, [...others, { id: colId, name, kind: 'formula', max }], colId))
    : kind === 'link' ? (!src ? 'اختر السجل والعمود' : null) : null;

  // معاينة على أول ثلاثة طلاب
  const preview = useMemo(() => {
    if (error || kind !== 'formula') return [];
    const trial: GradeColumn[] = [...others, { id: colId, name, kind: 'formula', max, formula, round }];
    return sheetOf({ ...book, columns: book.columns }).slice(0, 3).map((r) => {
      const inputs: Record<string, number | null> = {};
      for (const x of others) if (x.kind !== 'formula') inputs[x.id] = r.values[x.id];
      return { name: r.student.name, value: evaluateRow(trial, inputs)[colId] };
    });
  }, [error, kind, others, colId, name, max, formula, round, book]);

  const pickable = op === 'scale' ? others : others;
  const toggle = (id: string) => setPicked((p) => (op === 'scale' ? [id] : p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const insertToken = (t: string) => setFree((f) => `${f}${f && !f.endsWith(' ') && !f.endsWith('(') ? ' ' : ''}${t}`);

  return (
    <Sheet visible onClose={onClose}>
      <ScrollView style={{ maxHeight: 620 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 8 }}>
        <T display size={22}>{col ? 'تعديل العمود' : kind === 'formula' ? 'معادلة' : kind === 'link' ? 'درجة من سجل آخر' : 'حقل إدخال'}</T>
        {kind === 'link' ? (
          <View style={{ gap: 8 }}>
            <T weight="bold" size={14}>السجل</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {sourceBooks.length ? sourceBooks.map((b) => (
                <Chip key={b.id} label={sameSubject(subjectOf(b), subjectOf(book)) ? b.title : `${b.title} (${subjectOf(b)})`} active={src?.book_id === b.id} onPress={() => {
                  const dec = b.columns.find((x) => x.id === b.result.column_id) ?? b.columns[b.columns.length - 1];
                  setSrc(dec ? { book_id: b.id, column_id: dec.id } : null);
                  if (dec) { setMax(dec.max); if (!name.trim() || name === 'المعدل') setName(b.title); }
                }} />
              )) : <T dim size={13}>لا سجلات أخرى لهذه الشعبة.</T>}
            </View>
            {srcBook ? (
              <>
                <T weight="bold" size={14}>العمود</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {srcBook.columns.map((x) => <Chip key={x.id} small label={x.name} active={src?.column_id === x.id} onPress={() => { setSrc({ book_id: srcBook.id, column_id: x.id }); setMax(x.max); }} />)}
                </View>
              </>
            ) : null}
          </View>
        ) : null}
        {dup ? <T size={12} weight="bold" color={tone.bad.ink}>في السجل عمود بهذا الاسم — اختر اسماً مختلفاً كي لا تختلط المعادلات.</T> : null}
        <Field label="اسم العمود" value={name} onChangeText={setName} placeholder={kind === 'formula' ? 'مثال: معدل الفصل' : 'مثال: الشهر الأول'} />
        <Row style={{ justifyContent: 'space-between' }}>
          <T weight="bold" size={14}>الدرجة العظمى</T>
          <Stepper value={max} onChange={setMax} min={1} max={1000} step={max >= 20 ? 10 : 1} />
        </Row>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {[5, 10, 20, 25, 30, 40, 50, 60, 80, 100].map((m) => <Chip key={m} small label={arDigits(m)} active={max === m} onPress={() => setMax(m)} />)}
        </ScrollView>

        {kind === 'formula' ? (
          <>
            <T weight="bold" size={14}>طريقة الحساب</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {OPS.map((o) => <Chip key={o.key} label={o.label} active={op === o.key} onPress={() => { setOp(o.key); if (o.key === 'scale') setPicked((p) => p.slice(0, 1)); }} />)}
            </View>
            <T dim size={12}>{arDigits(OPS.find((o) => o.key === op)?.hint ?? "")}</T>

            {op !== 'free' ? (
              <>
                <T weight="bold" size={14}>{op === 'scale' ? 'العمود' : 'الأعمدة'}</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {pickable.map((x) => <Chip key={x.id} label={x.name} active={picked.includes(x.id)} onPress={() => toggle(x.id)} />)}
                </View>
                {op === 'weighted' && picked.length ? (
                  <View style={{ gap: 8 }}>
                    {picked.map((p) => (
                      <Row key={p} style={{ justifyContent: 'space-between' }}>
                        <T size={14} style={{ flex: 1 }} lines={1}>{others.find((x) => x.id === p)?.name}</T>
                        <Stepper value={weights[p] ?? 1} min={1} max={100} onChange={(v) => setWeights((w) => ({ ...w, [p]: v }))} suffix="وزن" />
                      </Row>
                    ))}
                  </View>
                ) : null}
                {op === 'scale' ? (
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T size={14}>من عظمى</T>
                    <Stepper value={scaleFrom} onChange={setScaleFrom} min={1} max={1000} />
                  </Row>
                ) : null}
              </>
            ) : (
              <>
                <Field value={free} onChangeText={setFree} multiline placeholder="مثال: ([الشهر الأول] + [نصف السنة]) / 2" style={{ minHeight: 80, textAlign: 'left', writingDirection: 'rtl' }} />
                <T dim size={12}>اضغط لإدراج عمود أو دالة:</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {others.map((x) => <Chip key={x.id} small label={x.name} onPress={() => insertToken(`[${x.name}]`)} />)}
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {['+', '-', '×', '÷', '(', ')', '،'].map((t) => <Chip key={t} small label={t} onPress={() => insertToken(t)} />)}
                  {FUNCTION_HELP.map((f) => <Chip key={f.fn} small label={`${f.ar}()`} onPress={() => insertToken(`${f.ar}(`)} />)}
                </View>
              </>
            )}

            <View style={{ backgroundColor: error ? tone.bad.bg : c.soft, borderRadius: 16, padding: 12, gap: 6 }}>
              {error ? <T size={13} weight="bold" color={tone.bad.ink}>{error}</T> : (
                <>
                  <T size={12} weight="bold" color={c.softInk}>= {safeDisplay(formula, [...others, { id: colId, name, kind: 'formula', max }]).slice(2)}</T>
                  {preview.map((p) => (
                    <Row key={p.name} style={{ justifyContent: 'space-between' }}>
                      <T size={13} color={c.softInk} fit style={{ flex: 1 }}>{p.name}</T>
                      <T size={14} weight="bold" color={c.softInk}>{formatScore(p.value)}</T>
                    </Row>
                  ))}
                </>
              )}
            </View>
            <T weight="bold" size={14}>التقريب</T>
            <Segmented options={[{ key: 'int', label: 'عدد صحيح' }, { key: '1dp', label: 'منزلة واحدة' }, { key: 'none', label: 'بلا تقريب' }]} value={round} onChange={setRound} />
            <ToggleRow title="تنبيه الدرجات الحرجة" subtitle={`الدرجة القريبة من النجاح تُعرض عليك لتقرر رفعها إلى ${arDigits(defaultBoost(max, book.result.pass).to)}`} value={boostOn} onChange={setBoostOn} />
            {boostOn ? (
              <Row style={{ justifyContent: 'space-between' }}>
                <T size={14}>من الدرجة</T>
                <Stepper value={boostFrom} onChange={setBoostFrom} min={0} max={Math.max(0, defaultBoost(max, book.result.pass).to - 0.5)} step={1} suffix={`إلى ${arDigits(defaultBoost(max, book.result.pass).to)}`} />
              </Row>
            ) : null}
          </>
        ) : null}
        <ToggleRow title="إخفاء من الطباعة والتصدير" value={hidden} onChange={setHidden} />
        <Button title="حفظ العمود" icon="check" disabled={!name.trim() || dup || !!error} onPress={() => onSave({
          id: colId, name: name.trim(), kind, max, round: kind === 'formula' ? round : 'none', hidden,
          ...(kind === 'formula' ? { formula, boost: boostOn ? { from: boostFrom, to: defaultBoost(max, book.result.pass).to } : null } : {}),
          ...(kind === 'link' ? { source: src } : {}),
        })} />
      </ScrollView>
    </Sheet>
  );
}

function safeFree(f: string, cols: GradeColumn[]) {
  try { return formulaToDisplay(f, cols); } catch { return ''; }
}

/** قاعدة النجاح: العمود الذي يقرر النتيجة ونسبة النجاح (النتيجة ناجح/راسب فقط) */
function ResultRuleEditor({ book, onChange }: { book: Gradebook; onChange: (r: Gradebook['result']) => void }) {
  const r = book.result;
  return (
    <>
      <SectionTitle title="النتيجة" />
      <Group>
        <View style={{ paddingVertical: 12, gap: 8 }}>
          <T weight="bold" size={14}>العمود الذي يحدد النجاح</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {book.columns.map((x) => <Chip key={x.id} small label={x.name} active={r.column_id === x.id} onPress={() => onChange({ ...r, column_id: x.id })} />)}
          </View>
        </View>
        <Row style={{ justifyContent: 'space-between', paddingVertical: 12 }}>
          <View>
            <T weight="bold" size={14}>درجة النجاح</T>
            <T dim size={12}>نسبة من الدرجة العظمى</T>
          </View>
          <Stepper value={r.pass} onChange={(v) => onChange({ ...r, pass: v })} min={1} max={100} step={5} suffix={arDigits('%')} />
        </Row>
      </Group>
    </>
  );
}
