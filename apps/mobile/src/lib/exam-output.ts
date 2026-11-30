/**
 * مخرجات ورقة الأسئلة خارج الطباعة:
 *  - Word (.doc): ملف HTML بصيغة Word يفتحه Word وGoogle Docs ويُعدَّل فيه (الترويسة والأسئلة والمفتاح).
 *  - سجل درجات للامتحان: عمود لكل سؤال رئيسي بدرجته + المجموع، لكل شعبة مرتبطة بالورقة.
 */
import { monthBook, questionLabel, questionMarks, schoolYear } from '@nahj/shared';
import { router } from 'expo-router';
import { get, getSettings, insert } from '@/data/db';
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
  const body = `${examHead(doc, variant, variant > 0)}<div class="exam" dir="ltr">${examBody(doc, variant)}${doc.footer.trim() ? `<div class="end">${esc(doc.footer)}</div>` : ''}</div>`
    + (withKey ? `<br clear="all" style="page-break-before:always"><div class="exam" dir="ltr">${keyHtml(doc, variant, variant > 0)}</div>` : '');
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${esc(doc.header.title)}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>
@page{size:21cm 29.7cm;margin:1.6cm 1.6cm 1.6cm 1.6cm}
body{font-family:'Times New Roman',serif;font-size:12pt;color:#111}
h1{font-size:16pt;margin:0;text-align:center} h2{font-size:12pt;margin:0}
.doc-head{display:table;width:100%;border-bottom:2px solid #000;padding-bottom:6pt;margin-bottom:6pt}
.doc-head .r,.doc-head .c,.doc-head .l{display:table-cell;vertical-align:top;width:33%}
.doc-head .r{text-align:right;direction:rtl;font-family:Arial,sans-serif;font-size:10pt}
.doc-head .c{text-align:center}
.doc-head .l{text-align:left;font-size:10pt}
h3.bh{font-size:13pt;border-bottom:1px solid #000}
${EXAM_CSS.replace(/(\d+(?:\.\d+)?)mm/g, (_, n) => `${(Number(n) * 2.835).toFixed(1)}pt`)}
.it .n{position:static;margin-right:4pt}
.it{padding-left:0}
.opts{display:block} .opt{display:inline-block;margin-right:24pt}
.student span{margin-right:16pt}
.box span{margin:0 10pt}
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
    for (const sid of sectionIds) {
      const comps = doc.questions.filter((q) => !q.optional).map((q, i) => ({ name: questionLabel(i), max: questionMarks(q) }));
      const { columns, result } = monthBook(comps, pass);
      const b = insert('gradebooks', { section_id: sid, title: doc.header.title || row.title, template: 'exam', columns, result, year: schoolYear(), role: 'custom' } as never);
      if (!first) first = b.id;
    }
    toast(sectionIds.length > 1 ? `أُنشئ السجل لـ ${sectionIds.length} شعب` : 'أُنشئ سجل الدرجات', { icon: 'check' });
    if (first) router.push(`/book/${first}`);
  };
  const linked = (row.section_ids ?? []).filter((s) => get('sections', s));
  if (linked.length) { make(linked); return; }
  const secs = allSections();
  if (!secs.length) { Alert.alert('لا شعب', 'أضف صفاً وشعبة أولاً.'); return; }
  Alert.alert('لأي شعبة؟', 'اختر الشعبة التي يُنشأ لها سجل درجات هذا الامتحان.', [
    ...secs.slice(0, 6).map((s) => ({ text: sectionLabel(s.id, true), onPress: () => make([s.id]) })),
    { text: 'إلغاء', style: 'cancel' as const },
  ]);
}
