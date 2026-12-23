/** أدوات عمود واحد في السجل: ملء الفارغ، اعتبار الفارغ غائباً، وإضافة درجات للجميع. كلها بتراجع، ولا تمسّ غ/م/غش */
import { arDigits, countGrades, gradeId, parseNumber, roundHalfUp, type GradeColumn, type SheetRow } from '@nahj/shared';
import { useState } from 'react';
import { View } from 'react-native';
import { Sheet } from '@/components/sheet';
import { Button, Chip, Field, Row, T } from '@/components/ui';
import { capture, upsertMany } from '@/data/db';
import { toastUndo } from '@/lib/undo';

type Tool = 'fill' | 'absent' | 'add';

export function ColumnTools({ bookId, columns, start, rows, onClose }: { bookId: string; columns: GradeColumn[]; start?: string; rows: SheetRow[]; onClose: () => void }) {
  const [colId, setColId] = useState(start ?? columns[0]?.id);
  const [tool, setTool] = useState<Tool>('fill');
  const [text, setText] = useState('');
  const col = columns.find((x) => x.id === colId) ?? columns[0];
  if (!col) return null;
  const n = parseNumber(text);
  const blank = rows.filter((r) => r.values[col.id] == null && !r.marks[col.id]);
  const scored = rows.filter((r) => r.values[col.id] != null && !r.marks[col.id]);
  const okFill = n != null && n >= 0 && n <= col.max;
  const okAdd = n != null && n > 0 && n <= col.max;
  const next = (v: number) => Math.min(col.max, roundHalfUp(v + (n ?? 0), 4));
  const raised = okAdd ? scored.filter((r) => next(r.values[col.id]!) !== r.values[col.id]) : [];
  const capped = raised.filter((r) => r.values[col.id]! + n! > col.max).length;
  const targets = tool === 'add' ? raised : tool === 'fill' && !okFill ? [] : blank;
  const run = () => {
    const items = targets.map((r) => ({
      id: gradeId(bookId, r.student.id, col.id),
      data: { gradebook_id: bookId, student_id: r.student.id, column_id: col.id, value: tool === 'absent' ? null : tool === 'fill' ? n : next(r.values[col.id]!), mark: tool === 'absent' ? 'absent' as const : null },
    }));
    const snap = capture('grades', items.map((x) => x.id));
    upsertMany('grades', items);
    toastUndo(`تغيّرت ${countGrades(items.length)} في «${col.name}»`, snap);
    onClose();
  };
  return (
    <Sheet visible onClose={onClose}>
      <T display size={22}>أدوات العمود</T>
      <View style={{ gap: 12, marginTop: 8 }}>
        {columns.length > 1 ? <Row gap={6} style={{ flexWrap: 'wrap' }}>{columns.map((x) => <Chip key={x.id} small label={arDigits(x.name)} active={x.id === col.id} onPress={() => setColId(x.id)} />)}</Row> : null}
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          <Chip label="املأ الفارغ بدرجة" active={tool === 'fill'} onPress={() => { setTool('fill'); setText(''); }} />
          <Chip label="الفارغ غائب" active={tool === 'absent'} onPress={() => setTool('absent')} />
          <Chip label="أضف درجات للجميع" active={tool === 'add'} onPress={() => { setTool('add'); setText(''); }} />
        </Row>
        {tool !== 'absent' ? <Field label={tool === 'fill' ? `الدرجة (من ${arDigits(col.max)})` : 'كم درجة تُضاف لكل طالب؟'} value={text} onChangeText={setText} keyboardType="decimal-pad" autoFocus
          hint={text && !(tool === 'fill' ? okFill : okAdd) ? `اكتب رقماً لا يزيد على ${arDigits(col.max)}` : undefined} /> : null}
        <T dim size={13}>{tool === 'add'
          ? okAdd ? `ستتغير ${countGrades(raised.length)}${capped ? `، منها ${arDigits(capped)} تصل إلى العظمى (${arDigits(col.max)})` : ''}. الفارغ والغائب والمعفى والغش لا يتغير.` : 'تُضاف للدرجات المكتوبة فقط، ولا تتجاوز العظمى.'
          : blank.length ? `الخانات الفارغة: ${arDigits(blank.length)}. الدرجات الموجودة لا تتغير.` : 'لا خانات فارغة في هذا العمود.'}</T>
        <Button title="تطبيق" icon="check" disabled={!targets.length} onPress={run} />
      </View>
    </Sheet>
  );
}
