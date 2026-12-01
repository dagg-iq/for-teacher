/**
 * محرّر ورقة الأسئلة: معلومات الورقة ← الأسئلة (Q1…) ← الفروع (A, B…) بدرجاتها ← العناصر.
 * حفظ تلقائي، تراجع/إعادة، مجموع حي، تحقق قبل الطباعة، لصق ذكي، بنك الأسئلة، والمساعد الذكي.
 */
import {
  arDigits, cloneFresh, distributeMarks, EXAM_GRADE_LABEL, examMarks, type ExamGrade, ITEM_LABEL, itemPreview, newItem, newPart, newQuestion,
  parsePasted, partLabel, questionLabel, questionMarks, validateExam, type ExamDoc, type ExamItem, type ExamPart, type ItemKind,
} from '@nahj/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExamAssist } from '@/components/exam-assist';
import { ItemEditor, ListInput, LTR, MarksInput } from '@/components/exam-items';
import { Icon, type IconName } from '@/components/icon';
import { Group, Pill, Stepper, ToggleRow } from '@/components/kit';
import { PressScale } from '@/components/motion';
import { Sheet, SheetItem } from '@/components/sheet';
import { Button, Card, Chip, Divider, Empty, Field, Header, IconButton, Row, Screen, T } from '@/components/ui';
import { get, insert, remove, update, useQuery } from '@/data/db';
import { createGradebookFromExam, exportExamWord } from '@/lib/exam-output';
import { Alert } from '@/lib/dialog';
import { useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';

type Loc = { q: number; p: number };

const KIND_ICON: Record<ItemKind, IconName> = {
  passage: 'book', mcq: 'list', truefalse: 'check', blank: 'minus', match: 'link', short: 'chat', rewrite: 'edit',
  order: 'sort', correct: 'check-square', dialogue: 'chat', writing: 'note', punctuate: 'edit', missing: 'grid', free: 'note',
};
const KINDS: ItemKind[] = ['passage', 'mcq', 'truefalse', 'blank', 'match', 'short', 'rewrite', 'order', 'correct', 'dialogue', 'writing', 'punctuate', 'missing', 'free'];

export default function ExamEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const row = useQuery(() => get('exams', id), [id]);
  const [doc, setDocState] = useState<ExamDoc | null>(() => (row?.doc?.questions ? row.doc : null));
  const latest = useRef<ExamDoc | null>(doc);
  latest.current = doc;
  // آخر نسخة حفظها المحرّر: أي نسخة غيرها في القاعدة جاءت من خارجه (البنك، المساعد، جهاز آخر) فنأخذها
  const savedJson = useRef<string>(row?.doc ? JSON.stringify(row.doc) : '');
  // ── تراجع/إعادة + حفظ تلقائي
  const past = useRef<ExamDoc[]>([]);
  const future = useRef<ExamDoc[]>([]);
  const lastPush = useRef(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, force] = useState(0);
  useEffect(() => {
    if (!row?.doc?.questions) return;
    const j = JSON.stringify(row.doc);
    if (!doc) { savedJson.current = j; setDocState(row.doc); return; }
    if (j === savedJson.current || j === JSON.stringify(latest.current)) return;
    // تعديل محلي لم يُحفظ بعد: لا نستبدله (يُحفظ بعد لحظة فيكون الأحدث)
    if (saveTimer.current) return;
    // تغيير من خارج المحرّر (البنك، جهاز آخر): نأخذه، ويبقى قابلاً للتراجع بخطوة واحدة
    if (latest.current) { past.current.push(latest.current); future.current = []; lastPush.current = 0; }
    savedJson.current = j; latest.current = row.doc; setDocState(row.doc);
  }, [row?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useCallback(() => {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    const d = latest.current;
    if (!d || !id) return;
    const j = JSON.stringify(d);
    if (j === savedJson.current) return; // لا تغيير: لا نكتب (كي لا نطغى على تعديلات جهاز آخر)
    savedJson.current = j;
    update('exams', id, { doc: d, total: d.total, grade: d.header.grade, title: d.header.title ? `${d.header.title} — ${EXAM_GRADE_LABEL[d.header.grade]}` : get('exams', id)?.title ?? '' } as never);
  }, [id]);
  useEffect(() => () => save(), [save]);
  const commit = useCallback((next: ExamDoc, prev: ExamDoc) => {
    const now = Date.now();
    if (now - lastPush.current > 900) { past.current.push(prev); if (past.current.length > 80) past.current.shift(); }
    lastPush.current = now;
    future.current = [];
    latest.current = next;
    setDocState(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(save, 500);
  }, [save]);
  const edit = useCallback((fn: (d: ExamDoc) => void) => {
    const prev = latest.current;
    if (!prev) return;
    const next = JSON.parse(JSON.stringify(prev)) as ExamDoc;
    fn(next);
    commit(next, prev);
  }, [commit]);
  const undo = () => {
    const prev = past.current.pop();
    if (!prev || !latest.current) return;
    future.current.push(latest.current);
    lastPush.current = 0;
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    latest.current = prev;
    setDocState(prev);
    save();
    force((x) => x + 1);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next || !latest.current) return;
    past.current.push(latest.current);
    latest.current = next;
    setDocState(next);
    save();
    force((x) => x + 1);
  };

  const [menu, setMenu] = useState(false);
  const [adding, setAdding] = useState<Loc | null>(null);
  const [pasting, setPasting] = useState<Loc | null>(null);
  const [assist, setAssist] = useState<Loc | null>(null);
  const [info, setInfo] = useState(false);

  // الحاسوب: Ctrl+Z / Ctrl+Y خارج حقول الكتابة (داخلها يبقى تراجع النص المعتاد)
  const keys = useRef({ undo: () => {}, redo: () => {} });
  keys.current = { undo, redo };
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); keys.current.undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); keys.current.redo(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  if (!row || !doc) return <Screen><Header title="الورقة" /><Empty icon="quiz" title="الورقة غير موجودة" /></Screen>;

  const sum = examMarks(doc);
  const ok = Math.abs(sum - doc.total) < 0.001;
  const issues = validateExam(doc);
  const errors = issues.filter((i) => i.level === 'error');

  const openPrint = () => { save(); router.push(`/print?kind=exam&id=${id}`); };
  const insertItems = (loc: Loc, items: ExamItem[]) => edit((d) => { d.questions[loc.q].parts[loc.p].items.push(...items); });

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Header title={doc.header.title || 'ورقة الأسئلة'} subtitle={`${EXAM_GRADE_LABEL[doc.header.grade]} · ${doc.header.subject} · من ${arDigits(doc.total)}`}
          right={(
            <Row gap={6}>
              <IconButton name="reply" label="تراجع" size={38} onPress={past.current.length ? undo : undefined} />
              <IconButton name="forward-msg" label="إعادة" size={38} onPress={future.current.length ? redo : undefined} />
              <IconButton name="more-v" label="خيارات الورقة" size={38} onPress={() => setMenu(true)} />
            </Row>
          )} />

        <InfoCard doc={doc} open={info} onToggle={() => setInfo((v) => !v)} edit={edit} />

        {doc.questions.map((q, qi) => (
          <Card key={q.id} style={{ gap: 10 }}>
            <Row>
              <View style={{ backgroundColor: '#0E3B33', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}>
                <T weight="bold" size={15} color="#FFFFFF">{questionLabel(qi)}</T>
              </View>
              <T dim size={13} style={{ flex: 1 }}>{`${arDigits(questionMarks(q))} درجة${q.optional ? ' · اختياري' : ''}`}</T>
              <IconButton name="up" label="تحريك للأعلى" size={36} onPress={qi ? () => edit((d) => { [d.questions[qi - 1], d.questions[qi]] = [d.questions[qi], d.questions[qi - 1]]; }) : undefined} />
              <IconButton name="down" label="تحريك للأسفل" size={36} onPress={qi < doc.questions.length - 1 ? () => edit((d) => { [d.questions[qi + 1], d.questions[qi]] = [d.questions[qi], d.questions[qi + 1]]; }) : undefined} />
              <IconButton name="copy" label="تكرار السؤال" size={36} onPress={() => edit((d) => { d.questions.splice(qi + 1, 0, cloneFresh(d.questions[qi])); })} />
              <IconButton name="trash" label="حذف السؤال" size={36} onPress={() => Alert.alert(`حذف ${questionLabel(qi)}؟`, 'يُحذف السؤال بكل فروعه.', [
                { text: 'إلغاء', style: 'cancel' }, { text: 'حذف', style: 'destructive', onPress: () => edit((d) => { d.questions.splice(qi, 1); }) },
              ])} />
            </Row>
            <Field value={q.title ?? ''} onChangeText={(t) => edit((d) => { d.questions[qi].title = t; })} placeholder="Question title (optional): Vocabulary" style={{ ...LTR, minHeight: 44, fontSize: 15 }} />
            {q.parts.map((p, pi) => (
              <PartCard key={p.id} part={p} label={partLabel(pi)} count={q.parts.length}
                onEdit={(fn) => edit((d) => fn(d.questions[qi].parts[pi]))}
                onMove={(dir) => edit((d) => { const ps = d.questions[qi].parts; const j = pi + dir; if (j < 0 || j >= ps.length) return; [ps[j], ps[pi]] = [ps[pi], ps[j]]; })}
                onDelete={() => edit((d) => { d.questions[qi].parts.splice(pi, 1); })}
                onAdd={() => setAdding({ q: qi, p: pi })}
                onPaste={() => setPasting({ q: qi, p: pi })}
                onAssist={() => setAssist({ q: qi, p: pi })}
                onBank={() => { save(); router.push(`/exams/bank?exam=${id}&q=${qi}&p=${pi}`); }}
                onSaveToBank={(it) => {
                  if (!itemPreview(it).replace(/[\s↔،/()]/g, '')) { toast('اكتب السؤال أولاً ثم احفظه في البنك', { tone: 'bad', icon: 'info' }); return; }
                  insert('bank_items', { kind: it.kind, body: it, grade: doc.header.grade, skill: p.title.slice(0, 60) || null, tags: [] } as never);
                  toast('حُفظ في بنك الأسئلة', { icon: 'check' });
                }} />
            ))}
            <Row gap={8}>
              <Button title="فرع جديد" icon="plus" small variant="secondary" onPress={() => edit((d) => { d.questions[qi].parts.push(newPart()); })} />
              <ToggleChip label="سؤال اختياري" value={!!q.optional} onChange={(v) => edit((d) => { d.questions[qi].optional = v; })} />
            </Row>
          </Card>
        ))}
        <Button title="سؤال جديد" icon="plus" variant="secondary" onPress={() => edit((d) => { d.questions.push(newQuestion()); })} />

        {issues.length ? (
          <Card style={{ gap: 6 }}>
            <T weight="bold" size={15}>{errors.length ? `يجب إصلاحه قبل الطباعة (${arDigits(errors.length)})` : 'ملاحظات'}</T>
            {[...errors, ...issues.filter((x) => x.level !== 'error')].slice(0, 20).map((x, i) => (
              <Row key={i} gap={8}>
                <Icon name={x.level === 'error' ? 'info' : 'flag'} size={14} color={x.level === 'error' ? '#C8312B' : '#9A6400'} />
                <T size={13} style={{ flex: 1 }}>{x.where ? `${x.text} — ` : x.text}{x.where ? <T size={13} weight="bold" style={LTR}>{x.where}</T> : null}</T>
              </Row>
            ))}
          </Card>
        ) : null}
        <View style={{ height: 96 }} />
      </Screen>

      <BottomBar sum={sum} total={doc.total} ok={ok} errors={errors.length}
        onFix={() => Alert.alert('المجموع لا يساوي الدرجة الكلية', `مجموع الفروع ${arDigits(sum)} والدرجة الكلية ${arDigits(doc.total)}. ماذا تريد؟`, [
          { text: `اجعل الدرجة الكلية ${arDigits(sum)}`, onPress: () => edit((d) => { d.total = sum; }) },
          { text: `وزّع الفروع على ${arDigits(doc.total)} بنسبها`, onPress: () => edit((d) => { Object.assign(d, distributeMarks(d)); }) },
          { text: 'إلغاء', style: 'cancel' },
        ])} onPrint={openPrint} />

      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <SheetItem icon="print" label="معاينة وطباعة (مع مفتاح الإجابة والنماذج)" onPress={() => { setMenu(false); openPrint(); }} />
        <SheetItem icon="file" label="تصدير Word (.doc)" onPress={() => { setMenu(false); save(); exportExamWord(id).catch((e) => toast(e instanceof Error ? e.message : 'تعذّر التصدير', { tone: 'bad', icon: 'info' })); }} />
        <SheetItem icon="table" label="إنشاء سجل درجات لهذا الامتحان" onPress={() => { setMenu(false); save(); createGradebookFromExam(id); }} />
        <SheetItem icon="copy" label="تكرار الورقة" onPress={() => {
          setMenu(false); save();
          const r = insert('exams', { title: `${row.title} (نسخة)`, grade: row.grade, kind: row.kind, total: doc.total, doc: cloneFresh(doc), status: 'draft', section_ids: row.section_ids ?? [] } as never);
          router.replace(`/exams/${r.id}`);
          toast('صُنعت نسخة من الورقة', { icon: 'copy' });
        }} />
        <SheetItem icon="check" label={row.status === 'ready' ? 'إرجاعها مسودة' : 'وسمها «جاهزة»'} onPress={() => { setMenu(false); save(); update('exams', id, { status: row.status === 'ready' ? 'draft' : 'ready' } as never); }} />
        <SheetItem icon="trash" label="حذف الورقة" danger onPress={() => { setMenu(false); Alert.alert('حذف الورقة؟', 'لا يمكن التراجع.', [
          { text: 'إلغاء', style: 'cancel' }, { text: 'حذف', style: 'destructive', onPress: () => { remove('exams', id); router.back(); } },
        ]); }} />
      </Sheet>

      <Sheet visible={!!adding} onClose={() => setAdding(null)}>
        <T display size={22}>إضافة عنصر</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {KINDS.map((k) => (
            <PressScale key={k} onPress={() => { const loc = adding!; setAdding(null); insertItems(loc, [newItem(k)]); }} accessibilityLabel={ITEM_LABEL[k]}
              style={{ flexBasis: '30%', flexGrow: 1, minWidth: 96, paddingVertical: 12, alignItems: 'center', gap: 6, borderRadius: 14, borderWidth: 1, borderColor: '#E6E2D9' }}>
              <Icon name={KIND_ICON[k]} size={20} color="#0B6E5E" />
              <T size={13} weight="bold" center>{ITEM_LABEL[k]}</T>
            </PressScale>
          ))}
        </View>
      </Sheet>

      {pasting ? <PasteSheet onClose={() => setPasting(null)} onAdd={(items) => { insertItems(pasting, items); setPasting(null); }} /> : null}
      {assist ? <ExamAssist doc={doc} loc={assist} onClose={() => setAssist(null)} onAdd={(items) => { insertItems(assist, items); setAssist(null); }} /> : null}
    </View>
  );
}

// ------------------------------------------------------------------ معلومات الورقة
function InfoCard({ doc, open, onToggle, edit }: { doc: ExamDoc; open: boolean; onToggle: () => void; edit: (fn: (d: ExamDoc) => void) => void }) {
  return (
    <Card style={{ gap: 10 }}>
      <PressScale onPress={onToggle} accessibilityLabel="معلومات الورقة" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Icon name="settings" size={18} color="#0B6E5E" />
        <View style={{ flex: 1 }}>
          <T weight="bold" size={15}>معلومات الورقة</T>
          <T dim size={12} lines={1}>{[doc.header.title, doc.header.section, doc.header.duration, doc.instructions].filter(Boolean).join(' · ')}</T>
        </View>
        <Icon name={open ? 'up' : 'down'} size={18} color="#8A9591" />
      </PressScale>
      {open ? (
        <View style={{ gap: 10 }}>
          <Field label="عنوان الامتحان" value={doc.header.title} onChangeText={(t) => edit((d) => { d.header.title = t; })} />
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {(['int1', 'int2', 'int3'] as ExamGrade[]).map((g) => <Chip key={g} small label={EXAM_GRADE_LABEL[g]} active={doc.header.grade === g} onPress={() => edit((d) => { d.header.grade = g; })} />)}
          </Row>
          <Row gap={8}>
            <View style={{ flex: 1 }}><Field label="المادة" value={doc.header.subject} onChangeText={(t) => edit((d) => { d.header.subject = t; })} style={LTR} /></View>
            <View style={{ flex: 1 }}><Field label="الشعبة/الصف" value={doc.header.section ?? ''} onChangeText={(t) => edit((d) => { d.header.section = t; })} /></View>
          </Row>
          <Row gap={8}>
            <View style={{ flex: 1 }}><Field label="الزمن" value={doc.header.duration ?? ''} onChangeText={(t) => edit((d) => { d.header.duration = t; })} placeholder="One Hour" style={LTR} /></View>
            <View style={{ flex: 1 }}><Field label="التاريخ" value={doc.header.date ?? ''} onChangeText={(t) => edit((d) => { d.header.date = t; })} placeholder="  /  /2026" style={LTR} /></View>
          </Row>
          <Field label="التعليمات" value={doc.instructions} onChangeText={(t) => edit((d) => { d.instructions = t; })} placeholder="Note: Answer all questions." multiline style={{ ...LTR, minHeight: 64 }} />
          <Field label="الخاتمة" value={doc.footer} onChangeText={(t) => edit((d) => { d.footer = t; })} placeholder="Good Luck" style={LTR} />
          <ToggleRow title="سطر الطالب" subtitle="الاسم … الصف … الرقم" value={doc.header.studentLine} onChange={(v) => edit((d) => { d.header.studentLine = v; })} />
          <Divider />
          <Row style={{ justifyContent: 'space-between' }}>
            <T weight="bold" size={14}>الدرجة الكلية</T>
            <MarksInput value={doc.total} onChange={(v) => edit((d) => { d.total = v; })} max={300} />
          </Row>
          <Button title="وزّع الدرجات على الفروع بنسبها" icon="refresh" small variant="secondary" onPress={() => edit((d) => { Object.assign(d, distributeMarks(d)); })} />
        </View>
      ) : null}
    </Card>
  );
}

function ToggleChip({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const { c } = useTheme();
  return (
    <PressScale onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }}
      style={{ height: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: value ? c.accent : c.line, backgroundColor: value ? c.soft : 'transparent', justifyContent: 'center' }}>
      <T size={13} weight="bold" color={value ? c.accent : c.ink2}>{label}</T>
    </PressScale>
  );
}

// ------------------------------------------------------------------ الفرع
function PartCard({ part, label, count, onEdit, onMove, onDelete, onAdd, onPaste, onAssist, onBank, onSaveToBank }: {
  part: ExamPart; label: string; count: number;
  onEdit: (fn: (p: ExamPart) => void) => void; onMove: (dir: -1 | 1) => void; onDelete: () => void;
  onAdd: () => void; onPaste: () => void; onAssist: () => void; onBank: () => void; onSaveToBank: (it: ExamItem) => void;
}) {
  const { c } = useTheme();
  const hasBlank = part.items.some((i) => i.kind === 'blank');
  const onlyMcq = part.items.length > 0 && part.items.every((i) => i.kind === 'mcq');
  const answerable = part.items.filter((i) => i.kind !== 'passage' && i.kind !== 'free').length;
  let n = 0;
  return (
    <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: 16, padding: 12, gap: 10, backgroundColor: c.bg }}>
      <Row gap={6}>
        <T weight="bold" size={16} color={c.accent} style={LTR}>{`${label})`}</T>
        <View style={{ flex: 1 }} />
        <MarksInput value={part.marks} onChange={(v) => onEdit((p) => { p.marks = v; })} />
      </Row>
      <Field value={part.title} onChangeText={(t) => onEdit((p) => { p.title = t; })} placeholder="Instruction: Choose the correct word." style={{ ...LTR, minHeight: 44, fontSize: 15 }} />
      {hasBlank || part.box ? (
        <View style={{ gap: 4 }}>
          <ListInput value={part.box ?? []} onChange={(box) => onEdit((p) => { p.box = box; })} placeholder="Word box (optional): goes, went, gone" />
          <T dim size={12}>صندوق الكلمات — افصل بينها بفاصلة</T>
        </View>
      ) : null}
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {answerable > 1 ? (
          <Row gap={6}>
            <T size={12} dim>أجب عن</T>
            <Stepper value={part.answerOnly ?? 0} onChange={(v) => onEdit((p) => { p.answerOnly = v || undefined; })} min={0} max={answerable} format={(v) => (v ? arDigits(v) : 'الكل')} />
          </Row>
        ) : null}
        {onlyMcq ? <ToggleChip label="عمودان" value={part.columns === 2} onChange={(v) => onEdit((p) => { p.columns = v ? 2 : 1; })} /> : null}
      </Row>

      {part.items.map((it, ii) => {
        const num = it.kind === 'passage' || it.kind === 'free' ? null : ++n;
        return (
          <View key={it.id} style={{ backgroundColor: c.card, borderRadius: 14, padding: 10, gap: 8, borderWidth: 1, borderColor: c.line }}>
            <Row gap={4}>
              {num ? <T weight="bold" size={13} color={c.ink2}>{`${arDigits(num)}.`}</T> : null}
              <Pill small label={ITEM_LABEL[it.kind]} tone="neutral" />
              <View style={{ flex: 1 }} />
              <IconButton name="up" label="للأعلى" size={36} onPress={ii ? () => onEdit((p) => { [p.items[ii - 1], p.items[ii]] = [p.items[ii], p.items[ii - 1]]; }) : undefined} />
              <IconButton name="down" label="للأسفل" size={36} onPress={ii < part.items.length - 1 ? () => onEdit((p) => { [p.items[ii + 1], p.items[ii]] = [p.items[ii], p.items[ii + 1]]; }) : undefined} />
              <IconButton name="copy" label="تكرار" size={36} onPress={() => onEdit((p) => { p.items.splice(ii + 1, 0, cloneFresh(p.items[ii])); })} />
              <IconButton name="star" label="حفظ في البنك" size={36} onPress={() => onSaveToBank(it)} />
              <View style={{ width: 8 }} />
              <IconButton name="trash" label="حذف" size={36} onPress={() => { onEdit((p) => { p.items.splice(ii, 1); }); toast('حُذف العنصر — يمكنك التراجع ↶', { icon: 'trash' }); }} />
            </Row>
            <ItemEditor item={it} onChange={(next) => onEdit((p) => { p.items[ii] = next; })} />
          </View>
        );
      })}
      {!part.items.length ? <T dim size={13} center>لا عناصر بعد — أضف عنصراً أو الصق أسئلة جاهزة</T> : null}

      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        <Button title="عنصر" icon="plus" small onPress={onAdd} />
        <Button title="لصق" icon="copy" small variant="secondary" onPress={onPaste} />
        <Button title="من البنك" icon="table" small variant="secondary" onPress={onBank} />
        <Button title="مساعد ذكي" icon="sparkle" small variant="secondary" onPress={onAssist} />
        <View style={{ flex: 1 }} />
        <IconButton name="up" label="تحريك الفرع للأعلى" size={36} onPress={() => onMove(-1)} />
        <IconButton name="down" label="تحريك الفرع للأسفل" size={36} onPress={() => onMove(1)} />
        {count > 1 || part.items.length === 0 ? <IconButton name="trash" label="حذف الفرع" size={36} onPress={() => Alert.alert(`حذف الفرع ${label}؟`, '', [
          { text: 'إلغاء', style: 'cancel' }, { text: 'حذف', style: 'destructive', onPress: onDelete },
        ])} /> : null}
      </Row>
    </View>
  );
}

// ------------------------------------------------------------------ الشريط السفلي: المجموع والطباعة
function BottomBar({ sum, total, ok, errors, onFix, onPrint }: { sum: number; total: number; ok: boolean; errors: number; onFix: () => void; onPrint: () => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 10, paddingTop: 10, paddingHorizontal: 16, backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.line }}>
      <Row gap={10} style={{ maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={15} color={ok ? c.accent : '#C8312B'}>{`المجموع ${arDigits(sum)} من ${arDigits(total)}`}</T>
          <T dim size={12}>{ok ? (errors ? `${arDigits(errors)} ملاحظة يجب إصلاحها` : 'الورقة سليمة') : sum < total ? `ينقص ${arDigits(+(total - sum).toFixed(2))}` : `يزيد ${arDigits(+(sum - total).toFixed(2))}`}</T>
        </View>
        {!ok ? <Button title="اجعله صحيحاً" small variant="secondary" onPress={onFix} /> : null}
        <Button title="معاينة وطباعة" icon="print" small onPress={onPrint} />
      </Row>
    </View>
  );
}

// ------------------------------------------------------------------ اللصق الذكي
function PasteSheet({ onClose, onAdd }: { onClose: () => void; onAdd: (items: ExamItem[]) => void }) {
  const [text, setText] = useState('');
  const items = text.trim() ? parsePasted(text) : [];
  const counts = items.reduce<Record<string, number>>((m, i) => { m[ITEM_LABEL[i.kind]] = (m[ITEM_LABEL[i.kind]] ?? 0) + 1; return m; }, {});
  return (
    <Sheet visible onClose={onClose}>
      <T display size={22}>لصق أسئلة جاهزة</T>
      <T dim size={13}>الصق الأسئلة كما هي من واتساب أو ملف، وأتعرّف على نوعها تلقائياً:</T>
      <View style={{ gap: 2 }}>
        {[['اختيار من متعدد', 'a) b) c)  أو  أ) ب) ج)'], ['الإجابة الصحيحة', '*  بعد الخيار، أو سطر  Answer: b'], ['أكمل الفراغ', '___  أو  ……'], ['صح/خطأ', '(T/F)  أو  (T) / (F)'], ['أعد الكتابة', '(Passive)  في آخر الجملة']].map(([a, b]) => (
          <Row key={a} gap={6}><T dim size={12}>{`• ${a}:`}</T><T size={12} weight="bold" style={LTR}>{b}</T></Row>
        ))}
      </View>
      <Field value={text} onChangeText={setText} multiline placeholder={'1- He ___ a teacher.\na) is *\nb) are\nc) am\n2- She …… (go) to school every day.'} style={{ ...LTR, minHeight: 180 }} />
      {items.length ? (
        <View style={{ gap: 4 }}>
          <T weight="bold" size={14}>{`سيُضاف ${arDigits(items.length)} عنصر: ${Object.entries(counts).map(([k, v]) => `${k} ${arDigits(v)}`).join('، ')}`}</T>
          {items.slice(0, 30).map((i, k) => (
            <Row key={i.id} gap={6} style={{ alignItems: 'flex-start' }}>
              <T size={11} weight="bold" color="#0B6E5E">{`${arDigits(k + 1)}. ${ITEM_LABEL[i.kind]}`}</T>
              <T dim size={12} lines={2} style={{ ...LTR, flex: 1 }}>{itemPreview(i)}{i.kind === 'mcq' && i.answer < 0 ? '   ⚠ no answer' : ''}</T>
            </Row>
          ))}
          {items.some((i) => i.kind === 'mcq' && i.answer < 0) ? <T size={12} color="#9A6400">بعض أسئلة الاختيار بلا إجابة محددة — حدّدها بعد الإضافة بالضغط على الحرف.</T> : null}
        </View>
      ) : null}
      <Button title="إضافة" icon="check" disabled={!items.length} onPress={() => onAdd(items)} style={{ marginTop: 8 }} />
    </Sheet>
  );
}
