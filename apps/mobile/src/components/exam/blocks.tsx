/**
 * كتل المحرّر: السؤال ← الفرع ← العنصر.
 * العنصر سطر مطويّ (الرقم والنوع ونص مختصر) يُفتح بنقرة للتحرير، وعنصر واحد مفتوح في كل مرة.
 * الكتل مُذكّرة (memo): تعديل فرع لا يعيد رسم بقية الورقة.
 */
import {
  arDigits, cloneFresh, isEmptyItem, ITEM_LABEL, itemNumbers, itemPreview, newPart, partLabel, questionLabel, questionMarks,
  swapAt, updatePart, updateQuestion, type ExamIssue, type ExamItem, type ExamPart, type ExamQuestion, type ItemKind,
} from '@nahj/shared';
import { memo, useState } from 'react';
import { Platform, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ItemEditor, ListInput, LTR, MarksInput } from '@/components/exam-items';
import { Icon, type IconName } from '@/components/icon';
import { Stepper } from '@/components/kit';
import { PressScale } from '@/components/motion';
import { Field, IconButton, Row, T } from '@/components/ui';
import { useTheme } from '@/lib/theme';
import type { Edit } from './use-exam-doc';

export const KIND_ICON: Record<ItemKind, IconName> = {
  passage: 'book', mcq: 'list', truefalse: 'check', blank: 'minus', match: 'link', short: 'chat', rewrite: 'edit',
  order: 'sort', correct: 'check-square' as IconName, dialogue: 'chat', writing: 'note', punctuate: 'edit', missing: 'grid', free: 'note',
};
export const KINDS: ItemKind[] = ['mcq', 'blank', 'truefalse', 'short', 'passage', 'match', 'rewrite', 'order', 'correct', 'dialogue', 'writing', 'punctuate', 'missing', 'free'];

export type PartLoc = { q: number; p: number };
export type ItemLoc = { q: number; p: number; i: number };

/** أفعال المحرّر — كائن ثابت (لا يتغير بين الرسمات) كي تبقى الكتل مُذكّرة */
export interface EditorApi {
  edit: Edit;
  open: (itemId: string | null) => void;
  addItems: (loc: PartLoc, kind: ItemKind, count?: number) => void;
  askKind: (loc: PartLoc) => void;
  askPaste: (loc: PartLoc) => void;
  askBank: (loc: PartLoc) => void;
  askAssist: (loc: PartLoc) => void;
  askMoveItem: (loc: ItemLoc) => void;
  askMovePart: (loc: PartLoc) => void;
  askPreset: (q: number | 'new') => void;
  saveToBank: (item: ExamItem, part: ExamPart) => void;
  removeItem: (loc: ItemLoc) => void;
  removePart: (loc: PartLoc) => void;
  removeQuestion: (q: number) => void;
  layout: (key: string, y: number) => void;
}

const issueTone = (list: ExamIssue[] | undefined) => (list?.some((x) => x.level === 'error') ? 'error' : list?.length ? 'warn' : null);

// ------------------------------------------------------------------ السؤال
export const QuestionBlock = memo(function QuestionBlock({ q, qi, count, openId, issues, collapsed, onCollapse, api }: {
  q: ExamQuestion; qi: number; count: number; openId: string | null; issues: Map<string, ExamIssue[]>;
  collapsed: boolean; onCollapse: (id: string) => void; api: EditorApi;
  /** بصمة ملاحظات هذا السؤال: لا يُعاد رسمه إلا إن تغيّرت هي أو السؤال نفسه */
  sig: string;
}) {
  const { c, dark } = useTheme();
  const marks = questionMarks(q);
  const bad = q.parts.some((p) => issues.get(p.id)?.some((x) => x.level === 'error') || p.items.some((it) => issues.get(it.id)?.some((x) => x.level === 'error')));
  return (
    <View onLayout={(e) => api.layout(`q:${qi}`, e.nativeEvent.layout.y)}
      style={{ backgroundColor: c.card, borderRadius: 22, borderWidth: 1, borderColor: c.line, overflow: 'hidden' }}>
      {/* رأس السؤال */}
      <PressScale onPress={() => onCollapse(q.id)} scaleTo={0.995} accessibilityLabel={`${questionLabel(qi)} — ${collapsed ? 'فتح' : 'طيّ'}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: dark ? c.soft : '#F1EEE6' }}>
        <View style={{ backgroundColor: c.softInk, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}>
          <T weight="bold" size={15} color={c.card}>{questionLabel(qi)}</T>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T weight="bold" size={14} lines={1}>{`${arDigits(marks)} درجة${q.optional ? ' · اختياري' : ''}`}</T>
          <T dim size={12} lines={1}>{q.parts.map((p, pi) => `${partLabel(pi)}) ${p.title || '—'}`).join('   ')}</T>
        </View>
        {bad ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: '#C8312B' }} /> : null}
        <Icon name={collapsed ? 'down' : 'up'} size={18} color={c.ink3} />
      </PressScale>

      {collapsed ? null : (
        <View style={{ padding: 12, gap: 12 }}>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            <View style={{ flex: 1, minWidth: 130 }}>
              <Field value={q.title ?? ''} onChangeText={(t) => api.edit((d) => updateQuestion(d, qi, (x) => ({ ...x, title: t })), `q:${q.id}:title`)}
                placeholder="Question title (optional): Vocabulary" style={{ ...LTR, minHeight: 42, fontSize: 14 }} />
            </View>
            <IconButton name="up" label="تحريك السؤال للأعلى" size={34} onPress={qi ? () => api.edit((d) => ({ ...d, questions: swapAt(d.questions, qi, qi - 1) })) : undefined} color={qi ? undefined : c.line} />
            <IconButton name="down" label="تحريك السؤال للأسفل" size={34} onPress={qi < count - 1 ? () => api.edit((d) => ({ ...d, questions: swapAt(d.questions, qi, qi + 1) })) : undefined} color={qi < count - 1 ? undefined : c.line} />
            <IconButton name="copy" label="تكرار السؤال" size={34} onPress={() => api.edit((d) => { const qs = [...d.questions]; qs.splice(qi + 1, 0, cloneFresh(d.questions[qi])); return { ...d, questions: qs }; })} />
            <IconButton name="trash" label="حذف السؤال" size={34} onPress={() => api.removeQuestion(qi)} />
          </Row>
          {q.parts.map((p, pi) => (
            <PartBlock key={p.id} part={p} qi={qi} pi={pi} count={q.parts.length} api={api} issues={issues}
              openId={openId && p.items.some((it) => it.id === openId) ? openId : null} />
          ))}
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <SmallBtn icon="plus" label="فرع جاهز" onPress={() => api.askPreset(qi)} />
            <SmallBtn icon="plus" label="فرع فارغ" onPress={() => api.edit((d) => updateQuestion(d, qi, (x) => ({ ...x, parts: [...x.parts, newPart()] })))} />
            <View style={{ flex: 1 }} />
            <ToggleChip label="سؤال اختياري" value={!!q.optional} onChange={(v) => api.edit((d) => updateQuestion(d, qi, (x) => ({ ...x, optional: v || undefined })))} />
          </Row>
        </View>
      )}
    </View>
  );
}, (a, b) => a.q === b.q && a.qi === b.qi && a.count === b.count && a.openId === b.openId && a.collapsed === b.collapsed && a.sig === b.sig && a.api === b.api && a.onCollapse === b.onCollapse);

// ------------------------------------------------------------------ الفرع
const PartBlock = memo(function PartBlock({ part, qi, pi, count, openId, issues, api }: {
  part: ExamPart; qi: number; pi: number; count: number; openId: string | null; issues: Map<string, ExamIssue[]>; api: EditorApi;
}) {
  const { c } = useTheme();
  const [y, setY] = useState(0);
  const edit = (fn: (p: ExamPart) => ExamPart, key?: string) => api.edit((d) => updatePart(d, qi, pi, fn), key);
  const hasBlank = part.items.some((i) => i.kind === 'blank');
  const onlyMcq = part.items.length > 0 && part.items.every((i) => i.kind === 'mcq');
  const nums = itemNumbers(part);
  const answerable = nums.filter(Boolean).length;
  const lastKind = [...part.items].reverse().find((i) => i.kind !== 'passage')?.kind;
  const pIssues = issues.get(part.id);
  const loc = { q: qi, p: pi };
  return (
    <View onLayout={(e) => { setY(e.nativeEvent.layout.y); api.layout(`p:${part.id}`, e.nativeEvent.layout.y); }}
      style={{ borderWidth: 1, borderColor: issueTone(pIssues) === 'error' ? '#C8312B' : c.line, borderRadius: 18, padding: 12, gap: 10, backgroundColor: c.bg }}>
      <Row gap={8}>
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={15} color={c.accent}>{partLabel(pi)}</T>
        </View>
        <View style={{ flex: 1 }} />
        <MarksInput compact value={part.marks} onChange={(v) => edit((p) => ({ ...p, marks: v }), `p:${part.id}:marks`)} />
        <PartMenu qi={qi} pi={pi} count={count} part={part} api={api} />
      </Row>
      <Field value={part.title} onChangeText={(t) => edit((p) => ({ ...p, title: t }), `p:${part.id}:title`)}
        placeholder="Instruction: Choose the correct word." style={{ ...LTR, minHeight: 44, fontSize: 15 }} />
      {!part.title.trim() && lastKind ? <InstructionHints kind={lastKind} onPick={(t) => edit((p) => ({ ...p, title: t }))} /> : null}
      {hasBlank || part.box ? (
        <View style={{ gap: 4 }}>
          <ListInput value={part.box ?? []} onChange={(box) => edit((p) => ({ ...p, box }), `p:${part.id}:box`)} placeholder="Word box (optional): goes, went, gone" />
          <T dim size={12}>صندوق الكلمات — افصل بينها بفاصلة</T>
        </View>
      ) : null}
      {answerable > 1 || onlyMcq ? (
        <Row gap={10} style={{ flexWrap: 'wrap' }}>
          {answerable > 1 ? (
            <Row gap={6}>
              <T size={12} dim>يجيب عن</T>
              <Stepper value={part.answerOnly ?? 0} onChange={(v) => edit((p) => ({ ...p, answerOnly: v || undefined }))} min={0} max={answerable} format={(v) => (v ? arDigits(v) : 'الكل')} />
            </Row>
          ) : null}
          {onlyMcq ? <ToggleChip label="عمودان" value={part.columns === 2} onChange={(v) => edit((p) => ({ ...p, columns: v ? 2 : 1 }))} /> : null}
        </Row>
      ) : null}

      <View style={{ gap: 6 }}>
        {part.items.map((it, ii) => (
          <ItemRow key={it.id} item={it} num={nums[ii]} loc={{ q: qi, p: pi, i: ii }} last={ii === part.items.length - 1}
            open={openId === it.id} issues={issues.get(it.id)} api={api} partY={y} part={part} />
        ))}
      </View>
      {!part.items.length ? <T dim size={13} center>فرع فارغ — أضف عناصر، أو الصق أسئلة جاهزة، أو اطلبها من المساعد الذكي</T> : null}

      {/* الإضافة السريعة */}
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {lastKind ? <SmallBtn icon="plus" label={`+ ${ITEM_LABEL[lastKind]}`} primary onPress={() => api.addItems(loc, lastKind, 1)} /> : null}
        <SmallBtn icon="apps" label={lastKind ? 'نوع آخر' : 'أضف عنصراً'} primary={!lastKind} onPress={() => api.askKind(loc)} />
        <SmallBtn icon="copy" label="لصق" onPress={() => api.askPaste(loc)} />
        <SmallBtn icon="table" label="البنك" onPress={() => api.askBank(loc)} />
        <SmallBtn icon="sparkle" label="ذكي" onPress={() => api.askAssist(loc)} />
      </Row>
    </View>
  );
});

function PartMenu({ qi, pi, count, part, api }: { qi: number; pi: number; count: number; part: ExamPart; api: EditorApi }) {
  const [open, setOpen] = useState(false);
  const { c } = useTheme();
  const edit = (fn: (q: ExamQuestion) => ExamQuestion) => api.edit((d) => updateQuestion(d, qi, fn));
  if (!open) return <IconButton name="more" label="خيارات الفرع" size={38} onPress={() => setOpen(true)} />;
  return (
    <Animated.View entering={FadeIn.duration(120)} style={{ flexDirection: 'row', gap: 2, backgroundColor: c.card, borderRadius: 19, borderWidth: 1, borderColor: c.line }}>
      <IconButton name="up" label="تحريك الفرع للأعلى" size={36} onPress={pi ? () => edit((q) => ({ ...q, parts: swapAt(q.parts, pi, pi - 1) })) : undefined} color={pi ? undefined : c.line} />
      <IconButton name="down" label="تحريك الفرع للأسفل" size={36} onPress={pi < count - 1 ? () => edit((q) => ({ ...q, parts: swapAt(q.parts, pi, pi + 1) })) : undefined} color={pi < count - 1 ? undefined : c.line} />
      <IconButton name="sort" label="نقل الفرع إلى سؤال آخر" size={36} onPress={() => { setOpen(false); api.askMovePart({ q: qi, p: pi }); }} />
      <IconButton name="copy" label="تكرار الفرع" size={36} onPress={() => { setOpen(false); edit((q) => { const ps = [...q.parts]; ps.splice(pi + 1, 0, cloneFresh(part)); return { ...q, parts: ps }; }); }} />
      <IconButton name="trash" label="حذف الفرع" size={36} onPress={() => { setOpen(false); api.removePart({ q: qi, p: pi }); }} />
      <IconButton name="close" label="إغلاق" size={36} onPress={() => setOpen(false)} />
    </Animated.View>
  );
}

/** اقتراحات تعليمة حسب نوع العناصر (الفرع بلا تعليمة) */
const HINTS: Partial<Record<ItemKind, string[]>> = {
  mcq: ['Choose the correct word.', 'Choose the correct answer.'],
  blank: ['Fill in the blanks with words from the box.', 'Correct the verbs between brackets.', 'Complete the sentences.'],
  truefalse: ['Write True or False. Correct the false statements.'],
  short: ['Answer the following questions.', 'Answer the questions according to the passage.'],
  rewrite: ['Do as required between brackets.'],
  order: ['Rearrange the following words to make meaningful sentences.'],
  correct: ['Correct the mistakes in the following sentences.'],
  match: ['Match the words in A with their meanings in B.'],
  dialogue: ['Complete the following dialogue.'],
  writing: ['Write a paragraph of about 60 words about the following topic.'],
  punctuate: ['Rewrite the following sentence using correct punctuation.'],
  missing: ['Fill in the missing letters.'],
};
function InstructionHints({ kind, onPick }: { kind: ItemKind; onPick: (t: string) => void }) {
  const { c } = useTheme();
  const list = HINTS[kind];
  if (!list) return null;
  return (
    <Row gap={6} style={{ flexWrap: 'wrap', marginTop: -4 }}>
      {list.map((h) => (
        <PressScale key={h} onPress={() => onPick(h)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: c.soft }}>
          <T size={12} color={c.softInk} style={LTR}>{h}</T>
        </PressScale>
      ))}
    </Row>
  );
}

// ------------------------------------------------------------------ العنصر
const ItemRow = memo(function ItemRow({ item, num, loc, last, open, issues, api, part, partY }: {
  item: ExamItem; num: number | null; loc: ItemLoc; last: boolean; open: boolean; issues?: ExamIssue[]; api: EditorApi; part: ExamPart; partY: number;
}) {
  const { c } = useTheme();
  const tone = issueTone(issues);
  const empty = isEmptyItem(item);
  const preview = summary(item);
  const edit = (fn: (p: ExamPart) => ExamPart, key?: string) => api.edit((d) => updatePart(d, loc.q, loc.p, fn), key);
  return (
    <View onLayout={(e) => api.layout(`i:${item.id}`, partY + e.nativeEvent.layout.y)}
      style={{ borderRadius: 14, borderWidth: open ? 1.5 : 1, borderColor: open ? c.accent : tone === 'error' ? '#E3A09B' : c.line, backgroundColor: c.card, overflow: 'hidden' }}>
      <PressScale onPress={() => api.open(open ? null : item.id)} scaleTo={0.99} accessibilityLabel={`${ITEM_LABEL[item.kind]} ${num ?? ''} — ${open ? 'طيّ' : 'تحرير'}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, minHeight: 46, paddingVertical: 8 }}>
        <View style={{ width: 26, alignItems: 'center' }}>
          {num ? <T weight="bold" size={14} color={c.ink2}>{arDigits(num)}</T> : <Icon name={KIND_ICON[item.kind]} size={16} color={c.ink3} />}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          {open ? <T weight="bold" size={13} color={c.accent}>{ITEM_LABEL[item.kind]}</T> : empty ? (
            <T dim size={13}>{`${ITEM_LABEL[item.kind]} — اضغط للكتابة`}</T>
          ) : (
            <T size={14} lines={2} style={LTR}>{preview}</T>
          )}
        </View>
        {!open && tone ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tone === 'error' ? '#C8312B' : '#D99A2B' }} /> : null}
        <Icon name={open ? 'up' : 'edit'} size={15} color={open ? c.accent : c.ink3} />
      </PressScale>
      {open ? (
        <Animated.View entering={FadeIn.duration(140)} style={{ paddingHorizontal: 10, paddingBottom: 10, gap: 10 }}>
          <ItemEditor item={item} autoFocus={empty && Platform.OS === 'web'} onChange={(next) => edit((p) => { const items = [...p.items]; items[loc.i] = next; return { ...p, items }; }, `i:${item.id}`)} />
          {issues?.length ? (
            <View style={{ gap: 2 }}>
              {issues.map((x, k) => <T key={k} size={12} color={x.level === 'error' ? '#C8312B' : '#9A6400'}>{`• ${x.text}`}</T>)}
            </View>
          ) : null}
          <Row gap={2} style={{ flexWrap: 'wrap', borderTopWidth: 1, borderTopColor: c.line, paddingTop: 6 }}>
            <IconButton name="up" label="للأعلى" size={38} onPress={loc.i ? () => edit((p) => ({ ...p, items: swapAt(p.items, loc.i, loc.i - 1) })) : undefined} color={loc.i ? undefined : c.line} />
            <IconButton name="down" label="للأسفل" size={38} onPress={!last ? () => edit((p) => ({ ...p, items: swapAt(p.items, loc.i, loc.i + 1) })) : undefined} color={!last ? undefined : c.line} />
            <IconButton name="sort" label="نقل إلى فرع آخر" size={38} onPress={() => api.askMoveItem(loc)} />
            <IconButton name="copy" label="تكرار" size={38} onPress={() => { const copy = cloneFresh(item); edit((p) => { const items = [...p.items]; items.splice(loc.i + 1, 0, copy); return { ...p, items }; }); api.open(copy.id); }} />
            <IconButton name="star" label="حفظ في بنك الأسئلة" size={38} onPress={() => api.saveToBank(item, part)} />
            <View style={{ flex: 1 }} />
            <IconButton name="trash" label="حذف العنصر" size={38} color="#C8312B" onPress={() => api.removeItem(loc)} />
          </Row>
        </Animated.View>
      ) : null}
    </View>
  );
});

/** نص مختصر للعنصر المطويّ */
function summary(it: ExamItem): string {
  switch (it.kind) {
    case 'mcq': {
      const opts = it.options.map((o, i) => (o.trim() ? `${String.fromCharCode(97 + i)}) ${o}${i === it.answer ? ' ✓' : ''}` : '')).filter(Boolean).join('   ');
      return `${it.stem}${opts ? `\n${opts}` : ''}`;
    }
    case 'truefalse': return `${it.text}  ${it.answer == null ? '( ? )' : it.answer ? '(T)' : '(F)'}`;
    case 'blank': return `${it.text}${it.answers.length ? `  → ${it.answers.filter(Boolean).join(' / ')}` : ''}`;
    case 'passage': return `${it.title ? `${it.title}: ` : ''}${it.text.slice(0, 160)}`;
    default: return itemPreview(it);
  }
}

// ------------------------------------------------------------------ أزرار صغيرة
export function SmallBtn({ icon, label, onPress, primary }: { icon: IconName; label: string; onPress: () => void; primary?: boolean }) {
  const { c } = useTheme();
  return (
    <PressScale onPress={onPress} scaleTo={0.95} accessibilityRole="button" accessibilityLabel={label}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 12, borderRadius: 19,
        backgroundColor: primary ? c.accent : 'transparent', borderWidth: primary ? 0 : 1, borderColor: c.line }}>
      <Icon name={icon} size={15} color={primary ? c.accentInk : c.ink2} />
      <T size={13} weight="bold" color={primary ? c.accentInk : c.ink2}>{label}</T>
    </PressScale>
  );
}

export function ToggleChip({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const { c } = useTheme();
  return (
    <PressScale onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }}
      style={{ height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: value ? c.accent : c.line, backgroundColor: value ? c.soft : 'transparent', justifyContent: 'center' }}>
      <T size={13} weight="bold" color={value ? c.accent : c.ink2}>{label}</T>
    </PressScale>
  );
}
