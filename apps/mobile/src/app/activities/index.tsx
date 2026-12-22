import {
  ACTIVITY_KIND_LABEL, activityStats, arDigits, formatDate, formatDayDate, formatPercent, formatScore, isoDay, parseIsoDay, POINT_REASON_LABEL, pointsSummary,
  type Activity, type PointReason, type Student,
} from '@nahj/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { DateSheet } from '@/components/date-sheet';
import { Icon } from '@/components/icon';
import { Pill, SearchBar, Stepper } from '@/components/kit';
import { PressScale, tap } from '@/components/motion';
import { defaultSection, SectionChips } from '@/components/section-chips';
import { Sheet, SheetItem } from '@/components/sheet';
import { SubjectBar, useSubject } from '@/components/subject-bar';
import { Button, Card, Chip, Empty, Field, Header, IconButton, ProgressBar, Row, Screen, SectionTitle, Segmented, T } from '@/components/ui';
import { activitiesOf, addPoint, groupByStudent, marksByActivity, pointsOf, RANGE_LABEL, rangeOf, removePoint, sectionActivity, type RangeKey } from '@/data/activities';
import { get, setLocal, useQuery } from '@/data/db';
import { allSections, attendanceOn, sectionLabel, studentsOf } from '@/data/queries';
import { exportActivitiesXlsx } from '@/lib/export';
import { useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { toastUndo } from '@/lib/undo';

type Tab = 'points' | 'list' | 'totals';

/** النشاطات والمشاركة: نقطة لكل من أجاب، ونشاطات بدرجاتها، ومجموع كل طالب */
export default function Activities() {
  const params = useLocalSearchParams<{ section?: string; subject?: string; tab?: string }>();
  const sections = useQuery(() => allSections());
  const [sectionId, setSectionId] = useState<string | null>(() => defaultSection(params.section));
  useEffect(() => { if (params.section) setSectionId(params.section); }, [params.section]);
  const [tab, setTab] = useState<Tab>(params.tab === 'list' || params.tab === 'totals' ? params.tab : 'points');
  const [menu, setMenu] = useState(false);
  const live = sections.some((s) => s.id === sectionId) ? sectionId : sections[0]?.id ?? null;
  const sub = useSubject(live, live === params.section ? params.subject : undefined);
  const choose = (id: string) => { setSectionId(id); setLocal('lastSection', id); };
  const link = `section=${live}${sub.query}`;

  return (
    <Screen>
      <Header title="النشاطات والمشاركة" subtitle={live ? `${sectionLabel(live)}${sub.multi ? ` — ${sub.subject}` : ''}` : undefined}
        right={live ? <IconButton name="more-v" label="خيارات النشاطات" onPress={() => setMenu(true)} /> : undefined} />
      {!live ? (
        <Card><Empty icon="school" title="أضف صفوفك أولاً" body="النشاطات والمشاركة تُسجَّل لطلاب الشعبة." action="إضافة صف" onAction={() => router.replace('/class/new')} /></Card>
      ) : (
        <>
          <SectionChips value={live} onChange={choose} />
          <SubjectBar subjects={sub.subjects} subject={sub.subject} onChange={sub.setSubject} label />
          <Segmented options={[{ key: 'points', label: 'المشاركة' }, { key: 'list', label: 'النشاطات' }, { key: 'totals', label: 'المجموع' }]} value={tab} onChange={setTab} />
          {tab === 'points' ? <Points key={`${live}|${sub.subject}`} sectionId={live} subject={sub.subject} filter={sub.filter} />
            : tab === 'list' ? <List sectionId={live} filter={sub.filter} link={link} />
              : <Totals sectionId={live} filter={sub.filter} link={link} />}
        </>
      )}
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <SheetItem icon="plus" label="نشاط جديد" onPress={() => { setMenu(false); router.push(`/activities/edit?${link}` as never); }} />
        <SheetItem icon="chart" label="نقل المجموع إلى سجل الدرجات" onPress={() => { setMenu(false); router.push(`/activities/carry?${link}` as never); }} />
        <SheetItem icon="excel" label="تصدير Excel" onPress={() => { setMenu(false); exportActivitiesXlsx(live!, sub.filter, rangeOf('year'), RANGE_LABEL.year).catch((e) => toast(String(e?.message ?? e), { tone: 'bad' })); }} />
        <SheetItem icon="print" label="طباعة / PDF" onPress={() => { setMenu(false); router.push(`/print?kind=activities&id=${live}${sub.query}`); }} />
      </Sheet>
    </Screen>
  );
}

// ------------------------------------------------------------------ المشاركة
const ACTIONS: { key: string; label: string; value: number; reason: PointReason }[] = [
  { key: 'answer', label: 'أجاب +1', value: 1, reason: 'answer' },
  { key: 'great', label: 'ممتاز +2', value: 2, reason: 'answer' },
  { key: 'board', label: 'على السبورة +1', value: 1, reason: 'board' },
  { key: 'missed', label: 'لم يُجب', value: 0, reason: 'missed' },
  { key: 'behavior', label: 'سلوك −1', value: -1, reason: 'behavior' },
];
const signed = (n: number) => arDigits(n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

function Points({ sectionId, subject, filter }: { sectionId: string; subject: string; filter?: string }) {
  const { c } = useTheme();
  const [action, setAction] = useState(ACTIONS[0].key);
  const [date, setDate] = useState(isoDay());
  const [pick, setPick] = useState(false);
  const [q, setQ] = useState('');
  const [silent, setSilent] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [log, setLog] = useState(false);
  const students = useQuery(() => studentsOf(sectionId), [sectionId]);
  const events = useQuery(() => pointsOf(sectionId, filter, rangeOf('year')), [sectionId, filter]);
  const absent = useQuery(() => new Set([...attendanceOn(sectionId, date).values()].filter((a) => a.status === 'absent').map((a) => a.student_id)), [sectionId, date]);
  const by = useMemo(() => groupByStudent(events), [events]);
  const day = useMemo(() => groupByStudent(events.filter((e) => e.date === date)), [events, date]);
  const today = date === isoDay();
  const act = useRef({ action, date });
  act.current = { action, date };

  // دالة ثابتة: تسجيل نقطة لا يعيد رسم إلا صف الطالب نفسه
  const record = useCallback((id: string) => {
    const a = ACTIONS.find((x) => x.key === act.current.action)!;
    const e = addPoint({ studentId: id, sectionId, subject, value: a.value, reason: a.reason, date: act.current.date });
    tap('success');
    const s = get('students', id);
    const total = pointsSummary(pointsOf(sectionId, filter, rangeOf('year')).filter((x) => x.student_id === id)).total;
    toast(`${a.reason === 'missed' ? 'لم يُجب' : signed(a.value)} ${s?.name.split(' ').slice(0, 2).join(' ')} — المجموع ${formatScore(total)}`, {
      icon: 'check', action: { label: 'تراجع', onPress: () => { removePoint(e.id); tap('light'); } },
    });
  }, [sectionId, subject, filter]);
  const more = useCallback((id: string) => setOpen(id), []);

  const needle = q.trim();
  const shown = students.filter((s) => (!needle || s.name.includes(needle)) && (!silent || !day.get(s.id)?.length));
  if (!students.length) return <Card><Empty icon="users" title="لا طلاب في الشعبة" action="إضافة طلاب" onAction={() => router.push(`/section/import?id=${sectionId}`)} /></Card>;
  return (
    <>
      <View style={{ gap: 8 }}>
        <T dim size={13}>اختر ما حدث ثم اضغط اسم الطالب:</T>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {ACTIONS.map((a) => <Chip key={a.key} label={arDigits(a.label)} active={a.key === action} onPress={() => setAction(a.key)} />)}
        </Row>
      </View>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Chip small label={today ? 'اليوم' : formatDayDate(parseIsoDay(date))} active={!today} onPress={() => setPick(true)} />
        <Chip small label="لم يشاركوا اليوم" active={silent} onPress={() => setSilent(!silent)} />
        <Chip small label="آخر ما سُجّل" onPress={() => setLog(true)} />
      </Row>
      {students.length > 12 ? <SearchBar value={q} onChange={setQ} placeholder="ابحث عن طالب" /> : null}
      <Card style={{ paddingVertical: 2 }}>
        {shown.length ? shown.map((s, i) => {
          const all = pointsSummary(by.get(s.id) ?? []);
          const now = day.get(s.id);
          return (
            <PointRow key={s.id} id={s.id} name={s.name} no={students.indexOf(s) + 1} divider={i > 0} absent={absent.has(s.id)}
              total={all.total} asked={all.asked} answers={all.answers} today={now ? pointsSummary(now).total : null} onTap={record} onMore={more} />
          );
        }) : <T dim center style={{ paddingVertical: 18 }}>{silent ? 'كل الطلاب شاركوا في هذا اليوم.' : 'لا نتائج.'}</T>}
      </Card>
      <T dim size={12}>المجموع من بداية السنة الدراسية. الضغط المطوّل أو ⋯ لقيمة أخرى أو ملاحظة أو حذف.</T>
      <DateSheet visible={pick} value={date} onClose={() => setPick(false)} onPick={(d) => { setDate(d); setPick(false); }} marked={new Set(events.map((e) => e.date))} />
      {open ? <StudentPoints studentId={open} sectionId={sectionId} subject={subject} filter={filter} date={date} onClose={() => setOpen(null)} /> : null}
      <Sheet visible={log} onClose={() => setLog(false)}>
        <T display size={22}>آخر ما سُجّل</T>
        <EventList events={events.slice(0, 30)} students={students} />
        {!events.length ? <T dim size={13}>لم تُسجَّل أي مشاركة بعد.</T> : null}
      </Sheet>
      <View style={{ height: 1, backgroundColor: c.bg }} />
    </>
  );
}

const PointRow = memo(function PointRow({ id, name, no, divider, absent, total, asked, answers, today, onTap, onMore }: {
  id: string; name: string; no: number; divider: boolean; absent: boolean; total: number; asked: number; answers: number; today: number | null; onTap: (id: string) => void; onMore: (id: string) => void;
}) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: divider ? 1 : 0, borderTopColor: c.line, opacity: absent ? 0.55 : 1 }}>
      <PressScale onPress={() => onTap(id)} onLongPress={() => onMore(id)} scaleTo={0.98} accessibilityRole="button" accessibilityLabel={`سجّل لـ ${name}`}
        style={{ flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <T dim size={12} weight="bold" style={{ width: 24, textAlign: 'center' }}>{arDigits(no)}</T>
        <View style={{ flex: 1 }}>
          <T size={15} weight="medium" fit>{name}</T>
          {absent || asked ? <T dim size={11}>{absent ? 'غائب' : `أجاب ${arDigits(answers)} من ${arDigits(asked)}`}</T> : null}
        </View>
        {today != null ? <Pill small tone={today > 0 ? 'good' : today < 0 ? 'bad' : 'neutral'} label={`في اليوم ${signed(today)}`} /> : null}
        <T display size={22} color={total ? c.accent : c.ink3} style={{ minWidth: 34, textAlign: 'center' }}>{formatScore(total)}</T>
      </PressScale>
      <IconButton name="more-v" label={`تفاصيل ${name}`} size={34} onPress={() => onMore(id)} />
    </View>
  );
});

function EventList({ events, students }: { events: ReturnType<typeof pointsOf>; students?: Student[] }) {
  const { c } = useTheme();
  const names = new Map(students?.map((s) => [s.id, s.name]));
  return (
    <View>
      {events.map((e, i) => (
        <Row key={e.id} gap={10} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
          <T weight="bold" size={16} color={e.value < 0 ? c.ink2 : c.accent} style={{ width: 38, textAlign: 'center' }}>{signed(e.value)}</T>
          <View style={{ flex: 1 }}>
            {names.size ? <T size={14} weight="medium" lines={1}>{names.get(e.student_id) ?? ''}</T> : null}
            <T dim size={12}>{POINT_REASON_LABEL[e.reason] ?? 'أخرى'} · {formatDate(parseIsoDay(e.date))}{e.note ? ` · ${e.note}` : ''}</T>
          </View>
          <IconButton name="trash" label="حذف النقطة" size={34} onPress={() => toastUndo('حُذفت النقطة', removePoint(e.id), 'trash')} />
        </Row>
      ))}
    </View>
  );
}

/** قيمة أخرى وسبب وملاحظة، وآخر نقاط الطالب */
function StudentPoints({ studentId, sectionId, subject, filter, date, onClose }: { studentId: string; sectionId: string; subject: string; filter?: string; date: string; onClose: () => void }) {
  const s = get('students', studentId);
  const [value, setValue] = useState(1);
  const [reason, setReason] = useState<PointReason>('answer');
  const [note, setNote] = useState('');
  const events = useQuery(() => pointsOf(sectionId, filter).filter((e) => e.student_id === studentId).slice(0, 12), [studentId, sectionId, filter]);
  return (
    <Sheet visible onClose={onClose}>
      <T display size={22} fit>{s?.name ?? ''}</T>
      <View style={{ gap: 12, marginTop: 8 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T weight="bold" size={14}>النقاط</T>
          <Stepper value={value} onChange={setValue} min={-10} max={10} step={0.5} format={signed} />
        </Row>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {(Object.keys(POINT_REASON_LABEL) as PointReason[]).map((r) => <Chip key={r} small label={POINT_REASON_LABEL[r]} active={reason === r} onPress={() => { setReason(r); if (r === 'missed') setValue(0); else if (r === 'behavior' && value > 0) setValue(-1); else if (r !== 'behavior' && value <= 0) setValue(1); }} />)}
        </Row>
        <Field value={note} onChangeText={setNote} placeholder="ملاحظة (اختياري)" maxLength={500} />
        <Button title={`تسجيل ${signed(value)}`} icon="check" onPress={() => { addPoint({ studentId, sectionId, subject, value, reason, note, date }); toast('سُجّلت', { icon: 'check' }); onClose(); }} />
        {events.length ? <><T weight="bold" size={14}>آخر نقاطه</T><EventList events={events} /></> : null}
        <Button title="ملف الطالب" icon="users" variant="ghost" small onPress={() => { onClose(); router.push(`/student/${studentId}`); }} />
      </View>
    </Sheet>
  );
}

// ------------------------------------------------------------------ النشاطات
function List({ sectionId, filter, link }: { sectionId: string; filter?: string; link: string }) {
  const { c } = useTheme();
  const { list, stats } = useQuery(() => {
    const items = activitiesOf(sectionId, filter);
    const marks = marksByActivity(items.map((a) => a.id));
    const ids = studentsOf(sectionId).map((s) => s.id);
    return { list: items, stats: new Map(items.map((a) => [a.id, activityStats(a, marks.get(a.id)!, ids)])) };
  }, [sectionId, filter]);
  const today = isoDay();
  const waiting = list.filter((a) => (a.due ?? a.date) <= today && stats.get(a.id)!.entered < stats.get(a.id)!.total);
  const months = new Map<string, Activity[]>();
  for (const a of list) { if (waiting.includes(a)) continue; const m = a.date.slice(0, 7); months.set(m, [...(months.get(m) ?? []), a]); }
  const group = (items: Activity[]) => (
    <Card style={{ paddingVertical: 4 }}>
      {items.map((a, i) => {
        const st = stats.get(a.id)!;
        const book = a.posted ? get('gradebooks', a.posted.book_id) : undefined;
        return (
          <PressScale key={a.id} onPress={() => router.push(`/activities/${a.id}` as never)} scaleTo={0.98}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Row gap={8}><T weight="bold" size={15} lines={1} style={{ flexShrink: 1 }}>{a.title}</T><Pill small label={ACTIVITY_KIND_LABEL[a.kind] ?? 'نشاط'} /></Row>
              <T dim size={12}>{formatDate(parseIsoDay(a.date))} · من {arDigits(a.max)} · أُدخل {arDigits(st.entered)} من {arDigits(st.total)}{st.avg != null ? ` · المعدل ${formatScore(st.avg)}` : ''}</T>
              {book ? <T size={12} color={c.accent}>نُقل إلى «{book.title}»</T> : null}
              {st.total && st.entered && st.entered < st.total ? <ProgressBar value={st.entered / st.total} height={4} /> : null}
            </View>
            <Icon name="forward" size={16} color={c.ink3} />
          </PressScale>
        );
      })}
    </Card>
  );
  return (
    <>
      <Button title="نشاط جديد" icon="plus" onPress={() => router.push(`/activities/edit?${link}` as never)} />
      {!list.length ? <Card><Empty icon="star" title="لا نشاطات بعد" body="سجّل واجباً أو مشروعاً أو نشاطاً، وأعطِ كل طالب درجته." /></Card> : null}
      {waiting.length ? <><SectionTitle title="بانتظار الدرجات" />{group(waiting)}</> : null}
      {[...months.entries()].map(([m, items]) => <View key={m} style={{ gap: 10 }}><SectionTitle title={monthTitle(m)} />{group(items)}</View>)}
    </>
  );
}
const monthTitle = (m: string) => formatDate(parseIsoDay(`${m}-01`)).replace(/^\S+\s+/, '');

// ------------------------------------------------------------------ المجموع
function Totals({ sectionId, filter, link }: { sectionId: string; filter?: string; link: string }) {
  const { c } = useTheme();
  const [range, setRange] = useState<RangeKey>('year');
  const [sort, setSort] = useState<'name' | 'pct' | 'points'>('name');
  const act = useQuery(() => sectionActivity(sectionId, filter, rangeOf(range)), [sectionId, filter, range]);
  const rows = sort === 'name' ? act.rows : [...act.rows].sort((a, b) => (sort === 'pct' ? (b.activities.pct ?? -1) - (a.activities.pct ?? -1) : b.points.total - a.points.total));
  return (
    <>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {(['year', 'month', '30'] as RangeKey[]).map((r) => <Chip key={r} small label={arDigits(RANGE_LABEL[r])} active={range === r} onPress={() => setRange(r)} />)}
      </Row>
      {act.empty ? <Card><Empty icon="star" title="لا نشاطات ولا مشاركة في هذه المدة" body="سجّل مشاركة أو أضف نشاطاً، فيظهر مجموع كل طالب هنا." /></Card> : (
        <>
          <Button title="نقل المجموع إلى سجل الدرجات" icon="chart" onPress={() => router.push(`/activities/carry?${link}&range=${range}` as never)} />
          <Row gap={8}>
            <Button title="Excel" icon="excel" small variant="secondary" style={{ flex: 1 }} onPress={() => exportActivitiesXlsx(sectionId, filter, rangeOf(range), arDigits(RANGE_LABEL[range])).catch((e) => toast(String(e?.message ?? e), { tone: 'bad' }))} />
            <Button title="طباعة / PDF" icon="print" small variant="secondary" style={{ flex: 1 }} onPress={() => router.push(`/print?kind=activities&id=${sectionId}${filter ? `&subject=${encodeURIComponent(filter)}` : ''}`)} />
          </Row>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <T dim size={13} weight="bold">الترتيب</T>
            {([['name', 'القائمة'], ['pct', 'النشاطات'], ['points', 'المشاركة']] as const).map(([k, l]) => <Chip key={k} small label={l} active={sort === k} onPress={() => setSort(k)} />)}
          </Row>
          <Card style={{ paddingVertical: 4 }}>
            {rows.map((r, i) => (
              <PressScale key={r.student.id} onPress={() => router.push(`/student/${r.student.id}`)} scaleTo={0.99}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T size={15} weight="medium" fit>{r.student.name}</T>
                  <T dim size={12}>{[
                    r.activities.max ? `${formatScore(r.activities.got)} من ${arDigits(r.activities.max)}` : act.counted.length ? 'لا درجات نشاط' : '',
                    r.activities.missing ? `لم يسلّم ${arDigits(r.activities.missing)}` : '',
                    r.points.asked ? `أجاب ${arDigits(r.points.answers)} من ${arDigits(r.points.asked)}` : '',
                  ].filter(Boolean).join(' · ') || 'لا مشاركة بعد'}</T>
                </View>
                {r.activities.pct != null ? <Pill small tone={r.activities.pct >= 50 ? 'good' : 'bad'} label={formatPercent(r.activities.pct)} /> : null}
                {r.points.count ? <Pill small tone="info" label={`${formatScore(r.points.total)} نقطة`} /> : null}
              </PressScale>
            ))}
          </Card>
          <T dim size={12}>النسبة من النشاطات التي أُدخلت درجتها فقط. الغائب ومن لم يسلّم يُحسب صفراً، والمعفى لا يُحسب.</T>
        </>
      )}
    </>
  );
}
