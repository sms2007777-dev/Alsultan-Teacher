import { supabase } from "@/integrations/supabase/client";
import { normName, shortGrade } from "@/lib/schedule-utils";

/** مفتاح موحّد للصف/الفصل/المادة لمطابقة الجدول المدرسي مع إسناد الفصول */
export const slotKey = (grade: string, section: string, subject: string) =>
  `${normName(shortGrade(grade))}|${section.trim()}|${normName(subject)}`;

/**
 * يعيد احتساب عدد الحصص في إسنادات الفصول من جدول المعلم،
 * فيظهر أي تعديل في الجدول فورًا في صفحة الفصل المسند.
 */
export async function syncClassPeriods(teacherIds: string[]) {
  for (const tid of teacherIds) {
    const [{ data: slots }, { data: asg }] = await Promise.all([
      supabase.from("teacher_schedule").select("grade, section, subject").eq("teacher_id", tid),
      supabase.from("teacher_assignments").select("id, grade, section, subject, periods").eq("teacher_id", tid),
    ]);
    if (!slots?.length || !asg?.length) continue; // لا جدول للمعلم: تبقى الأعداد اليدوية كما هي
    const count = new Map<string, number>();
    slots.forEach((s) => { const k = slotKey(s.grade, s.section, s.subject); count.set(k, (count.get(k) ?? 0) + 1); });
    for (const a of asg) {
      const n = count.get(slotKey(a.grade, a.section, a.subject)) ?? 0;
      if (n !== a.periods) await supabase.from("teacher_assignments").update({ periods: n }).eq("id", a.id);
    }
  }
}
