import { arDigits, countStudents, iraqiPhone, isoDay } from '@nahj/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Pill } from '@/components/kit';
import { MessageSheet } from '@/components/message-sheet';
import { PressScale } from '@/components/motion';
import { defaultSection, SectionChips } from '@/components/section-chips';
import { Button, Card, Chip, Empty, Header, Row, Screen, T } from '@/components/ui';
import { studentActivity } from '@/data/activities';
import { useQuery } from '@/data/db';
import { attendanceOn, booksOfSection, sectionLabel, sheetOf, studentsOf } from '@/data/queries';
import { useTheme } from '@/lib/theme';

type Filter = 'absent' | 'missing' | 'failing' | 'all';
const FILTERS: { key: Filter; label: string; empty: string }[] = [
  { key: 'absent', label: 'الغائبون اليوم', empty: 'لا غائبين مسجّلين اليوم في هذه الشعبة.' },
  { key: 'missing', label: 'لم يسلّموا', empty: 'لا نشاطات غير مسلّمة.' },
  { key: 'failing', label: 'الراسبون', empty: 'لا راسبين في آخر نتيجة.' },
  { key: 'all', label: 'كل الطلاب', empty: 'لا طلاب في هذه الشعبة.' },
];

/** رسائل أولياء الأمور: قائمة يمرّ عليها المدرس، وتُفتح محادثة واحدة كل مرة. لا إرسال جماعي ولا تلقائي */
export default function Messages() {
  const p = useLocalSearchParams<{ section?: string; filter?: Filter }>();
  const { c } = useTheme();
  const [sectionId, setSectionId] = useState(() => defaultSection(p.section));
  const [filter, setFilter] = useState<Filter>(FILTERS.some((f) => f.key === p.filter) ? p.filter! : 'absent');
  const [open, setOpen] = useState<string | null>(null);
  // ما فُتح في هذه الجلسة: التطبيق لا يعرف هل أُرسلت فعلاً، لذلك «فُتحت» لا «أُرسلت»
  const [opened, setOpened] = useState<string[]>([]);
  const rows = useQuery(() => {
    if (!sectionId) return [];
    const students = studentsOf(sectionId);
    if (filter === 'absent') {
      const day = attendanceOn(sectionId, isoDay());
      return students.filter((s) => day.get(s.id)?.status === 'absent').map((s) => ({ s, why: 'غائب اليوم' }));
    }
    if (filter === 'missing') {
      return students.flatMap((s) => {
        const n = studentActivity(s.id).reduce((t, x) => t + x.total.missing, 0);
        return n ? [{ s, why: `لم يُسلَّم: ${arDigits(n)}` }] : [];
      });
    }
    if (filter === 'failing') {
      // آخر سجل فيه نتيجة للطالب في كل مادة
      const { sets, loose } = booksOfSection(sectionId, false);
      const books = [...loose.slice().reverse(), ...sets.flatMap((x) => x.books)].filter((b) => b.result.column_id);
      const last = new Map<string, Map<string, { title: string; pass: boolean }>>();
      for (const b of books) for (const r of sheetOf(b)) {
        if (!r.verdict) continue;
        const m = last.get(r.student.id) ?? new Map();
        m.set(b.subject ?? '', { title: b.title, pass: r.verdict.pass });
        last.set(r.student.id, m);
      }
      return students.flatMap((s) => {
        const bad = [...(last.get(s.id)?.values() ?? [])].filter((x) => !x.pass);
        return bad.length ? [{ s, why: arDigits(bad.map((x) => x.title).join('، ')) }] : [];
      });
    }
    return students.map((s) => ({ s, why: '' }));
  }, [sectionId, filter]);
  const reachable = useMemo(() => rows.filter((r) => iraqiPhone(r.s.parent_phone)), [rows]);
  const next = reachable.find((r) => !opened.includes(r.s.id));
  if (!sectionId) return <Screen><Header title="رسائل أولياء الأمور" /><Empty icon="school" title="لا شعب بعد" action="إضافة صف" onAction={() => router.push('/class/new')} /></Screen>;
  const f = FILTERS.find((x) => x.key === filter)!;
  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="رسائل أولياء الأمور" subtitle={sectionLabel(sectionId)} />
      <SectionChips value={sectionId} onChange={setSectionId} />
      <Row gap={8} style={{ flexWrap: 'wrap' }}>{FILTERS.map((x) => <Chip key={x.key} small label={x.label} active={filter === x.key} onPress={() => setFilter(x.key)} />)}</Row>
      {rows.length ? (
        <>
          <Card tone="soft" style={{ gap: 10 }}>
            <T size={13} color={c.softInk}>{countStudents(rows.length)}{reachable.length < rows.length ? `، منهم ${arDigits(rows.length - reachable.length)} بلا رقم صالح لولي الأمر` : ''}. تُفتح محادثة واحدة كل مرة، وأنت من يضغط إرسال في واتساب.</T>
            <Button title={next ? `التالي: ${next.s.name}` : reachable.length ? 'فُتحت كل المحادثات' : 'لا أرقام في هذه القائمة'} icon="whatsapp" disabled={!next} onPress={() => next && setOpen(next.s.id)} />
          </Card>
          <Card style={{ paddingVertical: 4 }}>
            {rows.map(({ s, why }, i) => (
              <PressScale key={s.id} scaleTo={0.99} accessibilityLabel={`رسالة ولي أمر ${s.name}`} onPress={() => setOpen(s.id)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
                <View style={{ flex: 1 }}>
                  <T size={15} weight="medium" fit>{s.name}</T>
                  {why ? <T dim size={12} lines={1}>{why}</T> : null}
                </View>
                {opened.includes(s.id) ? <Pill small tone="good" label="فُتحت" /> : iraqiPhone(s.parent_phone) ? null : <Pill small tone="neutral" label="بلا رقم" />}
              </PressScale>
            ))}
          </Card>
        </>
      ) : <Empty icon="whatsapp" title="القائمة فارغة" body={f.empty} />}
      {open ? (
        <MessageSheet key={open} studentId={open} onClose={() => setOpen(null)} onSent={() => setOpened((l) => (l.includes(open) ? l : [...l, open]))}
          start={{ results: filter === 'absent' || filter === 'missing' ? 'none' : 'last', activities: filter === 'missing' || filter === 'all', absence: filter !== 'missing' }} />
      ) : null}
    </Screen>
  );
}
