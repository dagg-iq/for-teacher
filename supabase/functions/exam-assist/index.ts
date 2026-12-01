// مساعد إنشاء الأسئلة (Gemini): يولّد أسئلة إنكليزية بصيغة «English for Iraq» للمرحلة المتوسطة،
// أو يدقّق الأسئلة لغوياً. النتيجة JSON يراجعها المدرّس قبل الإدراج (لا يُدرج شيء تلقائياً).
// للحسابات المفعّلة فقط؛ المفتاح GEMINI_API_KEY يبقى في الخادم، والنموذج من GEMINI_MODEL.
//   POST { action: 'passage'|'grammar'|'vocab'|'writing'|'reading'|'proofread', grade, kinds?, count?, text?, topic? }
import { HttpError, handler, json } from '../_shared/cors.ts';
import { admin, requireUser } from '../_shared/supabase.ts';

const DAILY = Number(Deno.env.get('EXAM_ASSIST_DAILY') || 80);
const approved = new Map<string, number>();
const used = new Map<string, { day: string; n: number }>();

const GRADE: Record<string, string> = {
  int1: 'First Intermediate (Iraqi grade 7, age ~12, CEFR A1-A2)',
  int2: 'Second Intermediate (Iraqi grade 8, age ~13, CEFR A2)',
  int3: 'Third Intermediate (Iraqi grade 9, age ~14, CEFR A2-B1, ministerial exam year)',
};

const KIND_SPEC: Record<string, string> = {
  mcq: '{"kind":"mcq","stem":"sentence with ___ for the gap or a question","options":["3 or 4 options"],"answer":"the exact correct option text"}',
  truefalse: '{"kind":"truefalse","text":"statement","answer":true|false,"correction":"corrected statement when false"}',
  blank: '{"kind":"blank","text":"sentence with ___ where the answer goes (verb base form may follow in brackets)","answers":["correct answer"]}',
  match: '{"kind":"match","pairs":[{"a":"left item","b":"its correct match"}]} (one item with 4-6 pairs)',
  short: '{"kind":"short","text":"WH question","answer":"model answer"}',
  rewrite: '{"kind":"rewrite","text":"original sentence","direction":"short instruction e.g. Passive / Reported speech / Use: who","answer":"rewritten sentence"}',
  order: '{"kind":"order","sentence":"the CORRECT full sentence (the app scrambles it)"}',
  correct: '{"kind":"correct","text":"sentence with ONE grammar mistake","answer":"corrected sentence"}',
  missing: '{"kind":"missing","text":"word with missing letters shown as _ e.g. b _ _ k","answer":"book"}',
  writing: '{"kind":"writing","text":"writing task","guide":"guide words separated by – ","words":80}',
  punctuate: '{"kind":"punctuate","text":"sentence without punctuation or capitals","answer":"correctly punctuated sentence"}',
  dialogue: '{"kind":"dialogue","text":"short dialogue, one line per speaker, ___ for missing lines","answer":"model answers"}',
};

const SYSTEM = `You are an expert English teacher and exam writer for Iraqi intermediate schools using the "English for Iraq" curriculum.
Write clear, correct, age-appropriate British English. Follow the style of Iraqi monthly, mid-year and ministerial exams.
Every question must have exactly one defensible correct answer. Never use offensive, political, religious or culturally inappropriate content; use Iraqi names and settings where natural (Ali, Zainab, Sara, Ahmed, Baghdad, Basra, Mosul...).
Reply with JSON only.`;

function itemsPrompt(b: Record<string, unknown>): string {
  const kinds = (Array.isArray(b.kinds) ? b.kinds : ['mcq']).map(String).filter((k) => KIND_SPEC[k]).slice(0, 6);
  if (!kinds.length) kinds.push('mcq');
  const count = Math.max(1, Math.min(15, Number(b.count) || 5));
  const grade = GRADE[String(b.grade)] ?? GRADE.int2;
  const text = String(b.text ?? '').slice(0, 6000);
  const topic = String(b.topic ?? '').slice(0, 300);
  const fmt = `Return {"items":[...]} with exactly ${count} item(s) in total, using only these kinds (spread across them):\n${kinds.map((k) => `- ${KIND_SPEC[k]}`).join('\n')}`;
  switch (b.action) {
    case 'passage':
      if (text.length < 40) throw new HttpError(400, 'لا توجد قطعة في هذا الفرع');
      return `Level: ${grade}.\nWrite comprehension questions on this reading passage. Answers must be found in the passage.\n\nPASSAGE:\n"""${text}"""\n\n${fmt}`;
    case 'grammar':
      if (!topic) throw new HttpError(400, 'اكتب موضوع القاعدة');
      return `Level: ${grade}.\nWrite grammar questions testing: ${topic}.\n${text ? `Unit context: ${text}\n` : ''}\n${fmt}`;
    case 'vocab':
      if (!topic) throw new HttpError(400, 'اكتب الكلمات أو الوحدة');
      return `Level: ${grade}.\nWrite vocabulary questions using these words / this unit: ${topic}.\n\n${fmt}`;
    case 'writing':
      return `Level: ${grade}.\nWrite ${count > 2 ? 2 : count} guided writing task(s)${topic ? ` about: ${topic}` : ' on familiar topics'} with guide words, about 60-100 words.\nReturn {"items":[${KIND_SPEC.writing}]}`;
    case 'reading':
      return `Level: ${grade}.\nFirst write ONE original reading passage (${topic ? `topic: ${topic}, ` : ''}120-200 words, simple paragraphs) as {"kind":"passage","title":"...","text":"..."}, then the questions on it.\nReturn {"items":[passage, ...questions]} where questions are exactly ${count} item(s) using only these kinds:\n${kinds.map((k) => `- ${KIND_SPEC[k]}`).join('\n')}`;
    default:
      throw new HttpError(400, 'طلب غير معروف');
  }
}

async function callGemini(key: string, prompt: string, temperature: number): Promise<unknown> {
  const models = [...new Set([Deno.env.get('GEMINI_MODEL'), 'gemini-flash-latest', 'gemini-2.5-flash'].filter(Boolean) as string[])];
  let last = 0;
  const deadline = Date.now() + 70_000; // مجموع المحاولات أقل من مهلة التطبيق (٨٥ ثانية)
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const left = deadline - Date.now();
      if (left < 8_000) throw new HttpError(504, 'upstream');
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), Math.min(45_000, left));
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature, maxOutputTokens: 8192 },
        }),
      }).catch((e) => { console.error('gemini fetch', model, String(e)); return null; }).finally(() => clearTimeout(timer));
      if (!res) { last = 504; continue; }
      last = res.status;
      if (res.ok) {
        const r = await res.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        const out = (r.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim()
          .replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
        try { return JSON.parse(out); } catch { console.error('gemini bad json', model, out.slice(0, 200)); last = 502; continue; }
      }
      console.error('gemini', model, res.status, (await res.text().catch(() => '')).slice(0, 300));
      if (res.status === 404 || res.status === 400 || res.status === 429) break; // نموذج غير متاح/مزدحم ← النموذج التالي
      if (res.status === 401 || res.status === 403) throw new HttpError(503, 'not-configured');
    }
  }
  if (last === 429) throw new HttpError(429, 'rate');
  throw new HttpError(last === 404 || last === 400 ? 503 : 502, last === 404 || last === 400 ? 'not-configured' : 'upstream');
}

Deno.serve(handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST فقط');
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) throw new HttpError(503, 'not-configured');
  const user = await requireUser(req);
  if ((approved.get(user.id) ?? 0) < Date.now()) {
    const { data } = await admin().from('teacher_accounts').select('status').eq('id', user.id).maybeSingle();
    if (data && data.status !== 'approved') throw new HttpError(403, 'not-approved');
    approved.set(user.id, Date.now() + 10 * 60 * 1000);
  }
  const day = new Date().toISOString().slice(0, 10);
  const u = used.get(user.id);
  const n = u?.day === day ? u.n : 0;
  if (n >= DAILY) throw new HttpError(429, 'daily');
  // يُحتسب الطلب قبل التنفيذ (الطلبات المتوازية والفاشلة أيضاً) — حماية من الاستنزاف
  used.set(user.id, { day, n: n + 1 });

  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!b || typeof b !== 'object') throw new HttpError(400, 'طلب غير صالح');

  let result: unknown;
  if (b.action === 'proofread') {
    const lines = (Array.isArray(b.lines) ? b.lines : []).map((x) => String(x).slice(0, 600)).slice(0, 40);
    if (!lines.length) throw new HttpError(400, 'لا أسئلة للتدقيق');
    const prompt = `Proofread these exam questions (level: ${GRADE[String(b.grade)] ?? GRADE.int2}). Report ONLY real problems: spelling, grammar, punctuation, ambiguity, more than one correct answer, wrong key, or level too hard.
Return {"issues":[{"n":item number,"problem":"short explanation in Arabic","fix":"corrected English text"}]} — an empty list if all is fine.

${lines.map((l, i) => `${i + 1}. ${l}`).join('\n')}`;
    const r = await callGemini(key, prompt, 0.2) as { issues?: { n?: number; problem?: string; fix?: string }[] };
    result = { issues: (Array.isArray(r?.issues) ? r.issues : []).slice(0, 40).map((x) => ({ n: Number(x?.n) || 0, problem: String(x?.problem ?? '').slice(0, 400), fix: String(x?.fix ?? '').slice(0, 600) })) };
  } else {
    result = await callGemini(key, itemsPrompt(b), 0.7);
  }
  return json({ result, left: DAILY - n - 1 });
}));
