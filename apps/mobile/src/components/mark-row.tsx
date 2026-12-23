/** صف إدخال درجة نشاط: خانة رقم وثلاث علامات (غائب، معفى، لم يسلّم). «التالي» ينقل للطالب التالي */
import { ACTIVITY_MARK_LABEL, arDigits, parseMarkInput, type ActivityMarkKind } from '@nahj/shared';
import { memo, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';
import { tap } from '@/components/motion';
import { T } from '@/components/ui';
import { useWide } from '@/lib/hooks';
import { fonts, useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';

const MARKS: [ActivityMarkKind, string, 'warn' | 'info' | 'bad'][] = [['absent', 'غ', 'warn'], ['exempt', 'م', 'info'], ['missing', 'لم يسلّم', 'bad']];

export const MarkRow = memo(function MarkRow({ id, name, no, value, mark, max, note, onSave, onMove, register }: {
  id: string; name: string; no: number; value: number | null; mark: ActivityMarkKind | null; max: number; note?: string;
  onSave: (id: string, value: number | null, mark: ActivityMarkKind | null) => void;
  onMove: (id: string, d: 1 | -1) => void;
  register: (id: string, el: TextInput | null) => void;
}) {
  const { c, tone } = useTheme();
  const wide = useWide();
  const shown = value == null ? '' : arDigits(value);
  const [text, setText] = useState(shown);
  const [bad, setBad] = useState(false);
  // المرور على الخانة بلا كتابة لا يغيّر شيئاً
  const edited = useRef(false);
  useEffect(() => { setText(shown); setBad(false); edited.current = false; }, [shown, mark]);

  const commit = (): boolean => {
    if (!edited.current) return true;
    // مسح رقم كُتب للتوّ فوق علامة: تبقى العلامة (تُلغى بزرّها)
    if (!text.trim() && mark) { edited.current = false; return true; }
    const r = parseMarkInput(text, max);
    if (!r.ok) {
      setBad(true);
      toast(r.reason === 'over' ? `الدرجة أكبر من العظمى (${arDigits(max)})` : 'اكتب رقماً، أو «غ» للغائب، «م» للمعفى، «-» لم يسلّم', { tone: 'bad', icon: 'info' });
      return false;
    }
    edited.current = false;
    if (r.value !== value || r.mark !== mark) onSave(id, r.value, r.mark);
    return true;
  };
  const over = value != null && value > max;
  const marks = MARKS.map(([k, label, t]) => {
    const on = mark === k;
    return (
      <Pressable key={k} hitSlop={5} accessibilityRole="button" accessibilityLabel={`${ACTIVITY_MARK_LABEL[k]} ${name}`} accessibilityState={{ selected: on }}
        onPress={() => { tap('select'); edited.current = false; setText(''); onSave(id, null, on ? null : k); }}
        style={{ minWidth: 34, height: 30, paddingHorizontal: 8, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? tone[t].bg : 'transparent', borderWidth: on ? 0 : 1, borderColor: c.line }}>
        <T size={11} weight="bold" color={on ? tone[t].ink : c.ink3} style={{ lineHeight: 18 }}>{label}</T>
      </Pressable>
    );
  });
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: no > 1 ? 1 : 0, borderTopColor: c.line }}>
      <T dim size={12} weight="bold" style={{ width: 24, textAlign: 'center' }}>{arDigits(no)}</T>
      <View style={{ flex: 1 }}>
        <T size={15} weight="medium" fit>{name}</T>
        {over ? <T size={11} color={tone.bad.ink}>أكبر من العظمى</T> : note ? <T dim size={11}>{note}</T> : null}
        {/* الهاتف: العلامات تحت الاسم كي يظهر الاسم كاملاً، وتختفي بعد كتابة الدرجة */}
        {!wide && value == null ? <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>{marks}</View> : null}
      </View>
      {wide ? marks : null}
      <TextInput ref={(el) => register(id, el)} value={text} accessibilityLabel={`درجة ${name}`}
        onChangeText={(t) => { edited.current = true; setText(t); setBad(false); }}
        onBlur={() => { if (!commit()) { setText(shown); setBad(false); edited.current = false; } }}
        onSubmitEditing={() => { if (commit()) onMove(id, 1); }}
        onKeyPress={Platform.OS === 'web' ? (e) => {
          const k = (e.nativeEvent as { key?: string }).key;
          if (k === 'ArrowDown') { if (commit()) onMove(id, 1); } else if (k === 'ArrowUp') { if (commit()) onMove(id, -1); }
        } : undefined}
        blurOnSubmit={false} returnKeyType="next" keyboardType="decimal-pad" selectTextOnFocus maxFontSizeMultiplier={1.2}
        style={{
          width: 62, height: 42, borderRadius: 12, textAlign: 'center', fontFamily: fonts.bold, fontSize: 17, paddingVertical: 0, color: c.ink,
          borderWidth: bad || over ? 2 : 1, borderColor: bad || over ? tone.bad.ink : value != null ? 'transparent' : c.line, backgroundColor: value != null ? c.soft : c.bg,
        }} />
    </View>
  );
});
