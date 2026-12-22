/** الحذف مع زر «تراجع» في الرسالة نفسها: يعيد السجل وكل ما حُذف معه */
import type { TableName } from '@nahj/shared';
import { removeMany, restore, type Snapshot } from '@/data/db';
import { toast } from './toast';

/** رسالة بعد عملية على البيانات، مع زر تراجع يعيد ما كان قبلها */
export function toastUndo(text: string, snap: Snapshot, icon: 'trash' | 'check' = 'check') {
  toast(text, { icon, action: snap.length ? { label: 'تراجع', onPress: () => { restore(snap); toast('أُعيد كما كان', { icon: 'check' }); } } : undefined });
}

export function removeWithUndo(t: TableName, id: string | string[], text: string): Snapshot {
  const snap = removeMany(t, Array.isArray(id) ? id : [id]);
  toastUndo(text, snap, 'trash');
  return snap;
}
