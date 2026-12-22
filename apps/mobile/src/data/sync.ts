/**
 * محرك المزامنة مع Supabase.
 * يرفع ما تغيّر على الهاتف ثم يسحب ما تغيّر على الخادم (synced_at يضبطه الخادم).
 * يعمل عند فتح التطبيق، وعند العودة إليه، وبعد كل تعديل بثوانٍ، ويدوياً من «الحساب».
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { chunk, fromServerRow, isMissingSchema, NEW_TABLES, splitByNewColumns, SYNC_TABLES, toServerRow, type Base, type TableName, type TableRow } from '@nahj/shared';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { SYNC_BACKEND } from '@/lib/config';
import { isOnline, onConnectivity } from '@/lib/online';
import { isConfigured, supabase } from '@/lib/supabase';
import { backend } from './backends';
import { maybeAutoBackup } from './cloud-backup';
import { flush, getSettings, onBeforeWipe, onLocalChange, syncState } from './db';

export type AccountStatus = 'pending' | 'approved' | 'suspended' | 'rejected';
/** waiting: الحساب لم يُفعّله المدير بعد (أو موقوف) — البيانات تبقى على الجهاز حتى التفعيل */
export type SyncStatus = { state: 'off' | 'idle' | 'syncing' | 'error' | 'waiting' | 'offline'; lastSync: string | null; error?: string; pending: number; account?: AccountStatus;
  /** الخادم أقدم من التطبيق: النشاطات والمواد الإضافية تبقى على الجهاز وتُرفع وحدها بعد ترقيته */
  legacy?: boolean };

let status: SyncStatus = { state: isConfigured ? 'idle' : 'off', lastSync: null, pending: 0 };
const listeners = new Set<() => void>();
const set = (s: Partial<SyncStatus>) => { status = { ...status, ...s, pending: syncState.pendingCount() }; listeners.forEach((l) => l()); };

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => status, () => status);
}

const CURSOR = 'nahj.sync.cursor';
const LAST = 'nahj.sync.last';
/** إعدادات الجهاز مبنية على إعدادات هذا الحساب (فتُرفع مباشرة) */
export const SETTINGS_KNOWN = 'nahj.sync.settings';


let running: Promise<void> | null = null;
let again = false;
let userId: string | null = null;
/** يتغير عند الخروج أو تبديل الحساب: أي مزامنة قديمة جارية تتوقف قبل أن تكتب شيئاً */
let generation = 0;
class Stale extends Error {}

// المسح المحلي (خروج مع حذف، أو «مسح نهائياً»): نُبطل المزامنة الجارية وننتظر توقفها قبل المسح
onBeforeWipe(async () => {
  generation++;
  const r = running;
  if (r) await Promise.race([r.catch(() => {}), new Promise((ok) => setTimeout(ok, 5000))]);
});

export function syncNow(): Promise<void> {
  if (!isConfigured || !userId) return Promise.resolve();
  if (!isOnline()) { set({ state: 'offline', error: undefined }); return Promise.resolve(); }
  // طلب أثناء مزامنة جارية: تعديل لم تره الدورة الحالية، فتعقبها دورة ثانية
  if (running) { again = true; return running; }
  const uid = userId;
  const p = (async () => {
    do { again = false; await run(); } while (again && userId === uid && status.state === 'idle');
  })().finally(() => { if (running === p) running = null; });
  running = p;
  return p;
}

async function run() {
  const uid = userId;
  if (!uid) return;
  const gen = generation;
  const alive = () => { if (gen !== generation || userId !== uid) throw new Stale(); };
  set({ state: 'syncing', error: undefined });
  try {
    // ٠) هل فعّل المدير الحساب؟ (بلا تفعيل يرفض الخادم كل شيء، فلا نحاول)
    const account = await accountStatus(uid);
    alive();
    if (account !== 'approved') {
      set({ state: 'waiting', account, error: undefined });
      if (account === 'pending') requestAccess(uid);
      return;
    }
    set({ account });
    // هل رُقّيت قاعدة البيانات إلى مخطط هذه النسخة؟ (التطبيق والخادم يُنشران كلٌّ على حدة)
    const legacy = !(await modernServer(uid, alive));
    alive();
    set({ legacy });
    const tables = legacy ? SYNC_TABLES.filter((t) => !NEW_TABLES.includes(t)) : SYNC_TABLES;
    const cursor: Record<string, string> = JSON.parse((await AsyncStorage.getItem(`${CURSOR}.${uid}`)) || '{}');
    for (const t of syncState.repull()) delete cursor[t];

    // ١) الإعدادات — أول مزامنة على هذا الجهاز: نقرأ السحابة قبل أن نكتب فوقها
    const firstTime = !Object.keys(cursor).length && (await AsyncStorage.getItem(`${SETTINGS_KNOWN}.${uid}`)) !== '1';
    if (firstTime && syncState.settingsDirty()) {
      const r = await backend.pullSettings(uid);
      alive();
      if (r) syncState.mergeFirstSettings(r);
    }
    if (syncState.settingsDirty()) {
      const s = getSettings();
      await backend.pushSettings(uid, { profile: s.profile, timetable: s.timetable, prefs: s.prefs, updated_at: s.updated_at });
      alive();
      syncState.markSettingsClean(s.updated_at);
    }

    // ٢) الرفع: الآباء قبل الأبناء. صفّ يرفضه الخادم لا يوقف البقية: يُعزل ويبقى «بحاجة لرفع» ويُبلَّغ عنه
    const rejected: { table: TableName; count: number; msg: string }[] = [];
    for (const t of tables) {
      const ids = syncState.dirtyIds(t);
      if (!ids.length) continue;
      for (const part of chunk(ids, 400)) {
        for (const rows of splitByNewColumns(t, syncState.rowsByIds(t, part) as Base[])) {
          const bad = await pushIsolating(t, rows, uid, alive, legacy);
          if (bad.length) rejected.push({ table: t, count: bad.length, msg: bad[0].msg });
        }
      }
    }

    // ٣) السحب
    const sRow = await backend.pullSettings(uid);
    alive();
    if (sRow) syncState.applyRemoteSettings(sRow as never);
    if (firstTime) await AsyncStorage.setItem(`${SETTINGS_KNOWN}.${uid}`, '1');
    alive();

    for (const t of tables) {
      let since = cursor[t] ?? '1970-01-01T00:00:00Z';
      for (let page = 0; page < 50; page++) {
        // الصفحة الأولى تتداخل ١٠ ثوانٍ مع السحب السابق (معاملات انتهت متأخرة) — الدمج لا يتأثر بالتكرار
        const from = page === 0 && cursor[t] ? new Date(Date.parse(since) - 10000).toISOString() : since;
        const data = await backend.pull(t, from, 1000);
        alive();
        if (!data?.length) break;
        syncState.applyRemote(t as TableName, data.map((r) => fromServerRow<Base>(r as Record<string, unknown>)) as TableRow[TableName][]);
        since = String((data[data.length - 1] as { synced_at: string }).synced_at);
        cursor[t] = since;
        if (data.length < 1000) break;
      }
    }
    alive();
    // المؤشر يتقدم فقط بعد أن كُتب ما سُحب على الجهاز، وإلا لن يُسحب مرة أخرى أبداً
    await flush();
    alive();
    for (const t of tables) if (!syncState.persistable(t)) delete cursor[t];
    await AsyncStorage.setItem(`${CURSOR}.${uid}`, JSON.stringify(cursor));
    syncState.clearRepull();
    const at = new Date().toISOString();
    await AsyncStorage.setItem(LAST, at);
    if (rejected.length) {
      const n = rejected.reduce((a, r) => a + r.count, 0);
      const text = `تعذّر رفع ${n} سجل (${rejected.map((r) => `${TABLE_LABEL[r.table]} ${r.count}`).join('، ')}) — ${rejected[0].msg}`;
      set({ state: 'error', lastSync: at, error: text });
      reportError(uid, text);
    } else {
      set({ state: 'idle', lastSync: at });
      reportError(uid, null);
    }
    // لقطة يومية كاملة في Supabase Storage (بعد السحب، فهي تحوي كل بيانات الحساب)
    maybeAutoBackup(uid);
  } catch (e) {
    if (e instanceof Stale) return;
    const msg = errText(e);
    const offline = /fetch|network|timeout|abort/i.test(msg) || !isOnline();
    set(offline ? { state: 'offline', error: undefined } : { state: 'error', error: msg });
    if (!offline && userId) reportError(userId, msg);
  }
}

const TABLE_LABEL: Record<TableName, string> = {
  classes: 'الصفوف', sections: 'الشعب', students: 'الطلاب', gradebooks: 'السجلات', grades: 'الدرجات',
  attendance: 'الحضور', slots: 'الجدول', tasks: 'المهام', lesson_plans: 'التحضير', student_notes: 'الملاحظات',
  exams: 'أوراق الأسئلة', bank_items: 'بنك الأسئلة',
  activities: 'النشاطات', activity_marks: 'درجات النشاطات', points: 'نقاط المشاركة',
};

/**
 * يفحص مرة واحدة لكل حساب أن الخادم يعرف جداول النشاطات. قبل الترقية: وضع قديم (تُزامَن البيانات القديمة كالمعتاد).
 * عند أول نجاح: يُعلَّم «بحاجة لرفع» كل ما بقي على الجهاز فقط. لا نُبقي الصفوف معلّقة في الوضع القديم،
 * وإلا دارت المزامنة على نفسها (رفع ← إشعار فوري ← رفع…).
 */
const SCHEMA = 'nahj.sync.schema12';
async function modernServer(uid: string, alive: () => void): Promise<boolean> {
  const key = `${SCHEMA}.${uid}`;
  if ((await AsyncStorage.getItem(key)) !== '1') {
    try {
      await backend.pull('activities', new Date().toISOString(), 1);
    } catch (e) {
      if (isMissingSchema(e)) return false;
      throw e;
    }
    alive();
    syncState.markNewSchemaDirty();
    await AsyncStorage.setItem(key, '1');
  }
  openNewTables?.();
  return true;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
const isNetwork = (e: unknown) => /fetch|network|timeout|abort/i.test(errText(e));

/**
 * يرفع دفعة؛ إن رفضها الخادم يقسمها نصفين حتى يجد الصفوف المرفوضة بعينها، فتُرفع البقية.
 * أخطاء الشبكة لا تُقسَّم (تُرمى لتتوقف المزامنة وتعاد لاحقاً).
 */
async function pushIsolating(t: TableName, rows: Base[], uid: string, alive: () => void, legacy = false): Promise<{ id: string; msg: string }[]> {
  try {
    await backend.push(t, rows.map((r) => toServerRow(r, uid, t, { legacy })));
    alive();
    syncState.markClean(t, rows);
    return [];
  } catch (e) {
    if (e instanceof Stale || isNetwork(e)) throw e;
    // خطأ دخول/صلاحية يخص الدفعة كلها (رمز منتهٍ، حساب غير مفعّل): لا نقسّم الدفعة إلى مئات الطلبات
    if (isAuthError(e)) throw e;
    alive();
    if (rows.length === 1) {
      console.warn('[sync] rejected', t, rows[0].id, errText(e));
      return [{ id: rows[0].id, msg: errText(e) }];
    }
    const mid = Math.ceil(rows.length / 2);
    return [...await pushIsolating(t, rows.slice(0, mid), uid, alive, legacy), ...await pushIsolating(t, rows.slice(mid), uid, alive, legacy)];
  }
}

function isAuthError(e: unknown): boolean {
  const o = e as { code?: string; status?: number; message?: string } | null;
  const m = `${o?.code ?? ''} ${o?.message ?? errText(e)}`;
  // ملاحظة: 42501/403 (رفض صلاحية الصف) قد يخص صفاً واحداً (نسخة حساب آخر) فيبقى التقسيم له
  return o?.status === 401 || /PGRST30[0-3]|JWT|jwt expired|invalid token/i.test(m);
}

/** آخر خطأ مزامنة يُحفظ في حساب المدرّس (يراه المدير في لوحة الإدارة) — مرة عند كل تغيّر فقط */
let reported: string | null | undefined;
function reportError(uid: string, msg: string | null) {
  if (SYNC_BACKEND !== 'supabase' || reported === msg) return;
  reported = msg;
  supabase.rpc('report_sync_error', { msg: msg ?? '' }).then(({ error }) => { if (error) reported = undefined; }, () => { reported = undefined; });
  void uid;
}

/** حالة الحساب عند المدير. خادم أقدم بلا جدول teacher_accounts، أو خادم Oracle: مفعّل */
async function accountStatus(uid: string): Promise<AccountStatus> {
  if (SYNC_BACKEND !== 'supabase') return 'approved';
  const { data, error } = await supabase.from('teacher_accounts').select('status').eq('id', uid).maybeSingle();
  if (error) {
    if (/teacher_accounts|schema cache|does not exist/i.test(error.message)) return 'approved';
    throw error;
  }
  return ((data as { status?: AccountStatus } | null)?.status) ?? 'pending';
}

/** يُشعر المدير بطلب الحساب (مرة واحدة؛ الخادم يتجاهل التكرار) */
const requested = new Set<string>();
function requestAccess(uid: string) {
  if (requested.has(uid)) return;
  requested.add(uid);
  supabase.functions.invoke('access-request', { body: {} }).catch(() => { requested.delete(uid); });
}

let timer: ReturnType<typeof setTimeout> | null = null;

/**
 * مزامنة فورية: أي تغيّر على الخادم في بيانات هذا المدرّس (من جهاز آخر) يُطلق سحباً خلال ثانيتين.
 * يحترم RLS (لا تصل إلا صفوف المدرّس نفسه). بلا اتصال مباشر: تبقى المزامنة الدورية وعند فتح التطبيق.
 */
let openNewTables: (() => void) | null = null;
function listenLive(uid: string): () => void {
  if (SYNC_BACKEND !== 'supabase') return () => {};
  let t: ReturnType<typeof setTimeout> | null = null;
  const poke = () => {
    if (t) clearTimeout(t);
    t = setTimeout(() => { syncNow(); }, 2000);
  };
  const open = (name: string, tables: readonly string[]) => {
    let ch = supabase.channel(name);
    for (const table of tables) ch = ch.on('postgres_changes' as never, { event: '*', schema: 'public', table, filter: `owner_id=eq.${uid}` } as never, poke as never);
    ch.subscribe();
    return ch;
  };
  const channels = [open(`nahj-sync-${uid}`, [...SYNC_TABLES.filter((t) => !NEW_TABLES.includes(t)), 'teacher_settings'])];
  // جداول النشاطات في قناة ثانية تُفتح بعد التأكد من وجودها: جدول ناقص قد يُسقط القناة كلها
  openNewTables = () => { openNewTables = null; channels.push(open(`nahj-sync2-${uid}`, NEW_TABLES)); };
  // على الحاسوب: الرجوع لنافذة التطبيق يزامن فوراً
  const onFocus = () => { syncNow(); };
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('focus', onFocus);
  return () => {
    if (t) clearTimeout(t);
    openNewTables = null;
    for (const ch of channels) supabase.removeChannel(ch).catch(() => {});
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('focus', onFocus);
  };
}

/** يبدأ المزامنة التلقائية لمستخدم (ويوقفها عند الخروج) */
export function startSync(uid: string | null): () => void {
  generation++;
  userId = uid;
  if (!isConfigured) return () => {};
  if (!uid) { set({ state: 'idle', account: undefined }); return () => {}; }
  AsyncStorage.getItem(LAST).then((v) => v && set({ lastSync: v })).catch(() => {});
  const offLive = listenLive(uid);
  syncNow();
  const offChange = onLocalChange(() => {
    set({});
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { syncNow(); }, 4000);
  });
  const sub = AppState.addEventListener('change', (s) => { if (s === 'active') syncNow(); });
  const interval = setInterval(() => { syncNow(); }, 5 * 60 * 1000);
  // عودة الإنترنت: رفع ما تغيّر بلا اتصال فوراً
  const offNet = onConnectivity((on) => { if (on) syncNow(); });
  return () => {
    offChange();
    offLive();
    offNet();
    sub.remove();
    clearInterval(interval);
    if (timer) clearTimeout(timer);
    userId = null;
    generation++;
    running = null;
  };
}
