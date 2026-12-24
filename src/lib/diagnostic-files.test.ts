import { describe, it, expect } from 'vitest';
import { gapAnalysis, levelDistribution, outcomeTable, pageSlices, recommendations, scopedActions, scopeTeachers, strugglingStudents, studentComparisons, studentLevels, testSummary, type FileData, type Scope } from './diagnostic-files';
import type { SummaryRow } from './diagnostic-diagnosis';
import type { Followup, RemedyAction } from './diagnostic-remedy';

const q = (text: string, marks: number, ...ids: string[]) => ({ text, marks, outcomes: ids.map((id) => ({ id, prior: false })) });
const data: FileData = { manage: true,
  tests: [
    { id: 't1', title: 'تشخيصي العلوم', kind: 'diagnostic', occasion: 'term_start', subject: 'العلوم', grade: 5, date: '2026-09-10', maximum: 10, questions: [q('س١', 5, 'a'), q('س٢', 5, 'b')] },
    { id: 't2', title: 'إعادة قياس', kind: 'remeasure', occasion: '', subject: 'العلوم', grade: 5, date: '2026-10-20', maximum: 5, questions: [q('س١', 5, 'a')] },
    { id: 't3', title: 'تشخيصي الرياضيات', kind: 'diagnostic', occasion: '', subject: 'الرياضيات', grade: 4, date: '2026-09-12', maximum: 10, questions: [q('س١', 10, 'm')] },
  ],
  sections: [{ test_id: 't1', section: '1', teachers: ['أحمد'] }, { test_id: 't1', section: '2', teachers: ['خالد'] }, { test_id: 't3', section: '1', teachers: ['سالم'] }],
  students: [
    { test_id: 't1', section: '1', id: 's1', name: 'سعد', earned: 2, possible: 10 }, { test_id: 't1', section: '1', id: 's2', name: 'فهد', earned: 8, possible: 10 },
    { test_id: 't1', section: '2', id: 's3', name: 'علي', earned: 5, possible: 10 }, { test_id: 't2', section: '1', id: 's1', name: 'سعد', earned: 4, possible: 5 },
    { test_id: 't3', section: '1', id: 's9', name: 'ماجد', earned: 3, possible: 10 },
  ] };
const row = (o: Partial<SummaryRow>): SummaryRow => ({ test_id: 't1', title: 'تشخيصي العلوم', list_id: 'l', subject: 'العلوم', grade: 5, section: '1', outcome_id: 'a', prior: false, number: '١', outcome_text: 'ناتج أ', earned: 0, possible: 10, students: 2, ...o });
const rows = [row({ earned: 3 }), row({ section: '2', earned: 4, possible: 5, students: 1 }), row({ outcome_id: 'b', number: '٢', outcome_text: 'ناتج ب', earned: 7 }), row({ test_id: 't2', earned: 4, possible: 5, students: 1 })];
const act: RemedyAction = { id: 'x', test_id: 't1', title: 'تشخيصي العلوم', subject: 'العلوم', grade: 5, section: '1', outcome_id: 'a', prior: false, number: '١', text: 'ناتج أ', kind: 'individual', students: [{ id: 's1', name: 'سعد', rate: 20 }], rate: 30, threshold: 50, responsible: 'أحمد', start_date: '2026-09-15', remeasure_date: '2026-10-15', status: 'done', version: 1, created_at: '2026-09-15T08:00:00Z', plans: {}, remeasure: null, after: [{ id: 's1', rate: 80 }] };
const followup: Pick<Followup, 'gaps' | 'actions'> = { actions: [act], gaps: [{ test_id: 't1', title: 'تشخيصي العلوم', subject: 'العلوم', grade: 5, section: '1', outcome_id: 'a', prior: false, rate: 30, measured: 2, weak: 1, first_at: '2026-09-10T08:00:00Z', students: [{ id: 's1', name: 'سعد', rate: 20 }], number: '١', text: 'ناتج أ', teachers: ['أحمد'] }] };
const science: Scope = { subject: 'العلوم', grade: 5, section: '', from: '', to: '' }, school: Scope = { subject: '', grade: 0, section: '', from: '', to: '' };

describe('ملفا التحصيل ونواتج التعلم', () => {
  it('ملخص الاختبارات: النوع والتاريخ وعدد الطلاب ومتوسط الدرجات، للنطاق والفترة', () => {
    expect(testSummary(data, science).map((t) => [t.kind, t.date, t.students, t.mean, t.maximum])).toEqual([['تشخيصي — بداية الفصل', '2026-09-10', 3, 5, 10], ['إعادة قياس بعد العلاج', '2026-10-20', 1, 4, 5]]);
    expect(testSummary(data, { ...science, section: '2' }).map((t) => t.students)).toEqual([1]);
    expect(testSummary(data, { ...school, from: '2026-09-11', to: '2026-09-30' }).map((t) => t.id)).toEqual(['t3']);
    expect(testSummary(data, school)).toHaveLength(3);
  });
  it('توزيع الطلاب على مستويين فقط: متقن عند الحد فأكثر وخلل دونه، دون احتساب إعادة القياس', () => {
    const levels = studentLevels(data, science, 50);
    expect(levels.map((l) => [l.name, l.rate, l.mastered])).toEqual([['سعد', 20, false], ['فهد', 80, true], ['علي', 50, true]]);
    expect(levelDistribution(levels).total).toEqual({ students: 3, mastered: 2, gap: 1 });
    expect(levelDistribution(studentLevels(data, school, 50)).rows).toHaveLength(3);
  });
  it('المتعثرون مع ما لم يتقنوه والإجراءات المتخذة لهم، ومقارنة قبل العلاج وبعده', () => {
    const s = strugglingStudents(data, followup, science, 50);
    expect(s.map((x) => [x.name, x.outcomes, x.actions.map((a) => a.id)])).toEqual([['سعد', ['١'], ['x']]]);
    expect(strugglingStudents(data, followup, school, 50).find((x) => x.name === 'ماجد')?.actions).toEqual([]);
    expect(studentComparisons(scopedActions(data, followup, science), 50).map((r) => [r.name, r.before, r.after, r.label])).toEqual([['سعد', 20, 80, 'متقن بعد العلاج']]);
    expect(scopedActions(data, followup, { ...science, section: '2' })).toEqual([]);
  });
  it('جدول النواتج من الأضعف إلى الأقوى، وتحليل الخلل بنوعه وفصوله المتأثرة وأسئلته', () => {
    const table = outcomeTable(rows, data, science, 50);
    expect(table.map((o) => [o.number, o.rate, o.mastered, o.measured])).toEqual([['١', 46.7, false, 3], ['٢', 70, true, 2]]);
    const a = gapAnalysis(table, data, followup, science, 50);
    expect(a.map((o) => [o.number, o.kind, o.affected.map((x) => x.section), o.questions.map((x) => x.text), o.actions])).toEqual([['١', 'individual', ['1'], ['س١'], 1]]);
  });
  it('التوصيات من بيانات الملف، واسم المعلم في التوقيع من إسناد النطاق', () => {
    const a = gapAnalysis(outcomeTable(rows, data, science, 50), data, followup, science, 50);
    expect(recommendations(a, [act], 50, '2026-12-01')).toEqual(['إعداد خطط علاجية فردية للنواتج (١).']);
    expect(recommendations(a, [{ ...act, after: [] }], 50, '2026-12-01')).toContain('تنفيذ إعادة القياس التي تجاوزت موعدها للنواتج (١).');
    expect(recommendations([], [], 50, '2026-12-01')).toHaveLength(1);
    expect(scopeTeachers(data, { ...science, section: '1' })).toEqual(['أحمد']);
    expect(scopeTeachers(data, science)).toEqual(['أحمد', 'خالد']);
  });
  it('صفحات PDF تنتهي عند نهاية صف، والغلاف المستقل ينهي صفحته', () => {
    expect(pageSlices([90, 180, 260, 300], 300, 200)).toEqual([[0, 180], [180, 300]]);
    expect(pageSlices([90, 180, 260, 300], 300, 200, [90])).toEqual([[0, 90], [90, 260], [260, 300]]);
    expect(pageSlices([], 450, 200)).toEqual([[0, 200], [200, 400], [400, 450]]);
  });
});
