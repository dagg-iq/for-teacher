import { describe, expect, it } from 'vitest';
import {
  normalizeAiItems, stripEmpty, isEmptyItem,
  answerKey, buildExam, distributeMarks, examMarks, examVariant, matchOrder, newItem, orderWords, parsePasted, validateExam,
  type BlankItem, type ExamDoc, type ExamItem, type McqItem, type MatchItem, type OrderItem,
} from './exam';

const filled = (total = 60): ExamDoc => {
  const d = buildExam({ template: 'monthly', grade: 'int3', kind: 'monthly1', total });
  for (const q of d.questions) for (const p of q.parts) for (const it of p.items) {
    if (it.kind === 'mcq') { it.stem = 'He ___ a doctor.'; it.options = ['is', 'are', 'am']; it.answer = 0; }
    else if (it.kind === 'blank') { it.text = 'She ___ (go) to school.'; it.answers = ['goes']; }
    else if ('text' in it) (it as { text: string }).text = 'Something';
  }
  for (const q of d.questions) for (const p of q.parts) if (p.box) p.box = ['a', 'b', 'c', 'd', 'e'];
  return d;
};

describe('exam marks', () => {
  for (const total of [100, 60, 50, 40, 20]) {
    it(`template marks add up to ${total}`, () => {
      expect(examMarks(buildExam({ template: 'monthly', grade: 'int1', kind: 'monthly1', total }))).toBe(total);
      expect(examMarks(buildExam({ template: 'midyear', grade: 'int2', kind: 'midyear', total }))).toBe(total);
      expect(examMarks(buildExam({ template: 'quiz', grade: 'int3', kind: 'quiz', total }))).toBe(total);
    });
  }
  it('distributeMarks keeps integer marks and exact total', () => {
    const d = distributeMarks(filled(60), 37);
    expect(examMarks(d)).toBe(37);
    for (const q of d.questions) for (const p of q.parts) expect(Number.isInteger(p.marks)).toBe(true);
  });
});

describe('validation', () => {
  it('a complete exam has no errors', () => {
    expect(validateExam(filled()).filter((x) => x.level === 'error')).toEqual([]);
  });
  it('flags wrong total and missing answer', () => {
    const d = filled();
    d.questions[0].parts[0].marks += 3;
    const mcqPart = d.questions[2].parts[0];
    (mcqPart.items[0] as McqItem).options = ['', '', ''];
    const errs = validateExam(d).filter((x) => x.level === 'error').map((x) => x.text).join(' | ');
    expect(errs).toMatch(/لا يساوي الدرجة الكلية/);
    expect(errs).toMatch(/خيارين/);
  });
});

describe('variants', () => {
  it('variant B keeps every MCQ answer correct and is deterministic', () => {
    const d = filled();
    for (const q of d.questions) for (const p of q.parts) p.items.forEach((it, i) => {
      if (it.kind === 'mcq') { it.options = [`right${i}`, `w1${i}`, `w2${i}`, `w3${i}`]; it.answer = 0; }
    });
    const b1 = examVariant(d, 1); const b2 = examVariant(d, 1);
    expect(JSON.stringify(b1)).toBe(JSON.stringify(b2));
    for (const q of b1.questions) for (const p of q.parts) for (const it of p.items) {
      if (it.kind === 'mcq') expect(it.options[it.answer]).toMatch(/^right/);
    }
    expect(JSON.stringify(examVariant(d, 0))).toBe(JSON.stringify(d));
  });
  it('variant keeps the passage first and the same items', () => {
    const d = filled();
    const b = examVariant(d, 2);
    expect(b.questions[0].parts[0].items[0].kind).toBe('passage');
    const ids = (x: ExamDoc) => x.questions.flatMap((q) => q.parts.flatMap((p) => p.items.map((i) => i.id))).sort();
    expect(ids(b)).toEqual(ids(d));
  });
  it('match order is a real shuffle and the key maps back', () => {
    const m = newItem('match') as MatchItem;
    m.pairs = [{ a: 'big', b: 'large' }, { a: 'fast', b: 'quick' }, { a: 'happy', b: 'glad' }, { a: 'begin', b: 'start' }];
    const ord = matchOrder(m, 0);
    expect([...ord].sort()).toEqual([0, 1, 2, 3]);
    expect(ord).not.toEqual([0, 1, 2, 3]);
    const d: ExamDoc = { ...filled(), questions: [{ id: 'q', parts: [{ id: 'p', title: 'Match', marks: 4, items: [m] }] }], total: 4 };
    const key = answerKey(d)[0].lines[0].answer;
    // البند ١ (big) يقابل large، الموجودة في الموضع ord.indexOf(0)
    expect(key.startsWith(`1-${String.fromCharCode(97 + ord.indexOf(0))}`)).toBe(true);
  });
  it('order words are shuffled but contain the same words', () => {
    const o = newItem('order') as OrderItem;
    o.sentence = 'My brother plays football every Friday.';
    const w = orderWords(o);
    expect(w.join(' ')).not.toBe('My brother plays football every Friday');
    expect([...w].sort()).toEqual(['My', 'brother', 'plays', 'football', 'every', 'Friday'].sort());
  });
});

describe('answer key', () => {
  it('lists mcq letters and blank answers', () => {
    const k = answerKey(filled());
    const grammar = k.find((x) => x.question === 'Q3' && x.part === 'A')!;
    expect(grammar.lines[0].answer).toBe('a) is');
    expect(k.find((x) => x.question === 'Q3' && x.part === 'B')!.lines[0].answer).toBe('goes');
  });
});

describe('smart paste', () => {
  it('numbered MCQs with options on separate lines', () => {
    const items = parsePasted('1- He ___ a teacher.\na) is\nb) are\nc) am\n2- They ___ students.\na) is\nb) are *\nc) am');
    expect(items.map((i) => i.kind)).toEqual(['mcq', 'mcq']);
    expect((items[1] as McqItem).answer).toBe(1);
    expect((items[1] as McqItem).options).toEqual(['is', 'are', 'am']);
  });
  it('options on one line', () => {
    const [m] = parsePasted('1. I ___ to Basra yesterday. a) go b) went c) gone');
    expect(m.kind).toBe('mcq');
    expect((m as McqItem).stem).toBe('I ___ to Basra yesterday.');
    expect((m as McqItem).options).toEqual(['go', 'went', 'gone']);
  });
  it('blanks, true/false, rewrite, passage, short', () => {
    const items = parsePasted([
      '1- She …… (read) a book now.',
      '2- Baghdad is the capital of Iraq. (T/F)',
      '3- The boy broke the window. (Passive)',
      '4- Where does Ali live?',
    ].join('\n'));
    expect(items.map((i) => i.kind)).toEqual(['blank', 'truefalse', 'rewrite', 'short']);
    expect((items[0] as BlankItem).text).toBe('She _____ (read) a book now.');
    const [p] = parsePasted('Ali lives in a small village near the river. '.repeat(8));
    expect(p.kind).toBe('passage');
  });
  it('unnumbered lines become separate items', () => {
    const items = parsePasted('What is your name?\nHow old are you?');
    expect(items.length).toBe(2);
  });
});

describe('normalizeAiItems', () => {
  it('keeps valid items and drops broken ones', () => {
    const items = normalizeAiItems({ items: [
      { kind: 'mcq', stem: 'He ___ a doctor.', options: ['is', 'are', 'am'], answer: 'is' },
      { kind: 'mcq', stem: 'Bad', options: ['x'], answer: 0 },
      { kind: 'mcq', stem: 'She ___ tea.', options: ['like', 'likes'], answer: 'b' },
      { kind: 'truefalse', text: 'Ali is ten.', answer: 'False', correction: 'Ali is twelve.' },
      { kind: 'blank', text: 'They …… football.', answers: ['play'] },
      { kind: 'match', pairs: [{ a: 'hot', b: 'cold' }, { a: 'big', b: 'small' }, { a: '', b: 'x' }] },
      { kind: 'order', sentence: 'My brother plays football.' },
      { kind: 'rewrite', text: 'The boy broke the window.', direction: 'Passive', answer: 'The window was broken by the boy.' },
      { kind: 'weird', text: 'note' },
      null, 'x',
    ] });
    expect(items.map((i) => i.kind)).toEqual(['mcq', 'mcq', 'truefalse', 'blank', 'match', 'order', 'rewrite', 'free']);
    expect(items[0]).toMatchObject({ answer: 0 });
    expect(items[1]).toMatchObject({ answer: 1 });
    expect(items[2]).toMatchObject({ answer: false, correction: 'Ali is twelve.' });
    expect(items[3]).toMatchObject({ text: 'They ___ football.', answers: ['play'] });
    expect((items[4] as { pairs: unknown[] }).pairs).toHaveLength(2);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });
  it('accepts a bare array and rejects garbage', () => {
    expect(normalizeAiItems([{ kind: 'short', text: 'Where?', lines: 99 }])[0]).toMatchObject({ lines: 6 });
    expect(normalizeAiItems('nope')).toEqual([]);
    expect(normalizeAiItems(undefined)).toEqual([]);
  });
});

describe('stripEmpty', () => {
  it('drops untouched template items but keeps written ones', () => {
    const doc = buildExam({ template: 'monthly', grade: 'int2', kind: 'monthly1', total: 50 });
    const filled = { ...newItem('mcq'), stem: 'He ___ a doctor.', options: ['is', 'are'], answer: 0 } as ExamItem;
    doc.questions[0].parts[0].items.push(filled);
    const s = stripEmpty(doc);
    const all = s.questions.flatMap((q) => q.parts.flatMap((p) => p.items));
    expect(all).toHaveLength(1);
    expect(isEmptyItem(newItem('match'))).toBe(true);
    expect(isEmptyItem(filled)).toBe(false);
    expect(examMarks(s)).toBe(examMarks(doc));
  });
});

describe('parsePasted (messy WhatsApp pastes)', () => {
  it('handles (a) options, Answer: lines, RTL marks, Arabic option letters', () => {
    const items = parsePasted('‏1- He ___ a teacher.\n(a) is (b) are (c) am\nAnswer: a\n‏2- She likes tea. (F)\n3- They ... football every day.\nAnswer: play');
    expect(items.map((i) => i.kind)).toEqual(['mcq', 'truefalse', 'blank']);
    expect(items[0]).toMatchObject({ options: ['is', 'are', 'am'], answer: 0 });
    expect(items[1]).toMatchObject({ text: 'She likes tea.', answer: false });
    expect(items[2]).toMatchObject({ text: 'They _____ football every day.', answers: ['play'] });
    const ar = parsePasted('١- I ___ ten years old.\nأ) am ب) is ج) are *');
    expect(ar[0]).toMatchObject({ kind: 'mcq', options: ['am', 'is', 'are'], answer: 2 });
  });
  it('does not invent an answer when none is marked', () => {
    expect(parsePasted('1- He ___ a teacher.\na) is\nb) are')[0]).toMatchObject({ answer: -1 });
  });
  it('strips WhatsApp prefixes and Q1 numbering, keeps dialogues whole', () => {
    const items = parsePasted('[10:32, 1/12/2026] Ali: Q1) Where does Sara live?\n[10:33, 1/12/2026] Ali: Q2) What is your name?');
    expect(items.map((i) => (i as { text: string }).text)).toEqual(['Where does Sara live?', 'What is your name?']);
    const d = parsePasted('Ali: Hello, how are you?\nSami: ___\nAli: Where are you going?');
    expect(d).toHaveLength(1);
    expect(d[0].kind).toBe('dialogue');
  });
});

describe('distributeMarks & validation', () => {
  it('prefers round marks', () => {
    const doc = buildExam({ template: 'monthly', grade: 'int2', kind: 'monthly1', total: 100 });
    const marks = doc.questions.flatMap((q) => q.parts.map((p) => p.marks));
    expect(marks.every((m) => m % 5 === 0)).toBe(true);
    expect(examMarks(doc)).toBe(100);
  });
  it('blank template part carries the whole total', () => {
    expect(examMarks(buildExam({ template: 'blank', grade: 'int1', kind: 'custom', total: 40 }))).toBe(40);
  });
  it('a fresh template has no errors, only one empty-items note', () => {
    const issues = validateExam(buildExam({ template: 'midyear', grade: 'int3', kind: 'midyear', total: 60 }));
    expect(issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(issues.filter((i) => /فارغ من القالب/.test(i.text))).toHaveLength(1);
  });
  it('variant models never equal the original order and keep the key right', () => {
    const doc = buildExam({ template: 'blank', grade: 'int1', kind: 'quiz', total: 10 });
    const p = doc.questions[0].parts[0];
    p.items = [{ ...newItem('mcq'), stem: 'x ___', options: ['one', 'two'], answer: 1 } as McqItem];
    for (let v = 1; v <= 3; v++) {
      const m = examVariant(doc, v).questions[0].parts[0].items[0] as McqItem;
      expect(m.options).toEqual(['two', 'one']);
      expect(m.options[m.answer]).toBe('two');
    }
    p.items = [{ ...newItem('mcq'), stem: 'y ___', options: ['a', 'b', 'All of the above'], answer: 2 } as McqItem];
    expect((examVariant(doc, 2).questions[0].parts[0].items[0] as McqItem).options).toEqual(['a', 'b', 'All of the above']);
  });
  it('empty options are dropped and the key follows the printed letters', () => {
    const doc = buildExam({ template: 'blank', grade: 'int1', kind: 'quiz', total: 10 });
    doc.questions[0].parts[0].items = [{ ...newItem('mcq'), stem: 'z ___', options: ['a', '', 'c'], answer: 2 } as McqItem];
    const k = answerKey(stripEmpty(doc), 0);
    expect(k[0].lines[0].answer).toBe('b) c');
  });
});
