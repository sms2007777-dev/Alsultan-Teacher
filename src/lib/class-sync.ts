import { supabase } from "@/integrations/supabase/client";
import { normName, normSection, shortGrade } from "@/lib/schedule-utils";

/** مفتاح موحّد للصف/الفصل/المادة لمطابقة الجدول المدرسي مع إسناد الفصول */
export const slotKey = (grade: string, section: string, subject: string) =>
  `${normName(shortGrade(grade))}|${normSection(section)}|${normName(subject)}`;

/** تطابق مرن لاسم المادة (مثل «بدنية» و«التربية البدنية») */
export const subjectMatches = (a: string, b: string) => {
  const x = normName(a), y = normName(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
};

/** يحدد الإسناد الذي تنتمي إليه حصة مجدولة داخل قائمة إسنادات نفس الفصل للمعلم */
export function pickAssignment<T extends { subject: string }>(list: T[], subject: string): T | undefined {
  return list.find((a) => subjectMatches(a.subject, subject)) ?? (list.length === 1 ? list[0] : undefined);
}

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
    asg.forEach((a) => count.set(a.id, 0));
    slots.forEach((s) => {
      const same = asg.filter((a) => slotKey(a.grade, a.section, "") === slotKey(s.grade, s.section, ""));
      const hit = pickAssignment(same, s.subject);
      if (hit) count.set(hit.id, (count.get(hit.id) ?? 0) + 1);
    });
    for (const a of asg) {
      const n = count.get(a.id) ?? 0;
      if (n !== a.periods) await supabase.from("teacher_assignments").update({ periods: n }).eq("id", a.id);
    }
  }
}
