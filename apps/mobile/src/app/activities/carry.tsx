import {
  arDigits, carryValues, countGrades, formatDate, formatScore, gradeId, MARK_LABEL, monthBook, parseIsoDay, pointsSummary, schoolYear, subjectKey,
  type CarryPolicy, type CarryRound, type CarryStatus,
} from '@nahj/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Icon } from '@/components/icon';
import { Pill, Stepper, ToggleRow } from '@/components/kit';
import { PressScale } from '@/components/motion';
import { defaultSection } from '@/components/section-chips';
import { SubjectBar, useSubject } from '@/components/subject-bar';
import { Button, Card, Chip, Empty, Field, Header, Row, Screen, Segmented, T } from '@/components/ui';
import { groupByStudent, RANGE_LABEL, rangeOf, sectionActivity, type RangeKey } from '@/data/activities';
import { capture, get, getSettings, insert, restore, updateMany, upsertMany, useQuery, type Snapshot } from '@/data/db';
import { booksOfSection, gradesOf, sectionClass, sectionLabel, studentsOf, subjectOf } from '@/data/queries';
import { Alert } from '@/lib/dialog';
import { useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';

const STATUS: Record<CarryStatus, { label: string; tone: 'good' | 'warn' | 'bad' | 'info' | 'neutral' }> = {
  new: { label: 'تُكتب', tone: 'good' },
  change: { label: 'تتغيّر', tone: 'warn' },
  keep: { label: 'تبقى', tone: 'neutral' },
  same: { label: 'نفسها', tone: 'neutral' },
  protected: { label: 'محفوظ', tone: 'info' },
  incomplete: { label: 'ناقص', tone: 'warn' },
  none: { label: 'لا بيانات', tone: 'neutral' },
};

/** نقل مجموع النشاطات والمشاركة إلى عمود في سجل الدرجات، بمعاينة كاملة قبل الكتابة وتراجع بعدها */
export default function Carry() {
  const p = useLocalSearchParams<{ section?: string; subject?: string; activity?: string; range?: string }>();
  const { c, tone } = useTheme();
  const one = get('activities', p.activity);
  const [sectionId] = useState(() => one?.section_id ?? defaultSection(p.section));
  const sub = useSubject(sectionId, one ? subjectOf(one) : p.subject);
  const [range, setRange] = useState<RangeKey>(p.range === 'month' || p.range === '30' ? p.range : 'year');
  const [off, setOff] = useState<string[]>([]);
  const [usePoints, setUsePoints] = useState(!one);
  const [target, setTarget] = useState<{ book: string; column: string } | 'new' | null>(null);
  const [newMax, setNewMax] = useState(10);
  const [newTitle, setNewTitle] = useState('النشاط والمشاركة');
  const [share, setShare] = useState<number | null>(null);
  const [mode, setMode] = useState<'each' | 'top'>('each');
  const [perPoint, setPerPoint] = useState(1);
  const [round, setRound] = useState<CarryRound>('int');
  const [zero, setZero] = useState(false);
  const [policy, setPolicy] = useState<CarryPolicy>('blank');
  const [last, setLast] = useState<{ snap: Snapshot; n: number; book: string } | null>(null);

  const src = useQuery(() => (sectionId ? sectionActivity(sectionId, sub.filter, one ? { from: '0000', to: '9999' } : rangeOf(range)) : null), [sectionId, sub.filter, range, one?.id]);
  const students = useQuery(() => (sectionId ? studentsOf(sectionId) : []), [sectionId]);
  const books = useQuery(() => {
    if (!sectionId) return [];
    const { sets, loose } = booksOfSection(sectionId, false, sub.filter);
    return [...sets.flatMap((x) => x.books), ...loose].filter((b) => b.columns.some((x) => x.kind === 'input'));
  }, [sectionId, sub.filter]);
  const counted = useMemo(() => (one ? src?.list.filter((a) => a.id === one.id) : src?.counted) ?? [], [src, one]);
  const chosen = counted.filter((a) => !off.includes(a.id));
  const book = target && target !== 'new' ? books.find((b) => b.id === target.book) : undefined;
  const column = book?.columns.find((x) => x.id === (target as { column: string }).column && x.kind === 'input');
  const max = target === 'new' ? newMax : column?.max ?? 0;
  const points = useMemo(() => {
    if (one || !usePoints || !src?.points.length) return null;
    return new Map([...groupByStudent(src.points)].map(([sid, l]) => [sid, pointsSummary(l).total]));
  }, [src, usePoints, one]);
  const both = chosen.length > 0 && !!points;
  // النشاطات ٧٥٪ والمشاركة ٢٥٪ ما لم يغيّرها المدرس
  const maxPoints = !points ? 0 : both ? Math.min(max, share ?? Math.round(max / 4)) : max;
  const existing = useQuery(() => (column && book ? new Map(gradesOf(book.id).filter((g) => g.column_id === column.id).map((g) => [g.student_id, g])) : new Map()), [book?.id, column?.id]);
  const rows = useMemo(() => (max && src ? carryValues({
    students: students.map((s) => s.id), activities: chosen, mark: (a, s) => src.marks.get(a)?.get(s), points, maxActivities: max - maxPoints, maxPoints,
    pointsMode: mode, perPoint, round, blankAsZero: zero, policy, current: (s) => existing.get(s),
  }) : []), [max, src, students, chosen, points, maxPoints, mode, perPoint, round, zero, policy, existing]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!sectionId || !src) return <Screen><Header title="نقل إلى السجل" /><Empty icon="school" title="لا شعب بعد" /></Screen>;
  const count = (s: CarryStatus) => rows.filter((r) => r.status === s).length;
  const writes = rows.filter((r) => r.write);
  const changes = count('change');
  const replaceable = rows.filter((r) => r.status === 'keep').length;

  const write = () => {
    let bookId = book?.id ?? '';
    let columnId = column?.id ?? '';
    const snap: Snapshot = [];
    if (target === 'new') {
      const { columns, result } = monthBook([{ name: newTitle.trim() || 'النشاط', max: newMax }], getSettings().prefs.passMark ?? 50);
      const b = insert('gradebooks', { section_id: sectionId, subject: subjectKey(sectionClass(sectionId), sub.subject), title: newTitle.trim() || 'النشاط والمشاركة', template: 'single', columns, result, year: schoolYear(), role: 'custom' });
      bookId = b.id;
      columnId = columns.find((x) => x.kind === 'input')!.id;
      snap.push({ t: 'gradebooks', id: b.id });
    }
    const ids = writes.map((r) => ({ id: gradeId(bookId, r.studentId, columnId), r }));
    snap.push(...capture('grades', ids.map((x) => x.id)), ...capture('activities', chosen.map((a) => a.id)));
    upsertMany('grades', ids.map(({ id, r }) => ({ id, data: { gradebook_id: bookId, student_id: r.studentId, column_id: columnId, value: r.value, mark: null } })));
    const at = new Date().toISOString();
    if (chosen.length) updateMany('activities', chosen.map((a) => ({ id: a.id, patch: { posted: { book_id: bookId, column_id: columnId, at } } })));
    setLast({ snap, n: ids.length, book: bookId });
    setTarget({ book: bookId, column: columnId });
    setPolicy('blank');
    toast(`نُقلت ${countGrades(ids.length)}`, { icon: 'check' });
  };
  const confirm = () => {
    if (!changes) { write(); return; }
    Alert.alert(`ستتغير ${countGrades(changes)} موجودة`, 'الدرجات القديمة في هذا العمود تُستبدل بالقيم المحسوبة. يمكنك التراجع بعد النقل من هذه الصفحة.', [
      { text: 'إلغاء', style: 'cancel' }, { text: 'استبدال', style: 'destructive', onPress: write },
    ]);
  };
  const undo = () => { if (!last) return; restore(last.snap); if (!get('gradebooks', last.book)) setTarget(null); setLast(null); toast('أُعيد السجل كما كان', { icon: 'check' }); };

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="نقل إلى سجل الدرجات" subtitle={`${sectionLabel(sectionId)}${sub.multi ? ` — ${sub.subject}` : ''}`} />
      {last ? (
        <Card tone="soft" style={{ gap: 10 }}>
          <Row gap={8}><Icon name="check" size={18} color={c.softInk} /><T weight="bold" size={14} color={c.softInk} style={{ flex: 1 }}>نُقلت {countGrades(last.n)} إلى «{get('gradebooks', last.book)?.title ?? ''}»</T></Row>
          <Row gap={8}>
            <Button title="فتح السجل" small icon="table" style={{ flex: 1 }} onPress={() => router.push(`/book/${last.book}`)} />
            <Button title="التراجع عن النقل" small variant="secondary" onPress={undo} />
          </Row>
        </Card>
      ) : null}

      <Step n={1} title="ماذا ننقل؟">
        {one ? <T size={14}>درجة «{one.title}» (من {arDigits(one.max)})</T> : (
          <>
            <SubjectBar subjects={sub.subjects} subject={sub.subject} onChange={(s) => { sub.setSubject(s); setTarget(null); setOff([]); }} label />
            <Row gap={8} style={{ flexWrap: 'wrap' }}>{(['year', 'month', '30'] as RangeKey[]).map((r) => <Chip key={r} small label={arDigits(RANGE_LABEL[r])} active={range === r} onPress={() => { setRange(r); setOff([]); }} />)}</Row>
            {counted.length ? (
              <Card style={{ paddingVertical: 4 }}>
                {counted.map((a, i) => {
                  const on = !off.includes(a.id);
                  return (
                    <PressScale key={a.id} scaleTo={0.99} accessibilityRole="checkbox" accessibilityLabel={a.title} accessibilityState={{ checked: on }} onPress={() => setOff(on ? [...off, a.id] : off.filter((x) => x !== a.id))}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
                      <View style={{ width: 22, height: 22, borderRadius: 7, borderWidth: on ? 0 : 1.5, borderColor: c.ink3, backgroundColor: on ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{on ? <Icon name="check" size={14} color={c.accentInk} strokeWidth={2.6} /> : null}</View>
                      <T size={14} style={{ flex: 1 }} lines={1}>{a.title}</T>
                      <T dim size={12}>{formatDate(parseIsoDay(a.date))} · من {arDigits(a.max)}</T>
                    </PressScale>
                  );
                })}
              </Card>
            ) : <T dim size={13}>لا نشاطات تدخل في المجموع في هذه المدة.</T>}
            <ToggleRow title="نقاط المشاركة" subtitle={src.points.length ? `${arDigits(src.points.length)} نقطة مسجّلة في المدة` : 'لا مشاركة في هذه المدة'} value={usePoints && src.points.length > 0} onChange={setUsePoints} />
          </>
        )}
      </Step>

      <Step n={2} title="إلى أين؟">
        {books.map((b) => (
          <View key={b.id} style={{ gap: 6 }}>
            <T dim size={13} weight="bold">{b.title}</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {b.columns.filter((x) => x.kind === 'input').map((x) => <Chip key={x.id} small label={arDigits(`${x.name} (${x.max})`)} active={column?.id === x.id && book?.id === b.id} onPress={() => { setTarget({ book: b.id, column: x.id }); setShare(null); }} />)}
            </Row>
          </View>
        ))}
        <View style={{ flexDirection: 'row' }}><Chip small label="سجل جديد" active={target === 'new'} onPress={() => { setTarget('new'); setShare(null); }} /></View>
        {target === 'new' ? (
          <View style={{ gap: 10 }}>
            <Field label="عنوان السجل" value={newTitle} onChangeText={setNewTitle} />
            <Row style={{ justifyContent: 'space-between' }}><T size={14}>الدرجة العظمى</T><Stepper value={newMax} onChange={(v) => { setNewMax(v); setShare(null); }} min={5} max={100} step={5} /></Row>
          </View>
        ) : null}
      </Step>

      {max && (chosen.length || points) ? (
        <>
          <Step n={3} title="الحساب">
            {both ? (
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}><T size={14}>نصيب المشاركة من {arDigits(max)}</T><T dim size={12}>والباقي {arDigits(max - maxPoints)} للنشاطات</T></View>
                <Stepper value={maxPoints} onChange={setShare} min={0} max={max} />
              </Row>
            ) : null}
            {points ? (
              <View style={{ gap: 8 }}>
                <Segmented options={[{ key: 'each', label: 'لكل نقطة درجة' }, { key: 'top', label: 'الأعلى يأخذ الكاملة' }]} value={mode} onChange={setMode} />
                {mode === 'each' ? <Row style={{ justifyContent: 'space-between' }}><T size={14}>كل نقطة تساوي</T><Stepper value={perPoint} onChange={setPerPoint} min={0.25} max={10} step={0.25} suffix="درجة" /></Row> : null}
              </View>
            ) : null}
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              <T dim size={13} weight="bold">التقريب</T>
              {([['int', 'عدد صحيح'], ['half', 'نصف درجة'], ['1dp', 'منزلة عشرية']] as const).map(([k, l]) => <Chip key={k} small label={l} active={round === k} onPress={() => setRound(k)} />)}
            </Row>
            {chosen.length ? <ToggleRow title="احسب ما لم يُدخل صفراً" subtitle="بدونه: النشاط الذي لم تُدخل درجته للطالب لا يدخل في حسابه" value={zero} onChange={setZero} /> : null}
          </Step>

          <Step n={4} title="المعاينة">
            {existing.size ? (
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                {([['blank', 'املأ الفارغ فقط'], ['higher', 'خذ الأعلى'], ['replace', 'استبدل الكل']] as const).map(([k, l]) => <Chip key={k} small label={l} active={policy === k} onPress={() => setPolicy(k)} />)}
              </Row>
            ) : null}
            {changes ? <T size={13} color={tone.warn.ink}>ستتغير {countGrades(changes)} موجودة.</T> : replaceable && policy === 'blank' ? <T dim size={13}>{countGrades(replaceable)} موجودة تبقى كما هي.</T> : null}
            {count('incomplete') ? <T size={13} color={tone.warn.ink}>{arDigits(count('incomplete'))} لهم مشاركة بلا أي درجة نشاط: لا تُنقل درجتهم إلا إن فعّلت «احسب ما لم يُدخل صفراً».</T> : null}
            <Card style={{ paddingVertical: 4 }}>
              {rows.map((r, i) => (
                <Row key={r.studentId} gap={10} style={{ paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
                  <View style={{ flex: 1 }}>
                    <T size={14} weight="medium" fit>{students[i]?.name}</T>
                    {r.blank ? <T dim size={11}>لم تُدخل له: {arDigits(r.blank)}</T> : null}
                  </View>
                  {r.oldMark || r.old != null ? <T dim size={13}>{r.oldMark ? MARK_LABEL[r.oldMark] : formatScore(r.old)}{r.write ? ' ←' : ''}</T> : null}
                  {r.write || (r.status === 'none' || r.status === 'incomplete') ? <T weight="bold" size={16} color={r.write ? c.accent : c.ink3}>{formatScore(r.value)}</T> : null}
                  <Pill small tone={STATUS[r.status].tone} label={STATUS[r.status].label} />
                </Row>
              ))}
            </Card>
            <T dim size={12}>النقل نسخة من الدرجات الآن، لا رابط حيّ: إن تغيّرت درجات النشاط لاحقاً أعد النقل. الغائب والمعفى والغش في السجل لا يُمسّ أبداً.</T>
            <Button title={writes.length ? `نقل ${countGrades(writes.length)}` : 'لا درجات للنقل'} icon="check" disabled={!writes.length} onPress={confirm} />
          </Step>
        </>
      ) : <T dim size={13}>{!chosen.length && !points ? 'اختر نشاطاً أو فعّل نقاط المشاركة.' : 'اختر العمود الذي تُكتب فيه الدرجات لتظهر المعاينة.'}</T>}
    </Screen>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <Row gap={8}>
        <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}><T size={12} weight="bold" color={c.bg} style={{ lineHeight: 18 }}>{arDigits(n)}</T></View>
        <T weight="bold" size={16}>{title}</T>
      </Row>
      {children}
    </View>
  );
}
