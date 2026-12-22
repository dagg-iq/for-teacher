/**
 * قاعدة البيانات المحلية (محلي أولاً):
 * كل الجداول في الذاكرة + حفظ في AsyncStorage بعد كل تعديل (مؤجَّل قليلاً لتجميع التعديلات).
 * التعديلات تُعلَّم «بحاجة لرفع» ويرفعها محرك المزامنة عند وجود حساب وإنترنت.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_TIMETABLE, NEW_TABLES, SYNC_TABLES, usesNewColumns, uuid,
  type Base, type TableName, type TableRow, type TeacherProfile, type TimetableConfig,
} from '@nahj/shared';
import { useMemo, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { bigStore } from '@/lib/bigstore';
import type { PrintLayout, PrintStyle } from '@/lib/print/style';

export interface Settings {
  profile: TeacherProfile | null;
  timetable: TimetableConfig | null;
  /** تفضيلات الإدخال الصوتي والطباعة… */
  prefs: Prefs;
  updated_at: string;
}

export interface Prefs {
  /** مدة مؤقت التأكيد في الإدخال الصوتي (ثوانٍ، ٠ = تأكيد يدوي) */
  voiceConfirm: number;
  /** قراءة الدرجة بصوت عالٍ بعد كتابتها */
  voiceSpeak: boolean;
  /** الانتقال للطالب التالي تلقائياً في وضع الترتيب */
  voiceAdvance: boolean;
  /** محرك التعرّف على الكلام في المتصفح/الحاسوب: تلقائي، سحابي (Whisper large-v3)، تعرّف المتصفح (Google)، أو داخل الجهاز */
  voiceEngine?: 'auto' | 'cloud' | 'google' | 'device';
  /** أندرويد: إخفاء أزرار الهاتف السفلية (تظهر بالسحب). الافتراضي: مخفية */
  hideNavBar?: boolean;
  /** الحاسوب/المتصفح: الميكروفون المختار للإدخال الصوتي ('' = الافتراضي) */
  micId?: string;
  /** دقة نموذج التعرّف داخل الجهاز */
  whisperQuality?: 'base' | 'small';
  /** تذكير الحصص مفعّل */
  classReminders: boolean;
  /** ترويسة الطباعة */
  printHeader: boolean;
  /** ترتيب الطلاب: أبجدي، أو حسب التسلسل (ترتيب الإضافة أو الترتيب اليدوي) */
  studentOrder: 'alpha' | 'number';
  /** ترتيب كل شعبة على حدة (يغلب studentOrder، الذي يبقى الافتراضي للشعب الجديدة) */
  sectionOrder?: Record<string, 'alpha' | 'number'>;
  /** إظهار عدد الغيابات بجانب اسم الطالب في القوائم */
  showAbsences: boolean;
  /** حد التنبيه للغياب: من هذا العدد يظهر الطالب بالأحمر */
  absenceAlert: number;
  /** «مُجاز» يُحسب ضمن الغيابات في العدّ والتنبيه */
  excusedCounts: boolean;
  /** القرعة تستبعد الغائبين اليوم */
  pickerSkipAbsent: boolean;
  /** حد النجاح الافتراضي للسجلات الجديدة (نسبة مئوية) */
  passMark: number;
  /** الدرجات الحرجة: كم درجة تحت حد النجاح تُعرض للقرار (٠ = بلا تنبيه) — للسجلات الجديدة */
  criticalBelow: number;
  /** تنبيه الدرجات الحرجة في الرئيسية والدرجات */
  criticalAlerts: boolean;
  /** تقريب الأعمدة المحسوبة في السجلات الجديدة */
  rounding: 'none' | 'int' | '1dp';
  /** لا تظهر نسبة النجاح لسجل قبل إدخال هذه النسبة من الطلاب على الأقل */
  rateMinFilled: number;
  /** شكل الأرقام: إنكليزية (0123) أو عربية مشرقية (٠١٢٣) */
  digits: 'latn' | 'arab';
  /** شكل التاريخ: رقمي 26/11/2026 أو بأسماء الأشهر */
  dateStyle: 'numeric' | 'months';
  /** آخر شعبة فُتحت في الدرجات والتقارير */
  lastSection?: string | null;
  /** تنسيق الطباعة (القالب، الخط، الصفحة، الترويسة…) */
  print?: Partial<PrintStyle>;
  /** ترتيب أقسام كل نوع مطبوع واختياراته */
  printLayouts?: Record<string, PrintLayout>;
}

export const DEFAULT_PREFS: Prefs = {
  voiceConfirm: 3,
  voiceSpeak: false,
  voiceAdvance: true,
  classReminders: true,
  printHeader: true,
  studentOrder: 'alpha',
  showAbsences: true,
  absenceAlert: 5,
  excusedCounts: false,
  pickerSkipAbsent: true,
  passMark: 50,
  criticalBelow: 3,
  criticalAlerts: true,
  rounding: 'int',
  rateMinFilled: 50,
  digits: 'latn',
  dateStyle: 'numeric',
};

type Tables = { [K in TableName]: Map<string, TableRow[K]> };

const emptyTables = (): Tables =>
  Object.fromEntries(SYNC_TABLES.map((t) => [t, new Map()])) as unknown as Tables;

const state = {
  ready: false,
  tables: emptyTables(),
  dirty: Object.fromEntries(SYNC_TABLES.map((t) => [t, new Set<string>()])) as Record<TableName, Set<string>>,
  settings: { profile: null, timetable: null, prefs: DEFAULT_PREFS, updated_at: new Date(0).toISOString() } as Settings,
  settingsDirty: false,
  version: 0,
};

const KEY = (t: string) => `nahj.t.${t}`;
const DIRTY_KEY = 'nahj.dirty';
const SETTINGS_KEY = 'nahj.settings';
const LOCAL_KEY = 'nahj.local';
let local: Record<string, string | null> = {};

// ------------------------------------------------------------------ الاشتراك
const listeners = new Set<() => void>();
const changeHooks = new Set<() => void>();

function emit() {
  state.version++;
  listeners.forEach((l) => l());
}

/** يُستدعى بعد كل تعديل محلي (لجدولة المزامنة) */
export function onLocalChange(fn: () => void) {
  changeHooks.add(fn);
  return () => { changeHooks.delete(fn); };
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

/** أي تغيير في البيانات (محلي، أو من المزامنة، أو التحميل، أو المسح) */
export const onAnyChange = subscribe;

/** رقم نسخة البيانات: يتغير مع كل تعديل */
export function useDBVersion() {
  return useSyncExternalStore(subscribe, () => state.version, () => state.version);
}

/** يحسب قيمة من البيانات ويعيد حسابها عند أي تعديل */
export function useQuery<T>(fn: () => T, deps: unknown[] = []): T {
  const v = useDBVersion();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(fn, [v, ...deps]);
}

// ------------------------------------------------------------------ الحفظ
/**
 * كل جدول مقسّم إلى BUCKETS قطعة (مفتاح لكل قطعة: nahj.b.<جدول>.<رقم>)، وكل قطعة تحمل صفوفها
 * وأيّها «بحاجة لرفع». التعديل يعيد كتابة قطعه فقط، فلا يكبر مفتاح واحد مع الزمن (أندرويد لا يقرأ
 * قيمة أكبر من ~٢ ميغابايت)، ولا تُعاد كتابة الجدول كله مع كل نقرة حضور.
 * الصيغة القديمة (مفتاح لكل جدول) تُرحَّل تلقائياً، ولا يُحذف مفتاحها إلا بعد نجاح كتابة القطع.
 */
const BUCKETS = 16;
const BKEY = (t: string, b: number) => `nahj.b.${t}.${b}`;
const bucketOf = (id: string) => { let h = 2166136261; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % BUCKETS; };

type Pending = Set<number> | 'all';
const pendingWrites = new Map<TableName, Pending>();
let writeTimer: ReturnType<typeof setTimeout> | null = null;
let settingsWrite = false;
/** جداول تعذّرت قراءتها: لا نكتب فوقها أبداً (كي لا تضيع بياناتها المحفوظة) */
const lockedTables = new Set<TableName>();
/** مفاتيح الصيغة القديمة التي تُحذف بعد نجاح الترحيل */
const legacyToRemove = new Set<string>();
let blocked = false;

// ── صحة التخزين (يظهر للمدرس شريط تنبيه عند الخطأ)
export type StorageHealth = { error: null | 'write' | 'read' | 'blocked'; detail?: string };
let health: StorageHealth = { error: null };
const healthListeners = new Set<() => void>();
function setHealth(h: StorageHealth) {
  if (h.error === health.error && h.detail === health.detail) return;
  health = h;
  healthListeners.forEach((l) => l());
}
export function useStorageHealth(): StorageHealth {
  return useSyncExternalStore((cb) => { healthListeners.add(cb); return () => { healthListeners.delete(cb); }; }, () => health, () => health);
}

function markPending(t: TableName, ids?: Iterable<string>) {
  const cur = pendingWrites.get(t);
  if (cur === 'all') return;
  if (!ids) { pendingWrites.set(t, 'all'); return; }
  const set = cur ?? new Set<number>();
  for (const id of ids) set.add(bucketOf(id));
  pendingWrites.set(t, set);
}

function schedulePersist(t?: TableName, ids?: Iterable<string>) {
  if (t) markPending(t, ids);
  if (writeTimer) return;
  writeTimer = setTimeout(() => {
    writeTimer = null;
    flush().catch(() => {});
  }, 250);
}

/** يكتب كل التعديلات المعلقة فوراً */
export function flush(): Promise<void> {
  // كتابة واحدة في كل مرة: من ينتظر flush يعرف أن كل ما قبله كُتب فعلاً (المزامنة تعتمد عليه قبل حفظ مؤشرها)
  const p = flushing.catch(() => {}).then(doFlush);
  flushing = p.catch(() => {});
  return p;
}
let flushing: Promise<void> = Promise.resolve();
/** قطع تُكتب الآن (لم تكتمل بعد) — تُحفظ أيضاً إن أُغلقت النافذة أثناء كتابتها */
let inFlight: Map<TableName, Pending> | null = null;

async function doFlush() {
  if (blocked) return;
  const batch = new Map(pendingWrites);
  pendingWrites.clear();
  const withSettings = settingsWrite;
  if (!batch.size && !withSettings) return;
  inFlight = batch;
  try {
    await writeTables(batch, withSettings);
    if (health.error === 'write') setHealth({ error: null });
  } catch (e) {
    // فشل الحفظ (مساحة ممتلئة…): نعيد القطع للطابور ونحاول لاحقاً، وننبّه المدرس
    for (const [t, p] of batch) { if (p === 'all') markPending(t); else for (const b of p) markBucket(t, b); }
    if (withSettings) settingsWrite = true;
    setHealth({ error: 'write', detail: e instanceof Error ? e.message : String(e) });
    setTimeout(() => schedulePersist(), 5000);
    throw e;
  } finally { inFlight = null; }
}
function markBucket(t: TableName, b: number) {
  const cur = pendingWrites.get(t);
  if (cur === 'all') return;
  const set = cur ?? new Set<number>();
  set.add(b);
  pendingWrites.set(t, set);
}

function bucketPairs(batch: Map<TableName, Pending>): [string, string][] {
  const pairs: [string, string][] = [];
  for (const [t, p] of batch) {
    if (lockedTables.has(t)) continue;
    const want = p === 'all' ? null : p;
    const buckets: { rows: Base[]; dirty: string[] }[] = Array.from({ length: BUCKETS }, () => ({ rows: [], dirty: [] }));
    const dirty = state.dirty[t];
    for (const r of (state.tables[t] as Map<string, Base>).values()) {
      const b = bucketOf(r.id);
      if (want && !want.has(b)) continue;
      buckets[b].rows.push(r);
      if (dirty.has(r.id)) buckets[b].dirty.push(r.id);
    }
    buckets.forEach((v, b) => { if (!want || want.has(b)) pairs.push([BKEY(t, b), JSON.stringify(v)]); });
  }
  return pairs;
}
const settingsPair = (): [string, string] => [SETTINGS_KEY, JSON.stringify({ ...state.settings, _dirty: state.settingsDirty })];

async function writeTables(batch: Map<TableName, Pending>, withSettings: boolean) {
  const pairs = bucketPairs(batch);
  if (withSettings) {
    settingsWrite = false;
    pairs.push(settingsPair());
  }
  if (pairs.length) await bigStore.multiSet(pairs);
  // الترحيل: لا يُحذف المفتاح القديم إلا بعد أن كُتبت كل قطع جدوله
  if (legacyToRemove.size) {
    const done = [...legacyToRemove].filter((k) => {
      const t = k === DIRTY_KEY ? null : (k.slice('nahj.t.'.length) as TableName);
      return t ? batch.get(t) === 'all' && !lockedTables.has(t) : SYNC_TABLES.every((x) => !legacyToRemove.has(KEY(x)) || batch.get(x) === 'all');
    });
    if (done.length) {
      await bigStore.multiRemove(done).catch(() => {});
      done.forEach((k) => legacyToRemove.delete(k));
    }
  }
}

/** قراءة مفتاح واحد بأمان: خطأ مفتاح لا يُسقط البقية */
async function readKey(k: string): Promise<{ ok: true; v: string | null } | { ok: false; err: string }> {
  try { return { ok: true, v: await bigStore.getItem(k) }; } catch (e) { return { ok: false, err: e instanceof Error ? e.message : String(e) }; }
}

/** نسخة خام من قيمة تالفة قبل أي كتابة (للاستعادة اليدوية) */
async function keepCorrupt(k: string, raw: string) {
  await bigStore.setItem(`nahj.corrupt.${k}.${Date.now()}`, raw).catch(() => {});
}

/** جداول تلفت منها قطعة: تُسحب كاملةً من السحابة في المزامنة القادمة (يبقى الطلب بعد إعادة التشغيل) */
const REPULL = 'repull';
const repullTables = () => new Set((local[REPULL] ?? '').split(',').filter(Boolean) as TableName[]);
function requestRepull(t: TableName) { const s = repullTables(); s.add(t); setLocal(REPULL, [...s].join(',')); }

/** يحمّل البيانات من الهاتف (مرة واحدة عند فتح التطبيق) */
export async function loadDB() {
  if (state.ready) return;
  try {
    let keys: readonly string[] | null = null;
    for (let i = 0; i < 3 && !keys; i++) keys = await bigStore.getAllKeys().catch(() => null);
    if (!keys) {
      // لا نستطيع حتى سرد المفاتيح: نوقف كل كتابة كي لا نمسح بيانات لم نقرأها
      blocked = true;
      setHealth({ error: 'blocked', detail: 'getAllKeys' });
      return;
    }
    const keySet = new Set(keys);
    const loc = await readKey(LOCAL_KEY);
    if (loc.ok && loc.v) { try { local = { ...JSON.parse(loc.v), ...local }; } catch { /* */ } }
    // ملاحظة «بحاجة لرفع» بالصيغة القديمة
    let legacyDirty: Record<string, string[]> = {};
    if (keySet.has(DIRTY_KEY)) {
      const d = await readKey(DIRTY_KEY);
      if (d.ok && d.v) { try { legacyDirty = JSON.parse(d.v) as Record<string, string[]>; } catch { /* */ } }
    }
    let readErrors = 0;
    for (const t of SYNC_TABLES) {
      const m = state.tables[t] as Map<string, Base>;
      const dirty = state.dirty[t];
      // الصيغة الجديدة: قطع
      const bkeys = Array.from({ length: BUCKETS }, (_, b) => BKEY(t, b)).filter((k) => keySet.has(k));
      const got = await Promise.all(bkeys.map(async (k) => [k, await readKey(k)] as const));
      for (const [k, r] of got) {
        if (!r.ok) { lockedTables.add(t); readErrors++; continue; }
        if (!r.v) continue;
        try {
          const obj = JSON.parse(r.v) as { rows: Base[]; dirty?: string[] };
          for (const row of obj.rows ?? []) if (row && row.id) m.set(row.id, row);
          for (const id of obj.dirty ?? []) dirty.add(id);
        } catch { await keepCorrupt(k, r.v); requestRepull(t); readErrors++; }
      }
      // الصيغة القديمة: مفتاح واحد للجدول ← يُرحَّل
      if (keySet.has(KEY(t))) {
        const r = await readKey(KEY(t));
        if (!r.ok) { lockedTables.add(t); readErrors++; continue; }
        if (r.v) {
          try {
            const rows = JSON.parse(r.v) as Base[];
            for (const row of rows) if (row && row.id && !m.has(row.id)) m.set(row.id, row);
            for (const id of legacyDirty[t] ?? []) dirty.add(id);
            markPending(t);
            legacyToRemove.add(KEY(t));
          } catch { await keepCorrupt(KEY(t), r.v); requestRepull(t); readErrors++; markPending(t); legacyToRemove.add(KEY(t)); }
        } else legacyToRemove.add(KEY(t));
      }
    }
    if (keySet.has(DIRTY_KEY)) legacyToRemove.add(DIRTY_KEY);
    if (readErrors) setHealth({ error: 'read', detail: `${readErrors}` });
    const s = await readKey(SETTINGS_KEY);
    if (s.ok && s.v) {
      try {
        const obj = JSON.parse(s.v) as Settings & { _dirty?: boolean };
        state.settings = {
          profile: obj.profile ?? null,
          timetable: obj.timetable ?? null,
          prefs: { ...DEFAULT_PREFS, ...(obj.prefs ?? {}) },
          updated_at: obj.updated_at ?? new Date(0).toISOString(),
        };
        state.settingsDirty = !!obj._dirty;
      } catch { await keepCorrupt(SETTINGS_KEY, s.v); }
    }
    purgeOldTombstones();
    if (pendingWrites.size) schedulePersist();
  } finally {
    state.ready = true;
    emit();
  }
}

/** السجلات المحذوفة منذ أكثر من ٣٠ يوماً وقد رُفعت: تُنظَّف كي لا يكبر التخزين بلا حد */
function purgeOldTombstones() {
  const limit = Date.now() - 30 * 86400000;
  for (const t of SYNC_TABLES) {
    if (lockedTables.has(t)) continue;
    const m = state.tables[t] as Map<string, Base>;
    const gone: string[] = [];
    for (const r of m.values()) if (r.deleted && !state.dirty[t].has(r.id) && Date.parse(r.updated_at) < limit) gone.push(r.id);
    if (!gone.length) continue;
    for (const id of gone) m.delete(id);
    markPending(t, gone);
  }
}

// حفظ فوري عند خروج التطبيق للخلفية (لا ننتظر المؤقت)
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (a) => { if (a !== 'active' && (pendingWrites.size || settingsWrite)) flush().catch(() => {}); });
} else if (typeof window !== 'undefined') {
  const saveNow = () => {
    if (blocked) return;
    const batch = new Map(pendingWrites);
    for (const [t, p] of inFlight ?? []) {
      const cur = batch.get(t);
      batch.set(t, p === 'all' || cur === 'all' ? 'all' : new Set([...p, ...(cur ?? [])]));
    }
    const pairs = bucketPairs(batch);
    if (settingsWrite) pairs.push(settingsPair());
    if (pairs.length) bigStore.saveNow(pairs);
    if (pendingWrites.size || settingsWrite) flush().catch(() => {});
  };
  window.addEventListener('beforeunload', saveNow);
  window.addEventListener('pagehide', saveNow);
}

export const isReady = () => state.ready;

// ------------------------------------------------------------------ القراءة
export function all<K extends TableName>(t: K, includeDeleted = false): TableRow[K][] {
  const out: TableRow[K][] = [];
  for (const r of state.tables[t].values()) if (includeDeleted || !r.deleted) out.push(r);
  return out;
}

export function get<K extends TableName>(t: K, id: string | null | undefined): TableRow[K] | undefined {
  if (!id) return undefined;
  const r = state.tables[t].get(id);
  return r && !r.deleted ? r : undefined;
}

export function where<K extends TableName>(t: K, pred: (r: TableRow[K]) => boolean): TableRow[K][] {
  const out: TableRow[K][] = [];
  for (const r of state.tables[t].values()) if (!r.deleted && pred(r)) out.push(r);
  return out;
}

export function count<K extends TableName>(t: K, pred?: (r: TableRow[K]) => boolean): number {
  let n = 0;
  for (const r of state.tables[t].values()) if (!r.deleted && (!pred || pred(r))) n++;
  return n;
}

// ------------------------------------------------------------------ الكتابة
const nowIso = () => new Date().toISOString();
/**
 * وقت التعديل: الآن، لكن أحدث دائماً من النسخة التي نعدّلها. جهاز ساعته متأخرة كان يختم تعديله بوقت أقدم من
 * نسخة السحابة، فيرفضه الخادم بصمت ويعود القديم.
 */
const stamp = (cur?: { updated_at: string } | null, now = Date.now()) => new Date(Math.max(now, cur ? (Date.parse(cur.updated_at) || 0) + 1 : 0)).toISOString();

type NewRow<K extends TableName> = Omit<TableRow[K], 'id' | 'created_at' | 'updated_at'> & { id?: string; created_at?: string };

function touch(t: TableName, row: Base) {
  (state.tables[t] as Map<string, Base>).set(row.id, row);
  state.dirty[t].add(row.id);
  schedulePersist(t, [row.id]);
}

function changed() {
  emit();
  changeHooks.forEach((h) => h());
}

/** يضيف سجلاً جديداً (أو يستبدل سجلاً بنفس المعرّف) */
export function insert<K extends TableName>(t: K, data: NewRow<K>): TableRow[K] {
  const ts = nowIso();
  const row = { ...data, id: data.id ?? uuid(), created_at: data.created_at ?? ts, updated_at: ts, deleted: false } as unknown as TableRow[K];
  touch(t, row);
  changed();
  return row;
}

/** يضيف عدة سجلات دفعة واحدة (استيراد الطلاب، إنشاء سجلات لعدة شعب) */
export function insertMany<K extends TableName>(t: K, items: NewRow<K>[]): TableRow[K][] {
  const ts = nowIso();
  const rows = items.map((data) => ({ ...data, id: data.id ?? uuid(), created_at: data.created_at ?? ts, updated_at: ts, deleted: false } as unknown as TableRow[K]));
  for (const r of rows) touch(t, r);
  changed();
  return rows;
}

export function update<K extends TableName>(t: K, id: string, patch: Partial<TableRow[K]>): TableRow[K] | undefined {
  const cur = state.tables[t].get(id);
  if (!cur) return undefined;
  const row = { ...cur, ...patch, id, updated_at: stamp(cur) } as TableRow[K];
  touch(t, row);
  changed();
  return row;
}

/** تعديل عدة سجلات في دفعة واحدة */
export function updateMany<K extends TableName>(t: K, patches: { id: string; patch: Partial<TableRow[K]> }[]) {
  const now = Date.now();
  for (const { id, patch } of patches) {
    const cur = state.tables[t].get(id);
    if (!cur) continue;
    touch(t, { ...cur, ...patch, id, updated_at: stamp(cur, now) } as TableRow[K]);
  }
  changed();
}

/** يضيف السجل إن لم يوجد أو يعدّله (للدرجات والحضور بمعرّف ثابت) */
export function upsert<K extends TableName>(t: K, id: string, data: Omit<NewRow<K>, 'id'>): TableRow[K] {
  const cur = state.tables[t].get(id);
  const ts = nowIso();
  const row = (cur
    ? { ...cur, ...data, id, updated_at: stamp(cur), deleted: false }
    : { ...data, id, created_at: ts, updated_at: ts, deleted: false }) as unknown as TableRow[K];
  touch(t, row);
  changed();
  return row;
}

export function upsertMany<K extends TableName>(t: K, items: { id: string; data: Omit<NewRow<K>, 'id'> }[]) {
  const ts = nowIso();
  for (const { id, data } of items) {
    const cur = state.tables[t].get(id);
    touch(t, (cur
      ? { ...cur, ...data, id, updated_at: stamp(cur), deleted: false }
      : { ...data, id, created_at: ts, updated_at: ts, deleted: false }) as unknown as TableRow[K]);
  }
  changed();
}

/** حذف عمود من سجل مع درجاته (حذف ناعم يُزامَن) — يُرجع عدد الدرجات المحذوفة */
export function removeColumn(bookId: string, columnId: string, columns: TableRow['gradebooks']['columns'], result: TableRow['gradebooks']['result']): number {
  const book = state.tables.gradebooks.get(bookId);
  if (!book || book.deleted) return 0;
  let n = 0;
  for (const g of state.tables.grades.values()) {
    if (g.gradebook_id === bookId && g.column_id === columnId && !g.deleted) { touch('grades', { ...g, deleted: true, updated_at: stamp(g) }); n++; }
  }
  touch('gradebooks', { ...book, columns, result, updated_at: stamp(book) } as Base);
  changed();
  return n;
}

/** حال سجلات قبل تعديل أو حذف (before فارغ = لم يكن موجوداً) — لزر «تراجع» */
export type Snapshot = { t: TableName; id: string; before?: Base }[];

/** يلتقط سجلات قبل تعديلها دفعة واحدة */
export function capture(t: TableName, ids: string[]): Snapshot {
  return ids.map((id) => ({ t, id, before: state.tables[t].get(id) as Base | undefined }));
}

/**
 * يعيد السجلات كما كانت. يُختم بوقت الآن كي يغلب الحذفَ أو التعديل حتى لو سبق أن رُفع للخادم.
 * ما لم يكن موجوداً يُحذف حذفاً ناعماً.
 */
export function restore(snap: Snapshot) {
  const now = Date.now();
  for (const { t, id, before } of snap) {
    const cur = state.tables[t].get(id) as Base | undefined;
    if (before) touch(t, { ...before, updated_at: stamp(cur ?? before, now) });
    else {
      if (cur && !cur.deleted) touch(t, { ...cur, deleted: true, updated_at: stamp(cur, now) });
    }
  }
  changed();
}

/** حذف ناعم مع حذف ما يتبعه — يُرجع لقطة للتراجع */
export function remove(t: TableName, id: string): Snapshot {
  return removeMany(t, [id]);
}

/** حذف عدة سجلات مع ما يتبعها في عملية واحدة (وتراجع واحد) */
export function removeMany(t: TableName, ids: string[]): Snapshot {
  const now = Date.now();
  const snap: Snapshot = [];
  const kill = (tt: TableName, rid: string) => {
    const cur = state.tables[tt].get(rid) as Base | undefined;
    if (!cur || cur.deleted) return;
    snap.push({ t: tt, id: rid, before: cur });
    touch(tt, { ...cur, deleted: true, updated_at: stamp(cur, now) });
  };
  const cascade = (tt: TableName, rid: string) => {
    kill(tt, rid);
    if (tt === 'classes') {
      for (const s of state.tables.sections.values()) if (s.class_id === rid && !s.deleted) cascade('sections', s.id);
      for (const p of state.tables.lesson_plans.values()) if (p.class_id === rid && !p.deleted) kill('lesson_plans', p.id);
    } else if (tt === 'sections') {
      for (const s of state.tables.students.values()) if (s.section_id === rid && !s.deleted) cascade('students', s.id);
      for (const b of state.tables.gradebooks.values()) if (b.section_id === rid && !b.deleted) cascade('gradebooks', b.id);
      for (const a of state.tables.activities.values()) if (a.section_id === rid && !a.deleted) cascade('activities', a.id);
      for (const a of state.tables.attendance.values()) if (a.section_id === rid && !a.deleted) kill('attendance', a.id);
      for (const p of state.tables.points.values()) if (p.section_id === rid && !p.deleted) kill('points', p.id);
      for (const s of state.tables.slots.values()) if (s.section_id === rid && !s.deleted) kill('slots', s.id);
      for (const k of state.tables.tasks.values()) {
        if (k.section_id !== rid || k.deleted) continue;
        snap.push({ t: 'tasks', id: k.id, before: k });
        touch('tasks', { ...k, section_id: null, updated_at: stamp(k, now) } as Base);
      }
    } else if (tt === 'students') {
      for (const g of state.tables.grades.values()) if (g.student_id === rid && !g.deleted) kill('grades', g.id);
      for (const a of state.tables.attendance.values()) if (a.student_id === rid && !a.deleted) kill('attendance', a.id);
      for (const n of state.tables.student_notes.values()) if (n.student_id === rid && !n.deleted) kill('student_notes', n.id);
      for (const m of state.tables.activity_marks.values()) if (m.student_id === rid && !m.deleted) kill('activity_marks', m.id);
      for (const p of state.tables.points.values()) if (p.student_id === rid && !p.deleted) kill('points', p.id);
    } else if (tt === 'gradebooks') {
      for (const g of state.tables.grades.values()) if (g.gradebook_id === rid && !g.deleted) kill('grades', g.id);
    } else if (tt === 'activities') {
      for (const m of state.tables.activity_marks.values()) if (m.activity_id === rid && !m.deleted) kill('activity_marks', m.id);
    }
  };
  for (const id of ids) cascade(t, id);
  changed();
  return snap;
}

// ------------------------------------------------------------------ الإعدادات
export function useSettings(): Settings {
  useDBVersion();
  return state.settings;
}

export function getSettings(): Settings {
  return state.settings;
}

export function setSettings(patch: Partial<Omit<Settings, 'updated_at'>>) {
  state.settings = {
    ...state.settings,
    ...patch,
    prefs: { ...state.settings.prefs, ...(patch.prefs ?? {}) },
    updated_at: stamp(state.settings),
  };
  state.settingsDirty = true;
  settingsWrite = true;
  schedulePersist();
  changed();
}

/** يعدّل بعض التفضيلات فوق آخر نسخة محفوظة (لا فوق نسخة قديمة التُقطت عند الرسم) */
export function setPrefs(patch: Partial<Prefs>) {
  setSettings({ prefs: { ...state.settings.prefs, ...patch } });
}

// ------------------------------------------------------------------ تفضيلات محلية (لا تُزامَن)
// آخر شعبة فُتحت… أشياء تخص هذا الجهاز فقط: لا تغيّر وقت تعديل الإعدادات ولا تُرفع للسحابة
export function getLocal(key: string): string | null {
  return local[key] ?? (key === 'lastSection' ? state.settings.prefs.lastSection ?? null : null);
}
export function setLocal(key: string, value: string | null) {
  local = { ...local, [key]: value };
  AsyncStorage.setItem(LOCAL_KEY, JSON.stringify(local)).catch(() => {});
}

export function getTimetable(): TimetableConfig {
  return state.settings.timetable ?? DEFAULT_TIMETABLE;
}

// ------------------------------------------------------------------ للمزامنة
export const syncState = {
  dirtyIds: (t: TableName) => [...state.dirty[t]],
  rowsByIds<K extends TableName>(t: K, ids: string[]): TableRow[K][] {
    const out: TableRow[K][] = [];
    for (const id of ids) {
      const r = state.tables[t].get(id);
      if (r) out.push(r);
    }
    return out;
  },
  /** بعد رفع ناجح: نزيل علامة «بحاجة لرفع» عن السجلات التي لم تتغير أثناء الرفع */
  markClean(t: TableName, sent: Base[]) {
    for (const r of sent) {
      const cur = state.tables[t].get(r.id);
      if (cur && cur.updated_at === r.updated_at) state.dirty[t].delete(r.id);
    }
    schedulePersist(t, sent.map((r) => r.id));
  },
  /** يدمج سجلات من الخادم (آخر تعديل يفوز). يُرجع عدد ما تغيّر */
  applyRemote<K extends TableName>(t: K, rows: TableRow[K][]): number {
    let n = 0;
    const m = state.tables[t];
    const ids: string[] = [];
    for (const r of rows) {
      const cur = m.get(r.id);
      // سجل بلا تعديل محلي معلّق: نسخة الخادم هي الصحيحة ولو كان وقتها أقدم (جهاز ساعته متقدمة ختم وقتاً في المستقبل)
      const clean = !state.dirty[t].has(r.id);
      if (!cur || (clean ? Date.parse(r.updated_at) !== Date.parse(cur.updated_at) : Date.parse(r.updated_at) > Date.parse(cur.updated_at))) {
        // دمج لا استبدال: خادم لم يُرقَّ بعد لا يرسل الأعمدة الجديدة (المادة)، فلا تُمسح من الجهاز
        m.set(r.id, cur ? { ...cur, ...r } : r);
        state.dirty[t].delete(r.id);
        ids.push(r.id);
        n++;
      }
    }
    if (n) { schedulePersist(t, ids); emit(); }
    return n;
  },
  settingsDirty: () => state.settingsDirty,
  markSettingsClean(at: string) {
    if (state.settings.updated_at === at) { state.settingsDirty = false; settingsWrite = true; schedulePersist(); }
  },
  applyRemoteSettings(s: Partial<Settings> & { updated_at: string }) {
    const same = Date.parse(s.updated_at) === Date.parse(state.settings.updated_at);
    if (state.settingsDirty ? Date.parse(s.updated_at) <= Date.parse(state.settings.updated_at) : same && !!state.settings.profile) return false;
    state.settings = {
      profile: s.profile ?? state.settings.profile,
      timetable: s.timetable ?? state.settings.timetable,
      prefs: { ...DEFAULT_PREFS, ...(s.prefs ?? {}) },
      updated_at: s.updated_at,
    };
    state.settingsDirty = false;
    settingsWrite = true;
    schedulePersist();
    emit();
    return true;
  },
  /**
   * أول مزامنة لهذا الحساب على هذا الجهاز: ما في السحابة هو الأصل، وما أُدخل على الجهاز يملأ الناقص فقط
   * (كي لا يمسح جهاز جديد جدول المدرس وحد نجاحه ومدرسته).
   */
  mergeFirstSettings(remote: { profile?: unknown; timetable?: unknown; prefs?: unknown; updated_at: string }) {
    const cur = state.settings;
    const rp = (remote.profile ?? {}) as Record<string, unknown>;
    const filled = Object.fromEntries(Object.entries(rp).filter(([, v]) => v !== '' && v != null));
    const profile = remote.profile || cur.profile ? { ...(cur.profile ?? { name: '', school: '', subject: '', governorate: '', gender: 'm' }), ...filled } as TeacherProfile : null;
    state.settings = {
      profile,
      timetable: (remote.timetable as TimetableConfig | null) ?? cur.timetable,
      prefs: { ...cur.prefs, ...((remote.prefs as Partial<Prefs> | null) ?? {}) },
      updated_at: stamp(remote),
    };
    state.settingsDirty = true;
    settingsWrite = true;
    schedulePersist();
    emit();
  },
  /** جداول تحتاج سحباً كاملاً (قطعة تالفة على الجهاز) */
  repull: () => [...repullTables()],
  clearRepull() { if (local[REPULL]) setLocal(REPULL, null); },
  /** هل يُحفظ هذا الجدول على الجهاز؟ (جدول تعذّرت قراءته لا يُكتب، فلا يتقدم مؤشر سحبه) */
  persistable: (t: TableName) => !blocked && !lockedTables.has(t),
  /** بعد ترقية الخادم: يُرفع ما كان على الجهاز فقط (الجداول الجديدة، والسجلات التي تحمل مادة) */
  markNewSchemaDirty() {
    for (const t of SYNC_TABLES) {
      const isNew = NEW_TABLES.includes(t);
      const ids: string[] = [];
      for (const row of (state.tables[t] as Map<string, Base>).values()) if (isNew || usesNewColumns(t, row)) ids.push(row.id);
      if (!ids.length) continue;
      for (const id of ids) state.dirty[t].add(id);
      schedulePersist(t, ids);
    }
  },
  /** يعلّم كل البيانات «بحاجة لرفع» (أول دخول بحساب جديد) */
  markAllDirty() {
    for (const t of SYNC_TABLES) { for (const id of state.tables[t].keys()) state.dirty[t].add(id); markPending(t); }
    state.settingsDirty = true;
    settingsWrite = true;
    schedulePersist();
  },
  pendingCount(): number {
    return SYNC_TABLES.reduce((n, t) => n + state.dirty[t].size, 0) + (state.settingsDirty ? 1 : 0);
  },
};

/** قبل المسح: توقف أي مزامنة جارية (تسجّلها sync.ts) كي لا تكتب في البيانات الممسوحة */
const beforeWipe = new Set<() => Promise<void> | void>();
export function onBeforeWipe(fn: () => Promise<void> | void) {
  beforeWipe.add(fn);
  return () => { beforeWipe.delete(fn); };
}

/** يمسح كل البيانات من الهاتف. full: مسح صريح من المدرس، يشمل النسخ الخام المحفوظة من قطع تالفة */
export async function wipeLocal(full = false) {
  await Promise.all([...beforeWipe].map((f) => Promise.resolve(f()).catch(() => {})));
  state.tables = emptyTables();
  for (const t of SYNC_TABLES) state.dirty[t] = new Set();
  state.settings = { profile: null, timetable: null, prefs: DEFAULT_PREFS, updated_at: new Date(0).toISOString() };
  state.settingsDirty = false;
  // لقطة الويدجت ومؤشرات المزامنة أيضاً: بعد المسح يُسحب كل شيء من الخادم من جديد عند الدخول
  const keys = await bigStore.getAllKeys().catch(() => [] as readonly string[]);
  const syncKeys = keys.filter((k) => k.startsWith('nahj.sync.'));
  const bucketKeys = keys.filter((k) => k.startsWith('nahj.b.') || k.startsWith('nahj.cloudBackup.') || (full && k.startsWith('nahj.corrupt.')));
  await flushing;
  pendingWrites.clear();
  settingsWrite = false;
  lockedTables.clear();
  local = {};
  if (health.error === 'read') setHealth({ error: null });
  legacyToRemove.clear();
  await bigStore.multiRemove([...SYNC_TABLES.map(KEY), DIRTY_KEY, SETTINGS_KEY, LOCAL_KEY, 'nahj.widget.snapshot', ...syncKeys, ...bucketKeys]);
  emit();
}

// ------------------------------------------------------------------ النسخ الاحتياطي
export interface Backup {
  app: 'nahj';
  version: 1;
  exported_at: string;
  settings: Settings;
  /** في النسخة الجانبية لحساب خرج: هل كانت إعداداته معدّلة ولم تُرفع؟ */
  settings_dirty?: boolean;
  tables: { [K in TableName]?: TableRow[K][] };
}

/** includeDeleted: مع علامات الحذف (لحفظ تغييرات حساب لم تُرفع بعد، كي لا يعود المحذوف) */
export function exportBackup(includeDeleted = false): Backup {
  return {
    app: 'nahj',
    version: 1,
    exported_at: nowIso(),
    settings: state.settings,
    ...(includeDeleted ? { settings_dirty: state.settingsDirty } : {}),
    tables: Object.fromEntries(SYNC_TABLES.map((t) => [t, all(t, includeDeleted)])) as Backup['tables'],
  };
}

/**
 * يستورد نسخة احتياطية.
 *  - merge (داخلي): الأحدث من كل سجل يفوز.
 *  - restore (يختاره المدرس): كل سجل في النسخة يعود كما كان فيها — حتى المحذوف بعدها أو المعدَّل خطأً —
 *    ويُختم بوقت الآن كي يغلب علامة الحذف عند المزامنة. ما أُضيف بعد النسخة يبقى كما هو.
 */
export function importBackup(b: Backup, mode: 'merge' | 'restore' = 'merge'): number {
  if (!b || b.app !== 'nahj' || !b.tables) throw new Error('هذا الملف ليس نسخة احتياطية من نَهج');
  let n = 0;
  const now = Date.now();
  for (const t of SYNC_TABLES) {
    const rows = (b.tables[t] ?? []) as Base[];
    const m = state.tables[t] as Map<string, Base>;
    for (const r of rows) {
      if (!r?.id) continue;
      const cur = m.get(r.id);
      if (mode === 'restore') {
        if (r.deleted) continue;
        if (cur && !cur.deleted && JSON.stringify({ ...cur, updated_at: '' }) === JSON.stringify({ ...r, updated_at: '' })) continue;
        m.set(r.id, { ...r, updated_at: stamp(cur ?? r, now) });
        state.dirty[t].add(r.id);
        n++;
      } else if (!cur || Date.parse(r.updated_at) >= Date.parse(cur.updated_at)) {
        m.set(r.id, r);
        state.dirty[t].add(r.id);
        n++;
      }
    }
    markPending(t);
  }
  if (b.settings && (mode === 'restore' || !state.settings.profile || Date.parse(b.settings.updated_at) > Date.parse(state.settings.updated_at))) {
    state.settings = { ...b.settings, prefs: { ...DEFAULT_PREFS, ...(b.settings.prefs ?? {}) }, updated_at: b.settings_dirty === false ? b.settings.updated_at : stamp(state.settings) };
    state.settingsDirty = b.settings_dirty !== false;
    settingsWrite = true;
  }
  schedulePersist();
  changed();
  return n;
}
