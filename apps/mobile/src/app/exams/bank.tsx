/**
 * بنك الأسئلة: عناصر محفوظة لإعادة الاستعمال بين الأوراق والشعب والسنوات.
 * يُفتح من المحرّر (?exam=…&q=…&p=…) لإدراج عناصر في فرع محدد، أو من قائمة الأوراق للتصفح والحذف.
 */
import { arDigits, cloneFresh, EXAM_GRADE_LABEL, ITEM_LABEL, itemPreview, type ExamDoc, type ExamGrade, type ItemKind } from '@nahj/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { LTR } from '@/components/exam-items';
import { Pill } from '@/components/kit';
import { Button, Card, Chip, Empty, Field, Header, IconButton, Row, Screen, T } from '@/components/ui';
import { all, get, update, useQuery } from '@/data/db';
import { Alert } from '@/lib/dialog';
import { useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { removeWithUndo } from '@/lib/undo';

export default function Bank() {
  const { c } = useTheme();
  const { exam, q, p } = useLocalSearchParams<{ exam?: string; q?: string; p?: string }>();
  const picking = !!exam;
  const items = useQuery(() => all('bank_items').sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
  const [search, setSearch] = useState('');
  const [grade, setGrade] = useState<string | null>(null);
  const [kind, setKind] = useState<ItemKind | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const kinds = useMemo(() => [...new Set(items.map((i) => i.kind as ItemKind))], [items]);
  const shown = items.filter((i) => (!grade || i.grade === grade) && (!kind || i.kind === kind)
    && (!search.trim() || `${itemPreview(i.body)} ${i.skill ?? ''} ${i.unit ?? ''}`.toLowerCase().includes(search.trim().toLowerCase())));

  const insertChosen = () => {
    const row = exam ? get('exams', exam) : undefined;
    if (!row) return;
    const doc = JSON.parse(JSON.stringify(row.doc)) as ExamDoc;
    const part = doc.questions[Number(q)]?.parts[Number(p)];
    if (!part) return;
    const picked = items.filter((i) => chosen.includes(i.id));
    part.items.push(...picked.map((i) => cloneFresh(i.body)));
    update('exams', exam!, { doc } as never);
    const date = new Date().toISOString().slice(0, 10);
    for (const i of picked) update('bank_items', i.id, { used_in: [...(i.used_in ?? []), { exam_id: exam!, title: row.title, date }].slice(-10) } as never);
    toast(`أُدرج ${arDigits(picked.length)} عنصر`, { icon: 'check' });
    router.back();
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Header title="بنك الأسئلة" subtitle={picking ? 'اختر عناصر لإدراجها في الفرع' : 'أسئلتك المحفوظة لإعادة الاستعمال'} />
        {items.length ? (
          <>
            <Field value={search} onChangeText={setSearch} placeholder="ابحث في الأسئلة…" />
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              <Chip small label="كل الصفوف" active={!grade} onPress={() => setGrade(null)} />
              {(['int1', 'int2', 'int3'] as ExamGrade[]).map((g) => <Chip key={g} small label={EXAM_GRADE_LABEL[g]} active={grade === g} onPress={() => setGrade(g)} />)}
            </Row>
            {kinds.length > 1 ? (
              <Row gap={6} style={{ flexWrap: 'wrap' }}>
                <Chip small label="كل الأنواع" active={!kind} onPress={() => setKind(null)} />
                {kinds.map((k) => <Chip key={k} small label={ITEM_LABEL[k]} active={kind === k} onPress={() => setKind(k)} />)}
              </Row>
            ) : null}
          </>
        ) : null}
        {items.length === 0 ? (
          <Card><Empty icon="star" title="البنك فارغ" body="في محرّر الورقة اضغط ★ على أي سؤال لحفظه هنا، فتعيد استعماله في أوراق أخرى بلمسة." /></Card>
        ) : shown.length === 0 ? (
          <Card><Empty icon="search" title="لا نتائج" /></Card>
        ) : shown.map((i) => {
          const on = chosen.includes(i.id);
          const last = i.used_in?.at(-1);
          return (
            <Card key={i.id} onPress={picking ? () => setChosen((x) => (on ? x.filter((y) => y !== i.id) : [...x, i.id])) : undefined}
              style={{ gap: 6, borderWidth: 2, borderColor: on ? c.accent : 'transparent' }}>
              <Row gap={6}>
                <Pill small label={ITEM_LABEL[i.kind as ItemKind] ?? i.kind} />
                {i.grade ? <Pill small label={EXAM_GRADE_LABEL[i.grade as ExamGrade] ?? i.grade} tone="info" /> : null}
                <View style={{ flex: 1 }} />
                {!picking ? <IconButton name="trash" label="حذف من البنك" size={32} onPress={() => Alert.alert('حذف من البنك؟', '', [
                  { text: 'إلغاء', style: 'cancel' }, { text: 'حذف', style: 'destructive', onPress: () => removeWithUndo('bank_items', i.id, 'حُذف السؤال') },
                ])} /> : null}
              </Row>
              <T size={14} lines={3} style={LTR}>{itemPreview(i.body) || '—'}</T>
              {i.skill ? <T dim size={12} lines={1} style={LTR}>{i.skill}</T> : null}
              {last ? <T dim size={12}>{`آخر استعمال: ${last.title} — ${last.date}`}</T> : null}
            </Card>
          );
        })}
        <View style={{ height: picking ? 90 : 20 }} />
      </Screen>
      {picking ? (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: 24 }}>
          <Button title={chosen.length ? `إدراج ${arDigits(chosen.length)} عنصر` : 'اختر عناصر'} icon="check" disabled={!chosen.length} onPress={insertChosen} />
        </View>
      ) : null}
    </View>
  );
}
