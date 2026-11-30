/**
 * أداة إنشاء الأسئلة — النموذج والمنطق (مشترك بين الهاتف والحاسوب والاختبارات).
 * الورقة = ترويسة + تعليمات + أسئلة رئيسية (Q1, Q2…) ← فروع (A, B…) بدرجة لكل فرع ← عناصر بنوع محدد.
 * شكل الورقة العراقية: «Q1/ A) Read the passage… (10 Marks)»، المجموع يساوي الدرجة الكلية، و«Good Luck».
 */
import { uuid } from './id';

// ------------------------------------------------------------------ الأنواع
export type ExamKind = 'monthly1' | 'monthly2' | 'midyear' | 'final' | 'quiz' | 'custom';
export type ExamGrade = 'int1' | 'int2' | 'int3';

export const EXAM_KIND_LABEL: Record<ExamKind, string> = {
  monthly1: 'امتحان الشهر الأول', monthly2: 'امتحان الشهر الثاني', midyear: 'امتحان نصف السنة',
  final: 'الامتحان النهائي', quiz: 'اختبار قصير', custom: 'امتحان',
};
export const EXAM_GRADE_LABEL: Record<ExamGrade, string> = { int1: 'الأول المتوسط', int2: 'الثاني المتوسط', int3: 'الثالث المتوسط' };
export const EXAM_GRADE_EN: Record<ExamGrade, string> = { int1: 'First Intermediate', int2: 'Second Intermediate', int3: 'Third Intermediate' };
export const TOTAL_PRESETS = [100, 60, 50, 40, 20];

export type ItemKind =
  | 'passage' | 'mcq' | 'truefalse' | 'blank' | 'match' | 'short' | 'rewrite'
  | 'order' | 'correct' | 'dialogue' | 'writing' | 'punctuate' | 'missing' | 'free';

export interface ItemBase { id: string; kind: ItemKind }
export interface PassageItem extends ItemBase { kind: 'passage'; text: string; title?: string; numberLines?: boolean }
export interface McqItem extends ItemBase { kind: 'mcq'; stem: string; options: string[]; answer: number }
export interface TrueFalseItem extends ItemBase { kind: 'truefalse'; text: string; answer: boolean; correction?: string }
/** «She ___ (go) to school.» — كل «___» فراغ، والإجابات بالترتيب */
export interface BlankItem extends ItemBase { kind: 'blank'; text: string; answers: string[] }
/** أزواج صحيحة؛ العمود الثاني يُخلط عند الطباعة */
export interface MatchItem extends ItemBase { kind: 'match'; pairs: { a: string; b: string }[] }
export interface ShortItem extends ItemBase { kind: 'short'; text: string; answer?: string; lines: number }
export interface RewriteItem extends ItemBase { kind: 'rewrite'; text: string; direction: string; answer?: string }
/** الجملة الصحيحة؛ تُطبع كلماتها مخلوطة */
export interface OrderItem extends ItemBase { kind: 'order'; sentence: string }
export interface CorrectItem extends ItemBase { kind: 'correct'; text: string; answer: string }
export interface DialogueItem extends ItemBase { kind: 'dialogue'; text: string; answer?: string }
export interface WritingItem extends ItemBase { kind: 'writing'; text: string; guide?: string; words?: number; lines: number }
export interface PunctuateItem extends ItemBase { kind: 'punctuate'; text: string; answer?: string }
/** «b__k» ← book */
export interface MissingItem extends ItemBase { kind: 'missing'; text: string; answer: string }
export interface FreeItem extends ItemBase { kind: 'free'; text: string }

export type ExamItem =
  | PassageItem | McqItem | TrueFalseItem | BlankItem | MatchItem | ShortItem | RewriteItem
  | OrderItem | CorrectItem | DialogueItem | WritingItem | PunctuateItem | MissingItem | FreeItem;

export interface ExamPart {
  id: string;
  /** التعليمة: «Choose the correct word.» */
  title: string;
  marks: number;
  items: ExamItem[];
  /** صندوق كلمات (لأكمل الفراغ / التوصيل) */
  box?: string[];
  /** الاختيارات القصيرة على عمودين */
  columns?: 1 | 2;
  /** «Choose five only»: يجيب الطالب عن عدد محدد من العناصر */
  answerOnly?: number;
}

export interface ExamQuestion { id: string; title?: string; parts: ExamPart[]; optional?: boolean }

export interface ExamHeader {
  subject: string;
  grade: ExamGrade;
  /** نص الشعبة/الصف كما يُطبع (اختياري) */
  section?: string;
  title: string;
  duration?: string;
  date?: string;
  studentLine: boolean;
}

export interface ExamDoc {
  v: 1;
  header: ExamHeader;
  instructions: string;
  total: number;
  questions: ExamQuestion[];
  footer: string;
}

export const ITEM_LABEL: Record<ItemKind, string> = {
  passage: 'قطعة قراءة', mcq: 'اختيار من متعدد', truefalse: 'صح أم خطأ', blank: 'أكمل الفراغ', match: 'توصيل',
  short: 'سؤال قصير', rewrite: 'أعد الكتابة', order: 'رتّب الكلمات', correct: 'صحّح الخطأ', dialogue: 'أكمل الحوار',
  writing: 'إنشاء', punctuate: 'الترقيم', missing: 'الحروف الناقصة', free: 'نص حر',
};

// ------------------------------------------------------------------ إنشاء عناصر فارغة
export function newItem(kind: ItemKind): ExamItem {
  const id = uuid();
  switch (kind) {
    case 'passage': return { id, kind, text: '' };
    case 'mcq': return { id, kind, stem: '', options: ['', '', ''], answer: 0 };
    case 'truefalse': return { id, kind, text: '', answer: true };
    case 'blank': return { id, kind, text: '', answers: [] };
    case 'match': return { id, kind, pairs: [{ a: '', b: '' }, { a: '', b: '' }, { a: '', b: '' }] };
    case 'short': return { id, kind, text: '', lines: 1 };
    case 'rewrite': return { id, kind, text: '', direction: '' };
    case 'order': return { id, kind, sentence: '' };
    case 'correct': return { id, kind, text: '', answer: '' };
    case 'dialogue': return { id, kind, text: '' };
    case 'writing': return { id, kind, text: '', lines: 8 };
    case 'punctuate': return { id, kind, text: '' };
    case 'missing': return { id, kind, text: '', answer: '' };
    default: return { id, kind: 'free', text: '' };
  }
}

export const newPart = (title = '', marks = 0, items: ExamItem[] = []): ExamPart => ({ id: uuid(), title, marks, items });
export const newQuestion = (parts: ExamPart[] = [newPart()]): ExamQuestion => ({ id: uuid(), parts });

/** نسخة عميقة بمعرّفات جديدة (تكرار عنصر/فرع/سؤال) */
export function cloneFresh<T>(x: T): T {
  const c = JSON.parse(JSON.stringify(x)) as T;
  const walk = (o: unknown) => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object') {
      const r = o as Record<string, unknown>;
      if (typeof r.id === 'string') r.id = uuid();
      Object.values(r).forEach(walk);
    }
  };
  walk(c);
  return c;
}

// ------------------------------------------------------------------ الدرجات
export const questionMarks = (q: ExamQuestion) => q.parts.reduce((s, p) => s + (Number(p.marks) || 0), 0);
export function examMarks(doc: ExamDoc): number {
  return round2(doc.questions.filter((q) => !q.optional).reduce((s, q) => s + questionMarks(q), 0));
}
const round2 = (n: number) => Math.round(n * 100) / 100;

/** يوزّع الدرجة الكلية على الفروع بنسبها الحالية (أو بالتساوي إن كانت كلها صفراً)، بأعداد صحيحة مجموعها = الكلية */
export function distributeMarks(doc: ExamDoc, total = doc.total): ExamDoc {
  const parts = doc.questions.filter((q) => !q.optional).flatMap((q) => q.parts);
  if (!parts.length) return doc;
  const cur = parts.reduce((s, p) => s + (Number(p.marks) || 0), 0);
  const weights = parts.map((p) => (cur > 0 ? (Number(p.marks) || 0) / cur : 1 / parts.length));
  const raw = weights.map((w) => w * total);
  const fl = raw.map((x) => Math.floor(x));
  let rest = total - fl.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) { if (rest <= 0) break; fl[i]++; rest--; }
  const map = new Map(parts.map((p, i) => [p.id, fl[i]]));
  return { ...doc, total, questions: doc.questions.map((q) => ({ ...q, parts: q.parts.map((p) => (map.has(p.id) ? { ...p, marks: map.get(p.id)! } : p)) })) };
}

// ------------------------------------------------------------------ التحقق قبل الطباعة
export interface ExamIssue { level: 'error' | 'warn'; text: string; where?: string }

const gaps = (s: string) => (s.match(/_{3,}|…{2,}|\.{4,}/g) ?? []).length;

export function validateExam(doc: ExamDoc): ExamIssue[] {
  const out: ExamIssue[] = [];
  const sum = examMarks(doc);
  if (Math.abs(sum - doc.total) > 0.001) out.push({ level: 'error', text: `مجموع الدرجات ${sum} لا يساوي الدرجة الكلية ${doc.total}` });
  if (!doc.questions.length) out.push({ level: 'error', text: 'لا أسئلة في الورقة' });
  doc.questions.forEach((q, qi) => {
    const qn = `Q${qi + 1}`;
    q.parts.forEach((p, pi) => {
      const where = `${qn}/${partLabel(pi)}`;
      if (!p.items.length) out.push({ level: 'warn', text: 'فرع بلا عناصر', where });
      if (!(Number(p.marks) > 0)) out.push({ level: 'warn', text: 'فرع بلا درجة', where });
      if (p.answerOnly && p.answerOnly > countAnswerable(p)) out.push({ level: 'error', text: `«أجب عن ${p.answerOnly}» أكثر من عدد العناصر`, where });
      const boxNeed = p.items.reduce((s, it) => s + (it.kind === 'blank' ? Math.max(1, gaps(it.text)) : 0), 0);
      if (p.box?.length && boxNeed > p.box.length) out.push({ level: 'warn', text: 'كلمات الصندوق أقل من عدد الفراغات', where });
      p.items.forEach((it, ii) => {
        const w = `${where}/${ii + 1}`;
        if (it.kind === 'mcq') {
          const opts = it.options.filter((o) => o.trim());
          if (!it.stem.trim()) out.push({ level: 'error', text: 'سؤال اختيار بلا نص', where: w });
          if (opts.length < 2) out.push({ level: 'error', text: 'الاختيار يحتاج خيارين على الأقل', where: w });
          if (!(it.answer >= 0 && it.answer < it.options.length && it.options[it.answer]?.trim())) out.push({ level: 'error', text: 'لم تُحدَّد الإجابة الصحيحة', where: w });
          if (new Set(opts.map((o) => o.trim().toLowerCase())).size !== opts.length) out.push({ level: 'warn', text: 'خيارات مكررة', where: w });
        } else if (it.kind === 'match') {
          if (it.pairs.filter((x) => x.a.trim() && x.b.trim()).length < 2) out.push({ level: 'error', text: 'التوصيل يحتاج زوجين على الأقل', where: w });
        } else if (it.kind === 'blank') {
          if (!gaps(it.text)) out.push({ level: 'warn', text: 'لا فراغ «___» في الجملة', where: w });
        } else if (it.kind === 'order') {
          if (it.sentence.trim().split(/\s+/).length < 3) out.push({ level: 'warn', text: 'جملة الترتيب قصيرة جداً', where: w });
        } else if ('text' in it && it.kind !== 'writing' && !String(it.text ?? '').trim()) {
          out.push({ level: 'error', text: `${ITEM_LABEL[it.kind]} فارغ`, where: w });
        }
      });
    });
  });
  return out;
}

const countAnswerable = (p: ExamPart) => p.items.filter((i) => i.kind !== 'passage' && i.kind !== 'free').length;

// ------------------------------------------------------------------ الترقيم
export const questionLabel = (i: number) => `Q${i + 1}`;
export const partLabel = (i: number) => String.fromCharCode(65 + i);
export const optionLabel = (i: number) => String.fromCharCode(97 + i);

// ------------------------------------------------------------------ النماذج (A/B/C/D) بخلط ثابت البذرة
/** مولّد أرقام ثابت (mulberry32): نفس البذرة = نفس الخلط دائماً */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const hashStr = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/** عناصر يُسمح بخلط ترتيبها داخل الفرع (لا القطعة ولا الإنشاء ولا النص الحر ولا الحوار) */
const SHUFFLABLE = new Set<ItemKind>(['mcq', 'truefalse', 'blank', 'short', 'rewrite', 'order', 'correct', 'punctuate', 'missing']);

/** نموذج n (0 = A الأصلي): المحتوى نفسه، والخيارات/الترتيب مخلوطان بثبات، والإجابات تبقى صحيحة */
export function examVariant(doc: ExamDoc, n: number, seedBase = 'nahj'): ExamDoc {
  if (n <= 0) return doc;
  return {
    ...doc,
    questions: doc.questions.map((q) => ({
      ...q,
      parts: q.parts.map((p) => {
        const rnd = seeded(hashStr(`${seedBase}|${p.id}|${n}`));
        const items = p.items.map((it) => {
          if (it.kind !== 'mcq') return it;
          const idx = shuffle(it.options.map((_, i) => i), rnd);
          return { ...it, options: idx.map((i) => it.options[i]), answer: idx.indexOf(it.answer) };
        });
        const fixed = items.map((it) => !SHUFFLABLE.has(it.kind));
        const movable = items.filter((_, i) => !fixed[i]);
        const mixed = movable.length > 1 ? shuffle(movable, rnd) : movable;
        let k = 0;
        return { ...p, items: items.map((it, i) => (fixed[i] ? it : mixed[k++])) };
      }),
    })),
  };
}

/** ترتيب العمود الثاني في التوصيل (ثابت لكل عنصر ونموذج) — إن طابق الترتيب الأصلي نزيحه */
export function matchOrder(item: MatchItem, variant = 0): number[] {
  const n = item.pairs.length;
  const idx = shuffle(Array.from({ length: n }, (_, i) => i), seeded(hashStr(`${item.id}|m|${variant}`)));
  if (n > 1 && idx.every((v, i) => v === i)) idx.push(idx.shift()!);
  return idx;
}
/** كلمات «رتّب» مخلوطة (ثابتة) */
export function orderWords(item: OrderItem, variant = 0): string[] {
  const words = item.sentence.trim().replace(/[.?!]+$/, '').split(/\s+/).filter(Boolean);
  if (words.length < 2) return words;
  let w = shuffle(words, seeded(hashStr(`${item.id}|o|${variant}`)));
  if (w.join(' ') === words.join(' ')) w = [...w.slice(1), w[0]];
  return w;
}

// ------------------------------------------------------------------ مفتاح الإجابة
export interface KeyLine { label: string; answer: string }

export function answerKey(doc: ExamDoc, variant = 0): { question: string; part: string; lines: KeyLine[] }[] {
  const d = examVariant(doc, variant);
  const out: { question: string; part: string; lines: KeyLine[] }[] = [];
  d.questions.forEach((q, qi) => q.parts.forEach((p, pi) => {
    const lines: KeyLine[] = [];
    let n = 0;
    for (const it of p.items) {
      if (it.kind === 'passage' || it.kind === 'free') continue;
      n++;
      const label = String(n);
      switch (it.kind) {
        case 'mcq': lines.push({ label, answer: it.options[it.answer]?.trim() ? `${optionLabel(it.answer)}) ${it.options[it.answer]}` : '—' }); break;
        case 'truefalse': lines.push({ label, answer: it.answer ? 'True' : `False${it.correction ? ` — ${it.correction}` : ''}` }); break;
        case 'blank': lines.push({ label, answer: it.answers.join(' / ') || '—' }); break;
        case 'match': {
          const ord = matchOrder(it, variant);
          lines.push({ label, answer: it.pairs.map((_, i) => `${i + 1}-${optionLabel(ord.indexOf(i))}`).join('  ') });
          break;
        }
        case 'order': lines.push({ label, answer: it.sentence }); break;
        case 'correct': case 'missing': lines.push({ label, answer: it.answer || '—' }); break;
        case 'short': case 'rewrite': case 'dialogue': case 'punctuate': lines.push({ label, answer: it.answer || '—' }); break;
        case 'writing': lines.push({ label, answer: '(إجابة حرة)' }); break;
      }
    }
    if (lines.length) out.push({ question: questionLabel(qi), part: partLabel(pi), lines });
  }));
  return out;
}

// ------------------------------------------------------------------ القوالب (الإنكليزي — المتوسط)
interface PartSpec { title: string; w: number; kinds: [ItemKind, number][]; box?: boolean; answerOnly?: number }
interface QSpec { parts: PartSpec[] }

const MONTHLY: QSpec[] = [
  { parts: [
    { title: 'Read the following passage carefully, then answer the questions below.', w: 10, kinds: [['passage', 1], ['short', 3]] },
    { title: 'Write True or False. Correct the false statements.', w: 5, kinds: [['truefalse', 3]] },
  ] },
  { parts: [
    { title: 'Fill in the blanks with words from the box.', w: 10, kinds: [['blank', 5]], box: true },
  ] },
  { parts: [
    { title: 'Choose the correct word.', w: 10, kinds: [['mcq', 5]] },
    { title: 'Correct the verbs between brackets.', w: 5, kinds: [['blank', 5]] },
  ] },
  { parts: [
    { title: 'Complete the following dialogue.', w: 5, kinds: [['dialogue', 1]] },
  ] },
  { parts: [
    { title: 'Write a paragraph of about 60 words about the following topic.', w: 10, kinds: [['writing', 1]] },
  ] },
];

const MIDYEAR: QSpec[] = [
  { parts: [
    { title: 'Read the following passage carefully, then answer the questions below.', w: 10, kinds: [['passage', 1], ['short', 4]] },
    { title: 'Choose the correct answer according to the passage.', w: 5, kinds: [['mcq', 3]] },
    { title: 'Find words in the passage which mean the following.', w: 5, kinds: [['short', 3]] },
  ] },
  { parts: [
    { title: 'Fill in the blanks with words from the box.', w: 10, kinds: [['blank', 5]], box: true },
    { title: 'Match the words in A with their meanings in B.', w: 5, kinds: [['match', 1]] },
  ] },
  { parts: [
    { title: 'Choose the correct word. (Choose five only)', w: 10, kinds: [['mcq', 6]], answerOnly: 5 },
    { title: 'Correct the verbs between brackets.', w: 10, kinds: [['blank', 5]] },
    { title: 'Do as required between brackets.', w: 10, kinds: [['rewrite', 4]] },
  ] },
  { parts: [
    { title: 'Complete the following dialogue.', w: 5, kinds: [['dialogue', 1]] },
    { title: 'Rewrite the following sentence using correct punctuation.', w: 5, kinds: [['punctuate', 1]] },
  ] },
  { parts: [
    { title: 'Write a composition of about 80 words on the following topic.', w: 15, kinds: [['writing', 1]] },
  ] },
];

const QUIZ: QSpec[] = [
  { parts: [
    { title: 'Choose the correct word.', w: 5, kinds: [['mcq', 5]] },
    { title: 'Fill in the blanks.', w: 5, kinds: [['blank', 5]] },
  ] },
];

export type ExamTemplate = 'monthly' | 'midyear' | 'quiz' | 'blank';
export const TEMPLATE_LABEL: Record<ExamTemplate, string> = { monthly: 'شهري', midyear: 'نصف السنة', quiz: 'اختبار قصير', blank: 'ورقة فارغة' };

export function buildExam(opts: { template: ExamTemplate; grade: ExamGrade; kind: ExamKind; total: number; subject?: string; section?: string }): ExamDoc {
  const spec = opts.template === 'monthly' ? MONTHLY : opts.template === 'midyear' ? MIDYEAR : opts.template === 'quiz' ? QUIZ : [];
  const questions: ExamQuestion[] = spec.map((q) => ({
    id: uuid(),
    parts: q.parts.map((p) => {
      const part = newPart(p.title, p.w, p.kinds.flatMap(([k, n]) => Array.from({ length: n }, () => newItem(k))));
      if (p.box) part.box = [];
      if (p.answerOnly) part.answerOnly = p.answerOnly;
      if (p.kinds.every(([k]) => k === 'mcq')) part.columns = 1;
      return part;
    }),
  }));
  const doc: ExamDoc = {
    v: 1,
    header: { subject: opts.subject || 'English', grade: opts.grade, section: opts.section, title: EXAM_KIND_LABEL[opts.kind], duration: opts.template === 'quiz' ? '' : opts.template === 'midyear' ? 'Three Hours' : 'One Hour', studentLine: true },
    instructions: opts.template === 'blank' ? '' : 'Note: Answer all questions.',
    total: opts.total,
    questions: questions.length ? questions : [newQuestion([newPart('', 0)])],
    footer: 'Good Luck',
  };
  return questions.length ? distributeMarks(doc, opts.total) : doc;
}

// ------------------------------------------------------------------ اللصق الذكي
/**
 * يحوّل نصاً ملصوقاً (من واتساب أو ملف) إلى عناصر:
 *  - «a) … b) … c) …» أو «a- … b- …» (في سطر أو أسطر) ← اختيار من متعدد
 *  - جملة فيها «___» أو «……» ← أكمل الفراغ
 *  - «(T/F)» أو «True or False» في الجملة ← صح/خطأ
 *  - جملة بعدها «(…)» أمر مثل (Passive) ← أعد الكتابة
 *  - غير ذلك ← سؤال قصير؛ فقرة طويلة (أكثر من ٢٥٠ حرفاً) ← قطعة
 */
export function parsePasted(raw: string): ExamItem[] {
  const text = raw.replace(/\r/g, '').trim();
  if (!text) return [];
  const blocks = splitNumbered(text);
  const out: ExamItem[] = [];
  for (const b of blocks) {
    const item = parseBlock(b);
    if (item) out.push(item);
  }
  return out;
}

function splitNumbered(text: string): string[] {
  const isNew = (l: string) => /^(\d{1,2}|[٠-٩]{1,2})\s*[-.)/]\s*\S/.test(l);
  const isOpt = (l: string) => /^[a-eA-E]\s*[).-]\s*\S/.test(l);
  const all = text.split('\n').map((l) => l.trim());
  const lines = all.filter(Boolean);
  // ١) أسطر مرقّمة: كل رقم يبدأ عنصراً (وما بعده من خيارات أو تتمة يتبعه)
  if (lines.some(isNew)) {
    const blocks: string[] = [];
    let cur: string[] = [];
    for (const l of lines) {
      if (isNew(l) && cur.length) { blocks.push(cur.join('\n')); cur = []; }
      cur.push(l);
    }
    if (cur.length) blocks.push(cur.join('\n'));
    return blocks;
  }
  // ٢) بلا ترقيم: الأسطر الفارغة تفصل العناصر
  if (all.some((l) => !l)) return text.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  // ٣) سطر لكل عنصر، والخيارات «a) …» تتبع السطر الذي قبلها
  const blocks: string[] = [];
  for (const l of lines) {
    if (isOpt(l) && blocks.length) blocks[blocks.length - 1] += `\n${l}`;
    else blocks.push(l);
  }
  return blocks;
}

function parseBlock(block: string): ExamItem | null {
  const body = block.replace(/^(\d{1,2}|[٠-٩]{1,2})\s*[-.)/]\s*/, '').trim();
  if (!body) return null;
  // اختيار من متعدد: الخيارات في أسطر أو في سطر واحد
  const optRe = /(?:^|\s|\n)([a-eA-E])\s*[).-]\s*/g;
  const marks = [...body.matchAll(optRe)];
  if (marks.length >= 2 && marks[0][1].toLowerCase() === 'a') {
    const first = marks[0].index ?? 0;
    const stem = body.slice(0, first).trim();
    const options: string[] = [];
    for (let i = 0; i < marks.length; i++) {
      const start = (marks[i].index ?? 0) + marks[i][0].length;
      const end = i + 1 < marks.length ? (marks[i + 1].index ?? body.length) : body.length;
      options.push(body.slice(start, end).trim().replace(/[,،]$/, ''));
    }
    const it = newItem('mcq') as McqItem;
    it.stem = stem.replace(/\s+/g, ' ');
    it.options = options;
    const starred = options.findIndex((o) => /\*\s*$|✓/.test(o));
    it.answer = starred >= 0 ? starred : 0;
    if (starred >= 0) it.options = options.map((o) => o.replace(/\s*(\*|✓)\s*$/, '').trim());
    return it;
  }
  const one = body.replace(/\s+/g, ' ');
  if (/\(\s*T\s*\/\s*F\s*\)|true or false|صح أم خطأ/i.test(one)) {
    const it = newItem('truefalse') as TrueFalseItem;
    it.text = one.replace(/\(\s*T\s*\/\s*F\s*\)|true or false|صح أم خطأ/ig, '').trim();
    return it;
  }
  if (/_{3,}|…{2,}|\.{4,}/.test(one)) {
    const it = newItem('blank') as BlankItem;
    it.text = one.replace(/…{2,}|\.{4,}/g, '_____').replace(/_{3,}/g, '_____');
    return it;
  }
  const dir = one.match(/^(.*\S)\s*\(([^()]{3,40})\)\s*$/);
  if (dir && /passive|active|reported|direct|question|negative|join|use|change|rewrite|begin|start/i.test(dir[2])) {
    const it = newItem('rewrite') as RewriteItem;
    it.text = dir[1];
    it.direction = dir[2];
    return it;
  }
  if (body.length > 250 || body.split('\n').length > 3) {
    const it = newItem('passage') as PassageItem;
    it.text = body;
    return it;
  }
  const it = newItem('short') as ShortItem;
  it.text = one;
  return it;
}

// ------------------------------------------------------------------ نص العنصر (للبحث والمعاينة المختصرة)
export function itemPreview(it: ExamItem): string {
  switch (it.kind) {
    case 'mcq': return `${it.stem} (${it.options.filter(Boolean).join(' / ')})`;
    case 'match': return it.pairs.map((p) => `${p.a} ↔ ${p.b}`).join('، ');
    case 'order': return it.sentence;
    default: return 'text' in it ? it.text : '';
  }
}

/** عنصر لم يُكتب فيه شيء بعد (من القالب) */
export const isEmptyItem = (it: ExamItem) => !itemPreview(it).replace(/[\s↔،/()]/g, '');

/** نسخة الطباعة: تُسقط العناصر الفارغة كي لا تُطبع أرقام بلا أسئلة */
export function stripEmpty(doc: ExamDoc): ExamDoc {
  return { ...doc, questions: doc.questions.map((q) => ({ ...q, parts: q.parts.map((p) => ({ ...p, items: p.items.filter((i) => !isEmptyItem(i)) })) })) };
}

/** عدد الأسطر/الكلمات في الورقة (لتقدير الحجم) */
export function examStats(doc: ExamDoc) {
  const items = doc.questions.flatMap((q) => q.parts.flatMap((p) => p.items));
  return { questions: doc.questions.length, parts: doc.questions.reduce((s, q) => s + q.parts.length, 0), items: items.length };
}

// ------------------------------------------------------------------ مخرجات المساعد الذكي
/** شكل العنصر كما يُعيده النموذج (حقول مسطّحة اختيارية) */
export interface AiRawItem {
  kind?: string; stem?: string; text?: string; options?: string[]; answer?: string | number | boolean;
  answers?: string[]; pairs?: { a?: string; b?: string }[]; direction?: string; sentence?: string;
  correction?: string; guide?: string; words?: number; lines?: number; title?: string;
}

const s = (x: unknown) => (typeof x === 'string' ? x.replace(/\s+\n/g, '\n').trim() : x == null ? '' : String(x).trim());

/** يحوّل ما أعاده النموذج إلى عناصر صحيحة، ويُسقط الناقص أو المعطوب (لا نثق بالمخرجات) */
export function normalizeAiItems(raw: unknown): ExamItem[] {
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as { items?: unknown })?.items) ? (raw as { items: unknown[] }).items : [];
  const out: ExamItem[] = [];
  for (const r of list.slice(0, 40) as AiRawItem[]) {
    if (!r || typeof r !== 'object') continue;
    const kind = s(r.kind).toLowerCase() as ItemKind;
    const it = newItem(kind);
    switch (it.kind) {
      case 'mcq': {
        const options = (Array.isArray(r.options) ? r.options : []).map(s).filter(Boolean).slice(0, 5);
        const stem = s(r.stem || r.text);
        if (!stem || options.length < 2) continue;
        let answer = typeof r.answer === 'number' ? r.answer : -1;
        if (typeof r.answer === 'string') {
          const a = s(r.answer);
          const byLetter = /^[a-e]$/i.test(a) ? a.toLowerCase().charCodeAt(0) - 97 : -1;
          const byText = options.findIndex((o) => o.toLowerCase() === a.toLowerCase());
          answer = byText >= 0 ? byText : byLetter;
        }
        if (answer < 0 || answer >= options.length) continue;
        out.push({ ...it, stem, options, answer });
        break;
      }
      case 'truefalse': {
        const text = s(r.text || r.stem);
        if (!text) continue;
        const a = typeof r.answer === 'boolean' ? r.answer : /^(t|true|صح)/i.test(s(r.answer));
        out.push({ ...it, text, answer: a, ...(a || !s(r.correction) ? {} : { correction: s(r.correction) }) });
        break;
      }
      case 'blank': {
        let text = s(r.text || r.stem).replace(/_{2,}|…+|\.{4,}/g, '___');
        if (!text) continue;
        if (!text.includes('___')) text = `${text} ___`;
        const answers = (Array.isArray(r.answers) ? r.answers : r.answer != null ? [r.answer] : []).map(s).filter(Boolean);
        out.push({ ...it, text, answers });
        break;
      }
      case 'match': {
        const pairs = (Array.isArray(r.pairs) ? r.pairs : []).map((p) => ({ a: s(p?.a), b: s(p?.b) })).filter((p) => p.a && p.b).slice(0, 10);
        if (pairs.length < 2) continue;
        out.push({ ...it, pairs });
        break;
      }
      case 'short': {
        const text = s(r.text || r.stem);
        if (!text) continue;
        out.push({ ...it, text, lines: Math.max(1, Math.min(6, Number(r.lines) || 1)), ...(s(r.answer) ? { answer: s(r.answer) } : {}) });
        break;
      }
      case 'rewrite': {
        const text = s(r.text || r.stem);
        if (!text) continue;
        out.push({ ...it, text, direction: s(r.direction), ...(s(r.answer) ? { answer: s(r.answer) } : {}) });
        break;
      }
      case 'order': {
        const sentence = s(r.sentence || r.answer || r.text);
        if (sentence.split(/\s+/).length < 3) continue;
        out.push({ ...it, sentence });
        break;
      }
      case 'correct':
      case 'missing': {
        const text = s(r.text || r.stem);
        const answer = s(r.answer);
        if (!text || !answer) continue;
        out.push({ ...it, text, answer } as ExamItem);
        break;
      }
      case 'dialogue':
      case 'punctuate': {
        const text = s(r.text);
        if (!text) continue;
        out.push({ ...it, text, ...(s(r.answer) ? { answer: s(r.answer) } : {}) } as ExamItem);
        break;
      }
      case 'writing': {
        const text = s(r.text || r.stem);
        if (!text) continue;
        const words = Number(r.words) || undefined;
        out.push({ ...it, text, lines: Math.max(4, Math.min(20, Number(r.lines) || 8)), ...(s(r.guide) ? { guide: s(r.guide) } : {}), ...(words ? { words } : {}) });
        break;
      }
      case 'passage': {
        const text = s(r.text);
        if (text.length < 40) continue;
        out.push({ ...it, text, ...(s(r.title) ? { title: s(r.title) } : {}) });
        break;
      }
      default: {
        const text = s(r.text);
        if (text) out.push({ id: it.id, kind: 'free', text });
      }
    }
  }
  return out;
}
