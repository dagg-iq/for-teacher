/**
 * مخرجات ورقة الأسئلة خارج الطباعة:
 *  - Word (.doc): ملف HTML بصيغة Word يفتحه Word وGoogle Docs ويُعدَّل فيه (الترويسة والأسئلة والمفتاح).
 *  - سجل درجات للامتحان: عمود لكل سؤال رئيسي بدرجته + المجموع، لكل شعبة مرتبطة بالورقة.
 */
import { monthBook, questionLabel, questionMarks, schoolYear } from '@nahj/shared';
import { router } from 'expo-router';
import { all, get, getSettings, insert } from '@/data/db';
import { allSections, sectionLabel } from '@/data/queries';
import { Alert } from '@/lib/dialog';
import { saveAndShare } from '@/lib/export';
import { toast } from '@/lib/toast';
import { EXAM_CSS } from './print/exam-css';
import { examBody, examHead, keyHtml } from './print/exam';
import { esc } from './print/render';

export async function exportExamWord(id: string, variant = 0, withKey = true) {
  const row = get('exams', id);
  if (!row?.doc?.questions) throw new Error('الورقة غير موجودة');
  const doc = row.doc;
  const W = { word: true };
  const body = `${examHead(doc, variant, variant > 0, W)}<div class="exam" dir="ltr">${examBody(doc, variant, W)}${doc.footer.trim() ? `<div class="end">${esc(doc.footer)}</div>` : ''}</div>`
    + (withKey ? `<br clear="all" style="page-break-before:always"><div class="exam" dir="ltr">${keyHtml(doc, variant, variant > 0)}</div>` : '');
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${esc(doc.header.title)}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>
@page{size:21cm 29.7cm;margin:1.6cm}
body{font-family:'Times New Roman',serif;font-size:12pt;color:#111}
p,div{margin:0}
h1{font-size:16pt;margin:0;text-align:center} h3{font-size:13pt;border-bottom:1px solid #000;margin:8pt 0 4pt}
table.doc-head{border-bottom:2px solid #000;margin-bottom:6pt}
table.student{margin:4pt 0}
.instr{font-weight:bold;border-bottom:1px solid #999;padding-bottom:3pt;margin-bottom:6pt}
.model{border:1px solid #000;padding:1pt 6pt;font-weight:bold;display:inline}
table.hrow{margin-top:8pt} table.hrow td{padding:0}
table.qh{font-size:13pt;margin-top:12pt}
.it{margin:0 0 4pt 18pt;line-height:1.6}
.n{font-weight:bold}
.opts{margin-left:14pt}
.passage{border-left:1px solid #333;border-right:1px solid #333;padding:0 8pt;margin-left:9pt;text-align:justify;line-height:1.6}
.passage.pfirst{border-top:1px solid #333;padding-top:6pt}
.passage.plast{border-bottom:1px solid #333;padding-bottom:6pt;margin-bottom:6pt}
.passage p{text-indent:16pt}
.ptitle{text-align:center;font-weight:bold}
.box{border:1px solid #333;padding:4pt;margin:0 0 6pt 18pt;text-align:center;font-weight:bold}
table.match{margin:2pt 0 4pt 18pt} table.match td,table.match th{padding:1pt 12pt 1pt 0;text-align:left}
.lines{margin-left:18pt}
.ln{border-bottom:1px dotted #777;line-height:22pt}
.dir,.only{font-style:italic}
.guide{font-style:italic}
.miss{letter-spacing:2pt;font-weight:bold}
.end{text-align:center;font-weight:bold;font-style:italic;margin-top:16pt;font-size:13pt}
.keyg{margin-bottom:6pt}
</style></head><body>${body}</body></html>`;
  const bytes = new TextEncoder().encode(`﻿${html}`);
  await saveAndShare(`${doc.header.title || 'ورقة الأسئلة'}.doc`, bytes, 'application/msword');
  toast('صُدّرت الورقة بصيغة Word', { icon: 'check' });
}

/** سجل درجات للامتحان: Q1..Qn بدرجاتها + المجموع، لكل شعبة مرتبطة (أو يسأل إن لم ترتبط شعب) */
export function createGradebookFromExam(id: string) {
  const row = get('exams', id);
  if (!row?.doc?.questions) return;
  const doc = row.doc;
  const make = (sectionIds: string[]) => {
    const pass = getSettings().prefs.passMark ?? 50;
    let first = '';
    const title = doc.header.title || row.title;
    let made = 0;
    for (const sid of sectionIds) {
      // لا نكرّر السجل (ضغطتان متتاليتان أو إعادة الإنشاء): نفتح الموجود
      const existing = all('gradebooks').find((g) => g.section_id === sid && g.title === title && g.template === 'exam');
      if (existing) { if (!first) first = existing.id; continue; }
      made++;
      const comps = doc.questions.map((q, i) => ({ q, name: questionLabel(i) })).filter((x) => !x.q.optional).map((x) => ({ name: x.name, max: questionMarks(x.q) }));
      const { columns, result } = monthBook(comps, pass);
      const b = insert('gradebooks', { section_id: sid, title, template: 'exam', columns, result, year: schoolYear(), role: 'custom' } as never);
      if (!first) first = b.id;
    }
    toast(!made ? 'السجل موجود مسبقاً — فُتح' : made > 1 ? `أُنشئ السجل لـ ${made} شعب` : 'أُنشئ سجل الدرجات', { icon: 'check' });
    if (first) router.push(`/book/${first}`);
  };
  const linked = (row.section_ids ?? []).filter((s) => get('sections', s));
  if (linked.length) { make(linked); return; }
  const secs = allSections();
  if (!secs.length) { Alert.alert('لا شعب', 'أضف صفاً وشعبة أولاً.'); return; }
  Alert.alert('لأي شعبة؟', 'اختر الشعبة. (لإنشائه لعدة شعب مرة واحدة اربط الشعب بالورقة من «معلومات الورقة».)', [
    ...secs.slice(0, 8).map((s) => ({ text: sectionLabel(s.id, true), onPress: () => make([s.id]) })),
    { text: 'إلغاء', style: 'cancel' as const },
  ]);
}
