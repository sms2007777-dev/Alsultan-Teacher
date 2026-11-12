export type DeductionPerson = { id: string; full_name: string; national_id: string; specialty: string; staff: boolean };
export type DeductionAbsence = { teacher_id: string; absence_date: string; staff: boolean; excused: boolean };
export function deductionDates(dates: string[]) { return [...new Set(dates)].sort(); }
export function deductionCandidates(people: DeductionPerson[], rows: DeductionAbsence[], date: string) {
  return people.filter(p => rows.some(r => r.teacher_id === p.id && r.staff === p.staff && r.absence_date === date));
}
export function deductionSnapshot(defaultText: string, savedText?: string) { return savedText === undefined ? defaultText : savedText; }