/**
 * محرّرات عناصر الأسئلة (كل نوع بحقوله). الحقول الإنكليزية من اليسار إلى اليمين.
 */
import { arDigits, optionLabel, orderWords, type ExamItem } from '@nahj/shared';
import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import { Stepper } from '@/components/kit';
import { PressScale } from '@/components/motion';
import { Field, IconButton, Row, Segmented, T } from '@/components/ui';
import { fonts, useTheme } from '@/lib/theme';

export const LTR = { writingDirection: 'ltr' as const, textAlign: 'left' as const };

/** حقل نص إنكليزي مضغوط */
function EnInput({ value, onChange, placeholder, multiline, minHeight }: { value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean; minHeight?: number }) {
  const { c } = useTheme();
  return (
    <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={c.ink3} multiline={multiline}
      autoCapitalize="sentences" autoCorrect
      style={{ ...LTR, minHeight: minHeight ?? 44, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 12,
        paddingVertical: multiline ? 10 : 0, fontFamily: fonts.regular, fontSize: 15, color: c.ink, textAlignVertical: multiline ? 'top' : 'center', flex: 1, minWidth: 0 }} />
  );
}

/** قائمة مفصولة بفواصل («goes, went»): يحتفظ بالنص كما يُكتب (الفاصلة والمسافة) ويُرسل القائمة المحلّلة */
const parseList = (t: string) => t.split(/[,،]/).map((x) => x.trim()).filter(Boolean);
export function ListInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [raw, setRaw] = useState(() => value.join(', '));
  // تغيير من الخارج (تراجع، مزامنة): نحدّث النص فقط إن اختلفت القائمة فعلاً
  useEffect(() => {
    if (parseList(raw).join('\u0001') !== value.join('\u0001')) setRaw(value.join(', '));
  }, [value.join('\u0001')]); // eslint-disable-line react-hooks/exhaustive-deps
  return <EnInput value={raw} onChange={(t) => { setRaw(t); onChange(parseList(t)); }} placeholder={placeholder} />;
}

/** درجة تُكتب مباشرة (مع − و+)، تقبل أنصاف الدرجات */
export function MarksInput({ value, onChange, max = 200 }: { value: number; onChange: (v: number) => void; max?: number }) {
  const { c } = useTheme();
  const [raw, setRaw] = useState(String(value));
  useEffect(() => { if (Number(raw) !== value) setRaw(String(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (v: number) => { const x = Math.max(0, Math.min(max, Math.round(v * 2) / 2)); setRaw(String(x)); onChange(x); };
  const btn = (name: 'minus' | 'plus', d: number, label: string) => (
    <PressScale onPress={() => set((Number(raw) || 0) + d)} accessibilityLabel={label} scaleTo={0.9}
      style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
      <T weight="bold" size={20} color={c.accent}>{name === 'plus' ? '+' : '−'}</T>
    </PressScale>
  );
  return (
    <Row gap={6}>
      {btn('minus', -1, 'إنقاص درجة')}
      <TextInput value={raw} keyboardType="decimal-pad" selectTextOnFocus accessibilityLabel="الدرجة"
        onChangeText={(t) => { const v = t.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[^0-9.]/g, ''); setRaw(v); const n = Number(v); if (v !== '' && Number.isFinite(n)) onChange(Math.min(max, n)); }}
        onBlur={() => set(Number(raw) || 0)}
        style={{ width: 58, height: 40, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, textAlign: 'center', fontFamily: fonts.bold, fontSize: 17, color: c.ink }} />
      {btn('plus', 1, 'زيادة درجة')}
      <T dim size={12}>درجة</T>
    </Row>
  );
}

function Lbl({ children }: { children: string }) {
  return <T dim size={12} weight="bold">{children}</T>;
}

export function ItemEditor({ item, onChange }: { item: ExamItem; onChange: (next: ExamItem) => void }) {
  const { c } = useTheme();
  const set = (patch: Partial<ExamItem>) => onChange({ ...item, ...patch } as ExamItem);
  switch (item.kind) {
    case 'passage':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.title ?? ''} onChange={(title) => set({ title })} placeholder="Title (optional)" />
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="Paste or type the passage here…" multiline minHeight={150} />
          <T dim size={12}>{`${arDigits(item.text.trim() ? item.text.trim().split(/\s+/).length : 0)} كلمة`}</T>
        </View>
      );
    case 'mcq':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.stem} onChange={(stem) => set({ stem })} placeholder="He ___ a doctor." />
          {item.options.map((o, i) => (
            <Row key={i} gap={8}>
              <PressScale onPress={() => set({ answer: i })} accessibilityLabel={`الإجابة الصحيحة ${optionLabel(i)}`} accessibilityState={{ selected: item.answer === i }}
                style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: item.answer === i ? c.accent : c.line, backgroundColor: item.answer === i ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                <T size={13} weight="bold" color={item.answer === i ? c.accentInk : c.ink2}>{optionLabel(i)}</T>
              </PressScale>
              <EnInput value={o} onChange={(v) => { const options = [...item.options]; options[i] = v; set({ options }); }} placeholder={`Option ${optionLabel(i)}`} />
              {item.options.length > 2 ? <IconButton name="close" label="حذف الخيار" size={32} onPress={() => {
                const options = item.options.filter((_, k) => k !== i);
                set({ options, answer: item.answer === i ? 0 : item.answer > i ? item.answer - 1 : item.answer });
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
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="Ali lives in Basra." />
          <Segmented options={[{ key: 'T', label: 'True' }, { key: 'F', label: 'False' }]} value={item.answer ? 'T' : 'F'} onChange={(v) => set({ answer: v === 'T' })} />
          {!item.answer ? <EnInput value={item.correction ?? ''} onChange={(correction) => set({ correction })} placeholder="Correction (for the answer key)" /> : null}
        </View>
      );
    case 'blank':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="She ___ (go) to school every day." />
          <ListInput value={item.answers} onChange={(answers) => set({ answers })} placeholder="Answer(s): goes  —  more than one: goes, has gone" />
          <Row gap={8} style={{ justifyContent: 'space-between' }}>
            <T dim size={12} style={{ flex: 1 }}>اكتب «___» مكان الفراغ، أو اضغط زر الفراغ</T>
            <PressScale onPress={() => set({ text: `${item.text.replace(/\s+$/, '')} ___ ` })} accessibilityLabel="إدراج فراغ"
              style={{ paddingHorizontal: 12, height: 36, borderRadius: 18, borderWidth: 1, borderColor: c.line, justifyContent: 'center' }}>
              <T size={13} weight="bold" color={c.accent}>+ ___</T>
            </PressScale>
          </Row>
        </View>
      );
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
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="Where does Ali live?" />
          <EnInput value={item.answer ?? ''} onChange={(answer) => set({ answer })} placeholder="Model answer (optional)" />
          <Row style={{ justifyContent: 'space-between' }}><T size={13}>أسطر الإجابة</T><Stepper value={item.lines} onChange={(lines) => set({ lines })} min={0} max={6} /></Row>
        </View>
      );
    case 'rewrite':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="The boy broke the window." />
          <EnInput value={item.direction} onChange={(direction) => set({ direction })} placeholder="Direction: Passive / Reported speech / Use: who" />
          <EnInput value={item.answer ?? ''} onChange={(answer) => set({ answer })} placeholder="Model answer (optional)" />
        </View>
      );
    case 'order': {
      const w = item.sentence.trim() ? orderWords(item) : [];
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.sentence} onChange={(sentence) => set({ sentence })} placeholder="Write the CORRECT sentence: My brother plays football." />
          {w.length ? <T dim size={13} style={LTR}>{`يُطبع: ${w.join(' / ')}`}</T> : <T dim size={12}>اكتب الجملة الصحيحة، وتُخلط كلماتها تلقائياً عند الطباعة</T>}
        </View>
      );
    }
    case 'correct':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="She don't like milk." />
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
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="Write about your favourite hobby." multiline minHeight={60} />
          <EnInput value={item.guide ?? ''} onChange={(guide) => set({ guide })} placeholder="Guide words (optional): free time – enjoy – friends" />
          <Row style={{ justifyContent: 'space-between' }}><T size={13}>عدد الكلمات</T><Stepper value={item.words ?? 0} onChange={(words) => set({ words })} min={0} max={300} step={10} /></Row>
          <Row style={{ justifyContent: 'space-between' }}><T size={13}>أسطر الكتابة</T><Stepper value={item.lines} onChange={(lines) => set({ lines })} min={0} max={20} /></Row>
        </View>
      );
    case 'punctuate':
      return (
        <View style={{ gap: 8 }}>
          <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="where do you live ali asked" />
          <EnInput value={item.answer ?? ''} onChange={(answer) => set({ answer })} placeholder={'"Where do you live?" Ali asked.'} />
        </View>
      );
    case 'missing':
      return (
        <View style={{ gap: 8 }}>
          <Row gap={8}>
            <EnInput value={item.text} onChange={(text) => set({ text })} placeholder="b _ _ k" />
            <EnInput value={item.answer} onChange={(answer) => set({ answer })} placeholder="book" />
          </Row>
        </View>
      );
    default:
      return <Field value={item.text} onChangeText={(text) => set({ text })} multiline placeholder="نص حر / ملاحظة / تعليمة" style={{ minHeight: 70 }} />;
  }
}
