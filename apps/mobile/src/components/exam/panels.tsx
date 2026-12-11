/**
 * لوحات جانبية للمحرّر: المخطّط (Q1… وفروعها)، ملخص الدرجات، الملاحظات القابلة للنقر، والمعاينة الحية للورقة.
 */
import { arDigits, distributeMarks, examSummary, partLabel, type ExamDoc, type ExamIssue, type ExamLoc } from '@nahj/shared';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Icon } from '@/components/icon';
import { PressScale } from '@/components/motion';
import { PrintPreview } from '@/components/print-preview';
import { Button, Chip, Row, T } from '@/components/ui';
import { useSettings } from '@/data/db';
import { examPrintDoc } from '@/lib/print/exam';
import { renderDoc } from '@/lib/print/render';
import { resolveLayout, resolveStyle } from '@/lib/print/style';
import { useTheme } from '@/lib/theme';
import type { Edit } from './use-exam-doc';

const RED = '#C8312B';
const AMBER = '#B7791F';

// ------------------------------------------------------------------ المخطّط
export function Outline({ doc, issues, onJump }: { doc: ExamDoc; issues: ExamIssue[]; onJump: (loc: ExamLoc) => void }) {
  const { c } = useTheme();
  const bad = useMemo(() => {
    const m = new Map<string, 'error' | 'warn'>();
    for (const x of issues) {
      if (!x.loc) continue;
      const k = `${x.loc.q}:${x.loc.p}`;
      if (x.level === 'error' || !m.has(k)) m.set(k, x.level);
    }
    return m;
  }, [issues]);
  return (
    <View style={{ gap: 4 }}>
      {doc.questions.map((q, qi) => (
        <View key={q.id} style={{ gap: 2 }}>
          <PressScale onPress={() => onJump({ q: qi, p: 0 })} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 10 }}>
            <T weight="bold" size={14} color={c.softInk}>{`Q${qi + 1}`}</T>
            <T dim size={12} style={{ flex: 1 }} lines={1}>{q.title || ''}</T>
            <T weight="bold" size={13}>{arDigits(q.parts.reduce((s, p) => s + (Number(p.marks) || 0), 0))}</T>
          </PressScale>
          {q.parts.map((p, pi) => {
            const tone = bad.get(`${qi}:${pi}`);
            return (
              <PressScale key={p.id} onPress={() => onJump({ q: qi, p: pi })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, paddingStart: 24, paddingEnd: 8, borderRadius: 10 }}>
                <T size={12} weight="bold" color={c.accent}>{`${partLabel(pi)})`}</T>
                <T size={12} color={c.ink2} style={{ flex: 1, writingDirection: 'ltr', textAlign: 'left' }} lines={1}>{p.title || '—'}</T>
                {tone ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tone === 'error' ? RED : AMBER }} /> : null}
                <T size={12} dim>{`${arDigits(Number(p.marks) || 0)} · ${arDigits(p.items.length)}`}</T>
              </PressScale>
            );
          })}
        </View>
      ))}
    </View>
  );
}

// ------------------------------------------------------------------ ملخص الدرجات
export function MarksSummary({ doc, edit }: { doc: ExamDoc; edit: Edit }) {
  const { c } = useTheme();
  const s = examSummary(doc);
  const ok = Math.abs(s.diff) < 0.001;
  const max = Math.max(1, ...s.questions.map((q) => q.marks));
  return (
    <View style={{ gap: 10 }}>
      <Row gap={10}>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={22} color={ok ? c.accent : RED}>{`${arDigits(s.sum)} / ${arDigits(s.total)}`}</T>
          <T dim size={12}>{ok ? 'المجموع يساوي الدرجة الكلية ✓' : s.diff > 0 ? `ينقص ${arDigits(s.diff)} درجة` : `يزيد ${arDigits(-s.diff)} درجة`}</T>
        </View>
      </Row>
      <View style={{ gap: 6 }}>
        {s.questions.map((q) => (
          <Row key={q.label} gap={8}>
            <T size={12} weight="bold" style={{ width: 30 }}>{q.label}</T>
            <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: c.line, overflow: 'hidden' }}>
              <View style={{ width: `${(q.marks / max) * 100}%`, height: '100%', backgroundColor: q.optional ? c.ink3 : c.accent, borderRadius: 5 }} />
            </View>
            <T size={12} weight="bold" style={{ width: 78, textAlign: 'left' }} lines={1}>{`${arDigits(q.marks)}${doc.total ? ` · ${arDigits(Math.round(q.share * 100))}٪` : ''}`}</T>
          </Row>
        ))}
      </View>
      {!ok ? (
        <View style={{ gap: 6 }}>
          <Button small title={`وزّع الفروع على ${arDigits(doc.total)} بنسبها`} icon="refresh" onPress={() => edit((d) => distributeMarks(d))} />
          <Button small variant="secondary" title={`اجعل الدرجة الكلية ${arDigits(s.sum)}`} onPress={() => edit((d) => ({ ...d, total: s.sum }))} />
        </View>
      ) : null}
    </View>
  );
}

// ------------------------------------------------------------------ الملاحظات
export function IssuesList({ issues, onJump, limit = 30 }: { issues: ExamIssue[]; onJump: (loc: ExamLoc, itemId?: string) => void; limit?: number }) {
  const { c } = useTheme();
  if (!issues.length) {
    return (
      <Row gap={8}>
        <Icon name="check" size={16} color={c.accent} />
        <T size={13} color={c.accent} weight="bold">الورقة سليمة وجاهزة للطباعة</T>
      </Row>
    );
  }
  const sorted = [...issues.filter((x) => x.level === 'error'), ...issues.filter((x) => x.level !== 'error')];
  return (
    <View style={{ gap: 2 }}>
      {sorted.slice(0, limit).map((x, i) => (
        <PressScale key={i} onPress={x.loc ? () => onJump(x.loc!, x.itemId) : undefined} disabled={!x.loc}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, paddingHorizontal: 6, borderRadius: 10 }}>
          <Icon name={x.level === 'error' ? 'info' : 'flag'} size={14} color={x.level === 'error' ? RED : AMBER} />
          <T size={13} style={{ flex: 1 }}>{x.text}</T>
          {x.where ? <T size={12} weight="bold" color={c.ink2} style={{ writingDirection: 'ltr' }}>{x.where}</T> : null}
          {x.loc ? <Icon name="back" size={13} color={c.ink3} /> : null}
        </PressScale>
      ))}
      {sorted.length > limit ? <T dim size={12}>{`و${arDigits(sorted.length - limit)} أخرى`}</T> : null}
    </View>
  );
}

// ------------------------------------------------------------------ المعاينة الحية
const VARIANTS = ['A', 'B', 'C', 'D'];
export function LivePaper({ doc, examId }: { doc: ExamDoc; examId: string }) {
  const { c } = useTheme();
  const prefs = useSettings().prefs;
  const [variant, setVariant] = useState(0);
  const [key, setKey] = useState(false);
  const [html, setHtml] = useState<string | null>(null);
  const [pages, setPages] = useState(0);
  const style = useMemo(() => resolveStyle(prefs.print), [prefs.print]);
  const saved = prefs.printLayouts?.[`exam:${examId}`] ?? prefs.printLayouts?.exam;
  useEffect(() => {
    let alive = true;
    // إعادة الرسم بعد توقف قصير عن الكتابة
    const t = setTimeout(() => {
      try {
        const pdoc = examPrintDoc(doc, { variant, key: key ? 'only' : 'none', showModel: variant > 0 });
        const layout = resolveLayout(pdoc.blocks, saved ? { ...saved, extras: undefined } : null);
        renderDoc(pdoc, style, layout, {}).then((r) => { if (alive) setHtml(r.html); }).catch(() => {});
      } catch { /* ورقة غير مكتملة */ }
    }, 450);
    return () => { alive = false; clearTimeout(t); };
  }, [doc, variant, key, style, saved]);
  return (
    <View style={{ flex: 1, gap: 8 }}>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {VARIANTS.map((v, i) => <Chip key={v} small label={`نموذج ${v}`} active={!key && variant === i} onPress={() => { setKey(false); setVariant(i); }} />)}
        <Chip small label="المفتاح" active={key} onPress={() => setKey((k) => !k)} />
        <View style={{ flex: 1 }} />
        {pages ? <T dim size={12}>{`${arDigits(pages)} ${pages === 1 ? 'صفحة' : pages === 2 ? 'صفحتان' : 'صفحات'}`}</T> : null}
      </Row>
      <View style={{ flex: 1, minHeight: 420, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: c.line }}>
        {html ? <PrintPreview html={html} onPaged={(n) => setPages(n)} /> : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9E7E1' }}><ActivityIndicator color={c.accent} /></View>
        )}
      </View>
    </View>
  );
}

/** حاوية لوحة جانبية بعنوان */
export function Pane({ title, children, scroll = true }: { title: string; children: React.ReactNode; scroll?: boolean }) {
  const { c } = useTheme();
  const body = <View style={{ gap: 10, padding: 14 }}>{children}</View>;
  return (
    <View style={{ backgroundColor: c.card, borderRadius: 20, borderWidth: 1, borderColor: c.line, overflow: 'hidden', flexShrink: 1 }}>
      <View style={{ paddingHorizontal: 14, paddingTop: 12 }}><T weight="bold" size={14} color={c.ink2}>{title}</T></View>
      {scroll ? <ScrollView style={{ flexShrink: 1 }}>{body}</ScrollView> : body}
    </View>
  );
}
