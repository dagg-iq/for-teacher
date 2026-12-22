import { describe, expect, it } from 'vitest';
import { classSubjects, sectionSubjects, subjectKey, subjectName, subjectsLabel, teacherSubjects, uniqueSubjects } from './subjects';

const k = { subject: 'الرياضيات', more_subjects: ['الفيزياء'] };

describe('المواد', () => {
  it('null = المادة الأساسية، والاسم يُحفظ لغيرها', () => {
    expect(subjectKey(k, 'الرياضيات')).toBeNull();
    expect(subjectKey(k, ' الرياضيّات ')).toBeNull();
    expect(subjectKey(k, '')).toBeNull();
    expect(subjectKey(k, 'الفيزياء')).toBe('الفيزياء');
    expect(subjectName(k, null)).toBe('الرياضيات');
    expect(subjectName(k, 'الفيزياء')).toBe('الفيزياء');
    for (const s of classSubjects(k)) expect(subjectName(k, subjectKey(k, s))).toBe(s);
  });
  it('الكتابة المختلفة للمادة نفسها لا تتكرر، وتُحفظ بكتابة الصف', () => {
    expect(uniqueSubjects(['اللغة العربية', 'اللغه العربيه', '  ', null, 'العلوم'])).toEqual(['اللغة العربية', 'العلوم']);
    expect(subjectKey({ subject: 'أ', more_subjects: ['اللغة العربية'] }, 'اللغه العربيه')).toBe('اللغة العربية');
  });
  it('صف قديم بمادة واحدة، وصف بلا مادة', () => {
    expect(classSubjects({ subject: 'الكيمياء' })).toEqual(['الكيمياء']);
    expect(classSubjects({ subject: '' })).toEqual([]);
    expect(sectionSubjects({ subject: '' }, {}, [null, null])).toEqual([]);
  });
  it('مواد الشعبة: اختيارها يغلب، والمادة التي لها بيانات لا تختفي', () => {
    expect(sectionSubjects(k, {})).toEqual(['الرياضيات', 'الفيزياء']);
    expect(sectionSubjects(k, { subjects: ['الفيزياء'] })).toEqual(['الفيزياء']);
    expect(sectionSubjects(k, { subjects: ['الفيزياء'] }, [null])).toEqual(['الرياضيات', 'الفيزياء']);
    expect(sectionSubjects(k, { subjects: ['الفيزياء'] }, ['الأحياء'])).toEqual(['الفيزياء', 'الأحياء']);
    // مواد مختارة لم تعد في الصف: نرجع لكل مواد الصف
    expect(sectionSubjects(k, { subjects: ['التاريخ'] })).toEqual(['الرياضيات', 'الفيزياء']);
  });
  it('العرض', () => {
    expect(subjectsLabel([])).toBe('');
    expect(subjectsLabel(['أ', 'ب'])).toBe('أ وب');
    expect(subjectsLabel(['أ', 'ب', 'ج'])).toBe('أ، ب وج');
    expect(teacherSubjects({ subject: 'أ', subjects: ['ب', 'أ'] })).toEqual(['أ', 'ب']);
  });
});
