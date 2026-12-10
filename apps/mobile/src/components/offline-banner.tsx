/**
 * شريط «غير متصل» أعلى التطبيق: كل شيء يعمل ويُحفظ على الجهاز، ويُرفع وحده عند عودة الإنترنت.
 * عند العودة: «عاد الاتصال — تُرفع تغييراتك» ثم يختفي. زر × يخفيه حتى ينقطع الاتصال مرة أخرى.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { arDigits } from '@nahj/shared';
import { useSyncStatus } from '@/data/sync';
import { useOnline } from '@/lib/online';
import { Icon } from './icon';
import { T } from './ui';

export function OfflineBanner() {
  const online = useOnline();
  const sync = useSyncStatus();
  const insets = useSafeAreaInsets();
  const [back, setBack] = useState(false);
  const [hidden, setHidden] = useState(false);
  const was = useRef(online);
  useEffect(() => {
    // انقطاع جديد: يظهر الشريط من جديد حتى لو أُخفي في انقطاع سابق
    if (!online && was.current) setHidden(false);
    if (online && !was.current) { setBack(true); const t = setTimeout(() => setBack(false), 3500); was.current = online; return () => clearTimeout(t); }
    was.current = online;
  }, [online]);
  if ((online && !back) || hidden) return null;
  const bg = online ? '#0B6B4B' : '#3B3A35';
  const text = online
    ? (sync.state === 'syncing' ? 'عاد الاتصال — تُرفع تغييراتك…' : 'عاد الاتصال — كل شيء محفوظ')
    : `غير متصل — كل شيء يعمل، وتُحفظ تغييراتك${sync.pending ? ` (${arDigits(sync.pending)})` : ''} وتُرفع عند الاتصال`;
  return (
    <Animated.View entering={FadeInUp.duration(180)} exiting={FadeOutUp.duration(180)} pointerEvents="box-none"
      style={{ position: 'absolute', top: insets.top + 6, left: 12, right: 12, zIndex: 900, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: bg, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, maxWidth: 520, opacity: 0.96 }}>
        <Icon name={online ? 'cloud' : 'cloud-off'} size={15} color="#FFFFFF" />
        <T size={12} weight="bold" color="#FFFFFF" style={{ flexShrink: 1 }} lines={2}>{text}</T>
        <Pressable onPress={() => setHidden(true)} hitSlop={12} accessibilityRole="button" accessibilityLabel="إخفاء"
          style={({ pressed }) => ({ marginStart: 2, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.16)' })}>
          <Icon name="close" size={13} color="#FFFFFF" />
        </Pressable>
      </View>
    </Animated.View>
  );
}
