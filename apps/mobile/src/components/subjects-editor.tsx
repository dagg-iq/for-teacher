/** مواد الصف: الأساسية أولاً، ومعها أي مواد أخرى يدرّسها المدرس للصف نفسه */
import { cleanSubject, COMMON_SUBJECTS, sameSubject, teacherSubjects, uniqueSubjects } from '@nahj/shared';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Chip, Field, IconButton, Row, T } from '@/components/ui';
import { useSettings } from '@/data/db';
import { subjectUsage, type SubjectDraft } from '@/data/subjects';
import { Alert } from '@/lib/dialog';

export function SubjectsEditor({ classId, value, onChange }: { classId?: string; value: SubjectDraft[]; onChange: (v: SubjectDraft[]) => void }) {
  const profile = useSettings().profile;
  const [focus, setFocus] = useState(0);
  const at = Math.min(focus, value.length - 1);
  const suggestions = uniqueSubjects([...teacherSubjects(profile), ...COMMON_SUBJECTS]).slice(0, 14);
  const set = (i: number, name: string) => onChange(value.map((x, j) => (j === i ? { ...x, name } : x)));
  const drop = (i: number) => {
    const from = value[i].from;
    const u = classId && from !== undefined ? subjectUsage(classId, from) : null;
    if (u?.total) {
      const parts = [u.books && `سجلات: ${u.books}`, u.activities && `نشاطات: ${u.activities}`, u.points && `نقاط مشاركة: ${u.points}`, u.slots && `حصص: ${u.slots}`, u.plans && `تحضير: ${u.plans}`].filter(Boolean).join('، ');
      Alert.alert(`«${from}» لها بيانات`, `${parts}.\nلا تُزال المادة وهي مستعملة: انقل سجلاتها إلى مادة أخرى (من قائمة السجل) أو احذفها أولاً.`, [{ text: 'حسناً' }]);
      return;
    }
    onChange(value.filter((_, j) => j !== i));
  };
  const makeFirst = (i: number) => { onChange([value[i], ...value.filter((_, j) => j !== i)]); setFocus(0); };
  const canAdd = !!cleanSubject(value[value.length - 1]?.name);
  return (
    <View style={{ gap: 8 }}>
      {value.map((x, i) => (
        <View key={x.from ?? `new-${i}`} style={{ gap: 4 }}>
          <Row gap={8} style={{ alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Field label={i ? undefined : 'المادة'} accessibilityLabel={i ? `مادة أخرى ${i}` : 'المادة'} value={x.name} onFocus={() => setFocus(i)} onChangeText={(t) => set(i, t)}
                placeholder={i ? 'اسم المادة' : 'المادة التي تدرّسها لهذا الصف'} />
            </View>
            {i ? <IconButton name="trash" label={`إزالة ${x.name || 'المادة'}`} onPress={() => drop(i)} /> : null}
          </Row>
          {i && x.from !== undefined ? <View style={{ flexDirection: 'row' }}><Chip small label="اجعلها المادة الأساسية" onPress={() => makeFirst(i)} /></View> : null}
        </View>
      ))}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {suggestions.map((s) => <Chip key={s} label={s} small active={sameSubject(value[at]?.name, s)} onPress={() => set(at, s)} />)}
      </ScrollView>
      <Button title="مادة أخرى لهذا الصف" icon="plus" small variant="secondary" disabled={!canAdd} style={{ alignSelf: 'flex-start' }}
        onPress={() => { onChange([...value, { name: '' }]); setFocus(value.length); }} />
      {value.length > 1 ? <T dim size={12}>الطلاب والحضور مشتركون بين المواد، ولكل مادة سجلاتها ونشاطاتها وتقاريرها.</T> : null}
    </View>
  );
}
