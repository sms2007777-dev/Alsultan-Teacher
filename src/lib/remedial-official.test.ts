import { describe, expect, it } from 'vitest';
import { canApproveSteps, officialOf, planApprovalSnapshot } from './remedial-official';
describe('teacher remedial steps approval', () => {
  const o = officialOf({ activities: 'اقتراح سابق', skills: '', notes: '' });
  it('requires a manually entered action to approve', () => {
    expect(canApproveSteps(o)).toBe(false);
    expect(canApproveSteps({ ...o, steps: [{ action: '  ', owner: '', duration: '' }] })).toBe(false);
    expect(canApproveSteps({ ...o, steps: [{ action: 'تدريب القراءة', owner: 'معلم المادة', duration: 'أسبوع' }] })).toBe(true);
  });
  it('does not invent diagnosis or measured targets from another school template', () => {
    expect(o.goals).toEqual([]); expect(o.baseline).toBe(''); expect(o.steps).toEqual([]);
  });
  it('changes to plan steps invalidate snapshot while actual follow-up does not', () => {
    const p = { id: 'one', official: o, sessions: [], post: {}, status: 'active' };
    expect(planApprovalSnapshot({ ...p, sessions: ['جلسة'], post: { طالب: 8 } })).toEqual(planApprovalSnapshot(p));
    expect(planApprovalSnapshot({ ...p, official: { ...o, steps: [{ action: 'تدريب' }] } })).not.toEqual(planApprovalSnapshot(p));
    expect(planApprovalSnapshot({ ...p, periodFollowups: [{ period: 'p2', score: 55 }], continuityKey: 'a:one', originAnalysisId: 'a', continuedFromPeriod: 'p1', closureDecision: 'تحققت الأهداف' })).toEqual(planApprovalSnapshot(p));
  });
});