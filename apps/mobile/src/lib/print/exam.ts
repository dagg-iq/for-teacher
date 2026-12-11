/**
 * طباعة ورقة الأسئلة بالشكل العراقي: ترويسة الوزارة + معلومات المادة + سطر الطالب + التعليمات،
 * ثم «Q1/ A) … (10 Marks)» بالترتيب، و«Good Luck». المحتوى الإنكليزي من اليسار إلى اليمين.
 * الخيارات: النموذج (A–D)، مفتاح الإجابة (ملحق أو وحده)، ورقة إجابة للاختيار من متعدد.
 *
 * كل كتلة «atom» مستقلة ليقسّمها محرّك الصفحات: القطعة الطويلة فقرةً فقرة، وأسطر الكتابة دفعات،
 * والاختيار من متعدد بعمودين صفوفاً (عنصران في كل صف).
 * وضع Word: بلا flex ولا inline-block (Word لا يدعمها): جداول وشرطات بدل الخطوط.
 */
import {
  answerKey, EXAM_GRADE_EN, examVariant, matchOrder, optionLabel, orderWords, partLabel, questionLabel, questionMarks, schoolYear, stripEmpty,
  type ExamDoc, type ExamItem, type ExamPart,
} from '@nahj/shared';
import { get, getSettings } from '@/data/db';
import { esc, type PrintDoc } from './render';

type Extras = Record<string, number | boolean | string>;
export interface ExamOpts { word?: boolean }

const NUM_WORD = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const formatMarks = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const marksText = (n: number) => (n > 0 ? `(${formatMarks(n)} ${n === 1 ? 'Mark' : 'Marks'})` : '');

function kit(o: ExamOpts) {
  const word = !!o.word;
  const gap = (wide = false) => (word ? (wide ? '______________________' : '____________') : `<span class="gap${wide ? ' wide' : ''}">&nbsp;</span>`);
  /** «___» ← خط إجابة */
  const withGaps = (s: string, wide = false) => esc(s).replace(/_{3,}|…{2,}|\.{4,}/g, gap(wide));
  const line = '<div class="ln">&nbsp;</div>';
  /** أسطر الإجابة: دفعات من ٤ كتل منفصلة كي تنقسم بين الصفحات */
  const lines = (n: number) => {
    let out = '';
    for (let i = 0; i < n; i += 4) out += `<div class="atom lines">${line.repeat(Math.min(4, n - i))}</div>`;
    return out;
  };
  return { word, gap, withGaps, lines };
}

/** عنصر = كتلة رأس + (أسطر إجابة كتل مستقلة) */
function itemHtml(it: ExamItem, n: number | null, variant: number, o: ExamOpts): string {
  const { gap, withGaps, lines, word } = kit(o);
  const num = n != null ? `<span class="n">${n}.</span> ` : '';
  const cls = 'atom it';
  switch (it.kind) {
    case 'passage': {
      const paras = it.text.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
      const title = it.title ? `<div class="ptitle">${esc(it.title)}</div>` : '';
      if (paras.length <= 1) return `<div class="atom passage pfirst plast">${title}<p>${esc(paras[0] ?? '').replace(/\n/g, '<br>')}</p></div>`;
      return paras.map((p, i) => `<div class="atom passage${i === 0 ? ' pfirst' : ''}${i === paras.length - 1 ? ' plast' : ''}">${i === 0 ? title : ''}<p>${esc(p).replace(/\n/g, '<br>')}</p></div>`).join('');
    }
    case 'mcq': {
      const opts = it.options.map((x, i) => `${optionLabel(i)}) ${esc(x)}`);
      const row = word ? `<div class="opts">${opts.join('&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;')}</div>` : `<div class="opts">${opts.map((x) => `<span class="opt">${x}</span>`).join('')}</div>`;
      return `<div class="${cls}">${num}<span class="stem">${withGaps(it.stem)}</span>${row}</div>`;
    }
    case 'truefalse':
      return `<div class="${cls}">${num}${esc(it.text)} <span class="tf">( ${word ? '______' : gap()} )</span></div>`;
    case 'blank':
      return `<div class="${cls}">${num}${withGaps(it.text)}</div>`;
    case 'match': {
      const ord = matchOrder(it, variant);
      const rows = it.pairs.map((p, i) => `<tr><td class="ma">${i + 1}. ${esc(p.a)}</td><td class="mgap">${word ? '______' : gap()}</td><td class="mb">${optionLabel(i)}) ${esc(it.pairs[ord[i]]?.b ?? '')}</td></tr>`).join('');
      return `<div class="atom it">${num}<table class="match"><thead><tr><th>A</th><th></th><th>B</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    }
    case 'short':
      return `<div class="${cls}">${num}${withGaps(it.text)}</div>${lines(it.lines)}`;
    case 'rewrite':
      return `<div class="${cls}">${num}${esc(it.text)}${it.direction ? ` <span class="dir">(${esc(it.direction)})</span>` : ''}</div>${lines(1)}`;
    case 'order':
      return `<div class="${cls}">${num}${orderWords(it, variant).map(esc).join(' / ')}</div>${lines(1)}`;
    case 'correct':
      return `<div class="${cls}">${num}${esc(it.text)}</div>${lines(1)}`;
    case 'dialogue':
      return `<div class="atom it dialogue">${num}${esc(it.text).split('\n').map((l) => `<div>${l.replace(/_{3,}|…{2,}|\.{4,}/g, gap(true))}</div>`).join('')}</div>`;
    case 'writing':
      return `<div class="atom it keep">${num}<b>${esc(it.text)}</b>${it.guide ? `<div class="guide">Guide words: ${esc(it.guide)}</div>` : ''}${it.words ? `<div class="guide">(About ${it.words} words)</div>` : ''}</div>${lines(it.lines)}`;
    case 'punctuate':
      return `<div class="${cls}">${num}${esc(it.text)}</div>${lines(1)}`;
    case 'missing':
      return `<div class="${cls}">${num}<span class="miss">${esc(it.text).replace(/_/g, '_ ')}</span></div>`;
    default:
      return `<div class="atom free"${/[\u0600-\u06FF]/.test(it.text) ? ' dir="rtl" style="text-align:right"' : ''}>${esc(it.text).split(/\n{2,}/).map((x) => `<p>${x.replace(/\n/g, '<br>')}</p>`).join('')}</div>`;
  }
}

function partHtml(p: ExamPart, pi: number, variant: number, o: ExamOpts): string {
  const n = p.answerOnly ?? 0;
  const only = n > 0 && !/\bonly\b/i.test(p.title) ? ` <span class="only">(Choose ${NUM_WORD[n] ?? n} only)</span>` : '';
  const head = o.word
    ? `<table class="hrow ph keep" width="100%"><tr><td><b>${partLabel(pi)})</b> ${esc(p.title)}${only}</td><td class="mk" align="right">${marksText(p.marks)}</td></tr></table>`
    : `<div class="atom ph keep"><b>${partLabel(pi)})</b> ${esc(p.title)}${only} <span class="mk">${marksText(p.marks)}</span></div>`;
  const box = p.box?.length ? `<div class="atom box keep">${p.box.map((w) => `<span>${esc(w)}</span>`).join(o.word ? ' &nbsp;&nbsp; ' : '')}</div>` : '';
  let k = 0;
  const numbered = p.items.map((it) => ({ it, n: it.kind === 'passage' || it.kind === 'free' ? null : ++k }));
  let body = '';
  if (p.columns === 2 && !o.word) {
    // اختيار من متعدد بعمودين: صفوف من عنصرين (كل صف كتلة) — الترتيب من اليسار
    for (let i = 0; i < numbered.length; i++) {
      const a = numbered[i];
      const b = numbered[i + 1];
      if (a.it.kind === 'mcq' && b?.it.kind === 'mcq') {
        body += `<div class="atom row2">${itemHtml(a.it, a.n, variant, o).replace('class="atom it"', 'class="it"')}${itemHtml(b.it, b.n, variant, o).replace('class="atom it"', 'class="it"')}</div>`;
        i++;
      } else body += itemHtml(a.it, a.n, variant, o);
    }
  } else body = numbered.map(({ it, n: num }) => itemHtml(it, num, variant, o)).join('');
  return head + box + body;
}

export function examBody(doc: ExamDoc, variant: number, o: ExamOpts = {}): string {
  const d = examVariant(stripEmpty(doc), variant);
  return d.questions.map((q, qi) => {
    const title = `<b>${questionLabel(qi)}/</b>${q.title ? ` ${esc(q.title)}` : ''}${q.optional ? ' <span class="only">(Optional)</span>' : ''}`;
    const head = o.word
      ? `<table class="hrow qh keep" width="100%"><tr><td>${title}</td><td class="mk" align="right">${marksText(questionMarks(q))}</td></tr></table>`
      : `<div class="atom qh keep">${title} <span class="mk">${marksText(questionMarks(q))}</span></div>`;
    return head + q.parts.map((p, pi) => partHtml(p, pi, variant, o)).join('');
  }).join('');
}

export function examHead(doc: ExamDoc, variant: number, showModel: boolean, o: ExamOpts = {}): string {
  const p = getSettings().profile;
  const h = doc.header;
  const right = `جمهورية العراق<br>وزارة التربية${p?.governorate ? `<br>المديرية العامة لتربية ${esc(p.governorate)}` : ''}${p?.school ? `<br>${esc(p.school)}` : ''}`;
  const left = [
    `Subject: ${esc(h.subject)}`,
    `Class: ${esc(EXAM_GRADE_EN[h.grade])}${h.section ? ` (${esc(h.section)})` : ''}`,
    h.duration ? `Time: ${esc(h.duration)}` : '',
    `Date: ${h.date ? esc(h.date) : '&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;/'}`,
    `Year: ${esc(schoolYear())}`,
  ].filter(Boolean).join('<br>');
  const model = showModel ? `<div class="model">Model ${String.fromCharCode(65 + variant)}</div>` : '';
  if (o.word) {
    const student = h.studentLine ? `<table class="student" width="100%"><tr><td>Name: ________________________</td><td>Class: ______</td><td>No.: ____</td><td align="right">Mark: ____ / ${formatMarks(doc.total)}</td></tr></table>` : '';
    const instr = doc.instructions.trim() ? `<p class="instr">${esc(doc.instructions)}</p>` : '';
    return `<table class="doc-head" width="100%"><tr><td width="33%" valign="top" style="font-size:10pt">${left}</td><td width="34%" align="center" valign="top"><h1>${esc(h.title)}</h1>${model}</td><td width="33%" align="right" dir="rtl" valign="top" style="font-family:Arial;font-size:10pt">${right}</td></tr></table>${student}${instr}`;
  }
  const student = h.studentLine ? `<div class="atom student" dir="ltr"><span>Name: <i></i></span><span>Class: <i class="s"></i></span><span>No.: <i class="s"></i></span><span>Mark: <i class="s"></i> / ${formatMarks(doc.total)}</span></div>` : '';
  const instr = doc.instructions.trim() ? `<div class="atom instr" dir="ltr">${esc(doc.instructions)}</div>` : '';
  return `<div class="atom doc-head exam-head"><div class="r">${right}</div><div class="c"><h1>${esc(h.title)}</h1>${model}</div><div class="l" dir="ltr">${left}</div></div>${student}${instr}`;
}

/** رأس مختصر لصفحة المفتاح/ورقة الإجابة وحدها */
function shortHead(doc: ExamDoc, label: string, variant: number, showModel: boolean): string {
  return `<div class="atom exam shorthead" dir="ltr"><b>${esc(doc.header.title)}</b> — ${esc(EXAM_GRADE_EN[doc.header.grade])}${showModel ? ` — Model ${String.fromCharCode(65 + variant)}` : ''}<span class="mk">${label}</span></div>`;
}

export function keyHtml(doc: ExamDoc, variant: number, showModel: boolean): string {
  const k = answerKey(stripEmpty(doc), variant);
  if (!k.length) return '<div class="atom para">لا إجابات مسجّلة بعد.</div>';
  const title = `<h3 class="bh keep" dir="ltr">Answer Key${showModel ? ` — Model ${String.fromCharCode(65 + variant)}` : ''}</h3>`;
  return title + k.map((g) => `<div class="atom keyg" dir="ltr"><b>${g.question}/ ${g.part})</b><ol>${g.lines.map((l) => `<li>${esc(l.answer === '(إجابة حرة)' ? '(Open answer)' : l.answer)}</li>`).join('')}</ol></div>`).join('');
}

function sheetHtml(doc: ExamDoc, variant: number, showModel: boolean): string {
  const d = examVariant(stripEmpty(doc), variant);
  const groups: string[] = [];
  d.questions.forEach((q, qi) => q.parts.forEach((p, pi) => {
    if (!p.items.some((i) => i.kind === 'mcq')) return;
    let n = 0;
    const rows = p.items.map((it) => {
      if (it.kind === 'passage' || it.kind === 'free') return '';
      n++;
      if (it.kind !== 'mcq') return '';
      return `<tr><td>${n}</td>${it.options.map((_, i) => `<td><span class="bub">${optionLabel(i)}</span></td>`).join('')}</tr>`;
    }).join('');
    groups.push(`<div class="atom sheetg" dir="ltr"><b>${questionLabel(qi)}/ ${partLabel(pi)})</b><table class="sheet">${rows}</table></div>`);
  }));
  if (!groups.length) return '';
  const who = `<div class="atom student" dir="ltr"><span>Name: <i></i></span><span>Class: <i class="s"></i></span><span>No.: <i class="s"></i></span></div>`;
  return `${shortHead(doc, 'Answer Sheet', variant, showModel)}${who}${groups.join('')}`;
}

/** كل كتلة على حدة (ليقسّم محرّك الصفحات الأسئلة بين الصفحات) مع اتجاه إنكليزي */
const ltr = (html: string) => html.replace(/class="(atom|bh)( |")/g, 'dir="ltr" class="$1 exam$2');

export function examDoc(id: string, ex: Extras): PrintDoc {
  const row = get('exams', id);
  if (!row?.doc?.questions) throw new Error('الورقة غير موجودة');
  return examPrintDoc(row.doc, ex);
}

/** المطبوع من ورقة في الذاكرة (المعاينة الحية داخل المحرّر تستعمله مباشرة) */
export function examPrintDoc(doc: ExamDoc, ex: Extras): PrintDoc {
  const variant = Math.max(0, Math.min(3, Number(ex.variant ?? 0)));
  const showModel = variant > 0 || !!ex.showModel;
  const keyMode = String(ex.key ?? 'none');
  const blocks: PrintDoc['blocks'] = [];
  if (keyMode !== 'only') {
    blocks.push({ id: 'questions', title: 'الأسئلة', html: ltr(`${examBody(doc, variant)}${doc.footer.trim() ? `<div class="atom end">${esc(doc.footer)}</div>` : ''}`) });
    if (ex.sheet) blocks.push({ id: 'sheet', title: 'ورقة إجابة الاختيار من متعدد', html: `<div class="pb"></div>${ltr(sheetHtml(doc, variant, showModel))}` });
  }
  if (keyMode !== 'none') blocks.push({ id: 'key', title: 'مفتاح الإجابة', html: `${keyMode === 'append' ? '<div class="pb"></div>' : ''}${ltr(keyHtml(doc, variant, showModel))}` });
  return {
    kind: 'exam', title: doc.header.title, subtitle: EXAM_GRADE_EN[doc.header.grade], fileName: `${doc.header.title} ${EXAM_GRADE_EN[doc.header.grade]}`,
    head: keyMode === 'only' ? shortHead(doc, 'Answer Key', variant, showModel) : examHead(doc, variant, showModel), noSign: true, en: true,
    blocks,
    extras: [
      { key: 'variant', label: 'النموذج', kind: 'choice', def: '0', choices: [{ key: '0', label: 'A' }, { key: '1', label: 'B' }, { key: '2', label: 'C' }, { key: '3', label: 'D' }] },
      { key: 'showModel', label: 'كتابة «Model A» في الترويسة', kind: 'toggle', def: false },
      { key: 'key', label: 'مفتاح الإجابة', kind: 'choice', def: 'none', choices: [{ key: 'none', label: 'بلا' }, { key: 'append', label: 'في صفحة بعد الأسئلة' }, { key: 'only', label: 'المفتاح وحده' }] },
      { key: 'sheet', label: 'ورقة إجابة للاختيار من متعدد', kind: 'toggle', def: false },
    ],
  };
}
