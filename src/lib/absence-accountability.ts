export const TRAINING_ABSENCE_NOTE = "دورة تدريبية";

type AbsenceStatus = { excused?: boolean | null; excuse_note?: string | null; leave_uploaded?: boolean | null; accountability_done?: boolean | null };

export function isTrainingAbsence(row: AbsenceStatus) {
  return row.excused === true && row.excuse_note === TRAINING_ABSENCE_NOTE;
}

export function requiresAbsenceAccountability(row: AbsenceStatus) {
  return !row.leave_uploaded && !isTrainingAbsence(row);
}

export function trainingAbsencePatch(enabled: boolean) {
  return { excused: enabled, excuse_note: enabled ? TRAINING_ABSENCE_NOTE : null };
}