// حدّ يومي دائم لكل مستخدم (جدول ai_usage)؛ يُحتسب الطلب قبل التنفيذ — حماية من الاستنزاف.
import { HttpError } from './cors.ts';
import { admin } from './supabase.ts';

/** يحتسب طلباً ويعيد المتبقي اليوم؛ يرمي 429 'daily' عند بلوغ الحد */
export async function takeQuota(uid: string, fn: string, limit: number): Promise<number> {
  const { data, error } = await admin().rpc('ai_take', { uid, f: fn, lim: limit });
  if (error) {
    // القاعدة لم تُرحَّل بعد أو تعطّلت: لا نوقف الخدمة، نكتفي بالتسجيل
    console.error('ai_take', error.message);
    return limit;
  }
  if (data == null) throw new HttpError(429, 'daily');
  return Math.max(0, limit - Number(data));
}
