/** اختيار الشعبة، والشعبة الافتراضية: من الرابط، ثم الحصة الجارية، ثم آخر شعبة فُتحت */
import { nowState } from '@nahj/shared';
import { ScrollView } from 'react-native';
import { Chip } from '@/components/ui';
import { all, getLocal, getTimetable } from '@/data/db';
import { allSections, sectionLabel } from '@/data/queries';

export function defaultSection(param?: string): string | null {
  const list = allSections();
  const ok = (id?: string | null) => (id && list.some((s) => s.id === id) ? id : null);
  const st = nowState(getTimetable(), all('slots'), new Date());
  return ok(param) ?? (st.kind === 'in' ? ok(st.slot?.section_id) : null) ?? ok(getLocal('lastSection')) ?? list[0]?.id ?? null;
}

export function SectionChips({ value, onChange }: { value: string | null; onChange: (id: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {allSections().map((s) => <Chip key={s.id} label={sectionLabel(s.id, true)} active={s.id === value} onPress={() => onChange(s.id)} />)}
    </ScrollView>
  );
}
