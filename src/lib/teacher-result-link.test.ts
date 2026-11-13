import { expect, it } from 'vitest';
import { buildTeacherResultLink, canReadLinkedReport } from './teacher-result-link';
const analysis = (id: string, date: string, score: number) => ({ id, teacher_ids: ['t'], subject: 'رياضيات', grade: 'الرابع', section: 'أ', exam_type: 'فتري', exam_date: date, max_score: 100, thresholds: { struggling: 50 }, students: [{ name: 'طالب', score }], wizard: { info: { year: '1448هـ', term: 'الأول' } } });
it('links matching teacher/year and compares the same cohort only without changing scores', () => {
  const analyses = [analysis('a', '2026-10-01', 40), analysis('b', '2026-11-01', 60), { ...analysis('c', '2026-11-02', 90), teacher_ids: ['other'] }];
  const original = JSON.stringify(analyses);
  const result = buildTeacherResultLink({ analyses, teacherId: 't', year: '1448', term: 'الأول', visits: [], reviews: [] });
  expect(result.sourceIds).toEqual(['a', 'b']); expect(result.progress[0]?.change).toBe(20); expect(result.groups[0]?.success).toBe(0); expect(result.groups[1]?.success).toBe(100); expect(JSON.stringify(analyses)).toBe(original);
});
it('does not treat missing post measurement or unexecuted sessions as proven impact', () => {
  const a = analysis('a', '2026-10-01', 40);
  const result = buildTeacherResultLink({ analyses: [{ ...a, wizard: { ...a.wizard, plans: [{ type: 'rem', students: ['طالب'], sessions: [], post: { طالب: 80 } }] } }], teacherId: 't', year: '1448', term: '', visits: [], reviews: [] });
  expect(result.impact[0]?.measured).toBe(0); expect(result.impact[0]?.gain).toBeNull();
});
it('teacher reads own approved reports only', () => {
  expect(canReadLinkedReport(false, true, 'draft')).toBe(false); expect(canReadLinkedReport(false, true, 'approved')).toBe(true); expect(canReadLinkedReport(false, false, 'approved')).toBe(false);
});