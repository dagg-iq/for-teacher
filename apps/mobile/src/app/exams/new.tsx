/** ورقة جديدة: الصف ← نوع الامتحان ← الدرجة الكلية ← القالب */
import {
  arDigits, buildExam, EXAM_GRADE_EN, EXAM_GRADE_LABEL, EXAM_KIND_LABEL, examSummary, TEMPLATE_LABEL, TOTAL_PRESETS,
  type ExamGrade, type ExamKind, type ExamTemplate,
} from '@nahj/shared';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { MarksInput } from '@/components/exam-items';
import { Button, Card, Chip, Field, Header, Row, Screen, SectionTitle, T } from '@/components/ui';
import { insert } from '@/data/db';
import { allSections, sectionLabel } from '@/data/queries';
import { useTheme } from '@/lib/theme';

const GRADES: ExamGrade[] = ['int1', 'int2', 'int3'];
const KINDS: ExamKind[] = ['monthly1', 'monthly2', 'midyear', 'quiz', 'final', 'custom'];
const TEMPLATES: { key: ExamTemplate; hint: string }[] = [
  { key: 'monthly', hint: 'قطعة + صح/خطأ، مفردات من الصندوق، قواعد، حوار، إنشاء' },
  { key: 'midyear', hint: 'قطعة موسّعة، مفردات وتوصيل، قواعد «اختر خمسة فقط» و«أعد الكتابة»، حوار وترقيم، إنشاء' },
  { key: 'quiz', hint: 'اختيار من متعدد + أكمل الفراغ' },
  { key: 'blank', hint: 'تبني الأسئلة بنفسك من الصفر' },
];

export default function NewExam() {
  const [grade, setGrade] = useState<ExamGrade>('int1');
  const [kind, setKind] = useState<ExamKind>('monthly1');
  const [total, setTotal] = useState(100);
  const [custom, setCustom] = useState(false);
  const [template, setTemplate] = useState<ExamTemplate>('monthly');
  // اختيار القالب يدوياً يمنع تغييره تلقائياً عند تغيير نوع الامتحان
  const [pinned, setPinned] = useState(false);
  const [subject, setSubject] = useState('English');
  const [sections, setSections] = useState<string[]>([]);
  const allSecs = useMemo(() => allSections(), []);
  const { c } = useTheme();
  // معاينة توزيع الدرجات للقالب المختار
  const preview = useMemo(() => examSummary(buildExam({ template, grade, kind, total })), [template, grade, kind, total]);

  const create = () => {
    const sectionText = sections.map((s) => sectionLabel(s, true)).join('، ');
    const doc = buildExam({ template, grade, kind, total, subject: subject.trim() || 'English', section: sectionText || undefined });
    const row = insert('exams', {
      title: `${EXAM_KIND_LABEL[kind]} — ${EXAM_GRADE_LABEL[grade]}`, grade, kind, total, doc, status: 'draft', section_ids: sections,
    } as never);
    router.replace(`/exams/${row.id}`);
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="ورقة جديدة" subtitle="الإنكليزي — المتوسط" />
      <SectionTitle title="الصف" />
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {GRADES.map((g) => <Chip key={g} label={EXAM_GRADE_LABEL[g]} active={grade === g} onPress={() => setGrade(g)} />)}
      </Row>
      <T dim size={12}>{EXAM_GRADE_EN[grade]} — يُطبع في الترويسة</T>

      <SectionTitle title="نوع الامتحان" />
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {KINDS.map((k) => <Chip key={k} label={EXAM_KIND_LABEL[k]} active={kind === k} onPress={() => { setKind(k); if (!pinned) setTemplate(k === 'midyear' || k === 'final' ? 'midyear' : k === 'quiz' ? 'quiz' : k === 'custom' ? 'blank' : 'monthly'); }} />)}
      </Row>

      <SectionTitle title="الدرجة الكلية" />
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {TOTAL_PRESETS.map((t) => <Chip key={t} label={arDigits(t)} active={!custom && total === t} onPress={() => { setCustom(false); setTotal(t); }} />)}
        <Chip label="أخرى" active={custom} onPress={() => setCustom(true)} />
      </Row>
      {custom ? <Row style={{ justifyContent: 'space-between' }}><T size={14}>الدرجة الكلية</T><MarksInput value={total} onChange={(v) => setTotal(Math.max(1, v))} max={300} /></Row> : null}

      <SectionTitle title="القالب" />
      <View style={{ gap: 8 }}>
        {TEMPLATES.map((t) => (
          <Card key={t.key} onPress={() => { setTemplate(t.key); setPinned(true); }} style={{ gap: 4, borderWidth: 2, borderColor: template === t.key ? c.accent : 'transparent' }}>
            <T weight="bold" size={15}>{TEMPLATE_LABEL[t.key]}</T>
            <T dim size={13}>{t.hint}</T>
            {template === t.key && preview.questions.length ? (
              <T size={12} color={c.accent} weight="bold">{preview.questions.map((q) => `${q.label}: ${arDigits(q.marks)}`).join('   ·   ')}</T>
            ) : null}
          </Card>
        ))}
      </View>
      <T dim size={12}>الدرجات توزَّع تلقائياً على الأسئلة لتساوي {arDigits(total)}، وتعدّلها كما تشاء.</T>

      <SectionTitle title="المادة والشعب" />
      <Field label="المادة" value={subject} onChangeText={setSubject} style={{ writingDirection: 'ltr', textAlign: 'left' }} />
      {allSecs.length ? (
        <>
          <T dim size={12}>الشعب (اختياري — تظهر في الترويسة وتفيد عند إنشاء سجل الدرجات)</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {allSecs.map((s) => <Chip key={s.id} small label={sectionLabel(s.id, true)} active={sections.includes(s.id)} onPress={() => setSections((x) => (x.includes(s.id) ? x.filter((i) => i !== s.id) : [...x, s.id]))} />)}
          </Row>
        </>
      ) : null}
      <Button title="إنشاء الورقة" icon="check" onPress={create} style={{ marginTop: 8 }} />
    </Screen>
  );
}
