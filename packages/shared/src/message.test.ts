import { describe, expect, it } from 'vitest';
import { parentMessage, type MessageInput } from './message';

const base: MessageInput = {
  student: 'أحمد علي', teacher: { name: 'محمد', gender: 'm' }, absent: 0, late: 0, activities: [],
  results: [
    { subject: 'الفيزياء', title: 'الشهر الأول', value: 40, label: 'راسب' },
    { subject: 'الفيزياء', title: 'الشهر الثاني', value: 70, label: 'ناجح' },
  ],
};

describe('رسالة ولي الأمر', () => {
  it('مادة السجل لا مادة ملف المدرس، وآخر نتيجة فقط افتراضياً', () => {
    const t = parentMessage(base, { results: 'last', activities: true, absence: true });
    expect(t).toContain('في مادة الفيزياء');
    expect(t).toContain('الشهر الثاني');
    expect(t).not.toContain('الشهر الأول');
    expect(t).not.toContain('الغياب');
  });
  it('مادتان: اسم المادة مع كل نتيجة وآخر نتيجة لكل مادة', () => {
    const t = parentMessage({ ...base, results: [...base.results, { subject: 'الكيمياء', title: 'الشهر الأول', value: 90, label: 'ناجح' }] }, { results: 'last', activities: false, absence: false });
    expect(t).not.toContain('في مادة');
    expect(t).toContain('الفيزياء — الشهر الثاني');
    expect(t).toContain('الكيمياء — الشهر الأول');
  });
  it('بلا مادة ولا نتائج: لا «في مادة» فارغة', () => {
    const t = parentMessage({ ...base, results: [], absent: 3 }, { results: 'all', activities: true, absence: true });
    expect(t).not.toContain('مادة');
    expect(t).toMatch(/الغياب: [3٣]/);
  });
  it('النشاطات غير المسلّمة والمشاركة', () => {
    const t = parentMessage({ ...base, results: [], activities: [{ subject: 'الفيزياء', got: 15, max: 20, missing: 2, points: 3, answers: 3, asked: 4 }] }, { results: 'none', activities: true, absence: false });
    expect(t).toMatch(/لم يُسلَّم [2٢]/);
    expect(t).toMatch(/أجاب [3٣] من [4٤]/);
  });
});
