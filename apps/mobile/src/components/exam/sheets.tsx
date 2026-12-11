/**
 * لوحات المحرّر: إضافة عناصر (النوع + العدد)، الفروع الجاهزة، النقل، اللصق (فرع أو ورقة كاملة)، وإعدادات الورقة.
 */
import {
  arDigits, distributeMarks, EXAM_GRADE_LABEL, ITEM_LABEL, itemPreview, parsePasted, parsePastedPaper, PART_PRESETS, partLabel, questionLabel,
  type ExamDoc, type ExamGrade, type ExamItem, type ExamQuestion, type ItemKind, type PartPreset,
} from '@nahj/shared';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { LTR, MarksInput } from '@/components/exam-items';
import { Icon } from '@/components/icon';
import { ToggleRow } from '@/components/kit';
import { PressScale } from '@/components/motion';
import { Sheet } from '@/components/sheet';
import { Button, Chip, Divider, Field, Row, Segmented, T } from '@/components/ui';
import { allSections, sectionLabel } from '@/data/queries';
import { useTheme } from '@/lib/theme';
import { KIND_ICON, KINDS, type ItemLoc, type PartLoc } from './blocks';
import type { Edit } from './use-exam-doc';

// ------------------------------------------------------------------ إضافة عناصر
const COUNTS = [1, 3, 5, 10];
export function KindSheet({ onClose, onPick }: { onClose: () => void; onPick: (kind: ItemKind, count: number) => void }) {
  const { c } = useTheme();
  const [count, setCount] = useState(1);
  return (
    <Sheet visible onClose={onClose}>
      <T display size={22}>إضافة عناصر</T>
      <Row gap={8} style={{ marginTop: 8 }}>
        <T size={13} dim>العدد</T>
        {COUNTS.map((n) => <Chip key={n} small label={arDigits(n)} active={count === n} onPress={() => setCount(n)} />)}
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {KINDS.map((k) => (
          <PressScale key={k} onPress={() => onPick(k, k === 'passage' || k === 'writing' ? 1 : count)} accessibilityLabel={ITEM_LABEL[k]}
            style={{ flexBasis: '30%', flexGrow: 1, minWidth: 96, paddingVertical: 12, alignItems: 'center', gap: 6, borderRadius: 14, borderWidth: 1, borderColor: c.line }}>
            <Icon name={KIND_ICON[k]} size={20} color={c.accent} />
            <T size={13} weight="bold" center>{ITEM_LABEL[k]}</T>
          </PressScale>
        ))}
      </View>
    </Sheet>
  );
}

// ------------------------------------------------------------------ فروع جاهزة
export function PresetSheet({ onClose, onPick, onEmpty, forNewQuestion }: { onClose: () => void; onPick: (p: PartPreset) => void; onEmpty: () => void; forNewQuestion: boolean }) {
  const { c } = useTheme();
  return (
    <Sheet visible onClose={onClose}>
      <T display size={22}>{forNewQuestion ? 'سؤال جديد' : 'فرع جديد'}</T>
      <T dim size={13}>اختر شكل الفرع: تُضاف التعليمة والعناصر والدرجة دفعة واحدة، وتعدّلها كما تشاء.</T>
      <View style={{ gap: 8, marginTop: 10 }}>
        {PART_PRESETS.map((p) => (
          <PressScale key={p.key} onPress={() => onPick(p)} scaleTo={0.98}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: c.line }}>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={KIND_ICON[p.extra ?? p.kind]} size={18} color={c.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <T weight="bold" size={14}>{p.label}</T>
              <T dim size={12} style={LTR} lines={1}>{p.title}</T>
            </View>
            <T size={12} dim>{`${arDigits(p.count)} · ${arDigits(p.marks)} د`}</T>
          </PressScale>
        ))}
        <Button title={forNewQuestion ? 'سؤال بفرع فارغ' : 'فرع فارغ'} icon="plus" variant="secondary" onPress={onEmpty} />
      </View>
    </Sheet>
  );
}

// ------------------------------------------------------------------ نقل عنصر أو فرع
export function MoveSheet({ doc, from, onClose, onMove }: {
  doc: ExamDoc; from: { item?: ItemLoc; part?: PartLoc }; onClose: () => void; onMove: (to: PartLoc) => void;
}) {
  const { c } = useTheme();
  const part = !!from.part;
  return (
    <Sheet visible onClose={onClose}>
      <T display size={22}>{part ? 'نقل الفرع إلى…' : 'نقل العنصر إلى…'}</T>
      <View style={{ gap: 6, marginTop: 10 }}>
        {doc.questions.map((q, qi) => part ? (
          <PressScale key={q.id} disabled={qi === from.part!.q} onPress={() => onMove({ q: qi, p: 0 })}
            style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.line, opacity: qi === from.part!.q ? 0.4 : 1 }}>
            <T weight="bold" size={15}>{`${questionLabel(qi)} — ${arDigits(q.parts.length)} فرع`}</T>
          </PressScale>
        ) : (
          <View key={q.id} style={{ gap: 4 }}>
            <T weight="bold" size={14} color={c.ink2}>{questionLabel(qi)}</T>
            {q.parts.map((p, pi) => {
              const here = from.item?.q === qi && from.item?.p === pi;
              return (
                <PressScale key={p.id} disabled={here} onPress={() => onMove({ q: qi, p: pi })}
                  style={{ flexDirection: 'row', gap: 8, alignItems: 'center', padding: 10, borderRadius: 12, borderWidth: 1, borderColor: c.line, opacity: here ? 0.4 : 1 }}>
                  <T weight="bold" size={14} color={c.accent}>{`${partLabel(pi)})`}</T>
                  <T size={13} style={{ ...LTR, flex: 1 }} lines={1}>{p.title || '—'}</T>
                  {here ? <T dim size={12}>هنا</T> : null}
                </PressScale>
              );
            })}
          </View>
        ))}
      </View>
    </Sheet>
  );
}

// ------------------------------------------------------------------ اللصق الذكي
export function PasteSheet({ onClose, onAddItems, onAddPaper }: {
  onClose: () => void; onAddItems: (items: ExamItem[]) => void; onAddPaper: (qs: ExamQuestion[], replace: boolean) => void;
}) {
  const { c } = useTheme();
  const [text, setText] = useState('');
  const paper = useMemo(() => (text.trim() ? parsePastedPaper(text) : null), [text]);
  const items = useMemo(() => (text.trim() && !paper ? parsePasted(text) : []), [text, paper]);
  const counts = items.reduce<Record<string, number>>((m, i) => { m[ITEM_LABEL[i.kind]] = (m[ITEM_LABEL[i.kind]] ?? 0) + 1; return m; }, {});
  return (
    <Sheet visible onClose={onClose}>
      <T display size={22}>لصق أسئلة جاهزة</T>
      <T dim size={13}>الصق من واتساب أو ملف كما هي. أتعرّف على الأنواع تلقائياً، وإن لصقت ورقة كاملة بـ «Q1/» و«A) …(10 Marks)» أبني أسئلتها وفروعها ودرجاتها.</T>
      <View style={{ gap: 2, marginTop: 4 }}>
        {[['اختيار من متعدد', 'a) b) c)  أو  أ) ب) ج)'], ['الإجابة الصحيحة', '*  بعد الخيار، أو  Answer: b'], ['أكمل الفراغ', '___  أو  ……'], ['صح/خطأ', '(T/F)  أو  (T) / (F)'], ['ورقة كاملة', 'Q1/  A) Choose… (10 Marks)']].map(([a, b]) => (
          <Row key={a} gap={6}><T dim size={12}>{`• ${a}:`}</T><T size={12} weight="bold" style={LTR}>{b}</T></Row>
        ))}
      </View>
      <Field value={text} onChangeText={setText} multiline autoFocus placeholder={'Q1/ A) Choose the correct word. (10 Marks)\n1- He ___ a teacher.\na) is *  b) are  c) am'} style={{ ...LTR, minHeight: 170 }} />
      {paper ? (
        <View style={{ gap: 6, padding: 12, borderRadius: 14, backgroundColor: c.soft }}>
          <T weight="bold" size={14} color={c.softInk}>{`ورقة كاملة: ${arDigits(paper.length)} سؤال`}</T>
          {paper.map((q, qi) => (
            <T key={q.id} size={12} color={c.softInk} style={LTR}>{`${questionLabel(qi)}: ${q.parts.map((p, pi) => `${partLabel(pi)}) ${p.items.length} items${p.marks ? `, ${p.marks} marks` : ''}`).join(' · ')}`}</T>
          ))}
          <Row gap={8} style={{ marginTop: 4, flexWrap: 'wrap' }}>
            <Button small title="أضفها بعد أسئلتي" icon="plus" onPress={() => onAddPaper(paper, false)} />
            <Button small variant="secondary" title="استبدل الورقة بها" onPress={() => onAddPaper(paper, true)} />
          </Row>
        </View>
      ) : items.length ? (
        <View style={{ gap: 4 }}>
          <T weight="bold" size={14}>{`سيُضاف ${arDigits(items.length)} عنصر: ${Object.entries(counts).map(([k, v]) => `${k} ${arDigits(v)}`).join('، ')}`}</T>
          {items.slice(0, 30).map((i, k) => (
            <Row key={i.id} gap={6} style={{ alignItems: 'flex-start' }}>
              <T size={11} weight="bold" color={c.accent}>{`${arDigits(k + 1)}. ${ITEM_LABEL[i.kind]}`}</T>
              <T dim size={12} lines={2} style={{ ...LTR, flex: 1 }}>{itemPreview(i)}{(i.kind === 'mcq' && i.answer < 0) || (i.kind === 'truefalse' && i.answer == null) ? '   ⚠ no answer' : ''}</T>
            </Row>
          ))}
          {items.some((i) => (i.kind === 'mcq' && i.answer < 0) || (i.kind === 'truefalse' && i.answer == null)) ? <T size={12} color="#9A6400">بعض الأسئلة بلا إجابة محددة — حدّدها بعد الإضافة.</T> : null}
          <Button title="إضافة إلى هذا الفرع" icon="check" onPress={() => onAddItems(items)} style={{ marginTop: 8 }} />
        </View>
      ) : null}
    </Sheet>
  );
}

// ------------------------------------------------------------------ إعدادات الورقة
const GRADES: ExamGrade[] = ['int1', 'int2', 'int3'];
export function SettingsSheet({ doc, edit, sectionIds, onSections, onClose }: {
  doc: ExamDoc; edit: Edit; sectionIds: string[]; onSections: (ids: string[], text: string) => void; onClose: () => void;
}) {
  const secs = useMemo(() => allSections(), []);
  const [tab, setTab] = useState<'head' | 'marks'>('head');
  const set = (fn: (d: ExamDoc) => ExamDoc, key: string) => edit(fn, `head:${key}`);
  const h = doc.header;
  return (
    <Sheet visible onClose={onClose}>
      <T display size={22}>إعدادات الورقة</T>
      <Segmented options={[{ key: 'head', label: 'الترويسة' }, { key: 'marks', label: 'الدرجات والخاتمة' }]} value={tab} onChange={setTab} />
      {tab === 'head' ? (
        <View style={{ gap: 10, marginTop: 8 }}>
          <Field label="عنوان الامتحان" value={h.title} onChangeText={(t) => set((d) => ({ ...d, header: { ...d.header, title: t } }), 'title')} />
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {GRADES.map((g) => <Chip key={g} small label={EXAM_GRADE_LABEL[g]} active={h.grade === g} onPress={() => set((d) => ({ ...d, header: { ...d.header, grade: g } }), 'grade')} />)}
          </Row>
          <Row gap={8}>
            <View style={{ flex: 1 }}><Field label="المادة" value={h.subject} onChangeText={(t) => set((d) => ({ ...d, header: { ...d.header, subject: t } }), 'subject')} style={LTR} /></View>
            <View style={{ flex: 1 }}><Field label="الزمن" value={h.duration ?? ''} onChangeText={(t) => set((d) => ({ ...d, header: { ...d.header, duration: t } }), 'duration')} placeholder="One Hour" style={LTR} /></View>
          </Row>
          <Row gap={8}>
            <View style={{ flex: 1 }}><Field label="التاريخ" value={h.date ?? ''} onChangeText={(t) => set((d) => ({ ...d, header: { ...d.header, date: t } }), 'date')} placeholder="  /  /2026" style={LTR} /></View>
            <View style={{ flex: 1 }}><Field label="الشعبة (كما تُطبع)" value={h.section ?? ''} onChangeText={(t) => set((d) => ({ ...d, header: { ...d.header, section: t } }), 'section')} placeholder="A, B" style={LTR} /></View>
          </Row>
          {secs.length ? (
            <View style={{ gap: 6 }}>
              <T dim size={12}>ربط الورقة بالشعب (لإنشاء سجل الدرجات منها)</T>
              <Row gap={6} style={{ flexWrap: 'wrap' }}>
                {secs.map((s) => {
                  const on = sectionIds.includes(s.id);
                  return <Chip key={s.id} small label={sectionLabel(s.id, true)} active={on} onPress={() => {
                    const ids = on ? sectionIds.filter((x) => x !== s.id) : [...sectionIds, s.id];
                    onSections(ids, ids.map((x) => sectionLabel(x, true)).join('، '));
                  }} />;
                })}
              </Row>
            </View>
          ) : null}
          <ToggleRow title="سطر الطالب" subtitle="Name … Class … No." value={h.studentLine} onChange={(v) => set((d) => ({ ...d, header: { ...d.header, studentLine: v } }), 'studentLine')} />
          <Field label="التعليمات" value={doc.instructions} onChangeText={(t) => set((d) => ({ ...d, instructions: t }), 'instructions')} placeholder="Note: Answer all questions." multiline style={{ ...LTR, minHeight: 60 }} />
        </View>
      ) : (
        <View style={{ gap: 12, marginTop: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T weight="bold" size={14}>الدرجة الكلية</T>
            <MarksInput value={doc.total} onChange={(v) => set((d) => ({ ...d, total: v }), 'total')} max={300} />
          </Row>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {[100, 60, 50, 40, 20, 10].map((t) => <Chip key={t} small label={arDigits(t)} active={doc.total === t} onPress={() => set((d) => ({ ...d, total: t }), 'total-chip')} />)}
          </Row>
          <Button small title="وزّع الدرجات على الفروع بنسبها" icon="refresh" variant="secondary" onPress={() => edit((d) => distributeMarks(d))} />
          <Divider />
          <Field label="الخاتمة" value={doc.footer} onChangeText={(t) => set((d) => ({ ...d, footer: t }), 'footer')} placeholder="Good Luck" style={LTR} />
        </View>
      )}
    </Sheet>
  );
}
