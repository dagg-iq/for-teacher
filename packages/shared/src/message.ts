/** رسالة وليّ الأمر: نص قصير واضح يُبنى من بيانات الطالب، ويختار المدرس ما يدخل فيه */
import { arDigits, formatScore } from './format';

export interface MessageResult { subject: string; title: string; value: number | null; label: string }
export interface MessageActivity { subject: string; got: number; max: number; missing: number; points: number; answers: number; asked: number }

export interface MessageInput {
  student: string;
  teacher: { name: string; gender: 'm' | 'f' };
  /** بترتيب السنة */
  results: MessageResult[];
  activities: MessageActivity[];
  absent: number;
  late: number;
}

export interface MessageParts { results: 'last' | 'all' | 'none'; activities: boolean; absence: boolean }

export function parentMessage(i: MessageInput, parts: MessageParts): string {
  const lines: string[] = [`السلام عليكم، ولي أمر الطالب ${i.student} المحترم.`];
  const first = i.student.trim().split(/\s+/)[0];
  const subjects = [...new Set([...i.results.map((r) => r.subject), ...i.activities.map((a) => a.subject)])];
  const many = subjects.length > 1;
  const inSubject = !many && subjects[0] ? ` في مادة ${subjects[0]}` : '';
  if (parts.results !== 'none' && i.results.length) {
    const shown = parts.results === 'all' ? i.results : subjects.flatMap((s) => i.results.filter((r) => r.subject === s).slice(-1));
    lines.push(`درجات ${first}${inSubject}:`);
    for (const r of shown) lines.push(`• ${many && r.subject ? `${r.subject} — ` : ''}${arDigits(r.title)}: ${formatScore(r.value)} (${r.label})`);
  }
  if (parts.activities) {
    for (const a of i.activities) {
      const bits = [
        a.max ? `النشاطات والواجبات ${formatScore(a.got)} من ${arDigits(a.max)}` : '',
        a.missing ? `لم يُسلَّم ${arDigits(a.missing)}` : '',
        a.asked ? `أجاب ${arDigits(a.answers)} من ${arDigits(a.asked)} في الصف` : a.points ? `نقاط المشاركة ${formatScore(a.points)}` : '',
      ].filter(Boolean);
      if (bits.length) lines.push(`${many && a.subject ? `${a.subject}: ` : ''}${bits.join('، ')}.`);
    }
  }
  if (parts.absence && (i.absent || i.late)) {
    lines.push([i.absent ? `أيام الغياب: ${arDigits(i.absent)}` : '', i.late ? `التأخير: ${arDigits(i.late)}` : ''].filter(Boolean).join('، ') + '.');
  }
  lines.push(`مع التقدير، ${i.teacher.gender === 'f' ? 'المدرّسة' : 'المدرّس'} ${i.teacher.name}`.trim());
  return lines.join('\n');
}
