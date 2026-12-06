import { isTrainingAbsence, requiresAbsenceAccountability } from './absence-accountability';

export type FollowupAbsence = { teacher_id: string; absence_date: string; tbl: 'teacher_absences' | 'staff_absences'; leave_uploaded: boolean; accountability_done: boolean; excused: boolean; excuse_note: string | null };
export type FollowupDecision = { person_id: string; is_staff: boolean; absence_dates: string[] };
export type FollowupFilter = 'all' | 'accountability' | 'leave' | 'uploaded' | 'deducted';
export function deductedAbsenceKeys(decisions: FollowupDecision[]) {
  return new Set(decisions.flatMap(d => d.absence_dates.map(date => `${d.is_staff ? 'staff_absences' : 'teacher_absences'}:${d.person_id}:${date}`)));
}
export function isDeductedAbsence(row: FollowupAbsence, keys: Set<string>) {
  return keys.has(`${row.tbl}:${row.teacher_id}:${row.absence_date}`);
}
export function matchesFollowup(row: FollowupAbsence, filter: FollowupFilter, keys: Set<string>) {
  const deducted = isDeductedAbsence(row, keys);
  if (filter === 'deducted') return deducted;
  if (filter === 'leave') return !deducted && !row.leave_uploaded && !isTrainingAbsence(row);
  if (filter === 'uploaded') return !deducted && row.leave_uploaded && !isTrainingAbsence(row);
  if (filter === 'accountability') return !row.accountability_done && requiresAbsenceAccountability(row);
  return true;
}