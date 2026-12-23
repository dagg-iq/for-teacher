import { subjectsLabel, teacherSubjects, teacherTitle } from '@nahj/shared';
import { router } from 'expo-router';
import { Share, View } from 'react-native';
import { LogoMark, type IconName } from '@/components/icon';
import { Group } from '@/components/kit';
import { Card, Divider, Header, ListItem, Row, Screen, T } from '@/components/ui';
import { useSettings } from '@/data/db';
import { useSyncStatus } from '@/data/sync';
import { useAuth } from '@/lib/auth';
import { SITE_URL } from '@/lib/config';
import { useTheme } from '@/lib/theme';

const TOOLS: { icon: IconName; title: string; subtitle: string; href: string }[] = [
  { icon: 'pie', title: 'التقارير', subtitle: 'نتائج كل شعبة بالفصول والسعي، والراسبون، وExcel وPDF', href: '/reports' },
  { icon: 'whatsapp', title: 'رسائل أولياء الأمور', subtitle: 'الغائبون اليوم، ومن لم يسلّموا، والراسبون: رسالة جاهزة لكل ولي أمر', href: '/messages' },
  { icon: 'star', title: 'النشاطات والمشاركة', subtitle: 'واجبات ومشاريع بدرجاتها، ونقطة لكل من أجاب، ونقل المجموع إلى السجل', href: '/activities' },
  { icon: 'check-square', title: 'الحضور والغياب', subtitle: 'تسجيل يومي سريع وسجل الأيام', href: '/attendance' },
  { icon: 'quiz', title: 'إنشاء الأسئلة', subtitle: 'أوراق امتحانات الإنكليزي: قوالب، بنك أسئلة، نماذج A/B، مفتاح إجابة، Word', href: '/exams' },
  { icon: 'clipboard', title: 'التحضير اليومي', subtitle: 'دفتر التحضير: الأهداف والوسائل والخطوات', href: '/plans' },
  { icon: 'flag', title: 'المهام والتقويم', subtitle: 'الامتحانات والاجتماعات والتذكيرات', href: '/tasks' },
  { icon: 'shuffle', title: 'القرعة والمجموعات', subtitle: 'اختيار طالب عشوائياً أو تقسيم الشعبة', href: '/picker' },
  { icon: 'timer', title: 'مؤقت الحصة', subtitle: 'مؤقت للنشاط أو الاختبار القصير', href: '/timer' },
];

export default function More() {
  const { c } = useTheme();
  const p = useSettings().profile;
  const { email } = useAuth();
  const sync = useSyncStatus();
  return (
    <Screen>
      <Header back={false} title="المزيد" />
      <Card onPress={() => router.push('/settings')} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={22} color={c.accentInk}>{p?.name?.charAt(0) ?? 'م'}</T>
        </View>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={17}>{p ? teacherTitle(p.name, p.gender) : 'ملفك'}</T>
          <T dim size={13} lines={1}>{[subjectsLabel(teacherSubjects(p)), p?.school].filter(Boolean).join(' · ') || 'أكمل معلوماتك'}</T>
        </View>
      </Card>
      <Group title="الأدوات">
        {TOOLS.map((t, i) => (
          <View key={t.href}>
            {i ? <Divider /> : null}
            <ListItem icon={t.icon} title={t.title} subtitle={t.subtitle} onPress={() => router.push(t.href as never)} />
          </View>
        ))}
      </Group>
      <Group title="الحساب">
        <ListItem icon={sync.state === 'error' || sync.state === 'offline' ? 'cloud-off' : 'cloud'} title="الحساب والمزامنة"
          subtitle={sync.state === 'off' ? 'بياناتك محفوظة على هذا الهاتف' : sync.state === 'waiting' ? (sync.account === 'pending' ? 'بانتظار موافقة الإدارة' : 'المزامنة متوقفة — الحساب موقوف') : email ? email : 'سجّل الدخول لحفظ بياناتك في السحابة'} onPress={() => router.push('/account')} />
        <Divider />
        <ListItem icon="settings" title="الإعدادات" subtitle="الملف، المظهر، الطلاب، الدرجات، الحضور، الطباعة، النسخ الاحتياطي" onPress={() => router.push('/settings')} />
      </Group>
      <Group title="نَهج">
        <ListItem icon="share" title="شارك التطبيق مع زملائك" onPress={() => Share.share({ message: `نَهج — تطبيق المدرّس العراقي: سجل الدرجات، الإدخال الصوتي، الحضور، والجدول.\n${SITE_URL}` }).catch(() => {})} />
        <Divider />
        <ListItem icon="info" title="عن نَهج" onPress={() => router.push('/about')} />
      </Group>
      <Row style={{ justifyContent: 'center', gap: 8, marginTop: 8, opacity: 0.6 }}>
        <LogoMark size={20} ink={c.ink} dot={c.gold} />
        <T dim size={12}>نَهج — التدريس بنهجٍ أذكى.</T>
      </Row>
    </Screen>
  );
}
