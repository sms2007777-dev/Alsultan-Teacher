// Attendance-only exclusions never deactivate directory accounts or delete history.
const excludedStaffIds = new Set(['174ade90-bdd5-4fb2-9558-c0e3ee950f96']);

export function isAttendanceIncluded(person: { id: string; staff?: boolean }) {
  return !person.staff || !excludedStaffIds.has(person.id);
}