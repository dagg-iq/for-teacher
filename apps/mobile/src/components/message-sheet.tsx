/** رسالة ولي الأمر: يختار المدرس ما فيها، ويعدّل النص، ثم يرسلها بواتساب أو يشاركها */
import { iraqiPhone, parentMessage, whatsappLink, type MessageParts } from '@nahj/shared';
import * as Linking from 'expo-linking';
import { useMemo, useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { Sheet } from '@/components/sheet';
import { Button, Chip, Field, Row, T } from '@/components/ui';
import { studentActivity } from '@/data/activities';
import { get, useSettings } from '@/data/db';
import { absencesOf, booksOfSection, sheetOf, subjectOf, subjectsOf } from '@/data/queries';
import { toast } from '@/lib/toast';

/** بيانات الرسالة من سجلات الطالب ونشاطاته وغيابه (كل المواد، بترتيب السنة) */
export function messageData(studentId: string) {
  const s = get('students', studentId);
  if (!s) return null;
  const subjects = subjectsOf(s.section_id);
  const results = (subjects.length ? subjects : [undefined]).flatMap((subject) => {
    const { sets, loose } = booksOfSection(s.section_id, false, subject);
    return [...loose.slice().reverse(), ...sets.slice(0, 1).flatMap((x) => x.books)].flatMap((b) => {
      const r = sheetOf(b).find((x) => x.student.id === s.id);
      return r?.verdict && b.result.column_id ? [{ subject: subjectOf(b), title: b.title, value: r.values[b.result.column_id], label: r.verdict.label }] : [];
    });
  });
  const activities = studentActivity(s.id).map((x) => ({ subject: x.subject, got: x.total.got, max: x.total.max, missing: x.total.missing, points: x.points.total, answers: x.points.answers, asked: x.points.asked }))
    .filter((x) => x.max || x.missing || x.points || x.asked);
  const ab = absencesOf(s.id);
  return { student: s.name, results, activities, absent: ab.absent, late: ab.late };
}

export function MessageSheet({ studentId, onClose, onSent, start }: { studentId: string; onClose: () => void; onSent?: () => void; start?: MessageParts }) {
  const profile = useSettings().profile;
  const student = get('students', studentId);
  const data = useMemo(() => messageData(studentId), [studentId]);
  const [parts, setParts] = useState<MessageParts>(start ?? { results: 'last', activities: true, absence: true });
  const [subject, setSubject] = useState<string | null>(null);
  const [edited, setEdited] = useState<string | null>(null);
  const phone = iraqiPhone(student?.parent_phone);
  if (!student || !data) return null;
  const subjects = [...new Set([...data.results, ...data.activities].map((x) => x.subject))].filter(Boolean);
  const only = <X extends { subject: string }>(l: X[]) => (subject ? l.filter((x) => x.subject === subject) : l);
  const text = edited ?? parentMessage({ ...data, results: only(data.results), activities: only(data.activities), teacher: { name: profile?.name ?? '', gender: profile?.gender ?? 'm' } }, parts);
  const set = (p: Partial<MessageParts>) => { setParts({ ...parts, ...p }); setEdited(null); };
  const send = () => {
    Linking.openURL(whatsappLink(phone!, text)).then(() => { onSent?.(); onClose(); }).catch(() => toast('تعذّر فتح واتساب', { tone: 'bad', icon: 'info' }));
  };
  return (
    <Sheet visible onClose={onClose}>
      <ScrollView style={{ maxHeight: 600 }} contentContainerStyle={{ gap: 12, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
        <T display size={22}>رسالة ولي أمر {student.name.split(' ')[0]}</T>
        {subjects.length > 1 ? (
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            <Chip small label="كل المواد" active={!subject} onPress={() => { setSubject(null); setEdited(null); }} />
            {subjects.map((s) => <Chip key={s} small label={s} active={subject === s} onPress={() => { setSubject(s); setEdited(null); }} />)}
          </Row>
        ) : null}
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {data.results.length ? <Chip small label="آخر نتيجة" active={parts.results === 'last'} onPress={() => set({ results: parts.results === 'last' ? 'none' : 'last' })} /> : null}
          {data.results.length > 1 ? <Chip small label="كل النتائج" active={parts.results === 'all'} onPress={() => set({ results: parts.results === 'all' ? 'none' : 'all' })} /> : null}
          {data.activities.length ? <Chip small label="النشاطات والمشاركة" active={parts.activities} onPress={() => set({ activities: !parts.activities })} /> : null}
          {data.absent || data.late ? <Chip small label="الغياب" active={parts.absence} onPress={() => set({ absence: !parts.absence })} /> : null}
        </Row>
        <Field value={text} onChangeText={setEdited} multiline style={{ minHeight: 190 }} accessibilityLabel="نص الرسالة" />
        <View style={{ gap: 8 }}>
          {phone ? <Button title="فتح واتساب" icon="whatsapp" onPress={send} /> : <T dim size={13}>لا رقم صالح لولي الأمر. أضفه من ملف الطالب، أو شارك النص.</T>}
          <Button title="مشاركة النص" icon="share" variant="secondary" onPress={() => { Share.share({ message: text }).then(() => onSent?.()).catch(() => {}); }} />
        </View>
      </ScrollView>
    </Sheet>
  );
}
