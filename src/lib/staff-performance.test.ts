import { describe, expect, it } from 'vitest';
import { combinedStaffScore, newStaffReview, STAFF_GOAL_BANK, staffWeightedScore, supportingStaff, staffDevelopmentNeeds } from './staff-performance';
describe('supporting administrative staff performance', () => {
  it('includes administrative assistants and secretaries but not deputies or teachers', () => {
    expect(supportingStaff('مساعد إداري')).toBe(true); expect(supportingStaff('سكرتير')).toBe(true);
    expect(supportingStaff('وكيل')).toBe(false); expect(supportingStaff('رائد النشاط')).toBe(false); expect(supportingStaff('معلم')).toBe(false);
  });
  it('keeps individually selected goals independent', () => {
    const first = newStaffReview('a', 'إداري'), second = newStaffReview('b', 'إداري');
    const goal = STAFF_GOAL_BANK[0]; if (!goal) throw new Error('missing source goal');
    first.goals.push({ ...goal, weight: 100 }); expect(second.goals).toHaveLength(0); expect(STAFF_GOAL_BANK[0]?.weight).toBe(0);
  });
  it('never rates missing scores as weakness', () => {
    const r = newStaffReview('a', 'إداري'); expect(staffWeightedScore(r.competencies)).toBeNull(); expect(staffDevelopmentNeeds(r)).toHaveLength(0);
  });
  it('does not invent a combined ratio', () => {
    const r = newStaffReview('a', 'إداري'); r.competencies.forEach(c => c.score = 4);
    const g = STAFF_GOAL_BANK[0]; if (!g) throw new Error('missing goal'); r.goals = [{ ...g, weight: 100, score: 5 }];
    expect(combinedStaffScore(r)).toBeNull(); r.objectives_share = 60; expect(combinedStaffScore(r)).toBe(4.6);
  });
  it('requires 100 percent weights without normalizing incomplete data', () => {
    expect(staffWeightedScore([{ weight: 50, score: 5 }])).toBeNull();
    expect(staffWeightedScore([{ weight: 30, score: 5 }, { weight: 70, score: 4 }])).toBe(4.3);
  });
  it('defaults to the adopted academic year', () => { expect(newStaffReview('a', 'إداري').academic_year).toBe('1448'); });
});