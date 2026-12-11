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
/** answer = null: لم يحدّد المدرس الإجابة بعد (مثل الاختيار -1) */
export interface TrueFalseItem extends ItemBase { kind: 'truefalse'; text: string; answer: boolean | null; correction?: string }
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
    case 'mcq': return { id, kind, stem: '', options: ['', '', ''], answer: -1 };
    case 'truefalse': return { id, kind, text: '', answer: null };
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
  if (!parts.length || !(total > 0)) return doc;
  const m = parts.map((p) => Math.max(0, Number(p.marks) || 0));
  const cur = m.reduce((a, b) => a + b, 0);
  const weights = m.map((x) => (cur > 0 ? x / cur : 1 / parts.length));
  // درجات «مرتبة» إن أمكن: مضاعفات ٥ ثم ٢ ثم ١ (ثم ٠٫٥ للمجموع الكسري) دون أن يصير فرع له وزن صفراً
  const steps = [5, 2, 1, 0.5].filter((st) => Math.abs(total / st - Math.round(total / st)) < 1e-9);
  let fl: number[] = [];
  for (const st of steps.length ? steps : [total / 100]) {
    const units = Math.round(total / st);
    const raw = weights.map((w) => w * units);
    const base = raw.map((x) => Math.floor(x));
    let rest = units - base.reduce((a, b) => a + b, 0);
    const order = raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
    for (const [, i] of order) { if (rest <= 0) break; base[i]++; rest--; }
    fl = base.map((u) => +(u * st).toFixed(2));
    if (fl.every((x, i) => x > 0 || weights[i] === 0)) break;
  }
  const map = new Map(parts.map((p, i) => [p.id, fl[i]]));
  return { ...doc, total, questions: doc.questions.map((q) => ({ ...q, parts: q.parts.map((p) => (map.has(p.id) ? { ...p, marks: map.get(p.id)! } : p)) })) };
}

// ------------------------------------------------------------------ التحقق قبل الطباعة
/** موضع في الورقة: السؤال والفرع (والعنصر إن وُجد) — للانتقال إليه من قائمة الملاحظات */
export interface ExamLoc { q: number; p: number; i?: number }
export interface ExamIssue { level: 'error' | 'warn'; text: string; where?: string; loc?: ExamLoc; itemId?: string }

export const gapCount = (s: string) => (s.match(/_{3,}|…{2,}|\.{4,}/g) ?? []).length;
const gaps = gapCount;

/** رقم العنصر كما يظهر للطالب (القطعة والنص الحر بلا رقم) */
export function itemNumbers(p: ExamPart): (number | null)[] {
  let n = 0;
  return p.items.map((it) => (it.kind === 'passage' || it.kind === 'free' ? null : ++n));
}

export function validateExam(doc: ExamDoc): ExamIssue[] {
  const out: ExamIssue[] = [];
  const sum = examMarks(doc);
  let empty = 0;
  if (Math.abs(sum - doc.total) > 0.001) out.push({ level: 'error', text: `مجموع الدرجات ${sum} لا يساوي الدرجة الكلية ${doc.total}` });
  if (!doc.questions.length) out.push({ level: 'error', text: 'لا أسئلة في الورقة' });
  doc.questions.forEach((q, qi) => {
    const qn = `Q${qi + 1}`;
    if (!q.parts.length) out.push({ level: 'warn', text: 'سؤال بلا فروع', where: qn, loc: { q: qi, p: 0 } });
    q.parts.forEach((p, pi) => {
      const where = `${qn} ${partLabel(pi)})`;
      const ploc = { q: qi, p: pi };
      if (!p.items.length) out.push({ level: 'warn', text: 'فرع بلا عناصر', where, loc: ploc });
      if (!(Number(p.marks) > 0)) out.push({ level: 'warn', text: 'فرع بلا درجة', where, loc: ploc });
      if (!p.title.trim() && p.items.length) out.push({ level: 'warn', text: 'فرع بلا تعليمة', where, loc: ploc });
      if (p.answerOnly && p.answerOnly > countAnswerable(p)) out.push({ level: 'error', text: `«أجب عن ${p.answerOnly}» أكثر من عدد العناصر`, where, loc: ploc });
      const boxNeed = p.items.reduce((s, it) => s + (it.kind === 'blank' ? Math.max(1, gaps(it.text)) : 0), 0);
      if (p.box?.length && boxNeed > p.box.length) out.push({ level: 'warn', text: 'كلمات الصندوق أقل من عدد الفراغات', where, loc: ploc });
      const nums = itemNumbers(p);
      p.items.forEach((it, ii) => {
        const w = `${where} ${nums[ii] ? nums[ii] : ITEM_LABEL[it.kind]}`;
        const push = (level: ExamIssue['level'], text: string) => out.push({ level, text, where: w, loc: { q: qi, p: pi, i: ii }, itemId: it.id });
        if (isEmptyItem(it)) { empty++; return; }
        if (it.kind === 'mcq') {
          const opts = it.options.filter((o) => o.trim());
          if (!it.stem.trim()) push('error', 'سؤال اختيار بلا نص');
          else if (opts.length < 2) push('error', 'الاختيار يحتاج خيارين على الأقل');
          else if (!(it.answer >= 0 && it.answer < it.options.length && it.options[it.answer]?.trim())) push('error', 'لم تُحدَّد الإجابة الصحيحة');
          if (new Set(opts.map((o) => o.trim().toLowerCase())).size !== opts.length) push('warn', 'خيارات مكررة');
        } else if (it.kind === 'truefalse') {
          if (!it.text.trim()) push('error', 'صح أم خطأ بلا جملة');
          else if (it.answer == null) push('error', 'لم تُحدَّد الإجابة (صح أم خطأ)');
        } else if (it.kind === 'match') {
          if (it.pairs.filter((x) => x.a.trim() && x.b.trim()).length < 2) push('error', 'التوصيل يحتاج زوجين على الأقل');
        } else if (it.kind === 'blank') {
          const g = gaps(it.text);
          if (!it.text.trim()) push('error', 'أكمل الفراغ بلا جملة');
          else if (!g) push('warn', 'لا فراغ «___» في الجملة');
          else if (!it.answers.length) push('warn', 'لا إجابة للفراغ في المفتاح');
        } else if (it.kind === 'order') {
          if (it.sentence.trim().split(/\s+/).length < 3) push('warn', 'جملة الترتيب قصيرة جداً');
        } else if ((it.kind === 'correct' || it.kind === 'missing') && !it.answer.trim()) {
          if (!it.text.trim()) push('error', `${ITEM_LABEL[it.kind]} فارغ`);
          else push('warn', 'لا إجابة في المفتاح');
        } else if ('text' in it && it.kind !== 'writing' && !String(it.text ?? '').trim()) {
          push('error', `${ITEM_LABEL[it.kind]} فارغ`);
        }
      });
    });
  });
  if (empty) out.push({ level: 'warn', text: `${empty} عنصر فارغ من القالب — لن يُطبع؛ املأه أو احذفه` });
  return out;
}

// ------------------------------------------------------------------ عمليات على شجرة الورقة (نقية، تعيد ورقة جديدة)
/** نسخة تمسّ المسار المعدّل فقط (لا نسخ عميق للورقة كلها مع كل حرف) */
export function updatePart(doc: ExamDoc, qi: number, pi: number, fn: (p: ExamPart) => ExamPart): ExamDoc {
  const q = doc.questions[qi];
  const p = q?.parts[pi];
  if (!p) return doc;
  const parts = [...q.parts];
  parts[pi] = fn(p);
  const questions = [...doc.questions];
  questions[qi] = { ...q, parts };
  return { ...doc, questions };
}
export function updateQuestion(doc: ExamDoc, qi: number, fn: (q: ExamQuestion) => ExamQuestion): ExamDoc {
  const q = doc.questions[qi];
  if (!q) return doc;
  const questions = [...doc.questions];
  questions[qi] = fn(q);
  return { ...doc, questions };
}
export function updateItem(doc: ExamDoc, loc: Required<ExamLoc>, item: ExamItem): ExamDoc {
  return updatePart(doc, loc.q, loc.p, (p) => { const items = [...p.items]; items[loc.i] = item; return { ...p, items }; });
}
/** ينقل عنصراً إلى فرع آخر (في آخره، أو في موضع محدد) */
export function moveItem(doc: ExamDoc, from: Required<ExamLoc>, to: ExamLoc): ExamDoc {
  const it = doc.questions[from.q]?.parts[from.p]?.items[from.i];
  if (!it || !doc.questions[to.q]?.parts[to.p]) return doc;
  let d = updatePart(doc, from.q, from.p, (p) => ({ ...p, items: p.items.filter((_, k) => k !== from.i) }));
  d = updatePart(d, to.q, to.p, (p) => {
    const items = [...p.items];
    const at = to.i == null ? items.length : Math.max(0, Math.min(items.length, to.i));
    items.splice(at, 0, it);
    return { ...p, items };
  });
  return d;
}
/** ينقل فرعاً إلى سؤال آخر */
export function movePart(doc: ExamDoc, from: { q: number; p: number }, toQ: number): ExamDoc {
  const part = doc.questions[from.q]?.parts[from.p];
  if (!part || !doc.questions[toQ] || toQ === from.q) return doc;
  let d = updateQuestion(doc, from.q, (q) => ({ ...q, parts: q.parts.filter((_, k) => k !== from.p) }));
  d = updateQuestion(d, toQ, (q) => ({ ...q, parts: [...q.parts, part] }));
  return d;
}
/** تبديل موضعين في مصفوفة (للتحريك للأعلى/الأسفل) */
export function swapAt<T>(arr: T[], i: number, j: number): T[] {
  if (i < 0 || j < 0 || i >= arr.length || j >= arr.length) return arr;
  const a = [...arr];
  [a[i], a[j]] = [a[j], a[i]];
  return a;
}

/** ملخص الدرجات: لكل سؤال درجته ونسبته وعدد عناصره */
export function examSummary(doc: ExamDoc) {
  const sum = examMarks(doc);
  return {
    sum,
    total: doc.total,
    diff: round2(doc.total - sum),
    questions: doc.questions.map((q, qi) => {
      const marks = questionMarks(q);
      return {
        label: questionLabel(qi), marks, optional: !!q.optional,
        share: doc.total > 0 ? marks / doc.total : 0,
        items: q.parts.reduce((s, p) => s + countAnswerable(p), 0),
        parts: q.parts.map((p, pi) => ({ label: partLabel(pi), marks: Number(p.marks) || 0, items: countAnswerable(p), title: p.title })),
      };
    }),
  };
}

/** درجة مكتوبة بأي شكل: «١٫٥»، «1,5»، «2.5» ← رقم (أو null) */
export function parseMarks(raw: string): number | null {
  const t = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[٫,،]/g, '.')
    .replace(/[^0-9.]/g, '');
  if (!t || t === '.') return null;
  const n = Number(t.replace(/\.(?=.*\.)/g, ''));
  return Number.isFinite(n) ? n : null;
}

// ------------------------------------------------------------------ فروع جاهزة (تعليمة + نوع + عدد + درجة)
export interface PartPreset { key: string; label: string; title: string; kind: ItemKind; count: number; marks: number; box?: boolean; extra?: ItemKind }
export const PART_PRESETS: PartPreset[] = [
  { key: 'mcq', label: 'اختر الصحيح', title: 'Choose the correct word.', kind: 'mcq', count: 5, marks: 10 },
  { key: 'box', label: 'املأ الفراغ من الصندوق', title: 'Fill in the blanks with words from the box.', kind: 'blank', count: 5, marks: 10, box: true },
  { key: 'verbs', label: 'صحّح الأفعال', title: 'Correct the verbs between brackets.', kind: 'blank', count: 5, marks: 10 },
  { key: 'tf', label: 'صح أم خطأ', title: 'Write True or False. Correct the false statements.', kind: 'truefalse', count: 5, marks: 10 },
  { key: 'reading', label: 'قطعة + أسئلة', title: 'Read the following passage carefully, then answer the questions below.', kind: 'short', count: 4, marks: 10, extra: 'passage' },
  { key: 'rewrite', label: 'افعل كما مطلوب', title: 'Do as required between brackets.', kind: 'rewrite', count: 4, marks: 10 },
  { key: 'match', label: 'التوصيل', title: 'Match the words in A with their meanings in B.', kind: 'match', count: 1, marks: 5 },
  { key: 'order', label: 'رتّب الكلمات', title: 'Rearrange the following words to make meaningful sentences.', kind: 'order', count: 4, marks: 8 },
  { key: 'correct', label: 'صحّح الأخطاء', title: 'Correct the mistakes in the following sentences.', kind: 'correct', count: 4, marks: 8 },
  { key: 'dialogue', label: 'أكمل الحوار', title: 'Complete the following dialogue.', kind: 'dialogue', count: 1, marks: 5 },
  { key: 'punct', label: 'الترقيم', title: 'Rewrite the following sentence using correct punctuation.', kind: 'punctuate', count: 1, marks: 5 },
  { key: 'missing', label: 'الحروف الناقصة', title: 'Fill in the missing letters.', kind: 'missing', count: 5, marks: 5 },
  { key: 'writing', label: 'إنشاء', title: 'Write a paragraph of about 60 words about the following topic.', kind: 'writing', count: 1, marks: 10 },
];
export function partFromPreset(ps: PartPreset): ExamPart {
  const items = [...(ps.extra ? [newItem(ps.extra)] : []), ...Array.from({ length: ps.count }, () => newItem(ps.kind))];
  const part = newPart(ps.title, ps.marks, items);
  if (ps.box) part.box = [];
  return part;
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
/** خيارات تعتمد على ترتيبها فلا تُخلط («All of the above»، «a and b»…) */
const FIXED_OPTION = /\b(all|none|both|neither) of (the )?(above|these|them)\b|^(both|neither|all|none)$|^[a-e]\s*(and|&|or)\s*[a-e]$/i;

export function examVariant(doc: ExamDoc, n: number, seedBase = 'nahj'): ExamDoc {
  if (n <= 0) return doc;
  return {
    ...doc,
    questions: doc.questions.map((q) => ({
      ...q,
      parts: q.parts.map((p) => {
        const rnd = seeded(hashStr(`${seedBase}|${p.id}|${n}`));
        const items = p.items.map((it) => {
          if (it.kind !== 'mcq' || it.options.some((o) => FIXED_OPTION.test(o.trim()))) return it;
          const idx = shuffle(it.options.map((_, i) => i), rnd);
          if (idx.length > 1 && idx.every((v, i) => v === i)) idx.push(idx.shift()!); // النموذج لا يطابق الأصل
          return { ...it, options: idx.map((i) => it.options[i]), answer: idx.indexOf(it.answer) };
        });
        const fixed = items.map((it) => !SHUFFLABLE.has(it.kind));
        const movable = items.filter((_, i) => !fixed[i]);
        let mixed = movable.length > 1 ? shuffle(movable, rnd) : movable;
        if (mixed.length > 1 && mixed.every((it, i) => it === movable[i])) mixed = [...mixed.slice(1), mixed[0]];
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
        case 'mcq': lines.push({ label, answer: it.answer >= 0 && it.options[it.answer]?.trim() ? `${optionLabel(it.answer)}) ${it.options[it.answer]}` : '—' }); break;
        case 'truefalse': lines.push({ label, answer: it.answer == null ? '—' : it.answer ? 'True' : `False${it.correction ? ` — ${it.correction}` : ''}` }); break;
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
    { title: 'Choose the correct word.', w: 10, kinds: [['mcq', 6]], answerOnly: 5 },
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
    questions: questions.length ? questions : [newQuestion([newPart('', opts.total)])],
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
const AR_OPT: Record<string, string> = { 'أ': 'a', 'ا': 'a', 'ب': 'b', 'ج': 'c', 'د': 'd', 'ه': 'e', 'هـ': 'e' };
const SPEAKER = /^[A-Z][A-Za-z.' ]{0,20}:\s*\S/;

/** تنظيف اللصق: علامات الاتجاه، بادئات واتساب، الأرقام العربية/الفارسية، صيغ الخيارات */
function cleanPaste(raw: string): string {
  return raw
    .replace(/\r/g, '')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .split('\n')
    .map((l) => l
      .replace(/^\s*\[[^\]]{3,40}\]\s*[^:\n]{1,30}:\s*/, '') // [10:32, 1/12/2026] أحمد:
      .replace(/^\s*\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}(?:\s*[APap][Mm])?\s+-\s+[^:\n]{1,30}:\s*/, '') // 1/12/26, 10:32 - أحمد:
      .replace(/^\s*(?:Q|Question)\s*(\d{1,2})\s*[).:/-]?\s*/i, '$1- ')
      .replace(/(^|\s)\(([a-eA-E])\)\s*/g, '$1$2) ')
      .replace(/(^|\s)(هـ|[أابجده])\s*[)\-]\s*/g, (_, sp: string, l: string) => `${sp}${AR_OPT[l]}) `))
    .join('\n')
    .trim();
}

/** «Answer: b» / «Ans: goes» / «الجواب: b» في آخر الكتلة */
function takeAnswer(body: string): { body: string; answer?: string } {
  const m = body.match(/(?:^|\n|\s)(?:answer|ans|key|الجواب|الإجابة)\s*[:：-]\s*(.+?)\s*$/i);
  if (!m) return { body };
  return { body: body.slice(0, m.index).trim(), answer: m[1].trim() };
}

export function parsePasted(raw: string): ExamItem[] {
  const text = cleanPaste(raw);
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
  // حوار بلا ترقيم: كل الأسطر «Name: …»
  if (lines.length >= 2 && lines.every((l) => SPEAKER.test(l) || /^_{3,}$/.test(l))) return [lines.join('\n')];
  // ٣) سطر لكل عنصر، والخيارات «a) …» و«Answer: …» تتبع السطر الذي قبلها
  const blocks: string[] = [];
  for (const l of lines) {
    if ((isOpt(l) || /^(answer|ans|key|الجواب|الإجابة)\s*[:：-]/i.test(l)) && blocks.length) blocks[blocks.length - 1] += `\n${l}`;
    else blocks.push(l);
  }
  return blocks;
}

function parseBlock(block: string): ExamItem | null {
  const taken = takeAnswer(block.replace(/^(\d{1,2}|[٠-٩]{1,2})\s*[-.)/]\s*/, '').trim());
  const body = taken.body;
  const ans = taken.answer;
  if (!body) return null;
  const blines = body.split('\n');
  if (blines.length >= 2 && blines.every((l) => SPEAKER.test(l.trim()) || /^_{3,}$/.test(l.trim()))) {
    const it = newItem('dialogue') as DialogueItem;
    it.text = body.replace(/…{2,}|\.{4,}/g, '_____');
    if (ans) it.answer = ans;
    return it;
  }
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
    const starred = options.findIndex((o) => /\*\s*$|✓|✔/.test(o));
    if (starred >= 0) it.options = options.map((o) => o.replace(/\s*(\*|✓|✔)\s*$/, '').trim());
    let answer = starred;
    if (answer < 0 && ans) {
      const a = ans.replace(/[)\].]/g, '').trim().toLowerCase();
      answer = /^[a-e]$/.test(a) ? a.charCodeAt(0) - 97 : it.options.findIndex((o) => o.toLowerCase() === a);
    }
    it.answer = answer >= 0 && answer < it.options.length ? answer : -1; // بلا علامة: يُطلب تحديدها (لا نفترض a)
    return it;
  }
  const one = body.replace(/\s+/g, ' ').replace(/(^|\s)(…|\.{3})(?=\s|$)(?!$)/g, '$1_____');
  const tfMark = one.match(/\(\s*(T|F|True|False)\s*\)\s*$/i);
  if (/\(\s*T\s*\/\s*F\s*\)|true or false|صح أم خطأ/i.test(one) || tfMark) {
    const it = newItem('truefalse') as TrueFalseItem;
    it.text = one.replace(/\(\s*T\s*\/\s*F\s*\)|true or false|صح أم خطأ/ig, '').replace(/\(\s*(T|F|True|False)\s*\)\s*$/i, '').trim();
    const a = (tfMark?.[1] ?? ans ?? '').trim();
    if (a) it.answer = /^t/i.test(a) || /صح/.test(a);
    return it;
  }
  if (/_{3,}|…{2,}|\.{4,}/.test(one)) {
    const it = newItem('blank') as BlankItem;
    it.text = one.replace(/…{2,}|\.{4,}/g, '_____').replace(/_{3,}/g, '_____');
    if (ans) it.answers = ans.split(/\s*[,/،]\s*/).filter(Boolean);
    return it;
  }
  const dir = one.match(/^(.*\S)\s*\(([^()]{3,40})\)\s*$/);
  if (dir && /passive|active|reported|direct|question|negative|join|use|change|rewrite|begin|start/i.test(dir[2])) {
    const it = newItem('rewrite') as RewriteItem;
    it.text = dir[1];
    it.direction = dir[2];
    if (ans) it.answer = ans;
    return it;
  }
  if (body.length > 250 || body.split('\n').length > 3) {
    const it = newItem('passage') as PassageItem;
    it.text = body;
    return it;
  }
  const it = newItem('short') as ShortItem;
  it.text = one;
  if (ans) it.answer = ans;
  return it;
}

// ------------------------------------------------------------------ لصق ورقة كاملة (Q1/ … A) … (10 Marks))
const Q_HEAD = /^\s*(?:Q|Question|س)\s*\.?\s*(\d{1,2})\s*[/).:\-]?\s*(.*)$/i;
const P_HEAD = /^\s*([A-F])\s*[).\-]\s*(.{6,})$/;
const MARKS_RE = /\(?\s*(\d{1,3}(?:[.,]\d)?)\s*(?:marks?|degrees?|m\b|pts?|points?|درجات|درجة)\s*\)?/i;
const INSTR = /^(read|choose|fill|complete|write|match|correct|answer|rewrite|rearrange|put|do|give|find|use|join|change|underline|circle|punctuate|translate|describe|make|tick|order|say|ask|look|listen|compose)\b/i;

function stripMarks(t: string): { title: string; marks?: number } {
  const m = t.match(MARKS_RE);
  if (!m) return { title: t.trim() };
  return { title: t.replace(m[0], '').replace(/[\s:\-]+$/, '').trim(), marks: Number(m[1].replace(',', '.')) };
}

/**
 * يقرأ ورقة كاملة ملصوقة: «Q1/» يبدأ سؤالاً، و«A) Read …» (حرف كبير بعده تعليمة) يبدأ فرعاً،
 * و«(10 Marks)» درجته؛ وما بين ذلك يُقرأ عناصرَ باللصق الذكي. يعيد null إن لم يجد بنية أسئلة.
 */
export function parsePastedPaper(raw: string): ExamQuestion[] | null {
  const lines = raw.replace(/\r/g, '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).split('\n');
  if (!lines.some((l) => Q_HEAD.test(l) && !/^\s*\d/.test(l))) return null;
  const qs: { title: string; parts: { title: string; marks?: number; body: string[] }[] }[] = [];
  type P = { title: string; marks?: number; body: string[] };
  let q: { title: string; parts: P[] } | null = null;
  let part: P | null = null;
  for (const line of lines) {
    const qm = line.match(Q_HEAD);
    if (qm && !/^\s*\d/.test(line)) {
      const { title: text, marks } = stripMarks(qm[2] ?? '');
      const nq: (typeof qs)[number] = { title: '', parts: [] };
      q = nq;
      qs.push(nq);
      part = null;
      // «Q1/ A) Read…» أو «Q1/ Choose… (10 M)» في السطر نفسه
      const inner = text.match(P_HEAD);
      if (inner) { part = { title: inner[2].trim(), marks, body: [] }; nq.parts.push(part); }
      else if (text && (INSTR.test(text) || marks != null)) { part = { title: text, marks, body: [] }; nq.parts.push(part); }
      else if (text) nq.title = text;
      continue;
    }
    if (!q) continue;
    const pm = line.match(P_HEAD);
    if (pm && INSTR.test(pm[2].trim())) {
      const np: P = { ...stripMarks(pm[2]), body: [] };
      part = np;
      q.parts.push(np);
      continue;
    }
    let cur: P | null = part;
    if (!cur) {
      const t = line.trim();
      if (t && INSTR.test(t)) { const np: P = { ...stripMarks(t), body: [] }; part = np; q.parts.push(np); continue; }
      cur = { title: '', body: [] };
      part = cur;
      q.parts.push(cur);
    }
    cur.body.push(line);
  }
  if (!qs.length) return null;
  return qs.map((x) => ({
    id: uuid(),
    ...(x.title ? { title: x.title } : {}),
    parts: (x.parts.length ? x.parts : [{ title: '', body: [] }]).map((p) => {
      const body = p.body.join('\n').trim();
      const items = body ? parsePasted(body) : [];
      const part = newPart(p.title, p.marks ?? 0, items);
      if (/box/i.test(p.title)) part.box = [];
      return part;
    }),
  }));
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
  return { ...doc, questions: doc.questions.map((q) => ({ ...q, parts: q.parts.map((p) => ({ ...p, items: p.items.filter((i) => !isEmptyItem(i)).map(compactItem) })) })) };
}

/** يُسقط الخيارات/الأزواج الفارغة ويعيد ترقيم الإجابة (ما يُطبع = ما في المفتاح) */
function compactItem(it: ExamItem): ExamItem {
  if (it.kind === 'mcq') {
    const keep = it.options.map((o, i) => (o.trim() ? i : -1)).filter((i) => i >= 0);
    if (keep.length === it.options.length) return it;
    return { ...it, options: keep.map((i) => it.options[i]), answer: keep.indexOf(it.answer) };
  }
  if (it.kind === 'match') {
    const pairs = it.pairs.filter((p) => p.a.trim() || p.b.trim());
    return pairs.length === it.pairs.length ? it : { ...it, pairs };
  }
  return it;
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
        if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) continue;
        out.push({ ...it, stem, options, answer });
        break;
      }
      case 'truefalse': {
        const text = s(r.text || r.stem);
        if (!text) continue;
        if (r.answer == null || s(r.answer) === '') continue; // بلا إجابة: لا نخمّن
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
