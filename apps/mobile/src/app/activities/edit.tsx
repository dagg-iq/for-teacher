import { ACTIVITY_KIND_LABEL, arDigits, isoDay, parseIsoDay, parseNumber, sameSubject, subjectKey, uniqueSubjects, type Activity, type ActivityKind } from '@nahj/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { SectionPicker } from '@/components/components-editor';
import { DateSheet } from '@/components/date-sheet';
import { ToggleRow } from '@/components/kit';
import { defaultSection } from '@/components/section-chips';
import { SubjectBar } from '@/components/subject-bar';
import { Button, Chip, Empty, Field, Header, IconButton, Row, Screen, T } from '@/components/ui';
import { createActivity, marksOf } from '@/data/activities';
import { count, get, updateMany, useQuery, where } from '@/data/db';
import { allSections, hasSubjects, sectionClass, sectionSubjectLabel, subjectOf, subjectsOf } from '@/data/queries';
import { Alert } from '@/lib/dialog';
import { useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { removeWithUndo } from '@/lib/undo';

const MAXES = [5, 10, 20, 25, 50, 100];

/** نشاط جديد (لشعبة أو أكثر) أو تعديل نشاط (?id=) */
export default function ActivityEdit() {
  const p = useLocalSearchParams<{ id?: string; section?: string; sections?: string; subject?: string; title?: string; kind?: string; date?: string; note?: string }>();
  const { tone } = useTheme();
  const cur = get('activities', p.id);
  const sections = useQuery(() => allSections().map((s) => ({ s, n: count('students', (x) => x.section_id === s.id) })));
  const [title, setTitle] = useState(cur?.title ?? p.title ?? '');
  const [kind, setKind] = useState<ActivityKind>(cur?.kind ?? (p.kind && p.kind in ACTIVITY_KIND_LABEL ? (p.kind as ActivityKind) : 'activity'));
  const [maxText, setMaxText] = useState(arDigits(cur?.max ?? 10));
  const [date, setDate] = useState(cur?.date ?? p.date ?? isoDay());
  const [due, setDue] = useState<string | null>(cur?.due ?? null);
  const [note, setNote] = useState(cur?.note ?? p.note ?? '');
  const [counted, setCounted] = useState(cur ? cur.counted !== false : true);
  const [picked, setPicked] = useState<string[]>(() => {
    if (cur) return [cur.section_id];
    const list = (p.sections ?? '').split(',').filter((id) => get('sections', id));
    if (list.length) return list;
    const d = defaultSection(p.section);
    return d ? [d] : [];
  });
  const [subj, setSubj] = useState<string | null>(cur ? subjectOf(cur) : p.subject ?? null);
  const [cal, setCal] = useState<'date' | 'due' | null>(null);
  if (p.id && !cur) return <Screen><Header title="النشاط" /><Empty title="النشاط غير موجود" /></Screen>;

  const max = parseNumber(maxText);
  const okMax = max != null && max > 0 && max <= 1000;
  const options = uniqueSubjects(picked.flatMap((id) => subjectsOf(id)));
  const subject = options.find((x) => sameSubject(x, subj)) ?? options[0] ?? '';
  const multi = picked.some((id) => hasSubjects(id));
  const targets = multi ? picked.filter((id) => subjectsOf(id).some((x) => sameSubject(x, subject))) : picked;
  const withDue = kind === 'homework' || kind === 'project' || kind === 'report';
  const badDue = withDue && !!due && due < date;
  const ready = title.trim().length > 0 && okMax && targets.length > 0 && !badDue;

  const data = () => ({ title: title.trim().slice(0, 200), kind, max: max!, date, due: withDue ? due : null, note: note.trim() || null, counted });

  const saveEdit = (all: boolean) => {
    const rows: Activity[] = all ? where('activities', (a) => !!a.batch_id && a.batch_id === cur!.batch_id) : [cur!];
    const over = rows.reduce((n, a) => n + [...marksOf(a.id).values()].filter((m) => (m.value ?? 0) > max!).length, 0);
    const write = () => {
      // في «كل الشعب» تبقى مادة كل شعبة كما هي
      updateMany('activities', rows.map((a) => ({ id: a.id, patch: { ...data(), ...(a.id === cur!.id ? { subject: subjectKey(sectionClass(a.section_id), subject) } : {}) } })));
      toast('حُفظ النشاط', { icon: 'check' });
      if (router.canGoBack()) router.back(); else router.replace(`/activities/${cur!.id}` as never);
    };
    if (!over) { write(); return; }
    Alert.alert('درجات أعلى من العظمى الجديدة', `${arDigits(over)} من الدرجات المسجّلة أكبر من ${arDigits(max!)}. ستبقى كما هي وتحتاج تصحيحاً. هل تحفظ؟`, [
      { text: 'إلغاء', style: 'cancel' }, { text: 'حفظ', onPress: write },
    ]);
  };

  const save = () => {
    if (cur) {
      const siblings = cur.batch_id ? where('activities', (a) => a.batch_id === cur.batch_id).length : 1;
      if (siblings > 1) {
        Alert.alert('النشاط مشترك بين شعب', 'أُنشئ هذا النشاط لعدة شعب معاً. أين تريد التعديل؟', [
          { text: 'إلغاء', style: 'cancel' },
          { text: 'هذه الشعبة فقط', onPress: () => saveEdit(false) },
          { text: 'كل الشعب', onPress: () => saveEdit(true) },
        ]);
        return;
      }
      saveEdit(false);
      return;
    }
    const made = createActivity(targets, { ...data(), subject });
    if (made.length === 1) router.replace(`/activities/${made[0].id}` as never);
    else {
      toast(`أُنشئ النشاط لـ${arDigits(made.length)} شعب`, { icon: 'check' });
      router.replace(`/activities?section=${targets[0]}&tab=list${multi ? `&subject=${encodeURIComponent(subject)}` : ''}` as never);
    }
  };

  const day = (d: string) => (d === isoDay() ? 'اليوم' : arDigits(d.split('-').reverse().join('/')));
  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={cur ? 'تعديل النشاط' : 'نشاط جديد'} subtitle={cur ? sectionSubjectLabel(cur) : undefined}
        right={cur ? <IconButton name="trash" label="حذف النشاط" onPress={() => Alert.alert('حذف النشاط؟', `يُحذف «${cur.title}» ودرجات هذه الشعبة فيه. ما نُقل إلى سجل الدرجات يبقى.`, [
          { text: 'إلغاء', style: 'cancel' },
          { text: 'حذف', style: 'destructive', onPress: () => { const back = `/activities?section=${cur.section_id}&tab=list`; removeWithUndo('activities', cur.id, 'حُذف النشاط'); router.dismissTo(back as never); } },
        ])} /> : undefined} />
      <Field label="العنوان" value={title} onChangeText={setTitle} placeholder="مثال: حل تمارين الفصل الثاني" maxLength={200} autoFocus={!cur && !p.title} />
      <View style={{ gap: 8 }}>
        <T weight="bold" size={14}>النوع</T>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {(Object.keys(ACTIVITY_KIND_LABEL) as ActivityKind[]).map((k) => <Chip key={k} label={ACTIVITY_KIND_LABEL[k]} active={kind === k} onPress={() => setKind(k)} />)}
        </Row>
      </View>
      <View style={{ gap: 8 }}>
        <Field label="الدرجة العظمى" value={maxText} onChangeText={setMaxText} keyboardType="decimal-pad" selectTextOnFocus />
        <Row gap={8} style={{ flexWrap: 'wrap' }}>{MAXES.map((m) => <Chip key={m} small label={arDigits(m)} active={max === m} onPress={() => setMaxText(arDigits(m))} />)}</Row>
        {!okMax ? <T size={12} color={tone.bad.ink}>اكتب رقماً من {arDigits(1)} إلى {arDigits(1000)}</T> : null}
      </View>
      <View style={{ gap: 8 }}>
        <T weight="bold" size={14}>{withDue ? 'التاريخ والتسليم' : 'التاريخ'}</T>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <Chip label={`التاريخ: ${day(date)}`} onPress={() => setCal('date')} />
          {withDue ? <Chip label={due ? `التسليم: ${day(due)}` : 'موعد التسليم (اختياري)'} active={!!due} onPress={() => setCal('due')} /> : null}
          {withDue && due ? <Chip small label="بلا موعد" onPress={() => setDue(null)} /> : null}
        </Row>
        {badDue ? <T size={12} color={tone.bad.ink}>موعد التسليم قبل تاريخ النشاط</T> : null}
      </View>
      {!cur ? (
        <SectionPicker sections={sections} picked={picked} hint="اختر أكثر من شعبة لإنشاء النشاط نفسه لكل منها." onToggle={(id) => setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]))} onAll={(all) => setPicked(all ? sections.map((x) => x.s.id) : [])} />
      ) : null}
      {multi ? <SubjectBar subjects={options} subject={subject} onChange={setSubj} label /> : null}
      {targets.length < picked.length ? <T dim size={12}>{arDigits(picked.length - targets.length)} من الشعب المختارة لا تُدرَّس فيها «{subject}»، فلا يُنشأ لها.</T> : null}
      <Field label="ملاحظة (اختياري)" value={note} onChangeText={setNote} multiline style={{ minHeight: 70 }} />
      <ToggleRow title="يدخل في المجموع" subtitle="يُحسب في مجموع نشاطات الطالب وفي النقل إلى سجل الدرجات" value={counted} onChange={setCounted} />
      <Button title={cur ? 'حفظ' : targets.length > 1 ? 'إنشاء للشعب المختارة' : 'حفظ وإدخال الدرجات'} icon="check" disabled={!ready} onPress={save} />
      <DateSheet visible={!!cal} value={cal === 'due' ? due ?? date : date} max="2100-01-01" onClose={() => setCal(null)}
        onPick={(d) => { if (cal === 'due') setDue(d); else setDate(isoDay(parseIsoDay(d))); setCal(null); }} />
    </Screen>
  );
}
