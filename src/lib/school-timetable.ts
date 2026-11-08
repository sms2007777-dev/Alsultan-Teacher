import { classLabel, gradeIndex, normSection, shortGrade } from "./schedule-utils";
import { supabase } from "@/integrations/supabase/client";

export type TimetableSlot = { id?: string | undefined; teacher_id: string; day: number; period: number; subject: string; grade: string; section: string };
const GRADES = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"];
export function normalizeClass(grade: string, section: string) {
  return { grade: GRADES[gradeIndex(grade) - 1] ?? shortGrade(grade), section: normSection(section) };
}
export const timetableClassKey = (s: { grade: string; section: string }) => {
  const c = normalizeClass(s.grade, s.section);
  return `${c.grade}|${c.section}`;
};
export function timetableErrors(existing: TimetableSlot[], rows: TimetableSlot[], deleted: string[]) {
  const remaining = existing.filter(s => !s.id || !deleted.includes(s.id));
  const errors = new Set<string>();
  rows.forEach((s, i) => {
    if (!s.teacher_id || !s.subject.trim() || !s.grade.trim() || !s.section.trim() || !Number.isInteger(s.day) || s.day < 0 || s.day > 4 || !Number.isInteger(s.period) || s.period < 1 || s.period > 7) errors.add("أكمل المعلم والمادة والصف والفصل لكل حصة");
    [...remaining, ...rows.filter((_, j) => i !== j)].forEach(other => {
      if (s.day !== other.day || s.period !== other.period) return;
      if (s.teacher_id === other.teacher_id) errors.add(`المعلم لديه حصة أخرى: اليوم ${s.day + 1}، الحصة ${s.period}`);
      if (timetableClassKey(s) === timetableClassKey(other)) errors.add(`تعارض فصل ${classLabel(s.grade, s.section)}: اليوم ${s.day + 1}، الحصة ${s.period}`);
    });
  });
  return [...errors];
}
export async function saveTimetable(existing: TimetableSlot[], rows: TimetableSlot[], deleted: string[]) {
  const normalized = rows.map(s => ({ ...s, ...normalizeClass(s.grade, s.section) }));
  const errors = timetableErrors(existing, normalized, deleted);
  if (errors.length) throw new Error(errors.join("\n"));
  const { error } = await supabase.rpc("save_school_schedule", {
    _rows: normalized.map(s => ({ ...s, id: s.id ?? null })),
    _delete_ids: deleted,
    _expected: existing.map(s => ({ ...s, id: s.id ?? null })),
  });
  if (error) throw new Error(error.message);
}