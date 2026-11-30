/** أداة إنشاء الأسئلة: أوراقي (مسودة / جاهزة / طُبعت) */
import { arDigits, EXAM_GRADE_LABEL, examMarks, formatDate, type ExamGrade } from '@nahj/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Icon } from '@/components/icon';
import { Pill } from '@/components/kit';
import { Card, Empty, Fab, Field, Header, IconButton, Row, Screen, T } from '@/components/ui';
import { all, useQuery } from '@/data/db';
import { useTheme } from '@/lib/theme';

const STATUS = { draft: { label: 'مسودة', tone: 'warn' }, ready: { label: 'جاهزة', tone: 'good' }, printed: { label: 'طُبعت', tone: 'info' } } as const;

export default function Exams() {
  const { c } = useTheme();
  const [q, setQ] = useState('');
  const exams = useQuery(() => all('exams').sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
  const shown = q.trim() ? exams.filter((e) => `${e.title} ${e.doc?.header?.section ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())) : exams;
  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Header title="إنشاء الأسئلة" subtitle="أوراق امتحانات جاهزة للطباعة بالشكل المعتمد"
          right={<IconButton name="table" label="بنك الأسئلة" onPress={() => router.push('/exams/bank')} />} />
        {exams.length > 4 ? <Field value={q} onChangeText={setQ} placeholder="ابحث في الأوراق…" /> : null}
        {exams.length === 0 ? (
          <Card>
            <Empty icon="quiz" title="لا أوراق بعد" body="أنشئ ورقة شهرية أو نصف سنة من قالب جاهز بالشكل العراقي، وعدّل أسئلتها ودرجاتها، ثم اطبعها مع مفتاح الإجابة."
              action="ورقة جديدة" onAction={() => router.push('/exams/new')} />
          </Card>
        ) : shown.map((e) => {
          const st = STATUS[e.status] ?? STATUS.draft;
          const sum = e.doc?.questions ? examMarks(e.doc) : 0;
          return (
            <Card key={e.id} onPress={() => router.push(`/exams/${e.id}`)} style={{ gap: 6 }}>
              <Row>
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="bold" size={16} lines={2}>{e.title || 'ورقة بلا عنوان'}</T>
                  <T dim size={13} lines={1}>{[EXAM_GRADE_LABEL[e.grade as ExamGrade] ?? '', e.doc?.header?.section, `من ${arDigits(e.total)}`].filter(Boolean).join(' · ')}</T>
                </View>
                <Pill small label={st.label} tone={st.tone} />
                <Icon name="forward" size={18} color={c.ink3} />
              </Row>
              <Row style={{ justifyContent: 'space-between' }}>
                <T dim size={12}>{`${arDigits(e.doc?.questions?.length ?? 0)} أسئلة · آخر تعديل ${formatDate(new Date(e.updated_at))}`}</T>
                {sum !== e.total ? <T size={12} weight="bold" color="#C8312B">{`المجموع ${arDigits(sum)} من ${arDigits(e.total)}`}</T> : null}
              </Row>
            </Card>
          );
        })}
        <View style={{ height: 80 }} />
      </Screen>
      <Fab title="ورقة جديدة" onPress={() => router.push('/exams/new')} />
    </View>
  );
}
