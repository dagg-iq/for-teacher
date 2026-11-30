/**
 * استدعاء المساعد الذكي لإنشاء الأسئلة (دالة Supabase «exam-assist» ← Gemini).
 * يحتاج إنترنت وحساباً مفعّلاً؛ المفتاح على الخادم فقط.
 */
import { supabase } from './supabase';

export type AiAction = 'passage' | 'grammar' | 'vocab' | 'reading' | 'writing' | 'proofread';
export type AiErrorCode = 'signin' | 'not-approved' | 'not-configured' | 'rate' | 'daily' | 'network' | 'server';
export class AiError extends Error {
  constructor(public code: AiErrorCode) { super(code); }
}

const URL = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

export interface AiRequest { action: AiAction; grade: string; kinds?: string[]; count?: number; topic?: string; text?: string; lines?: string[] }

export async function examAssist(body: AiRequest): Promise<{ result: unknown; left: number | null }> {
  if (!URL) throw new AiError('not-configured');
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  const token = data.session?.access_token;
  if (!token) throw new AiError('signin');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90_000);
  let res: Response;
  try {
    res = await fetch(`${URL}/functions/v1/exam-assist`, {
      method: 'POST', signal: ctrl.signal,
      headers: { Authorization: `Bearer ${token}`, apikey: KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AiError('network');
  } finally {
    clearTimeout(timer);
  }
  const r = (await res.json().catch(() => ({}))) as { result?: unknown; left?: number; error?: string };
  if (res.ok) return { result: r.result, left: typeof r.left === 'number' ? r.left : null };
  if (res.status === 401) throw new AiError('signin');
  if (res.status === 403) throw new AiError('not-approved');
  if (res.status === 503 || res.status === 404) throw new AiError('not-configured');
  if (res.status === 429) throw new AiError(r.error === 'daily' ? 'daily' : 'rate');
  throw new AiError('server');
}
