import {
  arDigits, chooseHeard, formatPercent, formatScore, isAmbiguous, isConfident, MARK_LABEL, NUMBER_HINTS, ORDERED_HINTS, parseCommand,
  type GradeColumn, type GradeMark, type NameCandidate, type Student, countStudents } from '@nahj/shared';
import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, ScrollView, TextInput, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/icon';
import { Pill, ToggleRow } from '@/components/kit';
import { PressScale, tap } from '@/components/motion';
import { Sheet } from '@/components/sheet';
import { SubjectBar, useSubject } from '@/components/subject-bar';
import { Button, Card, Chip, Empty, Header, IconButton, Row, Screen, Segmented, T } from '@/components/ui';
import { get, setPrefs, useQuery, useSettings } from '@/data/db';
import { getGrade, setGrade } from '@/data/grades';
import { allSections, gradebooksOf, sectionLabel, studentsOf, subjectOf } from '@/data/queries';
import { pickEngine, speechAvailable, useRecognizer } from '@/lib/speech';
import { IS_DESKTOP } from '@/lib/config';
import { listMics, WHISPER_MODELS } from '@/lib/whisper';
import { fonts, useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';

type Mode = 'names' | 'ordered';

interface Pending {
  student: Student;
  value: number | null;
  mark: GradeMark | null;
  prev: { value: number | null; mark: GradeMark | null } | null;
  /** أعداد أخرى سمعها المحرك (تصحيح بلمسة) */
  alts?: number[];
}

interface Done {
  key: number;
  student: Student;
  value: number | null;
  mark: GradeMark | null;
  prev: { value: number | null; mark: GradeMark | null } | null;
}

type Notice = { tone: 'bad' | 'warn' | 'info'; text: string } | null;

export default function Voice() {
  const params = useLocalSearchParams<{ section?: string; subject?: string; book?: string; column?: string }>();
  const presetBook = params.book ? get('gradebooks', params.book) : undefined;
  const [sectionId, setSectionId] = useState<string | null>(presetBook?.section_id ?? params.section ?? null);
  const [bookId, setBookId] = useState<string | null>(presetBook?.id ?? null);
  const [columnId, setColumnId] = useState<string | null>(params.column ?? presetBook?.columns.find((c) => c.kind === 'input')?.id ?? null);
  const sub = useSubject(sectionId, presetBook ? subjectOf(presetBook) : params.subject);
  const [mode, setMode] = useState<Mode>('ordered');
  const [started, setStarted] = useState(false);

  const book = useQuery(() => (bookId ? get('gradebooks', bookId) : undefined), [bookId]);
  const column = book?.columns.find((c) => c.id === columnId && c.kind === 'input');

  if (!started || !book || !column || !sectionId) {
    return (
      <Setup sectionId={sectionId} subjects={sub.subjects} subject={sub.subject} onSubject={(s) => { sub.setSubject(s); setBookId(null); setColumnId(null); }} bookId={bookId} columnId={columnId} mode={mode}
        onSection={(s) => { setSectionId(s); setBookId(null); setColumnId(null); }}
        onBook={(b) => { setBookId(b); const bk = get('gradebooks', b); const first = bk?.columns.find((c) => c.kind === 'input'); setColumnId(first?.id ?? null); }}
        onColumn={setColumnId} onMode={setMode}
        onStart={() => setStarted(true)} />
    );
  }
  return <Session bookId={book.id} sectionId={sectionId} column={column} mode={mode} onSetup={() => setStarted(false)} />;
}

// ------------------------------------------------------------------ الإعداد
function Setup({ sectionId, subjects, subject, onSubject, bookId, columnId, mode, onSection, onBook, onColumn, onMode, onStart }: {
  sectionId: string | null; subjects: string[]; subject: string; onSubject: (s: string) => void; bookId: string | null; columnId: string | null; mode: Mode;
  onSection: (s: string) => void; onBook: (b: string) => void; onColumn: (c: string) => void; onMode: (m: Mode) => void; onStart: () => void;
}) {
  const { c } = useTheme();
  const sections = useQuery(() => allSections());
  // السجلات التي فيها أعمدة إدخال فقط (السعي محسوب لا يُدخل)، بترتيب السنة
  const books = useQuery(() => (sectionId ? gradebooksOf(sectionId, subjects.length > 1 ? subject : undefined).filter((b) => !b.archived && b.columns.some((x) => x.kind === 'input'))
    .sort((a, b) => (a.group_id && b.group_id ? (a.ord ?? 0) - (b.ord ?? 0) : 0)) : []), [sectionId, subject, subjects.length]);
  const book = books.find((b) => b.id === bookId);
  const inputs = book?.columns.filter((x) => x.kind === 'input') ?? [];
  const n = sectionId ? studentsOf(sectionId).length : 0;
  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="الإدخال الصوتي" subtitle="اختر أين تُكتب الدرجات ثم تكلّم" />
      {!sections.length ? (
        <Card><Empty icon="school" title="أضف صفوفك أولاً" action="إضافة صف" onAction={() => router.replace('/class/new')} /></Card>
      ) : (
        <>
          <Step n={1} title="الشعبة">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {sections.map((s) => <Chip key={s.id} label={sectionLabel(s.id, true)} active={s.id === sectionId} onPress={() => onSection(s.id)} />)}
            </View>
            <SubjectBar subjects={subjects} subject={subject} onChange={onSubject} label />
          </Step>
          {sectionId ? (
            <Step n={2} title="السجل">
              {books.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {books.map((b) => <Chip key={b.id} label={books.filter((x) => x.title === b.title).length > 1 && b.year ? `${b.title} (${b.year})` : b.title} active={b.id === bookId} onPress={() => onBook(b.id)} />)}
                </View>
              ) : (
                <Button title="أنشئ سجلاً لهذه الشعبة" icon="plus" small variant="secondary" onPress={() => router.push(`/book/new?section=${sectionId}${subjects.length > 1 ? `&subject=${encodeURIComponent(subject)}` : ''}`)} />
              )}
            </Step>
          ) : null}
          {book ? (
            <Step n={3} title="الدرجة (العمود)">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {inputs.map((x) => <Chip key={x.id} label={`${x.name} (${arDigits(x.max)})`} active={x.id === columnId} onPress={() => onColumn(x.id)} />)}
              </View>
            </Step>
          ) : null}
          {columnId ? (
            <Step n={4} title="طريقة القراءة">
              <Segmented options={[{ key: 'ordered', label: 'بالترتيب (الأدق)' }, { key: 'names', label: 'الاسم + الدرجة' }]} value={mode} onChange={onMode} />
              <T dim size={13}>
                {mode === 'names'
                  ? 'قل اسم الطالب ثم درجته: «أحمد علي خمسة وثمانين». يكفي الاسم الأول إن لم يتكرر.'
                  : 'يظهر الطلاب واحداً واحداً بترتيب القائمة، وتقول الدرجة فقط — الأرقام وحدها أدق في التعرّف. «التالي» للتخطي، «غائب» للغياب.'}
              </T>
            </Step>
          ) : null}
          <EngineNote />
          <Card tone="soft" style={{ gap: 6 }}>
            <T weight="bold" size={14} color={c.softInk}>أوامر تفهمها</T>
            <T size={13} color={c.softInk}>«نعم» تثبيت فوري · «لا» إلغاء · «تراجع» حذف آخر درجة · «غائب» · «معفى» · «التالي» · «السابق» · «توقف» · «رقم {arDigits(5)} تسعين» للطالب الخامس</T>
          </Card>
          <Button title={!columnId ? 'ابدأ' : n ? `ابدأ (${countStudents(n)})` : 'لا طلاب في الشعبة'} icon="mic" disabled={!columnId || !n} onPress={onStart} />
        </>
      )}
    </Screen>
  );
}

/** حالة محرك الكلام على هذا الجهاز: يُعرف قبل الضغط على الميكروفون لا بعده */
function EngineNote() {
  const { tone } = useTheme();
  const prefs = useSettings().prefs;
  const engine = pickEngine(prefs.voiceEngine ?? 'auto');
  const ok = speechAvailable(prefs.voiceEngine ?? 'auto');
  if (!ok) {
    return (
      <Card style={{ gap: 4, backgroundColor: tone.warn.bg, borderWidth: 0 }}>
        <T weight="bold" size={14} color={tone.warn.ink}>التعرّف على الكلام غير متاح هنا</T>
        <T size={13} color={tone.warn.ink}>{Platform.OS === 'web' ? 'هذا المتصفح لا يدعم الميكروفون. استعمل Chrome أو Edge أو تطبيق الحاسوب، أو اكتب الأوامر في الجلسة.' : 'ثبّت تطبيق Google (أو «خدمات الكلام من Google») وفعّل الكتابة بالصوت، ثم أعد المحاولة. ويمكنك كتابة الأوامر في الجلسة.'}</T>
      </Card>
    );
  }
  if (engine === 'cloud') {
    return (
      <Card style={{ gap: 4 }}>
        <T weight="bold" size={14}>التعرّف السحابي فائق الدقة</T>
        <T dim size={13}>نموذج كلام كبير يفهم العربية واللهجة وأسماء طلابك، وكل جملة تُكتب خلال لحظة. يحتاج إنترنت وتسجيل الدخول؛ بدونهما يُستعمل التعرّف داخل الجهاز تلقائياً.</T>
      </Card>
    );
  }
  if (engine === 'whisper') {
    return (
      <Card style={{ gap: 4 }}>
        <T weight="bold" size={14}>التعرّف داخل الجهاز</T>
        <T dim size={13}>{`أول استعمال ينزّل نموذج الكلام (${WHISPER_MODELS[prefs.whisperQuality ?? 'base'].size}) مرة واحدة، ثم يعمل بلا إنترنت. تكلّم بجملة قصيرة ثم توقف لحظة.`}</T>
      </Card>
    );
  }
  return null;
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <Row gap={8}>
        <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}>
          <T size={12} weight="bold" color={c.bg} style={{ lineHeight: 18 }}>{arDigits(n)}</T>
        </View>
        <T weight="bold" size={16}>{title}</T>
      </Row>
      {children}
    </View>
  );
}

// ------------------------------------------------------------------ الجلسة
function Session({ bookId, sectionId, column, mode, onSetup }: { bookId: string; sectionId: string; column: GradeColumn; mode: Mode; onSetup: () => void }) {
  useKeepAwake();
  const { c, tone } = useTheme();
  const insets = useSafeAreaInsets();
  const prefs = useSettings().prefs;
  const students = useMemo(() => studentsOf(sectionId), [sectionId]);
  const book = useQuery(() => get('gradebooks', bookId), [bookId]);
  // قيم العمود الحالية (تتحدث مع كل كتابة)
  const values = useQuery(() => new Map(students.map((s) => [s.id, getGrade(bookId, s.id, column.id)])), [students, bookId, column.id]);
  const filled = students.filter((s) => { const g = values.get(s.id); return g && (g.value != null || g.mark); }).length;

  const [current, setCurrent] = useState<number>(() => {
    if (mode !== 'ordered') return -1;
    const i = students.findIndex((s) => { const g = getGrade(bookId, s.id, column.id); return !g || (g.value == null && !g.mark); });
    return i < 0 ? 0 : i;
  });
  const [pending, setPending] = useState<Pending | null>(null);
  // في وضع «الاسم + الدرجة»: الرقم وحده يُكتب فقط لطالب اختاره المدرس صراحة (بالضغط أو بقول اسمه)،
  // لا لآخر طالب كُتبت درجته — حتى لا يستبدل رقمٌ سُمع بلا اسم درجةَ الطالب السابق
  const chosen = useRef<string | null>(null);
  const [choices, setChoices] = useState<{ list: NameCandidate[]; value: number | null; mark: GradeMark | null } | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [history, setHistory] = useState<Done[]>([]);
  const [heard, setHeard] = useState('');
  const [typed, setTyped] = useState('');
  const [settings, setSettingsOpen] = useState(false);
  const [kb, setKb] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keySeq = useRef(0);
  const scroller = useRef<ScrollView>(null);
  const progress = useSharedValue(0);

  // الأسماء أولاً ثم كلمات الأعداد العامية: المحرك يفضّلها عند التعرّف
  const hints = useMemo(() => (mode === 'ordered' ? ORDERED_HINTS : [...students.map((s) => s.name).slice(0, 100 - NUMBER_HINTS.length), ...NUMBER_HINTS]), [students, mode]);
  const rec = useRecognizer({
    onFinal: (t) => handleHeard(t), contextual: hints, pref: prefs.voiceEngine ?? 'auto', quality: prefs.whisperQuality ?? 'base', micId: prefs.micId,
    onNotice: (text) => setNotice({ tone: 'info', text }),
  });
  const alts = useRef<number[]>([]);

  const warn = (n: Notice, _speak?: string) => {
    setNotice(n);
    if (n?.tone === 'bad') tap('medium');
  };

  // ------------------------------------------------ التثبيت
  const commit = (p: Pending) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    cancelAnimation(progress);
    setGrade(bookId, p.student.id, column.id, p.value, p.mark);
    setHistory((h) => [{ key: ++keySeq.current, student: p.student, value: p.value, mark: p.mark, prev: p.prev }, ...h].slice(0, 50));
    setPending(null);
    setNotice(null);
    tap('success');
    if (mode === 'ordered' && prefs.voiceAdvance) {
      const idx = students.findIndex((s) => s.id === p.student.id);
      setCurrent(nextEmpty(idx));
    } else {
      setCurrent(students.findIndex((s) => s.id === p.student.id));
      chosen.current = null;
    }
  };

  /** درجة معلّقة وجاء أمر جديد: تُثبَّت إن كان المؤقت مفعّلاً، وتُلغى في الوضع اليدوي (لا تُكتب بلا «نعم») */
  const settle = () => {
    if (!pending) return;
    if (prefs.voiceConfirm > 0) commit(pending);
    else {
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      setPending(null);
      setNotice({ tone: 'warn', text: `لم تُكتب درجة ${pending.student.name.split(' ')[0]} (لم تقل «نعم»).` });
    }
  };

  const nextEmpty = (from: number) => {
    for (let k = from + 1; k < students.length; k++) {
      const g = getGrade(bookId, students[k].id, column.id);
      if (!g || (g.value == null && !g.mark)) return k;
    }
    return Math.min(from + 1, students.length - 1);
  };

  const propose = (student: Student, value: number | null, mark: GradeMark | null, ask = false) => {
    const altValues = value != null ? alts.current.filter((v) => v !== value && v <= column.max) : [];
    alts.current = [];
    settle();
    setChoices(null);
    if (value != null && value > column.max) {
      warn({ tone: 'bad', text: `${arDigits(value)} أكبر من الدرجة العظمى (${arDigits(column.max)}) — لم تُكتب.` }, 'الدرجة أكبر من العظمى');
      return;
    }
    if (value != null && value < 0) return;
    const g = getGrade(bookId, student.id, column.id);
    const prev = g && (g.value != null || g.mark) ? { value: g.value, mark: g.mark ?? null } : null;
    const p: Pending = { student, value, mark, prev, alts: altValues };
    setNotice(ask ? { tone: 'warn', text: `هل تقصد ${student.name}؟ قل «نعم» أو اضغط «تثبيت».` }
      : prev ? { tone: 'warn', text: `لديه درجة سابقة (${prev.mark ? MARK_LABEL[prev.mark] : formatScore(prev.value)}) — ستُستبدل.` } : null);
    setCurrent(students.findIndex((s) => s.id === student.id));
    const secs = ask ? 0 : prefs.voiceConfirm;
    if (secs <= 0) { setPending(p); return; }
    setPending(p);
    progress.value = 0;
    progress.value = withTiming(1, { duration: secs * 1000, easing: Easing.linear });
    timer.current = setTimeout(() => commit(p), secs * 1000);
  };

  const cancelPending = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    cancelAnimation(progress);
    setPending(null);
    setNotice({ tone: 'info', text: 'أُلغيت.' });
  };

  const undo = () => {
    if (pending) { cancelPending(); return; }
    const last = history[0];
    if (!last) { warn({ tone: 'info', text: 'لا شيء للتراجع عنه.' }); return; }
    setGrade(bookId, last.student.id, column.id, last.prev?.value ?? null, last.prev?.mark ?? null);
    setHistory((h) => h.slice(1));
    setCurrent(students.findIndex((s) => s.id === last.student.id));
    warn({ tone: 'info', text: `تراجعت عن ${last.student.name}.` }, 'تم التراجع');
  };

  /** تصحيح الدرجة المعلّقة إلى عدد آخر سمعه المحرك (يعيد المؤقت) */
  const swapValue = (v: number) => {
    if (!pending) return;
    const others = [pending.value, ...(pending.alts ?? [])].filter((x): x is number => x != null && x !== v);
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    cancelAnimation(progress);
    const p: Pending = { ...pending, value: v, alts: others };
    setPending(p);
    tap('light');
    const secs = prefs.voiceConfirm;
    if (secs > 0) {
      progress.value = 0;
      progress.value = withTiming(1, { duration: secs * 1000, easing: Easing.linear });
      timer.current = setTimeout(() => commit(p), secs * 1000);
    }
  };

  // ------------------------------------------------ فهم الجملة
  /** من احتمالات المحرك: نختار الأنسب (اسم معروف + درجة ضمن العظمى) ونحتفظ بالأعداد الأخرى للتصحيح */
  function handleHeard(texts: string[]) {
    const h = chooseHeard(texts, students, { ordered: mode === 'ordered', max: column.max });
    if (!h) return;
    alts.current = h.altValues;
    handle(h.text, h.cmd);
  }

  function handle(text: string, parsed?: ReturnType<typeof parseCommand>) {
    setHeard(text);
    const cmd = parsed ?? parseCommand(text, students, { ordered: mode === 'ordered' });
    const cur = current >= 0 ? students[current] : null;
    switch (cmd.type) {
      case 'confirm':
        if (pending) commit(pending);
        else if (choices?.list[0]) pickChoice(choices.list[0].student);
        return;
      case 'cancel': if (pending) cancelPending(); else setChoices(null); return;
      case 'undo': undo(); return;
      case 'stop': settle(); chosen.current = null; rec.stop(); return;
      case 'next': settle(); chosen.current = null; setCurrent((i) => Math.min(students.length - 1, i + 1)); return;
      case 'skip': settle(); chosen.current = null; setCurrent((i) => nextEmpty(i)); return;
      case 'previous': settle(); chosen.current = null; setCurrent((i) => Math.max(0, i - 1)); return;
      case 'absent':
      case 'exempt':
      case 'cheat': {
        const mk = cmd.type;
        // الغش صفر في السجل (كما في الإدخال اليدوي)
        if (cur && (mode === 'ordered' || chosen.current === cur.id)) propose(cur, mk === 'cheat' ? 0 : null, mk);
        else warn({ tone: 'warn', text: mk === 'absent' ? 'قل اسم الطالب الغائب.' : mk === 'exempt' ? 'قل اسم الطالب المعفى.' : 'قل اسم الطالب مع كلمة «غش».' });
        return;
      }
      case 'value':
        if (cur && (mode === 'ordered' || chosen.current === cur.id)) propose(cur, cmd.value, null);
        else warn({ tone: 'warn', text: `سمعت ${arDigits(cmd.value)} — لمن؟ قل الاسم مع الدرجة.` }, 'لمن الدرجة؟');
        return;
      case 'grade':
      case 'mark': {
        const value = cmd.type === 'grade' ? cmd.value : cmd.mark === 'cheat' ? 0 : null;
        const mark = cmd.type === 'mark' ? cmd.mark : null;
        // اسم قريب لا مطابق (حسن/حسين): يُعرض وينتظر «نعم» بدل أن يُكتب تلقائياً بعد المؤقت
        if (isConfident(cmd.candidates)) { propose(cmd.candidates[0].student, value, mark, cmd.candidates[0].score < 0.86); return; }
        if (cmd.candidates.length) {
          setChoices({ list: cmd.candidates.slice(0, 4), value, mark });
          warn({ tone: 'warn', text: isAmbiguous(cmd.candidates) ? `أكثر من طالب باسم «${cmd.nameText}» — اختر أو قل الاسم الثاني.` : `هل تقصد ${cmd.candidates[0].student.name}؟` }, isAmbiguous(cmd.candidates) ? 'أي واحد؟' : undefined);
          return;
        }
        if (mode === 'ordered' && cur && value != null) { propose(cur, value, null); return; }
        warn({ tone: 'bad', text: `لم أجد «${cmd.nameText}» في الشعبة.` }, 'لم أجد الاسم');
        return;
      }
      case 'select':
        if (isConfident(cmd.candidates)) {
          chosen.current = cmd.candidates[0].student.id;
          setCurrent(students.findIndex((s) => s.id === cmd.candidates[0].student.id));
          setNotice({ tone: 'info', text: `${cmd.candidates[0].student.name} — قل الدرجة.` });
        } else {
          setChoices({ list: cmd.candidates.slice(0, 4), value: null, mark: null });
        }
        return;
      default:
        warn({ tone: 'warn', text: `لم أفهم: «${text}»` });
    }
  }

  function pickChoice(s: Student) {
    const ch = choices;
    setChoices(null);
    if (ch && (ch.value != null || ch.mark)) propose(s, ch.value, ch.mark);
    else { chosen.current = s.id; setCurrent(students.findIndex((x) => x.id === s.id)); setNotice({ tone: 'info', text: `${s.name} — قل الدرجة.` }); }
  }

  // الخروج من الشاشة ودرجة معلّقة: تُكتب إن كان المؤقت سيثبّتها، وإلا يُخبَر المدرس أنها لم تُكتب
  const onLeave = useRef<() => void>(() => {});
  onLeave.current = () => {
    if (timer.current) clearTimeout(timer.current);
    if (!pending) return;
    const name = pending.student.name.split(' ')[0];
    if (timer.current) { setGrade(bookId, pending.student.id, column.id, pending.value, pending.mark); toast(`كُتبت درجة ${name}`, { icon: 'check' }); }
    else toast(`لم تُكتب درجة ${name}: خرجت قبل تأكيدها`, { tone: 'bad', icon: 'info' });
  };
  useEffect(() => () => onLeave.current(), []);
  // تمرير القائمة إلى الطالب الحالي
  useEffect(() => {
    if (current >= 0) scroller.current?.scrollTo({ y: Math.max(0, current * 52 - 120), animated: true });
  }, [current]);

  const bar = useAnimatedStyle(() => ({ width: `${(1 - progress.value) * 100}%` }));
  const listening = rec.state === 'listening' || rec.state === 'starting';
  const cur = current >= 0 ? students[current] : null;
  const curGrade = cur ? values.get(cur.id) : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, gap: 10 }}>
        <Header title={arDigits(column.name)} subtitle={`${book?.title ?? ''} · ${sectionLabel(sectionId)} · من ${arDigits(column.max)}`}
          right={(
            <>
              <IconButton name="settings" label="إعدادات الصوت" onPress={() => setSettingsOpen(true)} />
              <IconButton name="edit" label="تغيير السجل" onPress={() => { rec.stop(); onSetup(); }} />
            </>
          )} />
        <View style={{ gap: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={13} weight="bold">{arDigits(filled)} من {arDigits(students.length)}</T>
            <T size={12} dim>{mode === 'ordered' ? 'بالترتيب' : 'الاسم + الدرجة'}</T>
          </Row>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: c.line, overflow: 'hidden' }}>
            <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: `${students.length ? (filled / students.length) * 100 : 0}%`, backgroundColor: c.accent }} />
          </View>
        </View>
      </View>

      <ScrollView ref={scroller} style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingBottom: 260, gap: 4, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        {students.map((s, i) => {
          const g = values.get(s.id);
          const active = i === current;
          const isPending = pending?.student.id === s.id;
          return (
            <PressScale key={s.id} onPress={() => { chosen.current = s.id; setCurrent(i); setNotice({ tone: 'info', text: `${s.name} — قل الدرجة.` }); }} scaleTo={0.98}
              style={{ height: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderRadius: 16, backgroundColor: isPending ? c.soft : active ? c.card : 'transparent', borderWidth: active || isPending ? 1.5 : 0, borderColor: isPending ? c.accent : c.line }}>
              <T dim size={12} weight="bold" style={{ width: 22, textAlign: 'center' }}>{arDigits(i + 1)}</T>
              <T size={15} weight={active ? 'bold' : 'medium'} style={{ flex: 1 }} fit>{s.name}</T>
              {isPending ? <Pill small label={pending!.mark ? MARK_LABEL[pending!.mark] : formatScore(pending!.value)} tone="info" />
                : g?.mark ? <Pill small label={MARK_LABEL[g.mark]} tone="warn" />
                  : g?.value != null ? <T weight="bold" size={16} color={g.value / column.max * 100 < (book?.result.pass ?? 50) ? tone.bad.ink : c.ink}>{formatScore(g.value)}</T>
                    : <T dim size={14}>—</T>}
            </PressScale>
          );
        })}
      </ScrollView>

      {/* اللوحة السفلية: الطالب الحالي، التأكيد، التنبيهات، الميكروفون */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 14, paddingTop: 14, paddingHorizontal: 16, backgroundColor: c.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: c.line, gap: 10, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        {pending ? (
          <Animated.View entering={FadeIn.duration(120)} style={{ backgroundColor: c.heroBg, borderRadius: 20, padding: 14, gap: 10, overflow: 'hidden' }}>
            <Row>
              <View style={{ flex: 1 }}>
                <T size={13} color={c.heroInk2}>{pending.prev ? 'استبدال' : 'كتابة'}</T>
                <T weight="bold" size={17} color={c.heroInk} fit>{pending.student.name}</T>
              </View>
              <T display size={34} color={c.heroInk}>{pending.mark ? MARK_LABEL[pending.mark] : formatScore(pending.value)}</T>
            </Row>
            {pending.alts?.length ? (
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                <T size={13} color={c.heroInk2}>أو قصدت:</T>
                {pending.alts.map((v) => (
                  <PressScale key={v} onPress={() => swapValue(v)} scaleTo={0.94} accessibilityRole="button" accessibilityLabel={`تصحيح إلى ${formatScore(v)}`}
                    style={{ minWidth: 48, height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }}>
                    <T weight="bold" size={16} color={c.heroInk}>{formatScore(v)}</T>
                  </PressScale>
                ))}
              </Row>
            ) : null}
            <Row gap={8}>
              <Button title="إلغاء" small variant="secondary" style={{ flex: 1 }} onPress={cancelPending} />
              <Button title="تثبيت" icon="check" small style={{ flex: 2 }} onPress={() => commit(pending)} />
            </Row>
            {prefs.voiceConfirm > 0 ? <Animated.View style={[{ position: 'absolute', bottom: 0, right: 0, height: 4, backgroundColor: c.accent }, bar]} /> : null}
          </Animated.View>
        ) : choices ? (
          <Animated.View entering={FadeIn.duration(120)} style={{ gap: 8 }}>
            <T weight="bold" size={14}>اختر الطالب{choices.value != null ? ` (${formatScore(choices.value)})` : ''}:</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {choices.list.map((x) => <Chip key={x.student.id} label={x.student.name} onPress={() => pickChoice(x.student)} />)}
              <Chip label="إلغاء" onPress={() => setChoices(null)} />
            </View>
          </Animated.View>
        ) : cur ? (
          <Row>
            <View style={{ flex: 1 }}>
              <T size={12} dim>{mode === 'ordered' ? 'الطالب الحالي' : 'المحدد'}</T>
              <T weight="bold" size={17} fit>{cur.name}</T>
            </View>
            {curGrade?.value != null || curGrade?.mark ? <Pill label={curGrade.mark ? MARK_LABEL[curGrade.mark] : formatScore(curGrade.value)} /> : null}
          </Row>
        ) : (
          <T dim size={14}>قل اسم الطالب ودرجته…</T>
        )}

        {notice ? (
          <Animated.View key={notice.text} entering={FadeIn.duration(120)} exiting={FadeOut.duration(100)}
            style={{ backgroundColor: notice.tone === 'bad' ? tone.bad.bg : notice.tone === 'warn' ? tone.warn.bg : c.soft, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }}>
            <T size={13} weight="medium" color={notice.tone === 'bad' ? tone.bad.ink : notice.tone === 'warn' ? tone.warn.ink : c.softInk}>{notice.text}</T>
          </Animated.View>
        ) : null}

        <Row gap={12}>
          <IconButton name="reply" label="تراجع عن آخر درجة" onPress={undo} size={48} />
          <View style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            <T size={13} dim lines={2} center>{rec.state === 'loading'
              ? (rec.progress != null ? `تنزيل نموذج الكلام ${formatPercent(rec.progress * 100)} — مرة واحدة فقط` : 'تجهيز التعرّف على الكلام…')
              : rec.partial || (listening ? (heard ? `«${heard}»` : 'أستمع…') : heard ? `«${heard}»` : 'اضغط الميكروفون وتكلّم')}</T>
          </View>
          <MicButton active={listening} volume={rec.volume} onPress={() => (listening ? rec.stop() : rec.start())} />
        </Row>
        {rec.state === 'error' && rec.error ? (
          <View style={{ backgroundColor: tone.bad.bg, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, gap: 8 }}>
            <T size={13} weight="medium" color={tone.bad.ink}>{rec.error}</T>
            <Row gap={8}>
              <Button title="حاول مرة أخرى" icon="refresh" small variant="secondary" onPress={() => rec.start()} />
              {Platform.OS === 'web' && rec.engine !== 'whisper' ? <Button title="التعرّف داخل الجهاز" small variant="ghost" onPress={() => setPrefs({ voiceEngine: 'device' })} /> : null}
            </Row>
          </View>
        ) : null}
        {!rec.available || rec.state === 'error' || kb || IS_DESKTOP ? (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput value={typed} onChangeText={setTyped} placeholder={mode === 'ordered' ? `أو اكتب الدرجة: ${arDigits(85)} (أو «غايب»)` : `أو اكتب: أحمد علي ${arDigits(85)}`} placeholderTextColor={c.ink3}
              onSubmitEditing={() => { if (typed.trim()) { handleHeard([typed.trim()]); setTyped(''); } }} returnKeyType="send" blurOnSubmit={false}
              style={{ flex: 1, minWidth: 0, height: 44, borderRadius: 22, borderWidth: 1, borderColor: c.line, backgroundColor: c.bg, paddingHorizontal: 16, fontFamily: fonts.regular, fontSize: 15, color: c.ink, textAlign: 'right' }} />
            <IconButton name="send" label="إرسال" filled onPress={() => { if (typed.trim()) { handleHeard([typed.trim()]); setTyped(''); } }} />
          </View>
        ) : null}
      </View>

      <Sheet visible={settings} onClose={() => setSettingsOpen(false)}>
        <T display size={22}>إعدادات الصوت</T>
        <View style={{ gap: 6, marginTop: 8 }}>
          <T weight="bold" size={14}>مؤقت التأكيد</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {[0, 2, 3, 5].map((s) => <Chip key={s} label={s ? `${arDigits(s)} ث` : 'يدوي'} active={prefs.voiceConfirm === s} onPress={() => setPrefs({ voiceConfirm: s })} />)}
          </Row>
          <T dim size={12}>تُكتب الدرجة تلقائياً بعد انتهاء المؤقت، ويمكنك إلغاؤها قبل ذلك بقول «لا». «يدوي» = بعد «نعم» فقط.</T>
          <ToggleRow title="الانتقال للطالب التالي تلقائياً" subtitle="في وضع «بالترتيب»" value={prefs.voiceAdvance} onChange={(v) => setPrefs({ voiceAdvance: v })} />
          {!IS_DESKTOP ? <ToggleRow title="خانة الكتابة" subtitle="اكتب الأوامر بدل قولها (مثلاً في مكان صاخب)" value={kb} onChange={setKb} /> : null}
          {Platform.OS === 'web' ? <MicPicker value={prefs.micId ?? ''} onChange={(id) => { rec.stop(); setPrefs({ micId: id }); }} /> : null}
          {Platform.OS === 'web' ? (
            <View style={{ gap: 8, marginTop: 6 }}>
              <T weight="bold" size={14}>محرك التعرّف</T>
              <Segmented options={[{ key: 'auto', label: 'تلقائي' }, { key: 'cloud', label: 'سحابي (الأدق)' }, ...(IS_DESKTOP ? [] : [{ key: 'google' as const, label: 'المتصفح' }]), { key: 'device', label: 'داخل الجهاز' }]}
                value={prefs.voiceEngine === 'google' && IS_DESKTOP ? 'auto' : prefs.voiceEngine ?? 'auto'} onChange={(v) => { rec.stop(); setPrefs({ voiceEngine: v }); }} />
              <T dim size={12}>«سحابي» هو الأدق والأسرع (يحتاج إنترنت وتسجيل الدخول). «داخل الجهاز» يعمل بلا إنترنت بعد تنزيل النموذج مرة واحدة، وأقل دقة. «تلقائي» يختار السحابي ويرجع لداخل الجهاز عند انقطاع الإنترنت.</T>
              <T weight="bold" size={14}>دقة التعرّف داخل الجهاز</T>
              <Segmented options={(Object.keys(WHISPER_MODELS) as ('base' | 'small')[]).map((k) => ({ key: k, label: `${WHISPER_MODELS[k].label} (${WHISPER_MODELS[k].size})` }))}
                value={prefs.whisperQuality ?? 'base'} onChange={(v) => { rec.stop(); setPrefs({ whisperQuality: v }); }} />
            </View>
          ) : null}
        </View>
      </Sheet>
    </View>
  );
}

/** زر الميكروفون: ينبض أثناء الاستماع ويتمدد مع ارتفاع الصوت */
function MicButton({ active, volume, onPress }: { active: boolean; volume: number; onPress: () => void }) {
  const { c } = useTheme();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (active) pulse.value = withRepeat(withSequence(withTiming(1.12, { duration: 700 }), withTiming(1, { duration: 700 })), -1);
    else { cancelAnimation(pulse); pulse.value = withTiming(1, { duration: 150 }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  const halo = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value + volume * 0.35 }], opacity: active ? 0.25 : 0 }));
  return (
    <PressScale onPress={() => { tap('medium'); onPress(); }} scaleTo={0.92} accessibilityRole="button" accessibilityLabel={active ? 'إيقاف الاستماع' : 'ابدأ الاستماع'}
      style={{ width: 72, height: 72, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ position: 'absolute', width: 72, height: 72, borderRadius: 36, backgroundColor: c.gold }, halo]} />
      <View style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: active ? c.gold : c.heroBg, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="mic" size={28} color={active ? c.goldInk : '#FFFFFF'} />
      </View>
    </PressScale>
  );
}

/** اختيار الميكروفون (الحاسوب/المتصفح): مفيد حين يكون للابتوب أكثر من ميكروفون أو سماعة */
function MicPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [mics, setMics] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => { listMics().then(setMics).catch(() => {}); }, []);
  if (mics.length < 2) return null;
  return (
    <View style={{ gap: 8, marginTop: 6 }}>
      <T weight="bold" size={14}>الميكروفون</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {mics.map((m) => <Chip key={m.id || 'default'} label={m.id ? m.label : `الافتراضي${m.label && !/^ميكروفون/.test(m.label) ? ` (${m.label.replace(/^Default - /, '')})` : ''}`} active={value === m.id} onPress={() => onChange(m.id)} />)}
      </View>
    </View>
  );
}
