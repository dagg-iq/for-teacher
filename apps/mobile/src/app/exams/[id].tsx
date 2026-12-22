/**
 * محرّر ورقة الأسئلة.
 * الحاسوب: ثلاث لوحات — المخطّط والدرجات والملاحظات | المحرّر | الورقة الحية.
 * الهاتف: تبويبات «تحرير | الورقة | الملخص» مع شريط سفلي للمجموع والطباعة.
 * العناصر مطويّة سطراً واحداً وتُفتح بنقرة، والإضافة السريعة والفروع الجاهزة والنقل والتراجع بنقرة.
 */
import {
  arDigits, cloneFresh, EXAM_GRADE_LABEL, examMarks, isEmptyItem, moveItem, movePart, newItem, newPart, newQuestion, partFromPreset,
  questionLabel, updatePart, updateQuestion, validateExam, type ExamDoc, type ExamIssue, type ExamItem, type ExamLoc,
} from '@nahj/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExamAssist } from '@/components/exam-assist';
import { QuestionBlock, SmallBtn, type EditorApi, type ItemLoc, type PartLoc } from '@/components/exam/blocks';
import { IssuesList, LivePaper, MarksSummary, Outline, Pane } from '@/components/exam/panels';
import { KindSheet, MoveSheet, PasteSheet, PresetSheet, SettingsSheet } from '@/components/exam/sheets';
import { useExamDoc } from '@/components/exam/use-exam-doc';
import { Icon } from '@/components/icon';
import { KeyboardView, PressScale } from '@/components/motion';
import { Sheet, SheetItem } from '@/components/sheet';
import { Button, Empty, Header, IconButton, Row, Screen, Segmented, T } from '@/components/ui';
import { insert, update, where } from '@/data/db';
import { Alert } from '@/lib/dialog';
import { createGradebookFromExam, exportExamWord } from '@/lib/exam-output';
import { useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { removeWithUndo } from '@/lib/undo';

type Tab = 'edit' | 'paper' | 'summary';

export default function ExamEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const roomy = width >= 1280;
  const { row, doc, edit, undo, redo, save, saveState, canUndo, canRedo, current } = useExamDoc(id);

  const [tab, setTab] = useState<Tab>('edit');
  const [openId, setOpenId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [showPaper, setShowPaper] = useState(true);
  const [menu, setMenu] = useState(false);
  const [settings, setSettingsOpen] = useState(false);
  const [kindFor, setKindFor] = useState<PartLoc | null>(null);
  const [presetFor, setPresetFor] = useState<number | 'new' | null>(null);
  const [pasteFor, setPasteFor] = useState<PartLoc | null>(null);
  const [assistFor, setAssistFor] = useState<PartLoc | null>(null);
  const [moving, setMoving] = useState<{ item?: ItemLoc; part?: PartLoc } | null>(null);

  // ── مواضع الكتل للانتقال إليها
  const scroll = useRef<ScrollView | null>(null);
  const pos = useRef(new Map<string, number>());
  const pending = useRef<{ q: number; partId?: string; itemId?: string } | null>(null);
  const scrollTo = useCallback((t: { q: number; partId?: string; itemId?: string }) => {
    const qy = pos.current.get(`q:${t.q}`);
    if (qy == null) return;
    const py = t.partId ? (pos.current.get(`p:${t.partId}`) ?? 0) + 60 : 0;
    const iy = t.itemId ? (pos.current.get(`i:${t.itemId}`) ?? 0) + 150 : 0;
    scroll.current?.scrollTo({ y: Math.max(0, qy + py + iy - 12), animated: true });
  }, []);

  const jump = useCallback((loc: ExamLoc, itemId?: string) => {
    const d = current();
    if (!d) return;
    const q = d.questions[loc.q];
    if (!q) return;
    setTab('edit');
    setCollapsed((s) => { if (!s.has(q.id)) return s; const n = new Set(s); n.delete(q.id); return n; });
    const it = itemId ?? (loc.i != null ? q.parts[loc.p]?.items[loc.i]?.id : undefined);
    if (it) setOpenId(it);
    pending.current = { q: loc.q, partId: q.parts[loc.p]?.id, itemId: it };
    setTimeout(() => { if (pending.current) { scrollTo(pending.current); pending.current = null; } }, 120);
  }, [current, scrollTo]);

  // ── أفعال المحرّر (كائن ثابت تعتمد عليه الكتل المُذكّرة)
  const undoRef = useRef(undo);
  undoRef.current = undo;
  const api = useMemo<EditorApi>(() => ({
    edit,
    open: setOpenId,
    addItems: (loc, kind, count = 1) => {
      const items = Array.from({ length: Math.max(1, count) }, () => newItem(kind));
      edit((d) => updatePart(d, loc.q, loc.p, (p) => ({ ...p, items: [...p.items, ...items] })));
      setOpenId(items[0].id);
    },
    askKind: setKindFor,
    askPaste: setPasteFor,
    askAssist: setAssistFor,
    askBank: (loc) => { save(); router.push(`/exams/bank?exam=${id}&q=${loc.q}&p=${loc.p}`); },
    askMoveItem: (loc) => setMoving({ item: loc }),
    askMovePart: (loc) => setMoving({ part: loc }),
    askPreset: (q) => setPresetFor(q),
    saveToBank: (it, part) => {
      if (isEmptyItem(it)) { toast('اكتب السؤال أولاً ثم احفظه في البنك', { tone: 'bad', icon: 'info' }); return; }
      const sig = JSON.stringify({ ...it, id: '' });
      if (where('bank_items', (b) => JSON.stringify({ ...(b.body as ExamItem), id: '' }) === sig).length) { toast('هذا السؤال محفوظ في البنك مسبقاً', { icon: 'star' }); return; }
      const grade = current()?.header.grade ?? 'int1';
      insert('bank_items', { kind: it.kind, body: it, grade, skill: part.title.slice(0, 60) || null, tags: [] } as never);
      toast('حُفظ في بنك الأسئلة ★', { icon: 'check' });
    },
    removeItem: (loc) => {
      edit((d) => updatePart(d, loc.q, loc.p, (p) => ({ ...p, items: p.items.filter((_, k) => k !== loc.i) })));
      setOpenId(null);
      toast('حُذف العنصر', { icon: 'trash', action: { label: 'تراجع', onPress: () => undoRef.current() } });
    },
    removePart: (loc) => {
      edit((d) => updateQuestion(d, loc.q, (q) => ({ ...q, parts: q.parts.filter((_, k) => k !== loc.p) })));
      toast('حُذف الفرع', { icon: 'trash', action: { label: 'تراجع', onPress: () => undoRef.current() } });
    },
    removeQuestion: (qi) => {
      edit((d) => ({ ...d, questions: d.questions.filter((_, k) => k !== qi) }));
      toast(`حُذف ${questionLabel(qi)}`, { icon: 'trash', action: { label: 'تراجع', onPress: () => undoRef.current() } });
    },
    layout: (key, y) => { pos.current.set(key, y); },
  }), [edit, save, id, current]);

  const onCollapse = useCallback((qid: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(qid)) n.delete(qid); else n.add(qid); return n; }), []);

  // ── الملاحظات: مرة لكل تغيير في الورقة، ومفهرسة بالعنصر والفرع
  const issues = useMemo(() => (doc ? validateExam(doc) : []), [doc]);
  const issueMap = useMemo(() => {
    const m = new Map<string, ExamIssue[]>();
    if (!doc) return m;
    for (const x of issues) {
      const k = x.itemId ?? (x.loc ? doc.questions[x.loc.q]?.parts[x.loc.p]?.id : undefined);
      if (!k) continue;
      m.set(k, [...(m.get(k) ?? []), x]);
    }
    return m;
  }, [issues, doc]);
  const errors = issues.filter((i) => i.level === 'error').length;
  const sigs = useMemo(() => {
    const m = new Map<number, string>();
    for (const x of issues) if (x.loc) m.set(x.loc.q, `${m.get(x.loc.q) ?? ''}|${x.itemId ?? x.loc.p}:${x.text}`);
    return m;
  }, [issues]);

  const openPrint = useCallback(() => { save(); router.push(`/print?kind=exam&id=${id}`); }, [save, id]);

  // ── اختصارات الحاسوب
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e: KeyboardEvent) => {
    const d = current();
    if (!d) return;
    const t = e.target as HTMLElement | null;
    const inField = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const at = openId ? findItem(d, openId) : null;
    if (mod && k === 'p') { e.preventDefault(); openPrint(); return; }
    if (mod && !inField && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
    if (mod && !inField && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
    if (e.key === 'Escape' && openId) { setOpenId(null); return; }
    if (!at) return;
    if (mod && e.key === 'Enter') {
      e.preventDefault();
      const kind = d.questions[at.q].parts[at.p].items[at.i].kind;
      const it = newItem(kind === 'passage' ? 'short' : kind);
      edit((x) => updatePart(x, at.q, at.p, (p) => { const items = [...p.items]; items.splice(at.i + 1, 0, it); return { ...p, items }; }));
      setOpenId(it.id);
    } else if (mod && k === 'd') {
      e.preventDefault();
      const copy = cloneFresh(d.questions[at.q].parts[at.p].items[at.i]);
      edit((x) => updatePart(x, at.q, at.p, (p) => { const items = [...p.items]; items.splice(at.i + 1, 0, copy); return { ...p, items }; }));
      setOpenId(copy.id);
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const j = at.i + (e.key === 'ArrowUp' ? -1 : 1);
      edit((x) => updatePart(x, at.q, at.p, (p) => (j < 0 || j >= p.items.length ? p : { ...p, items: swap(p.items, at.i, j) })));
    }
  };
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const h = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  if (!row || !doc) return <Screen><Header title="الورقة" /><Empty icon="quiz" title="الورقة غير موجودة" /></Screen>;

  const sum = examMarks(doc);
  const ok = Math.abs(sum - doc.total) < 0.001;

  // ── المحرّر
  const editor = (
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: wide ? 18 : 14, paddingBottom: wide ? 60 : 120, gap: 12, maxWidth: 820, width: '100%', alignSelf: 'center' }}>
      <PaperHeaderCard doc={doc} onPress={() => setSettingsOpen(true)} />
      {doc.questions.map((q, qi) => (
        <QuestionBlock key={q.id} q={q} qi={qi} count={doc.questions.length} api={api} issues={issueMap} sig={sigs.get(qi) ?? ''}
          openId={openId && q.parts.some((p) => p.items.some((it) => it.id === openId)) ? openId : null}
          collapsed={collapsed.has(q.id)} onCollapse={onCollapse} />
      ))}
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Button title="سؤال جديد" icon="plus" onPress={() => setPresetFor('new')} style={{ flex: 1 }} />
        <Button title="لصق ورقة كاملة" icon="copy" variant="secondary" onPress={() => setPasteFor({ q: Math.max(0, doc.questions.length - 1), p: 0 })} style={{ flex: 1 }} />
      </Row>
      {doc.questions.length > 1 ? (
        <Row gap={8} style={{ justifyContent: 'center' }}>
          <SmallBtn icon="up" label="طيّ الكل" onPress={() => setCollapsed(new Set(doc.questions.map((q) => q.id)))} />
          <SmallBtn icon="down" label="فتح الكل" onPress={() => setCollapsed(new Set())} />
        </Row>
      ) : null}
    </ScrollView>
  );

  const top = (
    <TopBar title={doc.header.title || 'ورقة الأسئلة'} subtitle={`${EXAM_GRADE_LABEL[doc.header.grade]} · ${doc.header.subject} · من ${arDigits(doc.total)}`}
      saveState={saveState} canUndo={canUndo} canRedo={canRedo} onUndo={undo} onRedo={redo}
      onSettings={() => setSettingsOpen(true)} onMenu={() => setMenu(true)} onPrint={openPrint} wide={wide}
      paperToggle={wide ? { on: showPaper, toggle: () => setShowPaper((v) => !v) } : undefined} />
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
      {top}
      {wide ? (
        <View style={{ flex: 1, flexDirection: 'row', gap: 14, paddingHorizontal: 14, paddingBottom: 14 }}>
          <View style={{ width: roomy ? 300 : 260, gap: 12 }}>
            <Pane title="الدرجات" scroll={false}><MarksSummary doc={doc} edit={edit} /></Pane>
            <Pane title="المخطّط"><Outline doc={doc} issues={issues} onJump={jump} /></Pane>
            <Pane title={errors ? `ملاحظات (${arDigits(issues.length)})` : 'ملاحظات'}><IssuesList issues={issues} onJump={jump} /></Pane>
          </View>
          <KeyboardView style={{ flex: 1.3 }}>{editor}</KeyboardView>
          {showPaper ? <View style={{ flex: 1, minWidth: 360, maxWidth: roomy ? 620 : 460 }}><LivePaper doc={doc} examId={id} /></View> : null}
        </View>
      ) : (
        <>
          <View style={{ paddingHorizontal: 14, paddingBottom: 8 }}>
            <Segmented options={[{ key: 'edit', label: 'تحرير' }, { key: 'paper', label: 'الورقة' }, { key: 'summary', label: errors ? `الملخص • ${arDigits(errors)}` : 'الملخص' }]} value={tab} onChange={setTab} />
          </View>
          {tab === 'edit' ? <KeyboardView style={{ flex: 1 }} bottomInset={insets.bottom}>{editor}</KeyboardView> : null}
          {tab === 'paper' ? <View style={{ flex: 1, padding: 12, paddingBottom: 90 }}><LivePaper doc={doc} examId={id} /></View> : null}
          {tab === 'summary' ? (
            <ScrollView contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 110 }}>
              <Pane title="الدرجات" scroll={false}><MarksSummary doc={doc} edit={edit} /></Pane>
              <Pane title="المخطّط — اضغط للانتقال" scroll={false}><Outline doc={doc} issues={issues} onJump={jump} /></Pane>
              <Pane title="الملاحظات" scroll={false}><IssuesList issues={issues} onJump={jump} limit={60} /></Pane>
            </ScrollView>
          ) : null}
          <BottomBar sum={sum} total={doc.total} ok={ok} errors={errors} notes={issues.length - errors} onSummary={() => setTab('summary')} onPrint={openPrint} />
        </>
      )}

      {/* ── اللوحات */}
      {kindFor ? <KindSheet onClose={() => setKindFor(null)} onPick={(k, n) => { const loc = kindFor; setKindFor(null); api.addItems(loc, k, n); }} /> : null}
      {presetFor != null ? (
        <PresetSheet forNewQuestion={presetFor === 'new'} onClose={() => setPresetFor(null)}
          onPick={(ps) => {
            const part = partFromPreset(ps);
            const target = presetFor;
            setPresetFor(null);
            if (target === 'new') {
              const q = newQuestion([part]);
              edit((d) => ({ ...d, questions: [...d.questions, q] }));
              toast('أُضيف سؤال جديد — الدرجات تحتاج توزيعاً؟ انظر الملخص', { icon: 'check' });
            } else edit((d) => updateQuestion(d, target, (q) => ({ ...q, parts: [...q.parts, part] })));
            setOpenId(part.items.find((i) => i.kind !== 'passage')?.id ?? part.items[0]?.id ?? null);
          }}
          onEmpty={() => {
            const target = presetFor;
            setPresetFor(null);
            if (target === 'new') edit((d) => ({ ...d, questions: [...d.questions, newQuestion()] }));
            else edit((d) => updateQuestion(d, target, (q) => ({ ...q, parts: [...q.parts, newPart()] })));
          }} />
      ) : null}
      {pasteFor ? (
        <PasteSheet onClose={() => setPasteFor(null)}
          onAddItems={(items) => { const loc = pasteFor; setPasteFor(null); if (doc.questions[loc.q]?.parts[loc.p]) edit((d) => updatePart(d, loc.q, loc.p, (p) => ({ ...p, items: [...p.items, ...items] }))); else edit((d) => ({ ...d, questions: [...d.questions, newQuestion([newPart('', 0, items)])] })); toast(`أُضيف ${arDigits(items.length)} عنصر`, { icon: 'check' }); }}
          onAddPaper={(qs, replace) => {
            setPasteFor(null);
            edit((d) => ({ ...d, questions: replace ? qs : [...d.questions, ...qs] }));
            toast(replace ? 'استُبدلت الأسئلة بالورقة الملصوقة' : `أُضيف ${arDigits(qs.length)} سؤال`, { icon: 'check', action: { label: 'تراجع', onPress: () => undoRef.current() } });
          }} />
      ) : null}
      {moving ? (
        <MoveSheet doc={doc} from={moving} onClose={() => setMoving(null)} onMove={(to) => {
          const m = moving;
          setMoving(null);
          if (m.item) { edit((d) => moveItem(d, m.item!, to)); toast(`نُقل إلى ${questionLabel(to.q)} ${String.fromCharCode(65 + to.p)})`, { icon: 'check' }); }
          else if (m.part) { edit((d) => movePart(d, m.part!, to.q)); toast(`نُقل الفرع إلى ${questionLabel(to.q)}`, { icon: 'check' }); }
        }} />
      ) : null}
      {assistFor ? <ExamAssist doc={doc} loc={assistFor} onClose={() => setAssistFor(null)} onAdd={(items) => { const loc = assistFor; setAssistFor(null); edit((d) => updatePart(d, loc.q, loc.p, (p) => ({ ...p, items: [...p.items, ...items] }))); }} /> : null}
      {settings ? (
        <SettingsSheet doc={doc} edit={edit} sectionIds={row.section_ids ?? []} onClose={() => setSettingsOpen(false)}
          onSections={(ids) => update('exams', id, { section_ids: ids } as never)} />
      ) : null}

      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <SheetItem icon="print" label="معاينة وطباعة (النماذج A–D ومفتاح الإجابة)" onPress={() => { setMenu(false); openPrint(); }} />
        <SheetItem icon="settings" label="إعدادات الورقة (الترويسة، الشعب، الدرجة الكلية)" onPress={() => { setMenu(false); setSettingsOpen(true); }} />
        <SheetItem icon="file" label="تصدير Word (.doc)" onPress={() => { setMenu(false); save(); exportExamWord(id).catch((e) => toast(e instanceof Error ? e.message : 'تعذّر التصدير', { tone: 'bad', icon: 'info' })); }} />
        <SheetItem icon="table" label="إنشاء سجل درجات لهذا الامتحان" onPress={() => { setMenu(false); save(); createGradebookFromExam(id); }} />
        <SheetItem icon="copy" label="تكرار الورقة" onPress={() => {
          setMenu(false); save();
          const base = row.title.replace(/\s*\(نسخة\)$/, '');
          const r = insert('exams', { title: `${base} (نسخة)`, grade: row.grade, kind: row.kind, total: doc.total, doc: cloneFresh(doc), status: 'draft', section_ids: row.section_ids ?? [] } as never);
          router.replace(`/exams/${r.id}`);
          toast('صُنعت نسخة من الورقة', { icon: 'copy' });
        }} />
        <SheetItem icon="check" label={row.status === 'ready' ? 'إرجاعها مسودة' : 'وسمها «جاهزة»'} onPress={() => { setMenu(false); save(); update('exams', id, { status: row.status === 'ready' ? 'draft' : 'ready' } as never); }} />
        <SheetItem icon="trash" label="حذف الورقة" danger onPress={() => { setMenu(false); Alert.alert('حذف الورقة؟', 'تُحذف الورقة بكل أسئلتها.', [
          { text: 'إلغاء', style: 'cancel' }, { text: 'حذف', style: 'destructive', onPress: () => { removeWithUndo('exams', id, 'حُذفت الورقة'); router.back(); } },
        ]); }} />
      </Sheet>
    </View>
  );
}

const swap = <T,>(a: T[], i: number, j: number) => { const x = [...a]; [x[i], x[j]] = [x[j], x[i]]; return x; };
function findItem(d: ExamDoc, itemId: string): ItemLoc | null {
  for (let q = 0; q < d.questions.length; q++) for (let p = 0; p < d.questions[q].parts.length; p++) {
    const i = d.questions[q].parts[p].items.findIndex((it) => it.id === itemId);
    if (i >= 0) return { q, p, i };
  }
  return null;
}

// ------------------------------------------------------------------ الشريط العلوي
function TopBar({ title, subtitle, saveState, canUndo, canRedo, onUndo, onRedo, onSettings, onMenu, onPrint, wide, paperToggle }: {
  title: string; subtitle: string; saveState: 'saved' | 'dirty' | 'saving'; canUndo: boolean; canRedo: boolean;
  onUndo: () => void; onRedo: () => void; onSettings: () => void; onMenu: () => void; onPrint: () => void; wide: boolean;
  paperToggle?: { on: boolean; toggle: () => void };
}) {
  const { c } = useTheme();
  const saved = saveState === 'saved';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8 }}>
      <IconButton name="back" label="رجوع" size={40} onPress={() => (router.canGoBack() ? router.back() : router.replace('/exams'))} />
      <PressScale onPress={onSettings} style={{ flex: 1, minWidth: 0 }} accessibilityLabel="إعدادات الورقة">
        <T weight="bold" size={wide ? 18 : 16} lines={1}>{title}</T>
        <Row gap={6}>
          <T dim size={12} lines={1} style={{ flexShrink: 1 }}>{subtitle}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Icon name={saved ? 'check' : 'cloud'} size={11} color={saved ? c.accent : c.ink3} />
            <T size={11} color={saved ? c.accent : c.ink3}>{saved ? 'محفوظ' : 'يحفظ…'}</T>
          </View>
        </Row>
      </PressScale>
      <View style={{ opacity: canUndo ? 1 : 0.35 }}><IconButton name="reply" label="تراجع" size={40} onPress={canUndo ? onUndo : undefined} /></View>
      <View style={{ opacity: canRedo ? 1 : 0.35 }}><IconButton name="forward-msg" label="إعادة" size={40} onPress={canRedo ? onRedo : undefined} /></View>
      {wide ? <IconButton name="settings" label="إعدادات الورقة" size={40} onPress={onSettings} /> : null}
      {paperToggle ? <IconButton name="file" label={paperToggle.on ? 'إخفاء الورقة' : 'إظهار الورقة'} size={40} filled={paperToggle.on} onPress={paperToggle.toggle} /> : null}
      <IconButton name="more" label="خيارات الورقة" size={40} onPress={onMenu} />
      {wide ? <Button title="طباعة" icon="print" small onPress={onPrint} /> : null}
    </View>
  );
}

/** بطاقة الترويسة أعلى المحرّر (تفتح الإعدادات) */
function PaperHeaderCard({ doc, onPress }: { doc: ExamDoc; onPress: () => void }) {
  const { c } = useTheme();
  const h = doc.header;
  return (
    <PressScale onPress={onPress} scaleTo={0.99} accessibilityLabel="إعدادات الورقة"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 20, backgroundColor: c.card, borderWidth: 1, borderColor: c.line }}>
      <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="quiz" size={20} color={c.accent} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="bold" size={15} lines={1}>{h.title || 'بلا عنوان'}</T>
        <T dim size={12} lines={1} style={{ writingDirection: 'ltr', textAlign: 'right' }}>{[h.subject, h.duration, h.date, doc.instructions].filter(Boolean).join(' · ') || 'اضغط لإضافة الزمن والتاريخ والتعليمات'}</T>
      </View>
      <Icon name="settings" size={18} color={c.ink3} />
    </PressScale>
  );
}

// ------------------------------------------------------------------ الشريط السفلي (الهاتف)
function BottomBar({ sum, total, ok, errors, notes, onSummary, onPrint }: { sum: number; total: number; ok: boolean; errors: number; notes: number; onSummary: () => void; onPrint: () => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 10, paddingTop: 10, paddingHorizontal: 16, backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.line }}>
      <Row gap={10}>
        <PressScale onPress={onSummary} style={{ flex: 1 }} accessibilityLabel="ملخص الدرجات">
          <T weight="bold" size={15} color={ok ? c.accent : '#C8312B'}>{`المجموع ${arDigits(sum)} من ${arDigits(total)}`}</T>
          <T dim size={12}>{ok ? (errors ? `${arDigits(errors)} يجب إصلاحه — اضغط لعرضه` : notes ? `${arDigits(notes)} ملاحظة — اضغط لعرضها` : 'الورقة سليمة ✓') : sum < total ? `ينقص ${arDigits(+(total - sum).toFixed(2))} — اضغط للتوزيع` : `يزيد ${arDigits(+(sum - total).toFixed(2))} — اضغط للتوزيع`}</T>
        </PressScale>
        <Button title="طباعة" icon="print" small onPress={onPrint} />
      </Row>
    </View>
  );
}


