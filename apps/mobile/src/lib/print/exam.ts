/**
 * طباعة ورقة الأسئلة بالشكل العراقي: ترويسة الوزارة + معلومات المادة + سطر الطالب + التعليمات،
 * ثم «Q1/ A) … (10 Marks)» بالترتيب، و«Good Luck». المحتوى الإنكليزي من اليسار إلى اليمين.
 * الخيارات: النموذج (A–D)، مفتاح الإجابة (ملحق أو وحده)، ورقة إجابة للاختيار من متعدد.
 */
import {
  answerKey, arDigits, stripEmpty, EXAM_GRADE_EN, examVariant, matchOrder, optionLabel, orderWords, partLabel, questionLabel, questionMarks,
  type ExamDoc, type ExamItem, type ExamPart,
} from '@nahj/shared';
import { get, getSettings } from '@/data/db';
import { esc, type PrintDoc } from './render';

type Extras = Record<string, number | boolean | string>;

const LINE = '<span class="gap">&nbsp;</span>';
const marksText = (n: number) => `(${formatMarks(n)} ${n === 1 ? 'Mark' : 'Marks'})`;
const formatMarks = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
/** «___» ← خط إجابة */
const withGaps = (s: string) => esc(s).replace(/_{3,}|…{2,}|\.{4,}/g, LINE);
const para = (s: string) => esc(s).split(/\n{2,}/).map((x) => `<p>${x.replace(/\n/g, '<br>')}</p>`).join('');
/** كل كتلة على حدة (ليقسّم محرّك الصفحات الأسئلة بين الصفحات) مع اتجاه إنكليزي */
const ltr = (html: string) => html.replace(/class="(atom|bh)( |")/g, 'dir="ltr" class="$1 exam$2');
const lines = (n: number) => (n > 0 ? `<div class="lines">${'<div class="ln"></div>'.repeat(n)}</div>` : '');

function itemHtml(it: ExamItem, n: number | null, variant: number, half: boolean): string {
  const num = n != null ? `<span class="n">${n}.</span>` : '';
  const cls = `atom it${half ? ' half' : ''}`;
  switch (it.kind) {
    case 'passage':
      return `<div class="atom passage">${it.title ? `<div class="ptitle">${esc(it.title)}</div>` : ''}${para(it.text)}</div>`;
    case 'mcq':
      return `<div class="${cls}">${num}<span class="stem">${withGaps(it.stem)}</span><div class="opts">${it.options.filter((o) => o.trim())
        .map((o, i) => `<span class="opt">${optionLabel(i)}) ${esc(o)}</span>`).join('')}</div></div>`;
    case 'truefalse':
      return `<div class="${cls}">${num}${esc(it.text)} <span class="tf">( ${LINE} )</span></div>`;
    case 'blank':
      return `<div class="${cls}">${num}${withGaps(it.text)}</div>`;
    case 'match': {
      const ord = matchOrder(it, variant);
      const rows = it.pairs.map((p, i) => `<tr><td class="ma">${i + 1}. ${esc(p.a)}</td><td class="mgap">${LINE}</td><td class="mb">${optionLabel(i)}) ${esc(it.pairs[ord[i]]?.b ?? '')}</td></tr>`).join('');
      return `<div class="atom it">${num}<table class="match"><thead><tr><th>A</th><th></th><th>B</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    }
    case 'short':
      return `<div class="${cls}">${num}${withGaps(it.text)}${lines(it.lines)}</div>`;
    case 'rewrite':
      return `<div class="${cls}">${num}${esc(it.text)}${it.direction ? ` <span class="dir">(${esc(it.direction)})</span>` : ''}${lines(1)}</div>`;
    case 'order':
      return `<div class="${cls}">${num}${orderWords(it, variant).map(esc).join(' / ')}${lines(1)}</div>`;
    case 'correct':
      return `<div class="${cls}">${num}${esc(it.text)}${lines(1)}</div>`;
    case 'dialogue':
      return `<div class="atom it dialogue">${num}${esc(it.text).split('\n').map((l) => `<div>${l.replace(/_{3,}|…{2,}|\.{4,}/g, LINE)}</div>`).join('')}</div>`;
    case 'writing':
      return `<div class="atom it">${num}<b>${esc(it.text)}</b>${it.guide ? `<div class="guide">Guide words: ${esc(it.guide)}</div>` : ''}${it.words ? `<div class="guide">(About ${it.words} words)</div>` : ''}${lines(it.lines)}</div>`;
    case 'punctuate':
      return `<div class="${cls}">${num}${esc(it.text)}${lines(1)}</div>`;
    case 'missing':
      return `<div class="${cls}">${num}<span class="miss">${esc(it.text).replace(/_/g, '_ ')}</span></div>`;
    default:
      return `<div class="atom free">${para(it.text)}</div>`;
  }
}

function partHtml(p: ExamPart, pi: number, variant: number): string {
  const only = p.answerOnly ? ` <span class="only">(Answer ${p.answerOnly} only)</span>` : '';
  const head = `<div class="atom ph keep"><b>${partLabel(pi)})</b> ${esc(p.title)}${only} <span class="mk">${marksText(p.marks)}</span></div>`;
  const box = p.box?.length ? `<div class="atom box keep">${p.box.map((w) => `<span>${esc(w)}</span>`).join('')}</div>` : '';
  let n = 0;
  const half = p.columns === 2;
  const items = p.items.map((it) => itemHtml(it, it.kind === 'passage' || it.kind === 'free' ? null : ++n, variant, half && it.kind === 'mcq')).join('');
  return head + box + items;
}

export function examBody(doc: ExamDoc, variant: number): string {
  const d = examVariant(stripEmpty(doc), variant);
  return d.questions.map((q, qi) => {
    const head = `<div class="atom qh keep"><b>${questionLabel(qi)}/</b>${q.title ? ` ${esc(q.title)}` : ''}${q.optional ? ' <span class="only">(Optional)</span>' : ''} <span class="mk">${marksText(questionMarks(q))}</span></div>`;
    return head + q.parts.map((p, pi) => partHtml(p, pi, variant)).join('');
  }).join('');
}

export function examHead(doc: ExamDoc, variant: number, showModel: boolean): string {
  const p = getSettings().profile;
  const h = doc.header;
  const right = `جمهورية العراق<br>وزارة التربية${p?.governorate ? `<br>المديرية العامة لتربية ${esc(p.governorate)}` : ''}${p?.school ? `<br>${esc(p.school)}` : ''}`;
  const left = [
    `Subject: ${esc(h.subject)}`,
    `Class: ${esc(EXAM_GRADE_EN[h.grade])}${h.section ? ` (${esc(h.section)})` : ''}`,
    h.duration ? `Time: ${esc(h.duration)}` : '',
    `Date: ${h.date ? esc(h.date) : '&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;/'}`,
  ].filter(Boolean).join('<br>');
  const model = showModel ? `<div class="model">Model ${String.fromCharCode(65 + variant)}</div>` : '';
  const student = h.studentLine ? `<div class="atom student" dir="ltr"><span>Name: <i></i></span><span>Class: <i class="s"></i></span><span>No.: <i class="s"></i></span><span>Mark: <i class="s"></i> / ${formatMarks(doc.total)}</span></div>` : '';
  const instr = doc.instructions.trim() ? `<div class="atom instr" dir="ltr">${esc(doc.instructions)}</div>` : '';
  return `<div class="atom doc-head exam-head"><div class="r">${right}</div><div class="c"><h1>${esc(h.title)}</h1>${model}</div><div class="l" dir="ltr">${left}</div></div>${student}${instr}`;
}

export function keyHtml(doc: ExamDoc, variant: number, showModel: boolean): string {
  const k = answerKey(stripEmpty(doc), variant);
  if (!k.length) return '<div class="atom para">لا إجابات مسجّلة بعد.</div>';
  const title = `<h3 class="bh keep" dir="ltr">Answer Key${showModel ? ` — Model ${String.fromCharCode(65 + variant)}` : ''}</h3>`;
  return title + k.map((g) => `<div class="atom keyg" dir="ltr"><b>${g.question}/ ${g.part})</b><ol>${g.lines.map((l) => `<li>${esc(l.answer)}</li>`).join('')}</ol></div>`).join('');
}

function sheetHtml(doc: ExamDoc, variant: number): string {
  const d = examVariant(stripEmpty(doc), variant);
  const groups: string[] = [];
  d.questions.forEach((q, qi) => q.parts.forEach((p, pi) => {
    const mcqs = p.items.filter((i) => i.kind === 'mcq');
    if (!mcqs.length) return;
    let n = 0;
    const rows = p.items.map((it) => {
      if (it.kind === 'passage' || it.kind === 'free') return '';
      n++;
      if (it.kind !== 'mcq') return '';
      return `<tr><td>${n}</td>${it.options.filter((o) => o.trim()).map((_, i) => `<td><span class="bub">${optionLabel(i)}</span></td>`).join('')}</tr>`;
    }).join('');
    groups.push(`<div class="atom sheetg" dir="ltr"><b>${questionLabel(qi)}/ ${partLabel(pi)})</b><table class="sheet">${rows}</table></div>`);
  }));
  return groups.length ? `<h3 class="bh keep" dir="ltr">Answer Sheet</h3>${groups.join('')}` : '';
}

export function examDoc(id: string, ex: Extras): PrintDoc {
  const row = get('exams', id);
  if (!row?.doc?.questions) throw new Error('الورقة غير موجودة');
  const doc = row.doc;
  const variant = Math.max(0, Math.min(3, Number(ex.variant ?? 0)));
  const showModel = variant > 0 || !!ex.showModel;
  const keyMode = String(ex.key ?? 'none');
  const blocks: PrintDoc['blocks'] = [];
  if (keyMode !== 'only') {
    blocks.push({ id: 'questions', title: 'الأسئلة', html: ltr(`${examBody(doc, variant)}${doc.footer.trim() ? `<div class="atom end">${esc(doc.footer)}</div>` : ''}`) });
    if (ex.sheet) blocks.push({ id: 'sheet', title: 'ورقة إجابة الاختيار من متعدد', html: `<div class="pb"></div>${ltr(sheetHtml(doc, variant))}` });
  }
  if (keyMode !== 'none') blocks.push({ id: 'key', title: 'مفتاح الإجابة', html: `${keyMode === 'append' ? '<div class="pb"></div>' : ''}${ltr(keyHtml(doc, variant, showModel))}` });
  return {
    kind: 'exam', title: doc.header.title, subtitle: EXAM_GRADE_EN[doc.header.grade], fileName: `${doc.header.title} ${arDigits(EXAM_GRADE_EN[doc.header.grade])}`,
    head: examHead(doc, variant, showModel), noSign: true,
    blocks,
    extras: [
      { key: 'variant', label: 'النموذج', kind: 'choice', def: '0', choices: [{ key: '0', label: 'A' }, { key: '1', label: 'B' }, { key: '2', label: 'C' }, { key: '3', label: 'D' }] },
      { key: 'showModel', label: 'كتابة «Model A» في الترويسة', kind: 'toggle', def: false },
      { key: 'key', label: 'مفتاح الإجابة', kind: 'choice', def: 'none', choices: [{ key: 'none', label: 'بلا' }, { key: 'append', label: 'في صفحة بعد الأسئلة' }, { key: 'only', label: 'المفتاح وحده' }] },
      { key: 'sheet', label: 'ورقة إجابة للاختيار من متعدد', kind: 'toggle', def: false },
    ],
  };
}

