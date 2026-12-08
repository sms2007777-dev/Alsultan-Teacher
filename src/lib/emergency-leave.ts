export const EMERGENCY_LEAVE_DAYS = 5;
export type AbsenceRow = { teacher_id: string; absence_date: string; excused: boolean; excuse_note: string | null; leave_uploaded: boolean };

export const isEmergency = (r: AbsenceRow) => /اضطرار/.test(r.excuse_note ?? '');
const isTraining = (r: AbsenceRow) => (r.excuse_note ?? '').trim() === 'دورة تدريبية';

/** Emergency leave balance per Gregorian year: only absences marked emergency AND uploaded count as approved. */
export function emergencySummary(rows: AbsenceRow[], year: number) {
  const inYear = rows.filter(r => r.absence_date.startsWith(`${year}-`));
  const approved = [...new Set(inYear.filter(r => isEmergency(r) && r.leave_uploaded).map(r => r.absence_date))].sort();
  const notUploaded = inYear.filter(r => !r.leave_uploaded && !isTraining(r)).sort((a, b) => a.absence_date.localeCompare(b.absence_date));
  const used = approved.length;
  return { approved, notUploaded, used, remaining: Math.max(0, EMERGENCY_LEAVE_DAYS - used), exhausted: used >= EMERGENCY_LEAVE_DAYS };
}
