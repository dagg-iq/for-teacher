import { arDigits, classSubjects, isoDay, sameSubject, subjectKey, subjectName, type LessonPlan } from '@nahj/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { ToggleRow } from '@/components/kit';
import { WhenPicker } from '@/components/when';
import { Button, Chip, Field, Header, IconButton, Row, Screen, T } from '@/components/ui';
import { get, insert, update } from '@/data/db';
import { classesSorted, sectionLabel, sectionsOf } from '@/data/queries';
import { Alert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { removeWithUndo } from '@/lib/undo';

const METHODS = ['المحاضرة', 'المناقشة والحوار', 'الاستجواب', 'الاستقراء', 'حل المشكلات', 'التعلّم التعاوني', 'العصف الذهني', 'التجربة العملية', 'الخرائط الذهنية'];
const MATERIALS = ['السبورة', 'الكتاب المدرسي', 'جهاز العرض', 'وسائل توضيحية', 'المختبر', 'أوراق عمل'];

export default function PlanEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  // بعد أول حفظ (مثلاً «طباعة» لتحضير جديد) يصبح التحضير موجوداً: الحفظ التالي يعدّله لا ينشئ نسخة ثانية
  const [savedId, setSavedId] = useState<string | undefined>(id);
  const p = savedId ? get('lesson_plans', savedId) : undefined;
  const classes = classesSorted();
  const [date, setDate] = useState(() => (p ? new Date(`${p.date}T08:00:00`) : new Date()));
  const [title, setTitle] = useState(p?.title ?? '');
  const [classId, setClassId] = useState<string | null>(p?.class_id ?? classes[0]?.id ?? null);
  const [sectionIds, setSectionIds] = useState<string[]>(p?.section_ids ?? []);
  const [objectives, setObjectives] = useState(p?.objectives ?? '');
  const [materials, setMaterials] = useState(p?.materials ?? '');
  const [method, setMethod] = useState(p?.method ?? '');
  const [steps, setSteps] = useState(p?.steps ?? '');
  const [evaluation, setEvaluation] = useState(p?.evaluation ?? '');
  const [homework, setHomework] = useState(p?.homework ?? '');
  const [done, setDone] = useState(!!p?.done);
  const klass = get('classes', classId);
  const subjects = classSubjects(klass);
  const [subj, setSubj] = useState<string | null>(p ? subjectName(get('classes', p.class_id), p.subject) : null);
  const subject = subjects.find((x) => sameSubject(x, subj)) ?? subjects[0];

  const add = (cur: string, set: (v: string) => void, word: string) => set(cur.includes(word) ? cur : cur ? `${cur}، ${word}` : word);
  const data = (): Omit<LessonPlan, 'id' | 'created_at' | 'updated_at'> => ({
    date: isoDay(date), title: title.trim(), class_id: classId, subject: subjectKey(klass, subject), section_ids: sectionIds, objectives, materials, method, steps, evaluation, homework, done,
  });
  const save = (then?: (id: string) => void) => {
    const row = p ? update('lesson_plans', p.id, data()) : insert('lesson_plans', data());
    if (row) setSavedId(row.id);
    clean.current = JSON.stringify(data());
    toast('حُفظ التحضير', { icon: 'check' });
    if (then && row) then(row.id);
    else if (router.canGoBack()) router.back();
    else router.replace('/plans');
  };

  // الخروج بلا حفظ (رجوع الهاتف أو سحب الشاشة): لا يضيع ما كُتب — زر «حفظ» في الرسالة
  const clean = useRef<string | null>(null);
  const now = JSON.stringify(data());
  if (clean.current === null) clean.current = now;
  const latest = useRef({ id: savedId, now, row: data() });
  latest.current = { id: savedId, now, row: data() };
  const gone = useRef(false);
  useEffect(() => () => {
    const { id: rid, now: text, row } = latest.current;
    if (gone.current || text === clean.current) return;
    toast('خرجت قبل حفظ التحضير', { icon: 'info', action: { label: 'حفظ', onPress: () => {
      const d = { ...row, title: row.title || 'تحضير بلا عنوان' };
      if (rid) update('lesson_plans', rid, d); else insert('lesson_plans', d);
      toast('حُفظ التحضير', { icon: 'check' });
    } } });
  }, []);

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={p ? 'التحضير' : 'تحضير جديد'}
        right={p ? <IconButton name="trash" label="حذف" onPress={() => Alert.alert('حذف التحضير؟', undefined, [{ text: 'إلغاء', style: 'cancel' }, { text: 'حذف', style: 'destructive', onPress: () => { gone.current = true; removeWithUndo('lesson_plans', p.id, 'حُذف التحضير'); router.back(); } }])} /> : undefined} />
      <Field label="عنوان الدرس" value={title} onChangeText={setTitle} placeholder="مثال: قانون نيوتن الثاني" />
      <WhenPicker value={date} onChange={setDate} withTime={false} />
      {classes.length ? (
        <View style={{ gap: 8 }}>
          <T weight="bold" size={14}>الصف</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {classes.map((k) => <Chip key={k.id} label={k.name} active={classId === k.id} onPress={() => { setClassId(k.id); setSectionIds([]); setSubj(null); }} />)}
          </Row>
          {classId ? (
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {sectionsOf(classId).map((s) => <Chip key={s.id} small label={sectionLabel(s.id, true)} active={sectionIds.includes(s.id)} onPress={() => setSectionIds((x) => (x.includes(s.id) ? x.filter((y) => y !== s.id) : [...x, s.id]))} />)}
            </Row>
          ) : null}
          {subjects.length > 1 ? (
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              <T dim size={13} weight="bold">المادة</T>
              {subjects.map((x) => <Chip key={x} small label={x} active={x === subject} onPress={() => setSubj(x)} />)}
            </Row>
          ) : null}
        </View>
      ) : null}
      <Field label="الأهداف السلوكية" value={objectives} onChangeText={setObjectives} multiline placeholder={'أن يعرّف الطالب…\nأن يطبّق الطالب…'} style={{ minHeight: 90 }} />
      <View style={{ gap: 8 }}>
        <Field label="الوسائل التعليمية" value={materials} onChangeText={setMaterials} />
        <Row gap={6} style={{ flexWrap: 'wrap' }}>{MATERIALS.map((m) => <Chip key={m} small label={m} onPress={() => add(materials, setMaterials, m)} />)}</Row>
      </View>
      <View style={{ gap: 8 }}>
        <Field label="طريقة التدريس" value={method} onChangeText={setMethod} />
        <Row gap={6} style={{ flexWrap: 'wrap' }}>{METHODS.map((m) => <Chip key={m} small label={m} onPress={() => add(method, setMethod, m)} />)}</Row>
      </View>
      <Field label="خطوات الدرس (العرض)" value={steps} onChangeText={setSteps} multiline placeholder={arDigits('التمهيد (5 د)\nالعرض (30 د)\nالخاتمة (5 د)')} style={{ minHeight: 110 }} />
      <Field label="التقويم" value={evaluation} onChangeText={setEvaluation} multiline style={{ minHeight: 70 }} />
      <View style={{ gap: 8 }}>
        <Field label="الواجب البيتي" value={homework} onChangeText={setHomework} />
        {homework.trim() ? (
          <View style={{ flexDirection: 'row' }}>
            <Chip small label="اجعله نشاطاً بدرجات" onPress={() => router.push({ pathname: '/activities/edit', params: {
              title: homework.trim().replace(/\s+/g, ' ').slice(0, 200), kind: 'homework', date: isoDay(date), ...(subject ? { subject } : {}),
              sections: (sectionIds.length ? sectionIds : classId ? sectionsOf(classId).map((s) => s.id) : []).join(','),
            } } as never)} />
          </View>
        ) : null}
      </View>
      <ToggleRow title="نُفّذ الدرس" value={done} onChange={setDone} />
      <Row gap={8}>
        <Button title="طباعة" icon="print" variant="secondary" disabled={!title.trim()} onPress={() => save((pid) => router.push(`/print?kind=plan&id=${pid}`))} />
        <Button title="حفظ" icon="check" style={{ flex: 1 }} disabled={!title.trim()} onPress={() => save()} />
      </Row>
    </Screen>
  );
}
