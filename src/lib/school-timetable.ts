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
export function assertTimetableSave(existing: TimetableSlot[], rows: TimetableSlot[], deleted: string[], _override = false) {
  if (rows.some(s => !s.teacher_id || !s.subject.trim() || !s.grade.trim() || !s.section.trim() || !Number.isInteger(s.day) || s.day < 0 || s.day > 4 || !Number.isInteger(s.period) || s.period < 1 || s.period > 7)) throw new Error("أكمل المعلم والمادة والصف والفصل لكل حصة");
  const errors = timetableErrors(existing, rows, deleted);
  // أخطاء timetableErrors كلها حجز مزدوج (معلم/فصل)؛ لا تُتجاوز حتى مع override، فالتجاوز لبقية تحذيرات التدقيق فقط
  if (errors.length) throw new Error("لا يمكن الحفظ مع تعارض معلم/فصل:\n" + errors.join("\n"));
}
export async function saveTimetable(existing: TimetableSlot[], rows: TimetableSlot[], deleted: string[], override = false) {
  const normalized = rows.map(s => ({ ...s, ...normalizeClass(s.grade, s.section) }));
  assertTimetableSave(existing, normalized, deleted, override);
  const payload = {
    _rows: normalized.map(s => ({ ...s, id: s.id ?? null })),
    _delete_ids: deleted,
    _expected: existing.map(s => ({ ...s, id: s.id ?? null })),
  };
  const { error } = override
    ? await supabase.rpc("save_school_schedule_override", { ...payload, _confirmation: "اعتماد رغم الأخطاء" })
    : await supabase.rpc("save_school_schedule", payload);
  if (error) throw new Error(error.message);
  const affected = [...new Set([...normalized.map((row) => row.teacher_id), ...existing.filter((row) => row.id && deleted.includes(row.id)).map((row) => row.teacher_id)])];
  if (affected.length) {
    const { data: teachers } = await supabase.from("teachers").select("user_id").in("id", affected);
    const notifications = (teachers ?? []).flatMap((teacher) => teacher.user_id ? [{ user_id: teacher.user_id, title: "تغيير في الجدول المدرسي", body: "تم تحديث حصصك في الجدول. افتح رابط الجدول لمراجعة النسخة الحالية." }] : []);
    if (notifications.length) await supabase.from("timetable_notifications").insert(notifications);
    await supabase.from("admin_notifications").insert({ kind: "timetable_change", title: "تغيير الجدول المدرسي", body: `حُفظ تغيير يشمل ${affected.length} معلمًا.`, created_by_email: "", details: { teachers: affected.length } });
  }
}