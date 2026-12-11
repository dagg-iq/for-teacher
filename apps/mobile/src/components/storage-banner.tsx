/**
 * تنبيه صحة التخزين: إن فشل حفظ التغييرات على الجهاز (مساحة ممتلئة…) أو تعذّرت قراءة جزء من البيانات،
 * يعرف المدرس فوراً بدل أن تضيع تغييراته بصمت.
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStorageHealth } from '@/data/db';
import { Icon } from './icon';
import { T } from './ui';

const TEXT = {
  write: 'تعذّر حفظ آخر تغييراتك على الجهاز — قد تكون مساحة الهاتف ممتلئة. لا تغلق التطبيق، وفرّغ بعض المساحة؛ يُعاد الحفظ تلقائياً.',
  read: 'تعذّرت قراءة جزء من بياناتك المحفوظة، ولم نكتب فوقها. لا تحذف التطبيق وتواصل مع دعم نَهج.',
  blocked: 'تعذّر فتح التخزين على هذا الجهاز، فأوقفنا الحفظ حمايةً لبياناتك. أعد تشغيل التطبيق، وإن تكرر تواصل مع دعم نَهج.',
} as const;

export function StorageBanner() {
  const h = useStorageHealth();
  const insets = useSafeAreaInsets();
  const [hidden, setHidden] = useState<string | null>(null);
  if (!h.error || hidden === h.error) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: insets.bottom + 84, zIndex: 950, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#A82620', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, maxWidth: 560 }}>
        <Icon name="info" size={18} color="#FFFFFF" />
        <T size={13} weight="bold" color="#FFFFFF" style={{ flex: 1 }}>{TEXT[h.error]}</T>
        {h.error !== 'write' ? (
          <Pressable onPress={() => setHidden(h.error)} hitSlop={12} accessibilityLabel="إخفاء">
            <Icon name="close" size={16} color="#FFFFFF" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
