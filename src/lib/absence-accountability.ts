export const TRAINING_ABSENCE_NOTE = "دورة تدريبية";

type AbsenceStatus = { excused?: boolean | null | undefined; excuse_note?: string | null | undefined; leave_uploaded?: boolean | null | undefined; accountability_done?: boolean | null | undefined };

export function isTrainingAbsence(row: AbsenceStatus) {
  return row.excused === true && row.excuse_note === TRAINING_ABSENCE_NOTE;
}

export function requiresAbsenceAccountability(row: AbsenceStatus) {
  return !row.leave_uploaded && !isTrainingAbsence(row);
}

export function trainingAbsencePatch(enabled: boolean) {
  return { excused: enabled, excuse_note: enabled ? TRAINING_ABSENCE_NOTE : "" };
}
/** Training is attendance for statistics, but remains off-site for duty coverage. */
export function countedAbsences<T extends AbsenceStatus>(rows: T[]): T[] {
  return rows.filter(row => !isTrainingAbsence(row));
}
