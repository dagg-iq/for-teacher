/**
 * حالة ورقة الأسئلة في المحرّر: تعديلات غير قابلة للتغيير (تمسّ المسار المعدّل فقط)،
 * تراجع/إعادة يجمع كتابة الحقل الواحد فقط، وحفظ تلقائي مع حالة «يحفظ… / محفوظ».
 */
import { EXAM_GRADE_LABEL, type ExamDoc } from '@nahj/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { get, update, useQuery } from '@/data/db';

export type SaveState = 'saved' | 'dirty' | 'saving';
/** تعديل: دالة تُرجع ورقة جديدة. key: يجمع التعديلات المتتالية على الحقل نفسه في خطوة تراجع واحدة */
export type Edit = (fn: (d: ExamDoc) => ExamDoc, key?: string) => void;

const COALESCE_MS = 1200;

export function useExamDoc(id: string) {
  const row = useQuery(() => get('exams', id), [id]);
  const [doc, setDocState] = useState<ExamDoc | null>(() => (row?.doc?.questions ? row.doc : null));
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const latest = useRef<ExamDoc | null>(doc);
  latest.current = doc;
  const savedJson = useRef<string>(row?.doc ? JSON.stringify(row.doc) : '');
  const past = useRef<ExamDoc[]>([]);
  const future = useRef<ExamDoc[]>([]);
  const last = useRef<{ key?: string; at: number }>({ at: 0 });
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, force] = useState(0);

  const save = useCallback(() => {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    const d = latest.current;
    if (!d || !id) return;
    const j = JSON.stringify(d);
    if (j === savedJson.current) { setSaveState('saved'); return; }
    savedJson.current = j;
    setSaveState('saving');
    const cur = get('exams', id);
    // عنوان القائمة: من عنوان الورقة والصف، مع إبقاء «(نسخة)» إن كانت الورقة منسوخة
    const copy = cur?.title?.endsWith('(نسخة)') ? ' (نسخة)' : '';
    update('exams', id, {
      doc: d, total: d.total, grade: d.header.grade,
      title: d.header.title ? `${d.header.title} — ${EXAM_GRADE_LABEL[d.header.grade]}${copy}` : cur?.title ?? '',
    } as never);
    setTimeout(() => setSaveState((s) => (s === 'saving' ? 'saved' : s)), 350);
  }, [id]);

  // تغيير من خارج المحرّر (البنك، المساعد، جهاز آخر): نأخذه ما لم يكن عندنا تعديل لم يُحفظ
  useEffect(() => {
    if (!row?.doc?.questions) return;
    const j = JSON.stringify(row.doc);
    if (!latest.current) { savedJson.current = j; latest.current = row.doc; setDocState(row.doc); return; }
    if (j === savedJson.current) return;
    if (saveTimer.current) return;
    if (j === JSON.stringify(latest.current)) { savedJson.current = j; return; }
    past.current.push(latest.current);
    future.current = [];
    last.current = { at: 0 };
    savedJson.current = j;
    latest.current = row.doc;
    setDocState(row.doc);
  }, [row?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => save(), [save]);

  const schedule = useCallback(() => {
    setSaveState('dirty');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(save, 600);
  }, [save]);

  const edit = useCallback<Edit>((fn, key) => {
    const prev = latest.current;
    if (!prev) return;
    const next = fn(prev);
    if (next === prev) return;
    const now = Date.now();
    const same = key && last.current.key === key && now - last.current.at < COALESCE_MS;
    if (!same) { past.current.push(prev); if (past.current.length > 100) past.current.shift(); }
    last.current = { key, at: now };
    future.current = [];
    latest.current = next;
    setDocState(next);
    schedule();
  }, [schedule]);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev || !latest.current) return;
    future.current.push(latest.current);
    last.current = { at: 0 };
    latest.current = prev;
    setDocState(prev);
    schedule();
    force((x) => x + 1);
  }, [schedule]);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next || !latest.current) return;
    past.current.push(latest.current);
    last.current = { at: 0 };
    latest.current = next;
    setDocState(next);
    schedule();
    force((x) => x + 1);
  }, [schedule]);

  return {
    row, doc, edit, undo, redo, save, saveState,
    canUndo: past.current.length > 0, canRedo: future.current.length > 0,
    /** أحدث نسخة (للاستعمال داخل معالجات الأحداث) */
    current: () => latest.current,
  };
}
