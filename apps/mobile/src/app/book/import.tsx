import { arDigits, countGrades, detectLayout, formatScore, gradeId, MARK_LABEL, matchSheet, type Cell, type GradeMark, type ImportRow, type SheetLayout } from '@nahj/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Pill } from '@/components/kit';
import { Button, Card, Chip, Empty, Header, Row, Screen, SectionTitle, T } from '@/components/ui';
import { capture, get, upsertMany, useQuery } from '@/data/db';
import { getGrade } from '@/data/grades';
import { studentsOf } from '@/data/queries';
import { Alert } from '@/lib/dialog';
import { pickSheetRows } from '@/lib/export';
import { useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { toastUndo } from '@/lib/undo';

/** استيراد درجات من ملف Excel إلى أعمدة السجل */
export default function ImportGrades() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c, tone } = useTheme();
  const book = useQuery(() => get('gradebooks', id), [id]);
  const [rows, setRows] = useState<Cell[][] | null>(null);
  const [layout, setLayout] = useState<SheetLayout | null>(null);
  const [matched, setMatched] = useState<ImportRow[]>([]);
  const [map, setMap] = useState<Record<number, string | null>>({});
  const [busy, setBusy] = useState(false);
  if (!book) return <Screen><Header /><Empty title="السجل غير موجود" /></Screen>;
  const inputs = book.columns.filter((x) => x.kind === 'input');

  const pick = async () => {
    try {
      setBusy(true);
      const r = await pickSheetRows();
      if (!r) return;
      const l = detectLayout(r);
      if (!l || !l.numeric.length) { toast('لم أجد عمود أسماء وأعمدة درجات في الملف', { tone: 'bad', icon: 'info' }); return; }
      setRows(r);
      setLayout(l);
      setMatched(matchSheet(r, l, studentsOf(book.section_id)));
      // ربط تلقائي بالاسم المتشابه، وإلا بالترتيب
      const auto: Record<number, string | null> = {};
      const taken = new Set<string>();
      const norm = (x: string) => x.replace(/\s/g, '');
      // أولاً: الأعمدة بنفس الاسم، ثم الباقي بالترتيب — ولا يُربط عمودان بنفس عمود السجل
      for (const n of l.numeric) {
        const same = inputs.find((x) => norm(x.name) === norm(n.title) && !taken.has(x.id));
        if (same) { auto[n.col] = same.id; taken.add(same.id); }
      }
      for (const n of l.numeric) {
        if (auto[n.col]) continue;
        const next = inputs.find((x) => !taken.has(x.id));
        auto[n.col] = next?.id ?? null;
        if (next) taken.add(next.id);
      }
      setMap(auto);
    } catch (e) {
      toast(`تعذّر قراءة الملف: ${e instanceof Error ? e.message : ''}`, { tone: 'bad' });
    } finally { setBusy(false); }
  };

  const ok = matched.filter((m) => m.student);
  const apply = () => {
    const items: { id: string; data: { gradebook_id: string; student_id: string; column_id: string; value: number | null; mark: GradeMark | null } }[] = [];
    let over = 0;
    let replaced = 0;
    for (const m of ok) for (const [col, target] of Object.entries(map)) {
      if (!target) continue;
      const mark = m.marks[Number(col)] ?? null;
      const v = mark ? (mark === 'cheat' ? 0 : null) : m.values[Number(col)];
      if (v == null && !mark) continue;
      const max = inputs.find((x) => x.id === target)?.max ?? 100;
      if (v != null && (v < 0 || v > max)) { over++; continue; }
      const cur = getGrade(book.id, m.student!.id, target);
      if (cur && (cur.value ?? null) === v && (cur.mark ?? null) === mark) continue;
      if (cur && (cur.value != null || cur.mark)) replaced++;
      items.push({ id: gradeId(book.id, m.student!.id, target), data: { gradebook_id: book.id, student_id: m.student!.id, column_id: target, value: v, mark } });
    }
    const commit = () => {
      const snap = capture('grades', items.map((x) => x.id));
      upsertMany('grades', items);
      toastUndo(`استُوردت ${countGrades(items.length)}${over ? ` (تُركت ${arDigits(over)} خارج الحدود)` : ''}`, snap);
      router.back();
    };
    if (!items.length) { toast(over ? 'كل الدرجات في الملف خارج الحدود' : 'لا جديد في الملف: الدرجات نفسها مسجلة', { icon: 'info' }); return; }
    if (!replaced) { commit(); return; }
    Alert.alert('درجات مسجلة ستتغير', `${countGrades(replaced)} في السجل تختلف عن الملف وستُستبدل بما فيه. يمكنك التراجع بعد الاستيراد مباشرة.`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'استبدال', style: 'destructive', onPress: commit },
    ]);
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="استيراد درجات" subtitle={book.title} />
      {!rows ? (
        <Card style={{ gap: 12 }}>
          <T size={14} dim>اختر ملف Excel فيه عمود أسماء الطلاب وعمود درجات أو أكثر. يطابق نَهج الأسماء تلقائياً حتى لو اختلفت الكتابة قليلاً.</T>
          <Button title="اختيار ملف Excel" icon="excel" loading={busy} onPress={pick} />
        </Card>
      ) : layout ? (
        <>
          <SectionTitle title="ربط الأعمدة" />
          {layout.numeric.map((n) => (
            <Card key={n.col} style={{ gap: 8 }}>
              <T weight="bold" size={15}>«{n.title}» في الملف ←</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Chip small label="تجاهل" active={!map[n.col]} onPress={() => setMap((m) => ({ ...m, [n.col]: null }))} />
                {inputs.map((x) => <Chip key={x.id} small label={x.name} active={map[n.col] === x.id} onPress={() => setMap((m) => {
                  // عمود السجل لا يأخذ أكثر من عمود من الملف
                  const next = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v === x.id ? null : v]));
                  return { ...next, [n.col]: x.id };
                })} />)}
              </View>
            </Card>
          ))}
          <SectionTitle title={`الطلاب (${arDigits(ok.length)} من ${arDigits(matched.length)})`} />
          <Card style={{ paddingVertical: 4 }}>
            {matched.map((m, i) => (
              <Row key={`${m.name}-${i}`} style={{ paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
                <View style={{ flex: 1 }}>
                  <T size={14} weight="medium" fit>{m.name}</T>
                  {m.student && m.student.name !== m.name ? <T size={11} dim lines={2}>← {m.student.name}</T> : null}
                </View>
                <T size={13} dim>{layout.numeric.filter((n) => map[n.col]).map((n) => (m.marks[n.col] ? MARK_LABEL[m.marks[n.col]] : formatScore(m.values[n.col]))).join(' · ')}</T>
                {m.student ? (m.sure ? null : <Pill small label="تحقق" tone="warn" />) : <Pill small label="غير موجود" tone="bad" />}
              </Row>
            ))}
          </Card>
          {matched.some((m) => !m.student) ? <T size={12} color={tone.bad.ink}>الأسماء غير الموجودة في الشعبة لن تُستورد.</T> : null}
          <Row gap={8}>
            <Button title="ملف آخر" variant="secondary" onPress={pick} />
            <Button title="استيراد" icon="check" style={{ flex: 1 }} disabled={!ok.length || !Object.values(map).some(Boolean)} onPress={apply} />
          </Row>
        </>
      ) : null}
    </Screen>
  );
}
