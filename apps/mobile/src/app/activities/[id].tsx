import { activityMarkId, activityStats, ACTIVITY_KIND_LABEL, arDigits, countGrades, formatDate, formatPercent, formatScore, parseIsoDay, type ActivityMarkKind } from '@nahj/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { View, type TextInput } from 'react-native';
import { Pill } from '@/components/kit';
import { MarkRow } from '@/components/mark-row';
import { Sheet, SheetItem } from '@/components/sheet';
import { Button, Card, Chip, Empty, Header, IconButton, ProgressBar, Row, Screen, T } from '@/components/ui';
import { marksOf, setMark } from '@/data/activities';
import { capture, get, upsertMany, useQuery, where } from '@/data/db';
import { attendanceOn, sectionLabel, sectionSubjectLabel, studentsOf } from '@/data/queries';
import { Alert } from '@/lib/dialog';
import { useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { toastUndo } from '@/lib/undo';

/** إدخال درجات نشاط لشعبة: خانة لكل طالب، بلا أي زر حفظ */
export default function ActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const [menu, setMenu] = useState(false);
  const act = useQuery(() => get('activities', id), [id]);
  const students = useQuery(() => (act ? studentsOf(act.section_id) : []), [act?.section_id]);
  const marks = useQuery(() => marksOf(id), [id]);
  const absent = useQuery(() => (act ? new Set([...attendanceOn(act.section_id, act.date).values()].filter((a) => a.status === 'absent').map((a) => a.student_id)) : new Set<string>()), [act?.section_id, act?.date]);
  const siblings = useQuery(() => (act?.batch_id ? where('activities', (a) => a.batch_id === act.batch_id && a.id !== act.id) : []), [act?.batch_id, act?.id]);
  const refs = useRef(new Map<string, TextInput | null>());
  const order = useRef<string[]>([]);
  order.current = students.map((s) => s.id);
  const register = useCallback((sid: string, el: TextInput | null) => { refs.current.set(sid, el); }, []);
  const move = useCallback((sid: string, d: 1 | -1) => { refs.current.get(order.current[order.current.indexOf(sid) + d])?.focus(); }, []);
  const save = useCallback((sid: string, value: number | null, mark: ActivityMarkKind | null) => { setMark(id, sid, value, mark); }, [id]);
  const stats = useMemo(() => (act ? activityStats(act, marks, students.map((s) => s.id)) : null), [act, marks, students]);
  if (!act || !stats) return <Screen><Header title="النشاط" /><Empty title="النشاط غير موجود" /></Screen>;

  const blank = students.filter((s) => { const m = marks.get(s.id); return !m || (m.value == null && !m.mark); });
  const book = act.posted ? get('gradebooks', act.posted.book_id) : undefined;

  /** يكتب دفعة واحدة مع زر تراجع */
  const bulk = (text: string, rows: { sid: string; value: number | null; mark: ActivityMarkKind | null }[]) => {
    setMenu(false);
    if (!rows.length) { toast('لا خانات فارغة', { icon: 'info' }); return; }
    const snap = capture('activity_marks', rows.map((r) => activityMarkId(id, r.sid)));
    upsertMany('activity_marks', rows.map((r) => ({ id: activityMarkId(id, r.sid), data: { activity_id: id, student_id: r.sid, value: r.value, mark: r.mark } })));
    toastUndo(text, snap);
  };
  const full = () => bulk(`أُعطيت الدرجة الكاملة لـ${arDigits(blank.filter((s) => !absent.has(s.id)).length)}`, blank.map((s) => (absent.has(s.id) ? { sid: s.id, value: null, mark: 'absent' as const } : { sid: s.id, value: act.max, mark: null })));
  const missing = () => bulk('سُجّل «لم يسلّم» للباقين', blank.map((s) => ({ sid: s.id, value: null, mark: absent.has(s.id) ? 'absent' as const : 'missing' as const })));
  const clear = () => {
    setMenu(false);
    const have = students.filter((s) => marks.has(s.id));
    Alert.alert('مسح كل الدرجات؟', `تُمسح ${countGrades(stats.entered)} من هذا النشاط.`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'مسح', style: 'destructive', onPress: () => bulk('مُسحت الدرجات', have.map((s) => ({ sid: s.id, value: null, mark: null }))) },
    ]);
  };

  return (
    <Screen>
      <Header title={act.title} subtitle={`${sectionSubjectLabel(act)} · ${formatDate(parseIsoDay(act.date))}`}
        right={<IconButton name="more-v" label="خيارات النشاط" onPress={() => setMenu(true)} />} />
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        <Pill small label={ACTIVITY_KIND_LABEL[act.kind] ?? 'نشاط'} />
        <Pill small label={`من ${arDigits(act.max)}`} />
        {act.due ? <Pill small label={`التسليم ${formatDate(parseIsoDay(act.due))}`} /> : null}
        {act.counted === false ? <Pill small tone="warn" label="لا يدخل في المجموع" /> : null}
        {stats.avg != null ? <Pill small tone="info" label={`المعدل ${formatScore(stats.avg)} (${formatPercent(stats.pct!)})`} /> : null}
        {stats.missing ? <Pill small tone="warn" label={`لم يسلّم ${arDigits(stats.missing)}`} /> : null}
      </Row>
      {act.note ? <T dim size={13}>{act.note}</T> : null}
      {siblings.length ? (
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          <T dim size={13}>الشعب الأخرى:</T>
          {siblings.map((a) => <Chip key={a.id} small label={sectionLabel(a.section_id, true)} onPress={() => router.replace(`/activities/${a.id}` as never)} />)}
        </Row>
      ) : null}
      {book ? <T size={13} color={c.accent}>نُقل إلى «{book.title}». إن غيّرت درجة هنا فأعد النقل.</T> : null}

      {!students.length ? (
        <Card><Empty icon="users" title="لا طلاب في الشعبة" action="إضافة طلاب" onAction={() => router.push(`/section/import?id=${act.section_id}`)} /></Card>
      ) : (
        <>
          <View style={{ gap: 6 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T weight="bold" size={14}>أُدخل {arDigits(stats.entered)} من {arDigits(stats.total)}</T>
              <T dim size={12}>«غ» غائب · «م» معفى</T>
            </Row>
            <ProgressBar value={stats.total ? stats.entered / stats.total : 0} />
          </View>
          {blank.length ? (
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              <Chip small label="الدرجة الكاملة للباقين" onPress={full} />
              <Chip small label="الباقون لم يسلّموا" onPress={missing} />
            </Row>
          ) : null}
          <Card style={{ paddingVertical: 4 }}>
            {students.map((s, i) => {
              const m = marks.get(s.id);
              return <MarkRow key={s.id} id={s.id} name={s.name} no={i + 1} value={m?.value ?? null} mark={m?.mark ?? null} max={act.max} note={absent.has(s.id) && !m?.mark ? 'غائب في ذلك اليوم' : undefined} onSave={save} onMove={move} register={register} />;
            })}
          </Card>
          <Button title="نقل درجة هذا النشاط إلى السجل" icon="chart" variant="secondary" disabled={!stats.entered} onPress={() => router.push(`/activities/carry?activity=${act.id}` as never)} />
        </>
      )}
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <SheetItem icon="edit" label="تعديل النشاط أو حذفه" onPress={() => { setMenu(false); router.push(`/activities/edit?id=${act.id}` as never); }} />
        <SheetItem icon="check" label="الدرجة الكاملة للباقين" onPress={full} />
        <SheetItem icon="flag" label="الباقون لم يسلّموا" onPress={missing} />
        <SheetItem icon="chart" label="نقل درجته إلى سجل الدرجات" onPress={() => { setMenu(false); router.push(`/activities/carry?activity=${act.id}` as never); }} />
        {stats.entered ? <SheetItem icon="trash" label="مسح كل الدرجات" danger onPress={clear} /> : null}
      </Sheet>
    </Screen>
  );
}
