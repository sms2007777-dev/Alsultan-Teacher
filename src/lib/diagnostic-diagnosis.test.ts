import { describe, it, expect } from 'vitest';
import { classDiagnosis, compareSections, gapKind, isMastered, levelLabel, masteryRate, questionsToReview, studentGaps, studentOutcomes, weakestOutcomes, type SummaryRow } from './diagnostic-diagnosis';

const o = (id: string, prior = false) => ({ id, prior, number: id, text: `ناتج ${id}` });
const qs = [
  { id: 'q1', text: 'س١', marks: 4, outcomes: [o('a')] },
  { id: 'q2', text: 'س٢', marks: 6, outcomes: [o('a'), o('b')] },
  { id: 'q3', text: 'س٣', marks: 2, outcomes: [o('b')] },
];
describe('التشخيص', () => {
  it('نسبة إتقان الناتج = مجموع الدرجات في أسئلته ÷ المخصص له، ودرجة السؤال المشترك تُقسم', () => {
    const s = studentOutcomes(qs, { q1: 2, q2: 6, q3: null });
    expect(s.get('a:c')).toEqual({ earned: 5, possible: 7 });
    expect(s.get('b:c')).toEqual({ earned: 3, possible: 3 });
    expect(masteryRate({ earned: 5, possible: 7 })).toBe(71.4);
    expect(masteryRate({ earned: 0, possible: 0 })).toBeNull();
  });
  it('مستويان فقط: ٥٠٪ فأكثر متقن وأقل خلل، والحد قابل للتعديل', () => {
    expect([isMastered(50, 50), isMastered(49.9, 50), isMastered(55, 60)]).toEqual([true, false, false]);
    expect([levelLabel(50, 50), levelLabel(49, 50), levelLabel(null, 50)]).toEqual(['متقن', 'خلل', 'لم يُرصد']);
  });
  it('تصنيف الخلل: عام لأكثر من النصف، فردي لطالب أو طالبين، جزئي لفئة', () => {
    expect([gapKind(16, 30), gapKind(15, 30), gapKind(2, 30), gapKind(1, 30), gapKind(0, 30), gapKind(2, 3)]).toEqual(['general', 'partial', 'individual', 'individual', null, 'general']);
  });
  it('الفصل: النواتج من الأضعف إلى الأقوى مع المقترح', () => {
    const one = [{ id: 'q1', text: 'س', marks: 4, outcomes: [o('a')] }, { id: 'q3', text: 'س', marks: 2, outcomes: [o('b')] }];
    const students = [{ id: 's1', scores: { q1: 0, q3: 2 } }, { id: 's2', scores: { q1: 1, q3: 2 } }, { id: 's3', scores: { q1: 4, q3: 0 } }];
    const d = classDiagnosis(one, students, 50);
    expect(d.map((x) => [x.key, x.rate, x.weak, x.kind, x.suggestion])).toEqual([
      ['a:c', 41.7, ['s1', 's2'], 'general', 'إعادة تدريس للفصل'],
      ['b:c', 66.7, ['s3'], 'individual', 'خطة علاجية فردية'],
    ]);
  });
  it('خلل متراكم: خلل في الناتج في صف الاختبار والصف السابق معًا', () => {
    const two = [{ id: 'q1', text: 'س', marks: 4, outcomes: [o('a')] }, { id: 'q2', text: 'س', marks: 4, outcomes: [o('a', true)] }];
    const both = classDiagnosis(two, [{ id: 's1', scores: { q1: 1, q2: 1 } }], 50);
    expect(both.map((x) => x.cumulative)).toEqual([true, true]);
    expect(both[0]?.suggestion).toBe('إعادة تدريس للفصل يبدأ من مستوى الصف السابق');
    expect(classDiagnosis(two, [{ id: 's1', scores: { q1: 1, q2: 4 } }], 50).map((x) => x.cumulative)).toEqual([false, false]);
  });
  it('الطالب: النواتج التي لم يتقنها فقط', () => {
    expect(studentGaps(qs, { q1: 0, q2: 2, q3: 2 }, 50).map((g) => [g.key, g.rate])).toEqual([['a:c', 14.3]]);
  });
  it('السؤال الذي أخطأ فيه أكثر من النصف يحتاج مراجعة صياغة، وغير المرصود لا يُحسب', () => {
    const st = [{ scores: { q1: 0, q3: 2 } }, { scores: { q1: 1, q3: 2 } }, { scores: { q1: 4, q3: null } }, { scores: { q1: null, q3: 0 } }];
    expect(questionsToReview(qs, st).map((q) => [q.id, q.wrong, q.answered])).toEqual([['q1', 2, 3]]);
  });
  it('مقارنة الفصول وأضعف النواتج', () => {
    const row = (section: string, outcome: string, earned: number, possible: number): SummaryRow => ({ test_id: 't', title: 'ت', list_id: 'L', subject: 'علوم', grade: 5, section, outcome_id: outcome, prior: false, number: outcome, outcome_text: '', earned, possible, students: 10 });
    const rows = [row('1', 'a', 30, 40), row('1', 'b', 10, 40), row('2', 'a', 10, 40), row('2', 'b', 5, 40)];
    expect(compareSections(rows).map((s) => [s.section, s.rate])).toEqual([['2', 18.8], ['1', 50]]);
    expect(weakestOutcomes(rows, 50).map((w) => [w.number, w.rate, w.sections])).toEqual([['b', 18.8, 2]]);
  });
});
