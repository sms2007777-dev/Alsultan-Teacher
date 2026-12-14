import { describe, expect, it } from 'vitest';
import { buildNeedGroups, buildRemedialNeedGroups, buildSupportNeedGroups, classifyNeed, filterNeedGroups, needPrintRows } from './session-needs';
import type { AnalysisLike } from './results-progress';
describe('session need rules', () => {
  const mixed = () => buildNeedGroups([{ id: 'mixed', subject: 'رياضيات', grade: 'الثالث', section: 'أ', exam_type: '', max_score: 100, thresholds: { struggling: 50 }, students: [{ name: 'علاج', score: 40 }, { name: 'دعم', score: 60 }, { name: 'إثراء', score: 96 }], created_at: '2026-01-01' }]);
  it('isolates remedial needs without support or enrichment or modifying the source', () => {
    const source = mixed();
    expect(filterNeedGroups(source, 'remedial').flatMap(g => g.students.map(s => s.name))).toEqual(['علاج']);
    expect(source).toHaveLength(3);
  });
  it('isolates enrichment needs without remedial or support', () => {
    expect(filterNeedGroups(mixed(), 'enrichment').flatMap(g => g.students.map(s => s.name))).toEqual(['إثراء']);
  });
  it('prints one included student per row with an empty decision without changing saved decisions', () => {
    const groups = mixed().map(g => ({ ...g, decision: 'approved' as const }));
    const first = groups[0];
    if (!first) throw new Error('Expected a need group');
    first.students.push({ name: 'مستبعد', score: 40, max: 100, sourceId: 'mixed', included: false });
    const rows = needPrintRows(groups);
    expect(rows.map(r => r.student.name).sort()).toEqual(['علاج', 'دعم', 'إثراء'].sort());
    expect(rows.map(r => r.decision)).toEqual(['', '', '']);
    expect(groups.map(g => g.decision)).toEqual(['approved', 'approved', 'approved']);
  });
  it('keeps support separate at 50–70 of 100', () => {
    expect(classifyNeed(49, 100, 50, 5)).toBe('remedial');
    expect(classifyNeed(50, 100, 50, 5)).toBe('support');
    expect(classifyNeed(70, 100, 50, 5)).toBe('support');
    expect(classifyNeed(71, 100, 50, 5)).toBeNull();
  });
  it('keeps support separate at 35–40 of 60', () => {
    expect(classifyNeed(34, 60, 30, 5)).toBe('remedial');
    expect(classifyNeed(35, 60, 30, 5)).toBe('support');
    expect(classifyNeed(40, 60, 30, 5)).toBe('support');
    expect(classifyNeed(41, 60, 30, 5)).toBeNull();
  });
  it('uses at most five missing marks for excellence by default', () => {
    expect(classifyNeed(95, 100, 50, 5)).toBe('enrichment');
    expect(classifyNeed(94, 100, 50, 5)).toBeNull();
    expect(classifyNeed(100, 100, 50, 5)).toBe('enrichment');
  });
  it('excludes invalid and absent scores', () => {
    expect(classifyNeed(NaN, 100, 50, 5)).toBeNull();
    expect(classifyNeed(101, 100, 50, 5)).toBeNull();
    expect(classifyNeed(-1, 100, 50, 5)).toBeNull();
  });
  it('uses latest selected result without repeating a student and preserves class groups', () => {
    const a: AnalysisLike = { id: 'a', subject: 'رياضيات', grade: 'الثالث', section: 'أ', exam_type: '', max_score: 100, thresholds: { struggling: 50 }, students: [{ name: 'طالب أول', score: 40 }, { name: 'غائب', score: null }], created_at: '2026-01-01' };
    const groups = buildNeedGroups([a, { ...a, id: 'b', created_at: '2026-02-01', students: [{ name: 'طالب أول', score: 96 }] }, { ...a, id: 'c', section: 'ب' }]);
    expect(groups).toHaveLength(2);
    expect(groups.find(g => g.section === 'أ')?.kind).toBe('enrichment');
    expect(groups.flatMap(g => g.students)).toHaveLength(2);
    expect(groups.find(g => g.section === 'أ')?.students[0]?.sourceId).toBe('b');
  });
});
 describe('remedial needs linked to existing plans', () => {
  const analysis: AnalysisLike = { id: 'linked', subject: 'رياضيات', grade: 'الثالث', section: 'أ', exam_type: '', max_score: 100, thresholds: { struggling: 50 }, students: [{ name: 'طالب بخطة', score: 40 }, { name: 'طالب بلا خطة', score: 20 }, { name: 'طالب دعم', score: 60 }], wizard: { plans: [{ id: 'r', title: 'خطة علاجية', type: 'rem', students: ['طالب بخطة'], skills: 'الجمع' }, { id: 's', title: 'خطة دعم فردية', type: 'rem', students: ['طالب دعم'] }] } };
  it('includes only subjects and students with remedial plans, not low results or support plans', () => {
    const groups = buildRemedialNeedGroups([analysis, { ...analysis, id: 'no-plan', subject: 'علوم', wizard: { plans: [] } }]);
    expect(groups.map(g => g.subject)).toEqual(['رياضيات']);
    expect(groups.flatMap(g => g.students.map(s => s.name))).toEqual(['طالب بخطة']);
    expect(groups[0]?.skills).toBe('الجمع');
  });
  it('removes unlinked saved candidates while preserving committee recommendations', () => {
    const current = buildRemedialNeedGroups([analysis]);
    const previous = current.map(g => ({ ...g, sessions: 2, weeks: 4, decision: 'approved' as const, students: [...g.students, { name: 'قديم بلا خطة', score: 10, max: 100, included: true, sourceId: 'linked' }] }));
    const linked = buildRemedialNeedGroups([analysis], previous);
    expect(linked[0]?.students.map(s => s.name)).toEqual(['طالب بخطة']);
    expect(linked[0]?.sessions).toBe(2);
    expect(linked[0]?.decision).toBe('approved');
    expect(buildRemedialNeedGroups([{ ...analysis, wizard: { plans: [] } }], previous)).toEqual([]);
  });
  it('keeps one continued plan and excludes it when goals are achieved', () => {
    const first = { ...analysis, wizard: { ...analysis.wizard, info: { year: '1448هـ', term: 'الفصل الأول', period: 'p1' }, plans: [{ id: 'r', title: 'خطة علاجية', type: 'rem', status: 'active', students: ['طالب بخطة'], continuityKey: 'old:r' }] } };
    const second = { ...analysis, id: 'second', wizard: { ...analysis.wizard, info: { year: '1448هـ', term: 'الفصل الأول', period: 'p2' }, plans: [{ id: 'r', title: 'خطة علاجية', type: 'rem', status: 'done', students: ['طالب بخطة'], continuityKey: 'old:r', originAnalysisId: 'linked' }] } };
    expect(buildRemedialNeedGroups([first, second])).toEqual([]);
    expect(buildRemedialNeedGroups([first, { ...second, wizard: { ...second.wizard, plans: [{ ...second.wizard.plans[0], status: 'active' }] } }])).toHaveLength(1);
  });
  it('deduplicates students with multiple plans in the same subject and class', () => {
    const duplicate = { ...analysis, wizard: { plans: [...analysis.wizard.plans, analysis.wizard.plans[0]] } };
    expect(buildRemedialNeedGroups([duplicate])[0]?.students).toHaveLength(1);
  });
  it('defaults to subject teachers and preserves the assigned teacher, sessions and duration after rebuilding', () => {
    const source = { ...analysis, wizard: { ...analysis.wizard, info: { teacher: 'معلم المادة' } } };
    const initial = buildRemedialNeedGroups([source]);
    expect(initial[0]?.teacher).toBe('معلم المادة');
    const saved = initial.map(g => ({ ...g, teacher: 'المعلم المكلف', sessions: 2, weeks: 4 }));
    const reopened = buildRemedialNeedGroups([source], JSON.parse(JSON.stringify(saved)));
    expect(reopened[0]?.teacher).toBe('المعلم المكلف');
    expect(reopened[0]?.sessions).toBe(2);
    expect(reopened[0]?.weeks).toBe(4);
  });
  it('includes only support-plan students and subjects, excluding remedial and result-only students', () => {
    const groups = buildSupportNeedGroups([analysis, { ...analysis, id: 'no-plan', subject: 'علوم', wizard: { plans: [] } }]);
    expect(groups.map(g => g.subject)).toEqual(['رياضيات']);
    expect(groups.map(g => g.kind)).toEqual(['support']);
    expect(groups.flatMap(g => g.students.map(s => s.name))).toEqual(['طالب دعم']);
  });
  it('reconciles support plans with saved recommendations without including former unlinked students', () => {
    const previous = buildSupportNeedGroups([analysis]).map(g => ({ ...g, sessions: 3, weeks: 4, decision: 'modified' as const, students: [...g.students, { name: 'قديم بلا خطة', score: 60, max: 100, included: true, sourceId: 'linked' }] }));
    const groups = buildSupportNeedGroups([analysis], previous);
    expect(groups[0]?.students.map(s => s.name)).toEqual(['طالب دعم']);
    expect(groups[0]?.sessions).toBe(3);
    expect(groups[0]?.decision).toBe('modified');
    expect(buildSupportNeedGroups([{ ...analysis, wizard: { plans: [] } }], previous)).toEqual([]);
  });
});
