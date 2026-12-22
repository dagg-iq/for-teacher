import type { Session } from '@supabase/supabase-js';
import { backend } from '@/data/backends';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { exportBackup, flush, importBackup, syncState, wipeLocal, type Backup } from '@/data/db';
import { SETTINGS_KNOWN, syncNow, type AccountStatus } from '@/data/sync';
import { bigStore } from './bigstore';
import { toast } from './toast';
import { IS_DESKTOP, SYNC_BACKEND } from './config';
import { onConnectivity } from './online';
import { unregisterDevice } from './push';
import { isConfigured, supabase } from './supabase';

WebBrowser.maybeCompleteAuthSession();

/** حالة الحساب عند الإدارة؛ unknown = لم نستطع التحقق بعد (بلا إنترنت ولا نسخة محفوظة) */
export type GateStatus = AccountStatus | 'unknown' | 'loading';

interface AuthValue {
  ready: boolean;
  session: Session | null;
  /** حالة الحساب: التطبيق لا يُفتح إلا للحساب المفعّل */
  status: GateStatus;
  /** يعيد التحقق من حالة الحساب الآن */
  checkStatus: () => Promise<void>;
  email: string | null;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<'signed-in' | 'confirm'>;
  signInWithGoogle: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  /** wipe: يمسح بيانات الهاتف أيضاً */
  signOut: (wipe?: boolean) => Promise<void>;
  /** يحذف الحساب وكل بياناته من السحابة نهائياً */
  deleteAccount: () => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);
const OWNER = 'nahj.owner';

export const authRedirectUrl = () => Linking.createURL('auth-callback');

const exchanges = new Map<string, Promise<void>>();
export function exchangeCode(code: string): Promise<void> {
  let p = exchanges.get(code);
  if (!p) {
    p = (async () => {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        const { data } = await supabase.auth.getSession();
        if (!data.session) throw new Error(error.message);
      }
    })();
    exchanges.set(code, p);
  }
  return p;
}

/**
 * ربط بيانات الهاتف بالحساب:
 *  - أول دخول على هذا الهاتف: كل ما أُدخل بلا حساب يُرفع إلى الحساب.
 *  - دخول بحساب مختلف عن صاحب البيانات: تُمسح بيانات الحساب السابق من الهاتف، لكن ما لم يُرفع منها بعد
 *    يُحفظ نسخةً جانبية باسم ذلك الحساب، ويُستعاد ويُرفع تلقائياً حين يدخل صاحبه مرة أخرى.
 */
const PARKED = (uid: string) => `nahj.parked.${uid}`;
/** يحفظ ما لم يُرفع نسخةً جانبية ويتأكد أنها كُتبت. إن فشل الحفظ يرمي خطأً: لا يجوز المسح بعده */
async function park(owner: string) {
  if (syncState.pendingCount() === 0) return;
  const raw = JSON.stringify(exportBackup(true));
  await bigStore.setItem(PARKED(owner), raw);
  if ((await bigStore.getItem(PARKED(owner)))?.length !== raw.length) throw new Error('park');
}
const CANT_PARK = 'على هذا الجهاز تغييرات لم تُرفع بعد، وتعذّر حفظ نسخة منها (المساحة ممتلئة؟). لم نمسح شيئاً.';

/** يُنفَّذ واحداً بعد الآخر: فتح التطبيق وإشعار الدخول قد يصلان معاً، والمسح مرتين يضيّع ما استُعيد بينهما */
let claiming: Promise<void> = Promise.resolve();
function claimLocalData(userId: string): Promise<void> {
  const p = claiming.then(() => doClaim(userId));
  claiming = p.catch(() => {});
  return p;
}

async function doClaim(userId: string) {
  // خطأ في القراءة يُرمى (لا يُعامَل «بلا صاحب»): وإلا رُفعت بيانات حساب إلى حساب آخر
  const owner = await AsyncStorage.getItem(OWNER);
  if (owner === userId) return;
  if (owner) {
    try { await park(owner); } catch { throw new Error(`${CANT_PARK} ادخل بالحساب السابق أولاً لترفعها.`); }
    await wipeLocal();
  } else {
    syncState.markAllDirty();
  }
  await AsyncStorage.setItem(OWNER, userId);
  // تغييرات هذا الحساب التي لم تُرفع قبل أن يخرج أو يدخل غيره على الهاتف
  const parked = await bigStore.getItem(PARKED(userId)).catch(() => null);
  if (!parked) return;
  let b: Backup;
  try {
    b = JSON.parse(parked) as Backup;
    importBackup(b);
  } catch {
    // نسخة تالفة: تبقى خاماً للاستعادة اليدوية
    await bigStore.setItem(`nahj.corrupt.parked.${userId}.${Date.now()}`, parked).catch(() => {});
    await bigStore.removeItem(PARKED(userId)).catch(() => {});
    return;
  }
  if (b.settings_dirty !== false) await AsyncStorage.setItem(`${SETTINGS_KNOWN}.${userId}`, '1').catch(() => {});
  // لا تُحذف النسخة الجانبية إلا بعد أن كُتب محتواها فعلاً
  await flush().then(() => bigStore.removeItem(PARKED(userId))).catch(() => {});
}

const STATUS = (uid: string) => `nahj.status.${uid}`;

/** دخول جديد (لا جلسة محفوظة عند الفتح): للترحيب «أهلاً بعودتك» مرة واحدة */
let signedInAt = 0;
export function consumeSignIn(): boolean {
  const fresh = Date.now() - signedInAt < 120000;
  signedInAt = 0;
  return fresh;
}

/** حالة الحساب من الخادم (مع نسخة محفوظة للعمل بلا إنترنت بعد أول تفعيل) */
async function fetchStatus(uid: string): Promise<GateStatus> {
  if (SYNC_BACKEND !== 'supabase') return 'approved';
  try {
    const { data, error } = await supabase.from('teacher_accounts').select('status').eq('id', uid).maybeSingle();
    if (error) {
      if (/teacher_accounts|schema cache|does not exist/i.test(error.message)) return 'approved';
      throw error;
    }
    const st = ((data as { status?: AccountStatus } | null)?.status) ?? 'pending';
    await AsyncStorage.setItem(STATUS(uid), st).catch(() => {});
    return st;
  } catch {
    const cached = await AsyncStorage.getItem(STATUS(uid)).catch(() => null);
    return (cached as AccountStatus | null) ?? 'unknown';
  }
}

/**
 * الجلسة المحفوظة على الجهاز كما هي. بلا إنترنت تنتهي صلاحية رمز الدخول (بعد ساعة) ويتعذّر تجديده،
 * فتُرجع getSession «لا جلسة» رغم أن الحساب ما زال مسجّلاً على الهاتف. نعتمد هذه النسخة حتى يعود الاتصال
 * ويُجدَّد الرمز. (عند الخروج أو رفض الخادم للرمز تحذفها Supabase نفسها، فلا تُستعمل.)
 */
async function storedSession(): Promise<Session | null> {
  const key = (supabase.auth as unknown as { storageKey?: string }).storageKey;
  if (!key) return null;
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session | { currentSession?: Session };
    const sess = ('currentSession' in s && s.currentSession ? s.currentSession : s) as Session;
    return sess?.user?.id && sess.refresh_token ? sess : null;
  } catch {
    return null;
  }
}

/** getSession مع حدّ زمني (الشبكة البطيئة أو الواي فاي بلا إنترنت) ثم الرجوع للجلسة المحفوظة */
async function loadSession(): Promise<Session | null> {
  const live = await Promise.race([
    supabase.auth.getSession().then(({ data }) => data.session, () => null),
    new Promise<undefined>((r) => setTimeout(() => r(undefined), 4000)),
  ]);
  return live ?? (await storedSession());
}

type DesktopBridge = { openExternal?: (url: string) => Promise<unknown>; onDeepLink?: (cb: (url: string) => void) => () => void };
const desktop = (): DesktopBridge | null => (IS_DESKTOP ? ((window as unknown as { nahjDesktop?: DesktopBridge }).nahjDesktop ?? null) : null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!isConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<GateStatus>('loading');
  const uid = session?.user.id ?? null;

  const checkStatus = useCallback(async () => {
    if (!uid) return;
    setStatus(await fetchStatus(uid));
  }, [uid]);

  // الحالة: النسخة المحفوظة فوراً ثم من الخادم، وعند العودة للتطبيق، وكل نصف دقيقة أثناء الانتظار
  useEffect(() => {
    if (!uid) { setStatus('loading'); return; }
    let alive = true;
    setStatus('loading');
    AsyncStorage.getItem(STATUS(uid)).then((v) => { if (alive && v) setStatus((cur) => (cur === 'loading' ? (v as AccountStatus) : cur)); }).catch(() => {});
    fetchStatus(uid).then((st) => { if (alive) setStatus(st); });
    const sub = AppState.addEventListener('change', (a) => { if (a === 'active') fetchStatus(uid).then((st) => { if (alive) setStatus(st); }); });
    return () => { alive = false; sub.remove(); };
  }, [uid]);
  useEffect(() => {
    if (!uid || status === 'approved' || status === 'loading') return;
    const t = setInterval(() => { fetchStatus(uid).then(setStatus); }, 30000);
    return () => clearInterval(t);
  }, [uid, status]);

  // الحاسوب: رابط العودة من متصفح النظام بعد الدخول بحساب Google
  useEffect(() => {
    const d = desktop();
    if (!d?.onDeepLink) return;
    return d.onDeepLink((url) => {
      const code = /[?&]code=([^&#]+)/.exec(url)?.[1];
      if (code) exchangeCode(decodeURIComponent(code)).catch(() => {});
    });
  }, []);

  useEffect(() => {
    if (!isConfigured) return;
    let alive = true;
    let hadSession = false;
    loadSession().then(async (s) => {
      hadSession = !!s;
      if (!alive) return;
      if (s) await claimLocalData(s.user.id);
      setSession(s);
      setReady(true);
    }).catch(() => setReady(true));
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => {
      if (e === 'SIGNED_IN' && s && !hadSession) signedInAt = Date.now();
      (async () => {
        // بلا إنترنت قد تصل «لا جلسة» لأن الرمز لم يُجدَّد؛ لا نُخرج المدرس ما دامت الجلسة محفوظة على الجهاز
        const next = s ?? (e === 'SIGNED_OUT' ? null : await storedSession());
        hadSession = !!next;
        if (!alive) return;
        if (next) {
          try { await claimLocalData(next.user.id); } catch (err) {
            // لا نفتح حساباً فوق بيانات حساب آخر لم تُحفظ: نخرج ونُبقي كل شيء كما هو
            hadSession = false;
            toast(err instanceof Error ? err.message : 'تعذّر فتح الحساب', { tone: 'bad', icon: 'info' });
            supabase.auth.signOut({ scope: 'local' }).catch(() => {});
            return;
          }
        }
        if (!alive) return;
        setSession((cur) => (cur && next && cur.access_token === next.access_token ? cur : next));
      })();
    });
    // عند عودة الإنترنت أو العودة للتطبيق: نجدّد الرمز لتعمل المزامنة
    const refresh = () => {
      supabase.auth.getSession().then(({ data }) => {
        if (alive && data.session) setSession((cur) => (cur?.access_token === data.session!.access_token ? cur : data.session));
      }, () => {});
    };
    const off = onConnectivity((on) => { if (on) refresh(); });
    const app = AppState.addEventListener('change', (a) => { if (a === 'active') refresh(); });
    return () => { alive = false; sub.subscription.unsubscribe(); off(); app.remove(); };
  }, []);

  const value = useMemo<AuthValue>(() => ({
    ready,
    session,
    status,
    checkStatus,
    email: session?.user.email ?? null,
    signInWithEmail: async (email, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
    },
    signUpWithEmail: async (email, password) => {
      const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: authRedirectUrl() } });
      if (error) throw error;
      return data.session ? 'signed-in' : 'confirm';
    },
    signInWithGoogle: async () => {
      // الحاسوب: الدخول في متصفح النظام، والعودة برابط nahj:// يلتقطه التطبيق (انظر onDeepLink أعلاه)
      const d = desktop();
      if (d?.openExternal) {
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: 'nahj://auth-callback', skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
        });
        if (error || !data.url) throw new Error(error?.message ?? 'تعذّر بدء تسجيل الدخول');
        await d.openExternal(data.url);
        return;
      }
      const redirectTo = authRedirectUrl();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
      });
      if (error || !data.url) throw new Error(error?.message ?? 'تعذّر بدء تسجيل الدخول');
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type === 'success') {
        const code = Linking.parse(result.url).queryParams?.code;
        if (typeof code === 'string') await exchangeCode(code);
      }
    },
    resetPassword: async (email) => {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: authRedirectUrl() });
      if (error) throw error;
    },
    signOut: async (wipe) => {
      // محاولة أخيرة لرفع ما لم يُرفع قبل الخروج
      await Promise.race([syncNow(), new Promise((r) => setTimeout(r, 8000))]).catch(() => {});
      if (wipe && syncState.pendingCount() > 0) {
        // ما لم يُرفع يُحفظ نسخةً جانبية ويعود عند الدخول القادم — وإن تعذّر حفظها لا نمسح ولا نخرج
        const uid = session?.user.id ?? await AsyncStorage.getItem(OWNER);
        if (!uid) throw new Error(CANT_PARK);
        try { await park(uid); } catch { throw new Error(CANT_PARK); }
      }
      await unregisterDevice();
      await supabase.auth.signOut().catch(() => {});
      if (wipe) {
        await wipeLocal(true);
        await AsyncStorage.removeItem(OWNER).catch(() => {});
      }
    },
    deleteAccount: async () => {
      const error = await backend.deleteAccount().then(() => null, (e: unknown) => e);
      if (error) throw new Error('تعذّر حذف الحساب. تأكد من الإنترنت وحاول مرة أخرى.');
      await supabase.auth.signOut().catch(() => {});
      await wipeLocal(true);
      await AsyncStorage.removeItem(OWNER).catch(() => {});
    },
  }), [ready, session, status, checkStatus]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside provider');
  return v;
}
