import type { Rec } from "./accountability";
import { isTrainingAbsence } from "./absence-accountability";

export const LEAVE_TYPES = ["إجازة مرضية", "إجازة اضطرارية", "إجازة مرافقة", "إجازة اعتيادية"];
export type LinkedAbsence = { id?: string; teacher_id: string; absence_date: string; excused?: boolean | null; excuse_note?: string | null; leave_uploaded?: boolean | null; accountability_done?: boolean | null; is_staff?: boolean };
export type AssemblyEntry = { teacher_id: string; assembly_date: string; absent: boolean; inactive: boolean; excused?: boolean };
export type MorningLate = { teacher_id: string; late_date: string; kind: string; excused: boolean };

export function recordAbsences(record: Pick<Rec, "person_id" | "is_staff" | "record_date" | "date_to">, absences: LinkedAbsence[]) {
  return absences.filter(a => a.teacher_id === record.person_id && !!a.is_staff === record.is_staff && a.absence_date >= record.record_date && a.absence_date <= (record.date_to ?? record.record_date));
}

export function absenceRecordStatus(record: Pick<Rec, "person_id" | "is_staff" | "record_date" | "date_to">, absences: LinkedAbsence[]) {
  const rows = recordAbsences(record, absences);
  if (!rows.length) return "";
  const excused = rows.filter(a => a.excused || a.leave_uploaded);
  if (!excused.length) return "بدون عذر";
  const notes = [...new Set(excused.map(a => a.excuse_note?.trim()).filter(Boolean))].join("، ");
  return `${excused.length === rows.length ? "بعذر" : "بعذر جزئي"}${notes ? ` — ${notes}` : ""}`;
}

export function automaticAbsenceRecords(absences: LinkedAbsence[], existing: Rec[], people: { id: string; name: string; nid: string; position: string; specialty: string; staff: boolean }[]): Rec[] {
  return absences.filter(a => !isTrainingAbsence(a) && !existing.some(r => r.kind === "absence" && recordAbsences(r, [a]).length > 0)).map(a => {
    const person = people.find(p => p.id === a.teacher_id && p.staff === !!a.is_staff);
    return { id: `absence:${a.is_staff ? "staff" : "teacher"}:${a.id ?? `${a.teacher_id}:${a.absence_date}`}`, kind: "absence", person_id: a.teacher_id, person_name: person?.name ?? "—", is_staff: !!a.is_staff, national_id: person?.nid ?? "", position: person?.position ?? "", record_date: a.absence_date, date_to: a.absence_date, days: 1, late_type: "", late_duration: "", values: { specialty: person?.specialty ?? "", automatic_absence: "true" } };
  });
}

// A projection only: never change the saved assembly, lateness, or absence records.
export function projectAssembly(assembly: AssemblyEntry[], lates: MorningLate[], absences: LinkedAbsence[]) {
  const entries = new Map(assembly.map(a => [`${a.teacher_id}:${a.assembly_date}`, { ...a }]));
  for (const late of lates.filter(l => l.kind === "morning")) {
    const key = `${late.teacher_id}:${late.late_date}`;
    const previous = entries.get(key);
    entries.set(key, previous
      ? { ...previous, excused: previous.absent && (previous.excused || late.excused) }
      : { teacher_id: late.teacher_id, assembly_date: late.late_date, absent: true, inactive: false, excused: late.excused });
  }
  for (const absence of absences.filter(a => !isTrainingAbsence(a))) entries.set(`${absence.teacher_id}:${absence.absence_date}`, { teacher_id: absence.teacher_id, assembly_date: absence.absence_date, absent: true, inactive: false, excused: !!absence.excused || !!absence.leave_uploaded });
  return [...entries.values()];
}