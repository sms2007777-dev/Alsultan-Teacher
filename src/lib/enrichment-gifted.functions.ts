import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { successTracks, wholeStudentExcellence, type SuccessAnalysis } from "@/lib/student-success";

/** المتميزون: نقص إجمالي ≤ ٥ درجات من مجموع جميع مواد الفصل (آخر اختبار لكل مادة).
 * يُحسب على كل التحليلات، ثم يُعاد للمعلم فقط من يظهرون في تحليلاته هو. */
export const getGiftedStudents = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const cols = "id,title,subject,grade,section,max_score,exam_type,exam_date,created_at,students,wizard";
  const { data: mine, error } = await context.supabase.from("result_analyses").select(cols);
  if (error) throw new Error("تعذّر تحميل التحليلات");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: all } = await supabaseAdmin.from("result_analyses").select(cols);
  const stars = wholeStudentExcellence(successTracks((all ?? []) as unknown as SuccessAnalysis[]), "latest", "", 5);
  const myTracks = successTracks((mine ?? []) as unknown as SuccessAnalysis[]);
  const out = new Map<string, Set<string>>();
  for (const s of stars) {
    const subs = myTracks.filter((t) => t.name === s.name && t.grade === s.grade && t.section === s.section).map((t) => t.subject);
    if (!subs.length) continue;
    const set = out.get(s.name) ?? new Set<string>(); subs.forEach((x) => set.add(x)); out.set(s.name, set);
  }
  return [...out.entries()].map(([name, set]) => ({ name, subjects: [...set] })).sort((a, b) => a.name.localeCompare(b.name, "ar"));
});
