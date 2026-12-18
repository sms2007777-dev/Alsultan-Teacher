import { describe, expect, it } from 'vitest';
import { isWeaknessResult, teacherWeaknessReports, weaknessLimit, type WeaknessAnalysis } from './teacher-weakness-reports';

function analysis(id: string, teacherIds: string[], period: 'p1' | 'p2' | 'final', max: number, students: [string, number | null][], extra: Partial<WeaknessAnalysis> = {}): WeaknessAnalysis {
  return {
    id,
    teacher_ids: teacherIds,
    subject: 'العلوم',
    grade: 'رابع',
    section: 'رابع ١',
    exam_type: period === 'final' ? 'اختبار نهاية الفصل' : 'اختبار فتري',
    max_score: max,
    students: students.map(([name, score]) => ({ name, score })),
    wizard: { info: { year: '1448هـ', term: 'الأول', period, teacher: 'معلم تجريبي' } },
    created_at: `2026-12-${id.replace(/\D/g, '').padStart(2, '0') || '01'}T00:00:00Z`,
    ...extra,
  };
}
const teacher = { id: 't1', full_name: 'معلم تجريبي' };
const other = { id: 't2', full_name: 'معلم آخر' };

describe('teacher weakness report rules', () => {
  it('uses strict report-only limits for 60, 100 and the provisional 40 final', () => {
    expect(weaknessLimit(60)).toBe(40);
    expect(weaknessLimit(100)).toBe(50);
    expect(weaknessLimit(40)).toBe(20);
    expect(isWeaknessResult({ score: 39.99, max: 60 })).toBe(true);
    expect(isWeaknessResult({ score: 40, max: 60 })).toBe(false);
    expect(isWeaknessResult({ score: 49.99, max: 100 })).toBe(true);
    expect(isWeaknessResult({ score: 50, max: 100 })).toBe(false);
    expect(isWeaknessResult({ score: 20, max: 40 })).toBe(false);
  });

  it('combines all three periods and marks repeated weakness', () => {
    const [report] = teacherWeaknessReports([
      analysis('1', ['t1'], 'p1', 60, [['أحمد', 39], ['علي', 40]]),
      analysis('2', ['t1'], 'p2', 60, [['أحمد', 35], ['علي', 55]]),
      analysis('3', ['t1'], 'final', 40, [['أحمد', 19], ['علي', 20]]),
    ], [teacher], '1448هـ', 'الأول');
    expect(report?.rows).toHaveLength(1);
    expect(report?.rows[0]).toMatchObject({ name: 'أحمد', count: 3, periods: ['p1', 'p2', 'final'] });
    expect(report).toMatchObject({ studentCount: 1, resultCount: 3, repeatedCount: 1, periodCounts: { p1: 1, p2: 1, final: 1 } });
  });

  it('counts zero as a weak grade, but excludes missing, negative and above-maximum values', () => {
    const [report] = teacherWeaknessReports([
      analysis('1', ['t1'], 'p1', 100, [['صفر', 0], ['غائب', null], ['سالب', -1], ['زائد', 101]]),
    ], [teacher], '1448هـ', 'الأول');
    expect(report?.rows.map(row => row.name)).toEqual(['صفر']);
  });

  it('keeps each teacher limited to analyses carrying that teacher ID', () => {
    const list = [analysis('1', ['t1'], 'p1', 100, [['طالب المعلم', 20]])];
    const [own, someoneElse] = teacherWeaknessReports(list, [teacher, other], '1448هـ', 'الأول');
    expect(own?.studentCount).toBe(1);
    expect(someoneElse?.studentCount).toBe(0);
    expect(someoneElse?.rows).toEqual([]);
  });

  it('counts a student once across subjects while retaining each subject detail', () => {
    const science = analysis('1', ['t1'], 'p1', 100, [['أحمد', 20]]);
    const math = { ...analysis('2', ['t1'], 'p1', 100, [['أحمد', 30]]), subject: 'الرياضيات' };
    const [report] = teacherWeaknessReports([science, math], [teacher], '1448هـ', 'الأول');
    expect(report?.studentCount).toBe(1);
    expect(report?.rows).toHaveLength(2);
    expect(report?.periodCounts.p1).toBe(1);
    expect(report?.subjects).toEqual([{ subject: 'الرياضيات', students: 1 }, { subject: 'العلوم', students: 1 }]);
  });

  it('separates years and terms instead of mixing their grades', () => {
    const otherYear = analysis('2', ['t1'], 'p2', 100, [['قديم', 10]], { wizard: { info: { year: '1447هـ', term: 'الأول', period: 'p2' } } });
    const otherTerm = analysis('3', ['t1'], 'final', 40, [['فصل آخر', 10]], { wizard: { info: { year: '1448هـ', term: 'الثاني', period: 'final' } } });
    const [report] = teacherWeaknessReports([analysis('1', ['t1'], 'p1', 100, [['حالي', 10]]), otherYear, otherTerm], [teacher], '1448هـ', 'الأول');
    expect(report?.rows.map(row => row.name)).toEqual(['حالي']);
  });

  it('does not merge identical names from different sections', () => {
    const first = analysis('1', ['t1'], 'p1', 100, [['محمد علي', 20]]);
    const second = analysis('2', ['t1'], 'p1', 100, [['محمد علي', 25]], { section: 'رابع ٢' });
    const [report] = teacherWeaknessReports([first, second], [teacher], '1448هـ', 'الأول');
    expect(report?.studentCount).toBe(2);
    expect(report?.rows.map(row => row.cls)).toEqual(['رابع ١', 'رابع ٢']);
  });

  it('uses the latest saved result in a period without mutating source analyses', () => {
    const old = analysis('1', ['t1'], 'p1', 100, [['أحمد', 20]], { created_at: '2026-12-01T00:00:00Z' });
    const latest = analysis('2', ['t1'], 'p1', 100, [['أحمد', 80]], { created_at: '2026-12-02T00:00:00Z' });
    const before = JSON.stringify(old) + JSON.stringify(latest);
    const [report] = teacherWeaknessReports([old, latest], [teacher], '1448هـ', 'الأول');
    expect(report?.rows).toEqual([]);
    expect(JSON.stringify(old) + JSON.stringify(latest)).toBe(before);
  });

  it('does not use an unsupported maximum as a guessed weakness rule', () => {
    expect(weaknessLimit(20)).toBeNull();
    expect(isWeaknessResult({ score: 1, max: 20 })).toBe(false);
  });
});
