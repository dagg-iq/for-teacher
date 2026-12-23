/** قراءة جدول من تخزين نسخة الويب: القطع في IndexedDB (nahj/kv)، وما حُفظ لحظة الإغلاق في localStorage أحدث منها */
exports.readTable = (page, table, withDeleted = false) => page.evaluate(async ({ table, withDeleted }) => {
  const d = await new Promise((ok, no) => { const r = indexedDB.open('nahj', 1); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onupgradeneeded = () => r.result.createObjectStore('kv'); });
  const get = (k) => new Promise((ok, no) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result ?? null); r.onerror = () => no(r.error); });
  const out = [];
  for (let b = 0; b < 16; b++) {
    const k = `nahj.b.${table}.${b}`;
    out.push(...(JSON.parse(localStorage.getItem(k) ?? (await get(k)) ?? 'null')?.rows ?? []));
  }
  d.close();
  return withDeleted ? out : out.filter((r) => !r.deleted);
}, { table, withDeleted });
