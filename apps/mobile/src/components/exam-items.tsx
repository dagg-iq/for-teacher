/**
 * محرّرات عناصر الأسئلة (كل نوع بحقوله). الحقول الإنكليزية من اليسار إلى اليمين.
 */
import { arDigits, gapCount, optionLabel, orderWords, parseMarks, type ExamItem } from '@nahj/shared';
import { useEffect, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { Stepper } from '@/components/kit';
import { PressScale } from '@/components/motion';
import { Field, IconButton, Row, Segmented, T } from '@/components/ui';
import { fonts, useTheme } from '@/lib/theme';

export const LTR = { writingDirection: 'ltr' as const, textAlign: 'left' as const };

const hasArabic = (s: string) => /[\u0600-\u06FF]/.test(s);

/** حقل نص إنكليزي مضغوط. plain: بلا تصحيح تلقائي ولا أحرف كبيرة (الخيارات، الجمل الخاطئة عمداً، الحروف الناقصة) */
function EnInput({ value, onChange, placeholder, multiline, minHeight, plain, autoFocus, onSelection }: {
  value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean; minHeight?: number; plain?: boolean; autoFocus?: boolean;
  onSelection?: (sel: { start: number; end: number }) => void;
}) {
  const { c } = useTheme();
  return (
    <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={c.ink3} multiline={multiline}
      autoCapitalize={plain ? 'none' : 'sentences'} autoCorrect={!plain} spellCheck={!plain} autoFocus={autoFocus}
      onSelectionChange={onSelection ? (e) => onSelection(e.nativeEvent.selection) : undefined}
      style={{ ...LTR, minHeight: minHeight ?? 44, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 12,
        paddingVertical: multiline ? 10 : 0, fontFamily: fonts.regular, fontSize: 15, color: c.ink, textAlignVertical: multiline ? 'top' : 'center', flex: 1, minWidth: 0 }} />
  );
}

/** قائمة مفصولة بفواصل («goes, went»): يحتفظ بالنص كما يُكتب (الفاصلة والمسافة) ويُرسل القائمة المحلّلة */
const parseList = (t: string) => t.split(/[,،]/).map((x) => x.trim()).filter(Boolean);
export function ListInput({ value, onChange, placeholder, plain = true }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; plain?: boolean }) {
  const [raw, setRaw] = useState(() => value.join(', '));
  // تغيير من الخارج (تراجع، مزامنة): نحدّث النص فقط إن اختلفت القائمة فعلاً
  useEffect(() => {
    if (parseList(raw).join('\u0001') !== value.join('\u0001')) setRaw(value.join(', '));
  }, [value.join('\u0001')]); // eslint-disable-line react-hooks/exhaustive-deps
  return <EnInput value={raw} onChange={(t) => { setRaw(t); onChange(parseList(t)); }} placeholder={placeholder} plain={plain} />;
}

/** درجة تُكتب مباشرة (مع − و+)، تقبل أنصاف الدرجات و«١٫٥» و«1,5» */
export function MarksInput({ value, onChange, max = 200, compact }: { value: number; onChange: (v: number) => void; max?: number; compact?: boolean }) {
  const { c } = useTheme();
  const [raw, setRaw] = useState(String(value));
  useEffect(() => { if (Number(raw) !== value) setRaw(String(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (v: number) => { const x = Math.max(0, Math.min(max, Math.round(v * 2) / 2)); setRaw(String(x)); onChange(x); };
  const btn = (name: 'minus' | 'plus', d: number, label: string) => (
    <PressScale onPress={() => set((parseMarks(raw) ?? 0) + d)} accessibilityLabel={label} scaleTo={0.9}
      style={{ width: compact ? 34 : 40, height: compact ? 34 : 40, borderRadius: 20, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
      <T weight="bold" size={20} color={c.accent}>{name === 'plus' ? '+' : '−'}</T>
    </PressScale>
  );
  return (
    <Row gap={6}>
      {btn('minus', -1, 'إنقاص درجة')}
      <TextInput value={raw} keyboardType="decimal-pad" selectTextOnFocus accessibilityLabel="الدرجة"
        onChangeText={(t) => { setRaw(t); const n = parseMarks(t); if (n != null) onChange(Math.min(max, n)); }}
        onBlur={() => set(parseMarks(raw) ?? 0)}
        style={{ width: compact ? 50 : 58, height: compact ? 34 : 40, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, textAlign: 'center', fontFamily: fonts.bold, fontSize: 17, color: c.ink }} />
      {btn('plus', 1, 'زيادة درجة')}
      {compact ? null : <T dim size={12}>درجة</T>}
    </Row>
  );
}

function Lbl({ children }: { children: string }) {
  return <T dim size={12} weight="bold">{children}</T>;
}

export function ItemEditor({ item, onChange, autoFocus }: { item: ExamItem; onChange: (next: ExamItem) => void; autoFocus?: boolean }) {
  const { c } = useTheme();
  const sel = useRef({ start: -1, end: -1 });
  const set = (patch: Partial<ExamItem>) => onChange({ ...item, ...patch } as ExamItem);
  const af = autoFocus;
  switch (item.kind) {
    case 'passage':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.title ?? ''} onChange={(title) => set({ title })} placeholder="Title (optional)" />
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="Paste or type the passage here…" multiline minHeight={150} autoFocus={af} />
          <T dim size={12}>{`${arDigits(item.text.trim() ? item.text.trim().split(/\s+/).length : 0)} كلمة`}</T>
        </View>
      );
    case 'mcq':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.stem} onChange={(stem) => set({ stem })} placeholder="He ___ a doctor." autoFocus={af} />
          {item.options.map((o, i) => (
            <Row key={i} gap={8}>
              <PressScale onPress={() => set({ answer: i })} accessibilityLabel={`الإجابة الصحيحة ${optionLabel(i)}`} accessibilityState={{ selected: item.answer === i }}
                style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: item.answer === i ? c.accent : c.line, backgroundColor: item.answer === i ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                <T size={13} weight="bold" color={item.answer === i ? c.accentInk : c.ink2}>{optionLabel(i)}</T>
              </PressScale>
              <EnInput value={o} onChange={(v) => { const options = [...item.options]; options[i] = v; set({ options }); }} placeholder={`Option ${optionLabel(i)}`} plain />
              {item.options.length > 2 ? <IconButton name="close" label="حذف الخيار" size={32} onPress={() => {
                const options = item.options.filter((_, k) => k !== i);
                set({ options, answer: item.answer === i ? -1 : item.answer > i ? item.answer - 1 : item.answer });
              }} /> : null}
            </Row>
          ))}
          <Row style={{ justifyContent: 'space-between' }}>
            <T dim size={12}>اضغط الحرف لتحديد الإجابة الصحيحة</T>
            {item.options.length < 5 ? <IconButton name="plus" label="إضافة خيار" size={32} onPress={() => set({ options: [...item.options, ''] })} /> : null}
          </Row>
        </View>
      );
    case 'truefalse':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="Ali lives in Basra." autoFocus={af} />
          <Row gap={8}>
            {([true, false] as const).map((v) => {
              const on = item.answer === v;
              return (
                <PressScale key={String(v)} onPress={() => set({ answer: v })} accessibilityRole="radio" accessibilityState={{ selected: on }}
                  style={{ flex: 1, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  <T weight="bold" size={14} color={on ? c.accentInk : c.ink2}>{v ? 'True ✓' : 'False ✗'}</T>
                </PressScale>
              );
            })}
          </Row>
          {item.answer == null ? <T dim size={12}>اختر الإجابة الصحيحة لتظهر في المفتاح</T> : null}
          {item.answer === false ? <EnInput value={item.correction ?? ''} onChange={(correction) => set({ correction })} placeholder="Correction (for the answer key)" /> : null}
        </View>
      );
    case 'blank': {
      const g = Math.max(1, gapCount(item.text));
      // الفراغ يُدرج مكان المؤشر (لا في آخر الجملة دائماً)
      const insertGap = () => {
        const { start, end } = sel.current;
        const t = item.text;
        if (start < 0 || start > t.length) { set({ text: `${t.replace(/\s+$/, '')} ___ ` }); return; }
        const before = t.slice(0, start).replace(/\s*$/, start ? ' ' : '');
        const after = t.slice(Math.max(start, end)).replace(/^\s*/, ' ');
        set({ text: `${before}___${after}` });
      };
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="She ___ (go) to school every day." autoFocus={af} onSelection={(x) => { sel.current = x; }} />
          {g > 1 ? (
            <View style={{ gap: 6 }}>
              {Array.from({ length: g }, (_, k) => (
                <Row key={k} gap={8}>
                  <T dim size={12} style={{ width: 54 }}>{`الفراغ ${arDigits(k + 1)}`}</T>
                  <EnInput value={item.answers[k] ?? ''} plain placeholder="Answer"
                    onChange={(v) => { const answers = Array.from({ length: g }, (_, j) => item.answers[j] ?? ''); answers[k] = v; set({ answers }); }} />
                </Row>
              ))}
            </View>
          ) : (
            <EnInput value={item.answers.join(', ')} plain placeholder="Answer (for the key): goes" onChange={(v) => set({ answers: v.trim() ? [v] : [] })} />
          )}
          <Row gap={8} style={{ justifyContent: 'space-between' }}>
            <T dim size={12} style={{ flex: 1 }}>اكتب «___» مكان الفراغ، أو ضع المؤشر واضغط زر الفراغ</T>
            <PressScale onPress={insertGap} accessibilityLabel="إدراج فراغ"
              style={{ paddingHorizontal: 12, height: 36, borderRadius: 18, borderWidth: 1, borderColor: c.line, justifyContent: 'center' }}>
              <T size={13} weight="bold" color={c.accent}>+ ___</T>
            </PressScale>
          </Row>
        </View>
      );
    }
    case 'match':
      return (
        <View style={{ gap: 8 }}>
          <Row gap={8}><View style={{ flex: 1 }}><Lbl>A</Lbl></View><View style={{ flex: 1 }}><Lbl>B (الصحيح المقابل)</Lbl></View><View style={{ width: 32 }} /></Row>
          {item.pairs.map((p, i) => (
            <Row key={i} gap={8}>
              <EnInput value={p.a} onChange={(a) => { const pairs = [...item.pairs]; pairs[i] = { ...p, a }; set({ pairs }); }} placeholder={`${i + 1}`} />
              <EnInput value={p.b} onChange={(b) => { const pairs = [...item.pairs]; pairs[i] = { ...p, b }; set({ pairs }); }} placeholder={optionLabel(i)} />
              {item.pairs.length > 2 ? <IconButton name="close" label="حذف" size={32} onPress={() => set({ pairs: item.pairs.filter((_, k) => k !== i) })} /> : <View style={{ width: 32 }} />}
            </Row>
          ))}
          <Row style={{ justifyContent: 'space-between' }}>
            <T dim size={12}>اكتب كل زوج صحيح؛ عمود B يُخلط تلقائياً عند الطباعة</T>
            {item.pairs.length < 10 ? <IconButton name="plus" label="إضافة زوج" size={32} onPress={() => set({ pairs: [...item.pairs, { a: '', b: '' }] })} /> : null}
          </Row>
        </View>
      );
    case 'short':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="Where does Ali live?" autoFocus={af} />
          <EnInput value={item.answer ?? ''} onChange={(answer) => set({ answer })} placeholder="Model answer (optional)" />
          <Row style={{ justifyContent: 'space-between' }}><T size={13}>أسطر الإجابة</T><Stepper value={item.lines} onChange={(lines) => set({ lines })} min={0} max={6} /></Row>
        </View>
      );
    case 'rewrite':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="The boy broke the window." autoFocus={af} />
          <EnInput value={item.direction} onChange={(direction) => set({ direction })} placeholder="Direction: Passive / Reported speech / Use: who" />
          <EnInput value={item.answer ?? ''} onChange={(answer) => set({ answer })} placeholder="Model answer (optional)" />
        </View>
      );
    case 'order': {
      const w = item.sentence.trim() ? orderWords(item) : [];
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.sentence} onChange={(sentence) => set({ sentence })} placeholder="Write the CORRECT sentence: My brother plays football." autoFocus={af} />
          {w.length ? <T dim size={13} style={LTR}>{`يُطبع: ${w.join(' / ')}`}</T> : <T dim size={12}>اكتب الجملة الصحيحة، وتُخلط كلماتها تلقائياً عند الطباعة</T>}
        </View>
      );
    }
    case 'correct':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="She don't like milk." plain autoFocus={af} />
          <EnInput value={item.answer} onChange={(answer) => set({ answer })} placeholder="Correct: She doesn't like milk." />
        </View>
      );
    case 'dialogue':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder={'Ali: Hello, how are you?\nSami: ___\nAli: Where are you going?\nSami: ___'} multiline minHeight={110} />
          <EnInput value={item.answer ?? ''} onChange={(answer) => set({ answer })} placeholder="Model answers (optional)" multiline />
        </View>
      );
    case 'writing':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="Write about your favourite hobby." multiline minHeight={60} autoFocus={af} />
          <EnInput value={item.guide ?? ''} onChange={(guide) => set({ guide })} placeholder="Guide words (optional): free time – enjoy – friends" />
          <Row style={{ justifyContent: 'space-between' }}><T size={13}>عدد الكلمات</T><Stepper value={item.words ?? 0} onChange={(words) => set({ words })} min={0} max={300} step={10} /></Row>
          <Row style={{ justifyContent: 'space-between' }}><T size={13}>أسطر الكتابة</T><Stepper value={item.lines} onChange={(lines) => set({ lines })} min={0} max={20} /></Row>
        </View>
      );
    case 'punctuate':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="where do you live ali asked" plain autoFocus={af} />
          <EnInput value={item.answer ?? ''} onChange={(answer) => set({ answer })} placeholder={'"Where do you live?" Ali asked.'} />
        </View>
      );
    case 'missing':
      return (
        <View style={{ gap: 8 }}>
          <Row gap={8}>
            <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="b _ _ k" plain autoFocus={af} />
            <EnInput value={item.answer} onChange={(answer) => set({ answer })} placeholder="book" plain />
          </Row>
        </View>
      );
    default:
      // النص الحر بالعربية أو الإنكليزية: الاتجاه يتبع ما يُكتب (ويُطبع كذلك)
      return <Field value={item.text} onChangeText={(text) => set({ text })} multiline autoFocus={af} placeholder="Note / instruction — أو ملاحظة بالعربية" style={{ minHeight: 70, ...(item.text && !hasArabic(item.text) ? LTR : {}) }} />;
  }
}
