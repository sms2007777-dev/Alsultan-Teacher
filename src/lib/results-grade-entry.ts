import type { WStudent, WState } from '@/components/results-wizard';
import { normName } from './schedule-utils';

export function addResultsStudent(students: WStudent[], name: string, a: number | null, b: number | null, max: number): WStudent[] {
  const n = name.replace(/\s+/g, ' ').trim();
  if (!n) throw new Error('أدخل اسم الطالب.');
  if (students.some(s => normName(s.n) === normName(n))) throw new Error('الطالب موجود في هذا الفصل؛ عدّل درجته من الجدول.');
  for (const score of [a, b]) if (score !== null && (!Number.isFinite(score) || score < 0 || score > max)) throw new Error(`الدرجة يجب أن تكون بين ٠ و${max}.`);
  return [...students, { n, a, b }];
}
export function resultsGradeRegister(w: WState, classIndex: number | null) {
  const names = w.set.mode === 'compare' ? [w.set.t1 || 'الاختبار الأول', w.set.t2 || 'الاختبار الثاني'] : ['الدرجة'];
  const labels = names.map((n, i) => `${n} (من ${w.set.max})${i && n === names[0] ? ' — الثاني' : ''}`);
  const rows = w.classes.slice(0, w.set.count).flatMap((c, index) => classIndex !== null && index !== classIndex ? [] : c.st.map((s, i) => ({ id: `${index}:${i}`, student_name: s.n, className: c.name, grade: c.name, phone: '', full_name: '', source_key: null, updated_at: '', values: Object.fromEntries(labels.map((l, j) => [l, (j ? s.b : s.a) === null ? 'لم تُرصد' : String(j ? s.b : s.a)])) })));
  return { rows, labels };
}