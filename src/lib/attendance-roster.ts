// Attendance-only exclusions never deactivate directory accounts or delete history.
const excludedStaffIds = new Set(['174ade90-bdd5-4fb2-9558-c0e3ee950f96']);

export function isAttendanceIncluded(person: { id: string; staff?: boolean }) {
  return !person.staff || !excludedStaffIds.has(person.id);
}

export type AttendanceExclusion = { person_id: string; is_staff: boolean; scope: string; excluded: boolean; updated_at: string };
export function filterAttendanceRoster<T extends { id: string; staff?: boolean; national_id?: string; aliases?: { id: string; staff: boolean }[] }>(people: T[], exclusions: AttendanceExclusion[], date?: string) {
  const active = exclusions.filter(e => e.excluded && (e.scope === 'all' || e.scope === date));
  const matches = (p: { id: string; staff?: boolean }) => active.some(e => e.person_id === p.id && e.is_staff === !!p.staff);
  const excludedNids = new Set(people.filter(matches).map(p => p.national_id?.trim()).filter(Boolean));
  return people.filter(p => isAttendanceIncluded(p) && !matches(p) && !p.aliases?.some(matches) && !(p.national_id?.trim() && excludedNids.has(p.national_id.trim())));
}