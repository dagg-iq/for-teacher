/**
 * تخزين الحاسوب والمتصفح. قطع الجداول في IndexedDB (بلا حد عملي)، والمفاتيح الصغيرة تبقى في localStorage.
 *  - الترحيل: قطعة موجودة في localStorage (نسخة سابقة، أو حفظ لحظة إغلاق النافذة) هي الأحدث دائماً:
 *    تُنقل إلى IndexedDB عند الفتح، ولا تُحذف من مكانها إلا بعد نجاح النقل.
 *  - إن تعذّر فتح IndexedDB بعد أن صارت البيانات فيه نرمي خطأً (فيتوقف الحفظ وينبَّه المدرس) ولا نبدأ بقاعدة فارغة.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const BIG = /^nahj\.(b|corrupt|parked)\./;
const FLAG = 'nahj.idb';
const STORE = 'kv';

function openDb(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open('nahj', 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error ?? new Error('IndexedDB'));
    r.onblocked = () => no(new Error('IndexedDB blocked'));
  });
}

/** معاملة كتابة واحدة: كلها أو لا شيء */
function write(d: IDBDatabase, fn: (s: IDBObjectStore) => void): Promise<void> {
  return new Promise((ok, no) => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.oncomplete = () => ok();
    tx.onerror = () => no(tx.error ?? new Error('IndexedDB write'));
    tx.onabort = () => no(tx.error ?? new Error('IndexedDB write'));
    fn(tx.objectStore(STORE));
  });
}
function read<T>(d: IDBDatabase, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, no) => {
    const r = fn(d.transaction(STORE, 'readonly').objectStore(STORE));
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error ?? new Error('IndexedDB read'));
  });
}

let opening: Promise<IDBDatabase | null> | null = null;
/** null = المتصفح بلا IndexedDB (تصفح خاص قديم): نبقى على localStorage */
function db(): Promise<IDBDatabase | null> {
  opening ??= (async () => {
    let d: IDBDatabase;
    try {
      d = await openDb();
    } catch (e) {
      if (localStorage.getItem(FLAG)) { opening = null; throw e; }
      return null;
    }
    d.onclose = () => { opening = null; };
    const pending = Object.keys(localStorage).filter((k) => BIG.test(k));
    if (pending.length) {
      const pairs = pending.map((k) => [k, localStorage.getItem(k) ?? ''] as const);
      await write(d, (s) => { for (const [k, v] of pairs) s.put(v, k); });
    }
    localStorage.setItem(FLAG, '1');
    for (const k of pending) localStorage.removeItem(k);
    return d;
  })().catch((e) => { opening = null; throw e; });
  return opening;
}

export const bigStore = {
  async getAllKeys(): Promise<readonly string[]> {
    const d = await db();
    const small = await AsyncStorage.getAllKeys();
    if (!d) return small;
    return [...new Set([...small, ...(await read(d, (s) => s.getAllKeys())).map(String)])];
  },
  async getItem(k: string): Promise<string | null> {
    const d = BIG.test(k) ? await db() : null;
    return d ? ((await read(d, (s) => s.get(k))) as string | undefined) ?? null : AsyncStorage.getItem(k);
  },
  setItem(k: string, v: string): Promise<void> { return bigStore.multiSet([[k, v]]); },
  removeItem(k: string): Promise<void> { return bigStore.multiRemove([k]); },
  async multiSet(pairs: [string, string][]): Promise<void> {
    const big = pairs.filter(([k]) => BIG.test(k));
    const small = pairs.filter(([k]) => !BIG.test(k));
    const d = big.length ? await db() : null;
    if (d) {
      await write(d, (s) => { for (const [k, v] of big) s.put(v, k); });
      // حفظ إغلاق ألغاه المدرس (بقي في الصفحة): ما كُتب الآن أحدث منه
      for (const [k] of big) localStorage.removeItem(k);
    } else if (big.length) await AsyncStorage.multiSet(big);
    if (small.length) await AsyncStorage.multiSet(small);
  },
  async multiRemove(keys: string[]): Promise<void> {
    const big = keys.filter((k) => BIG.test(k));
    const d = big.length ? await db() : null;
    if (d) await write(d, (s) => { for (const k of big) s.delete(k); });
    await AsyncStorage.multiRemove(keys);
  },
  /** الكتابة في IndexedDB قد لا تكتمل عند إغلاق النافذة: نضع القطع المعلقة في localStorage فوراً، وتُنقل عند الفتح */
  saveNow(pairs: [string, string][]): void {
    for (const [k, v] of pairs) { try { localStorage.setItem(k, v); } catch { /* ممتلئ */ } }
  },
};
