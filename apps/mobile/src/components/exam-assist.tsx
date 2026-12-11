/**
 * المساعد الذكي في محرّر الورقة (Gemini عبر دالة «exam-assist»):
 * يولّد أسئلة من قطعة الفرع، أو لقاعدة، أو لمفردات، أو قطعة جديدة مع أسئلتها، أو موضوع إنشاء،
 * ويدقّق أسئلة الفرع لغوياً. كل ما يولّده يُعرض أولاً ويختار المدرّس ما يُدرج.
 */
import { arDigits, ITEM_LABEL, itemPreview, normalizeAiItems, optionLabel, type ExamDoc, type ExamItem, type ItemKind } from '@nahj/shared';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stepper } from '@/components/kit';
import { PressScale } from '@/components/motion';
import { Sheet } from '@/components/sheet';
import { Button, Card, Chip, Field, Row, T } from '@/components/ui';
import { AiError, examAssist, type AiAction } from '@/lib/exam-ai';
import { useTheme } from '@/lib/theme';
import { LTR } from './exam-items';

const ACTIONS: { key: AiAction; label: string; hint: string }[] = [
  { key: 'passage', label: 'أسئلة على القطعة', hint: 'من القطعة الموجودة في هذا الفرع' },
  { key: 'grammar', label: 'قواعد', hint: 'مثل: Present perfect, Passive, Relative clauses' },
  { key: 'vocab', label: 'مفردات', hint: 'كلمات الوحدة أو رقمها' },
  { key: 'reading', label: 'قطعة جديدة', hint: 'قطعة مناسبة للمرحلة مع أسئلتها' },
  { key: 'writing', label: 'إنشاء', hint: 'موضوع كتابة مع كلمات مساعدة' },
  { key: 'proofread', label: 'تدقيق الأسئلة', hint: 'يكشف الأخطاء الإملائية والقواعدية والغموض' },
];

const KINDS: ItemKind[] = ['mcq', 'truefalse', 'blank', 'short', 'rewrite', 'correct', 'order', 'match', 'missing', 'punctuate', 'dialogue'];
const DEFAULT_KINDS: Record<AiAction, ItemKind[]> = {
  passage: ['short', 'truefalse'], grammar: ['mcq', 'blank'], vocab: ['blank', 'match'], reading: ['short', 'truefalse', 'mcq'],
  writing: ['writing'], proofread: [],
};

const ERR: Record<string, string> = {
  signin: 'سجّل الدخول بحسابك أولاً.',
  'not-approved': 'حسابك بانتظار الموافقة.',
  'not-configured': 'المساعد الذكي غير مفعّل بعد على الخادم (مفتاح Gemini غير مضاف).',
  rate: 'ضغط كبير على الخدمة الآن، حاول بعد دقيقة.',
  daily: 'انتهى حدّك اليومي للمساعد الذكي، يتجدد غداً.',
  network: 'لا يوجد اتصال بالإنترنت.',
  server: 'تعذّر الحصول على رد، حاول مرة أخرى.',
};

/** وصف العنصر للتدقيق: النص + الخيارات + الإجابة المسجّلة */
function describe(it: ExamItem): string {
  switch (it.kind) {
    case 'mcq': return `${it.stem} | options: ${it.options.filter(Boolean).map((o, i) => `${optionLabel(i)}) ${o}`).join(' ')} | key: ${it.answer >= 0 ? optionLabel(it.answer) : '?'}`;
    case 'truefalse': return `${it.text} | key: ${it.answer == null ? '?' : it.answer ? 'True' : 'False'}${it.correction ? ` (${it.correction})` : ''}`;
    case 'blank': return `${it.text} | key: ${it.answers.join(' / ')}`;
    case 'rewrite': return `${it.text} (${it.direction})${it.answer ? ` | key: ${it.answer}` : ''}`;
    case 'correct': case 'missing': return `${it.text} | key: ${it.answer}`;
    case 'short': case 'punctuate': case 'dialogue': return `${it.text}${it.answer ? ` | key: ${it.answer}` : ''}`;
    default: return itemPreview(it);
  }
}

export function ExamAssist({ doc, loc, onClose, onAdd }: { doc: ExamDoc; loc: { q: number; p: number }; onClose: () => void; onAdd: (items: ExamItem[]) => void }) {
  const { c } = useTheme();
  const part = doc.questions[loc.q]?.parts[loc.p];
  const passage = part?.items.find((i) => i.kind === 'passage');
  const checkable = (part?.items ?? []).filter((i) => i.kind !== 'passage' && i.kind !== 'free');
  const [action, setAction] = useState<AiAction>(passage ? 'passage' : 'grammar');
  const [kinds, setKinds] = useState<ItemKind[]>(DEFAULT_KINDS[passage ? 'passage' : 'grammar']);
  const [count, setCount] = useState(5);
  const [topic, setTopic] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [items, setItems] = useState<ExamItem[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [issues, setIssues] = useState<{ n: number; problem: string; fix: string }[] | null>(null);
  const [left, setLeft] = useState<number | null>(null);

  const pick = (a: AiAction) => { setAction(a); setKinds(DEFAULT_KINDS[a]); setItems(null); setIssues(null); setError(''); };
  const needsTopic = action === 'grammar' || action === 'vocab';
  const canRun = !busy && (action === 'passage' ? !!passage : action === 'proofread' ? checkable.length > 0 : needsTopic ? !!topic.trim() : true)
    && (action === 'writing' || action === 'proofread' || kinds.length > 0);

  const run = async () => {
    setBusy(true); setError(''); setItems(null); setIssues(null);
    try {
      const r = await examAssist({
        action, grade: doc.header.grade, kinds, count, topic: topic.trim(),
        text: action === 'passage' && passage?.kind === 'passage' ? passage.text : undefined,
        lines: action === 'proofread' ? checkable.map(describe) : undefined,
      });
      setLeft(r.left);
      if (action === 'proofread') {
        const list = (r.result as { issues?: { n: number; problem: string; fix: string }[] })?.issues ?? [];
        setIssues(list);
      } else {
        const got = normalizeAiItems(r.result);
        if (!got.length) setError('لم يُرجع المساعد أسئلة صالحة، جرّب مرة أخرى أو غيّر الطلب.');
        setItems(got);
        setPicked(got.map((i) => i.id));
      }
    } catch (e) {
      setError(e instanceof AiError ? ERR[e.code] ?? ERR.server : ERR.server);
    } finally {
      setBusy(false);
    }
  };

  const chosen = (items ?? []).filter((i) => picked.includes(i.id));
  return (
    <Sheet visible onClose={onClose}>
      <T display size={22}>المساعد الذكي</T>
      <T dim size={13}>{`للفرع ${String.fromCharCode(65 + loc.p)} من السؤال ${arDigits(loc.q + 1)}. راجع الأسئلة قبل إدراجها — المساعد قد يخطئ.`}</T>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {ACTIONS.map((a) => <Chip key={a.key} small label={a.label} active={action === a.key} onPress={() => pick(a.key)} />)}
      </Row>
      <T dim size={12}>{ACTIONS.find((a) => a.key === action)?.hint}</T>

      {action === 'passage' && !passage ? <T size={13} color="#C8312B">أضف قطعة (Passage) في هذا الفرع أولاً، أو اختر «قطعة جديدة».</T> : null}
      {action === 'proofread' && !checkable.length ? <T size={13} color="#C8312B">لا أسئلة في هذا الفرع لتدقيقها.</T> : null}

      {action !== 'passage' && action !== 'proofread' ? (
        <Field value={topic} onChangeText={setTopic}
          placeholder={action === 'grammar' ? 'Present perfect vs past simple' : action === 'vocab' ? 'Unit 3: travel, ticket, airport…' : 'Topic (optional): My school, A trip to Basra…'}
          style={LTR} />
      ) : null}

      {action !== 'writing' && action !== 'proofread' ? (
        <>
          <T weight="bold" size={13}>أنواع الأسئلة</T>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {KINDS.map((k) => <Chip key={k} small label={ITEM_LABEL[k]} active={kinds.includes(k)} onPress={() => setKinds((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]))} />)}
          </Row>
          <Row style={{ justifyContent: 'space-between' }}><T size={13}>عدد الأسئلة</T><Stepper value={count} onChange={setCount} min={1} max={15} /></Row>
        </>
      ) : null}

      <Button title={busy ? 'يعمل…' : action === 'proofread' ? 'دقّق' : 'ولّد الأسئلة'} icon="sparkle" disabled={!canRun} onPress={run} />
      {busy ? <Row gap={8} style={{ justifyContent: 'center' }}><ActivityIndicator color={c.accent} /><T dim size={13}>يكتب المساعد… (قد يستغرق حتى دقيقة)</T></Row> : null}
      {error ? <T size={13} color="#C8312B">{error}</T> : null}

      {issues ? (
        issues.length === 0 ? <Card><T weight="bold" size={14}>✓ لم يجد المساعد أخطاء في أسئلة هذا الفرع.</T></Card> : (
          <View style={{ gap: 8 }}>
            {issues.map((x, i) => (
              <Card key={i} style={{ gap: 4 }}>
                <T weight="bold" size={13}>{`السؤال ${arDigits(x.n)}: ${x.problem}`}</T>
                {x.fix ? <T size={14} style={LTR} selectable>{x.fix}</T> : null}
              </Card>
            ))}
          </View>
        )
      ) : null}

      {items?.length ? (
        <View style={{ gap: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T weight="bold" size={14}>{`النتائج (${arDigits(items.length)}) — اضغط لإلغاء التحديد`}</T>
            {left != null ? <T dim size={11}>{`المتبقي اليوم: ${arDigits(left)}`}</T> : null}
          </Row>
          {items.map((it) => {
            const on = picked.includes(it.id);
            return (
              <PressScale key={it.id} onPress={() => setPicked((x) => (on ? x.filter((y) => y !== it.id) : [...x, it.id]))} scaleTo={0.98}
                accessibilityState={{ selected: on }}
                style={{ borderRadius: 14, borderWidth: 2, borderColor: on ? c.accent : c.line, backgroundColor: c.card, padding: 10, gap: 4, opacity: on ? 1 : 0.55 }}>
                <T dim size={11} weight="bold">{ITEM_LABEL[it.kind]}</T>
                <T size={14} style={LTR} lines={it.kind === 'passage' ? 6 : 4}>{describe(it)}</T>
              </PressScale>
            );
          })}
          <Button title={chosen.length ? `إدراج ${arDigits(chosen.length)} في الفرع` : 'اختر أسئلة'} icon="check" disabled={!chosen.length} onPress={() => onAdd(chosen)} />
        </View>
      ) : null}
    </Sheet>
  );
}
