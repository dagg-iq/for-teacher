/**
 * تخزين البيانات الكبيرة (قطع الجداول). على أندرويد: AsyncStorage (قاعدة SQLite) كما كان.
 * على الحاسوب والمتصفح: IndexedDB (انظر bigstore.web.ts) لأن localStorage يتوقف عند ٥ ملايين حرف.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const bigStore = {
  getAllKeys: (): Promise<readonly string[]> => AsyncStorage.getAllKeys(),
  getItem: (k: string): Promise<string | null> => AsyncStorage.getItem(k),
  setItem: (k: string, v: string): Promise<void> => AsyncStorage.setItem(k, v),
  removeItem: (k: string): Promise<void> => AsyncStorage.removeItem(k),
  multiSet: (pairs: [string, string][]): Promise<void> => AsyncStorage.multiSet(pairs),
  multiRemove: (keys: string[]): Promise<void> => AsyncStorage.multiRemove(keys),
  /** حفظ متزامن عند إغلاق النافذة (الويب فقط) */
  saveNow: (_pairs: [string, string][]): void => {},
};
