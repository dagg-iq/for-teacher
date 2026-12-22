/** اختيار المادة في شاشات الشعبة. لا يظهر شيء إن كانت للشعبة مادة واحدة */
import { nowState, sameSubject } from '@nahj/shared';
import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { Chip, Row, T } from '@/components/ui';
import { all, getLocal, getTimetable, setLocal, useQuery } from '@/data/db';
import { subjectOf, subjectsOf } from '@/data/queries';

/** مادة الحصة الجارية الآن لهذه الشعبة */
function subjectNow(sectionId: string): string | null {
  const st = nowState(getTimetable(), all('slots'), new Date());
  return st.kind === 'in' && st.slot?.section_id === sectionId ? subjectOf(st.slot) : null;
}

/** المادة المختارة لشعبة: من الرابط، ثم الحصة الجارية، ثم آخر اختيار على هذا الجهاز، ثم الأساسية */
export function useSubject(sectionId: string | null | undefined, param?: string) {
  const subjects = useQuery(() => (sectionId ? subjectsOf(sectionId) : []), [sectionId]);
  const [picked, setPicked] = useState<{ sid: string; subject: string } | null>(sectionId && param ? { sid: sectionId, subject: param } : null);
  useEffect(() => { if (sectionId && param) setPicked({ sid: sectionId, subject: param }); }, [param]); // eslint-disable-line react-hooks/exhaustive-deps
  const find = (x: string | null | undefined) => (x ? subjects.find((s) => sameSubject(s, x)) : undefined);
  const multi = subjects.length > 1;
  const subject = (multi && sectionId
    ? find(picked?.sid === sectionId ? picked.subject : null) ?? find(subjectNow(sectionId)) ?? find(getLocal(`subj.${sectionId}`))
    : undefined) ?? subjects[0] ?? '';
  const setSubject = (s: string) => {
    if (!sectionId) return;
    setPicked({ sid: sectionId, subject: s });
    setLocal(`subj.${sectionId}`, s);
  };
  // بمادة واحدة لا نرشّح ولا نضيف شيئاً إلى الروابط
  return { subjects, subject, setSubject, multi, filter: multi ? subject : undefined, query: multi ? `&subject=${encodeURIComponent(subject)}` : '' };
}

export function SubjectBar({ subjects, subject, onChange, label }: { subjects: string[]; subject: string; onChange: (s: string) => void; label?: boolean }) {
  if (subjects.length < 2) return null;
  return (
    <Row gap={8}>
      {label ? <T dim size={13} weight="bold">المادة</T> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {subjects.map((s) => <Chip key={s} small label={s} active={sameSubject(s, subject)} onPress={() => onChange(s)} />)}
      </ScrollView>
    </Row>
  );
}
