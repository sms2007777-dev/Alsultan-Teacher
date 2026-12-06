import { describe, it, expect } from 'vitest';
import { deductedAbsenceKeys, isDeductedAbsence, matchesFollowup, type FollowupAbsence } from './absence-followup';
const row: FollowupAbsence = { teacher_id: 'person', absence_date: '2026-11-15', tbl: 'teacher_absences', leave_uploaded: false, accountability_done: false, excused: false, excuse_note: null };
const keys = deductedAbsenceKeys([{ person_id: 'person', is_staff: false, absence_dates: ['2026-11-15'] }]);
describe('absence followup deductions', () => {
  it('covers only the dates and directory included in the decision', () => {
    expect(isDeductedAbsence(row, keys)).toBe(true);
    expect(isDeductedAbsence({ ...row, absence_date: '2026-11-16' }, keys)).toBe(false);
    expect(isDeductedAbsence({ ...row, tbl: 'staff_absences' }, keys)).toBe(false);
  });
  it('excludes deducted days from both leave lists without changing saved leave', () => {
    expect(matchesFollowup(row, 'leave', keys)).toBe(false);
    expect(matchesFollowup({ ...row, leave_uploaded: true }, 'uploaded', keys)).toBe(false);
    expect(matchesFollowup(row, 'deducted', keys)).toBe(true);
  });
  it('opens only pending leave records including other days of the same person', () => {
    expect(matchesFollowup({ ...row, absence_date: '2026-11-16' }, 'leave', keys)).toBe(true);
    expect(matchesFollowup({ ...row, absence_date: '2026-11-16', leave_uploaded: true }, 'leave', keys)).toBe(false);
  });
  it('opens only required unfinished accountabilities', () => {
    expect(matchesFollowup(row, 'accountability', keys)).toBe(true);
    expect(matchesFollowup({ ...row, accountability_done: true }, 'accountability', keys)).toBe(false);
    expect(matchesFollowup({ ...row, leave_uploaded: true, excused: true }, 'accountability', keys)).toBe(false);
  });
});it('الدورة ليست إجازة مرفوعة أو غيابًا مطلوب المساءلة', () => {
  const training = { ...row, excused: true, excuse_note: 'دورة تدريبية', leave_uploaded: true };
  expect(matchesFollowup(training, 'uploaded', new Set())).toBe(false);
  expect(matchesFollowup(training, 'accountability', new Set())).toBe(false);
  expect(training.leave_uploaded).toBe(true);
});
