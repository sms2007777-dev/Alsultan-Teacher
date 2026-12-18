import { describe, expect, it } from 'vitest';
import type { AnalysisLike } from './results-progress';
import { resultsMissingGrades } from './results-missing-grades';

function a(subject: string, students: { name: string; score: number | null }[], extra: Partial<AnalysisLike> = {}): AnalysisLike {
  return { id: subject, subject, students, grade: 'رابع', section: 'رابع ١', exam_type: 'اختبار فتري', max_score: 100, wizard: { info: { year: '1448هـ', term: 'الأول', period: 'p1' } }, ...extra };
}
describe('missing grades report', () => {
  it('shows names and distinct missing subjects, not zero scores', () => {
    const rows = resultsMissingGrades([a('العلوم', [{ name: 'أحمد', score: null }, { name: 'علي', score: 0 }]), a('الرياضيات', [{ name: 'أحمد', score: null }, { name: 'علي', score: 80 }])]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'أحمد', count: 2, subjects: ['الرياضيات', 'العلوم'], period: 'p1' });
  });
  it('includes an omitted student only in subjects analysed for the same class and period', () => {
    const rows = resultsMissingGrades([a('العلوم', [{ name: 'أحمد', score: 50 }, { name: 'علي', score: 50 }]), a('الرياضيات', [{ name: 'علي', score: 50 }])]);
    expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ name: 'أحمد', subjects: ['الرياضيات'] });
  });
  it('separates classes, grades, terms, years and the final exam', () => {
    const list = [a('العلوم', [{ name: 'أحمد', score: null }]), a('الرياضيات', [{ name: 'علي', score: 20 }], { section: 'رابع ٢' }), a('الرياضيات', [{ name: 'علي', score: 20 }], { grade: 'خامس' })];
    for (const info of [{ year: '1447هـ', term: 'الأول', period: 'p1' }, { year: '1448هـ', term: 'الثاني', period: 'p1' }, { year: '1448هـ', term: 'الأول', period: 'final' }, { year: '1448هـ', term: 'الأول', period: 'p2' }]) list.push(a('الرياضيات', [{ name: 'علي', score: 20 }], { wizard: { info } }));
    expect(resultsMissingGrades(list)).toHaveLength(1);
  });
  it('uses comparison second grades and only active wizard classes', () => {
    const rows = resultsMissingGrades([a('العلوم', [], { wizard: { info: { year: '1448هـ', term: 'الأول', period: 'final' }, set: { mode: 'compare', count: 1 }, classes: [{ name: 'رابع ١', st: [{ n: 'أحمد', a: 80, b: null }, { n: 'علي', a: null, b: 0 }] }, { name: 'رابع ٢', st: [{ n: 'خالد', a: null, b: null }] }] } })]);
    expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ name: 'أحمد', period: 'final' });
  });
  it('latest snapshot replaces older missing grades without mutating records', () => {
    const list = [a('العلوم', [{ name: 'أحمد', score: null }], { created_at: '2026-12-01' }), a('علوم', [{ name: 'أحمد', score: 40 }], { created_at: '2026-12-02' })];
    const before = JSON.stringify(list); expect(resultsMissingGrades(list)).toEqual([]); expect(JSON.stringify(list)).toBe(before);
  });
  it('does not merge different names or treat unknown grades as zero', () => {
    const rows = resultsMissingGrades([a('العلوم', [{ name: 'محمد علي', score: null }, { name: 'محمد العلي', score: 0 }])]);
    expect(rows.map(r => r.name)).toEqual(['محمد علي']);
  });
  it('empty analyses do not invent students or unanalysed subjects', () => { expect(resultsMissingGrades([a('العلوم', [])])).toEqual([]); });
  it('keeps a numbered class even when the grade says all', () => {
    expect(resultsMissingGrades([a('العلوم', [], { grade: 'رابع الكل', wizard: { info: { year: '1448هـ', term: 'الأول', period: 'p1' }, classes: [{ name: 'رابع ٢', st: [{ n: 'أحمد', a: null }] }] } })])[0]?.cls).toBe('رابع ٢');
  });
  it('does not mix custom-named classes', () => {
    const rows = resultsMissingGrades([a('العلوم', [{ name: 'أحمد', score: null }], { section: 'فصل الإبداع' }), a('الرياضيات', [{ name: 'علي', score: 50 }], { section: 'فصل التميز' })]);
    expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ cls: 'فصل الإبداع', name: 'أحمد', count: 1 });
  });
});