import { describe, expect, it } from 'vitest';
import { isMissingSchema, mergeRemote, SERVER_COLUMNS, splitByNewColumns, toServerRow, usesNewColumns } from './sync';
import { SYNC_TABLES } from './types';

const base = { id: 'x', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };

describe('toServerRow', () => {
  it('without a table: keeps fields, drops undefined, adds owner', () => {
    expect(toServerRow({ ...base, a: 1, b: undefined }, 'u')).toEqual({ owner_id: 'u', ...base, a: 1 });
  });
  it('drops local-only fields the server does not know', () => {
    const r = toServerRow({ ...base, section_id: 's', name: 'أحمد', sort: 1, localOnly: true, _tmp: 3 }, 'u', 'students');
    expect(Object.keys(r).every((k) => k === 'owner_id' || SERVER_COLUMNS.students.includes(k))).toBe(true);
    expect(r.localOnly).toBeUndefined();
  });
  it('fixes values the server would reject', () => {
    const long = 'أ'.repeat(200);
    const r = toServerRow({ ...base, section_id: 's', name: `  ${long}  `, sort: 2.6, number: '7', gender: 'x' }, 'u', 'students');
    expect((r.name as string).length).toBe(160);
    expect(r.sort).toBe(3);
    expect(r.number).toBe(7);
    expect(r.gender).toBeNull();
    expect(toServerRow({ ...base, section_id: 's', name: '   ', sort: 0 }, 'u', 'students').name).toBe('—');
    expect(toServerRow({ ...base, class_id: 'c', name: 'أ'.repeat(50), sort: 0 }, 'u', 'sections').name).toHaveLength(40);
    expect(toServerRow({ ...base, gradebook_id: 'b', student_id: 's', column_id: 'c', value: 5, mark: 'weird' }, 'u', 'grades').mark).toBeNull();
    expect(toServerRow({ ...base, day: 9, period: -1 }, 'u', 'slots')).toMatchObject({ day: 6, period: 0 });
    expect(toServerRow({ ...base, title: 'ت', kind: 'task', done: null }, 'u', 'tasks').done).toBeUndefined();
  });
});

describe('ترقية الخادم', () => {
  const book = { ...base, section_id: 's', title: 'سجل', columns: [], result: {}, subject: 'الفيزياء' };
  it('الوضع القديم لا يرسل الأعمدة الجديدة', () => {
    expect(toServerRow(book, 'u', 'gradebooks').subject).toBe('الفيزياء');
    expect('subject' in toServerRow(book, 'u', 'gradebooks', { legacy: true })).toBe(false);
    // مادة الصف قديمة: تُرسل دائماً
    expect(toServerRow({ ...base, name: 'صف', subject: 'أ', more_subjects: ['ب'] }, 'u', 'classes', { legacy: true })).toMatchObject({ subject: 'أ' });
  });
  it('إعادة المادة إلى الأساسية (null) تُرسل، إلا في الصف حيث الحقل إلزامي', () => {
    expect(toServerRow({ ...book, subject: null }, 'u', 'gradebooks').subject).toBeNull();
    expect('subject' in toServerRow({ ...base, name: 'صف', subject: null }, 'u', 'classes')).toBe(false);
  });
  it('يميّز نقص المخطط عن أخطاء الشبكة والصلاحية', () => {
    for (const code of ['42P01', '42703', 'PGRST204', 'PGRST205']) expect(isMissingSchema({ code, message: '' })).toBe(true);
    expect(isMissingSchema(new Error("Could not find the table 'public.activities' in the schema cache"))).toBe(true);
    for (const e of [new Error('Failed to fetch'), { code: '42501', message: 'row-level security' }, { code: 'PGRST301', message: 'JWT expired' }, null]) expect(isMissingSchema(e)).toBe(false);
  });
  it('السحب من خادم أقدم لا يمسح المادة المحفوظة على الجهاز', () => {
    const { subject: _s, ...old } = { ...book, title: 'جديد', updated_at: '2026-02-01T00:00:00Z' };
    const r = mergeRemote(new Map([['x', book]]), [old as typeof book]).rows.get('x')!;
    expect(r).toMatchObject({ title: 'جديد', subject: 'الفيزياء' });
  });
  it('لا تختلط في دفعة واحدة صفوف بالأعمدة الجديدة وبدونها', () => {
    const { subject: _s, ...plain } = book;
    expect(splitByNewColumns('gradebooks', [book, plain, book]).map((x) => x.length)).toEqual([2, 1]);
    expect(splitByNewColumns('grades', [plain, plain])).toHaveLength(1);
    expect(usesNewColumns('gradebooks', book)).toBe(true);
    expect(usesNewColumns('gradebooks', { ...book, subject: null })).toBe(false);
  });
  it('النشاطات والنقاط: قيم يقبلها الخادم دائماً', () => {
    expect(toServerRow({ ...base, title: '', max: 0, date: '2026-12-01' }, 'u', 'activities')).toMatchObject({ title: '—', max: 10 });
    expect(toServerRow({ ...base, value: Number.NaN, mark: 'x' }, 'u', 'activity_marks')).toMatchObject({ value: null, mark: null });
    expect(toServerRow({ ...base, value: 500 }, 'u', 'points').value).toBe(100);
    for (const t of SYNC_TABLES) expect(SERVER_COLUMNS[t]).toContain('updated_at');
  });
});
