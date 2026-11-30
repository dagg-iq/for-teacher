/**
 * حالة الاتصال بالإنترنت. التطبيق يعمل كاملاً بلا إنترنت (البيانات على الجهاز)،
 * وعند عودة الاتصال تُرفع التغييرات فوراً (انظر sync.ts).
 */
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

type NW = typeof import('expo-network');
let nw: NW | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  nw = Platform.OS === 'web' ? null : (require('expo-network') as NW);
} catch {
  nw = null;
}

let online = true;
const listeners = new Set<(on: boolean) => void>();
const subs = new Set<() => void>();

function set(on: boolean) {
  if (on === online) return;
  online = on;
  listeners.forEach((l) => l(on));
  subs.forEach((s) => s());
}

let started = false;
function start() {
  if (started) return;
  started = true;
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return;
    online = typeof navigator === 'undefined' || navigator.onLine !== false;
    window.addEventListener('online', () => set(true));
    window.addEventListener('offline', () => set(false));
    return;
  }
  if (!nw) return;
  const apply = (s: { isConnected?: boolean | null; isInternetReachable?: boolean | null }) =>
    set(s.isConnected !== false && s.isInternetReachable !== false);
  nw.getNetworkStateAsync().then(apply).catch(() => {});
  nw.addNetworkStateListener(apply);
}

export function isOnline(): boolean { start(); return online; }

/** يُستدعى عند كل تغيّر (true = عاد الاتصال) */
export function onConnectivity(cb: (on: boolean) => void): () => void {
  start();
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export function useOnline(): boolean {
  start();
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => online, () => online);
}
