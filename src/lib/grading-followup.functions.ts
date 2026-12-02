import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { GradingVisit } from "./grading-followup";

export type GradingTeacher = { id: string; full_name: string; specialization: string; subjects: string[]; grades: string[] };

export const getGradingOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: directory, error } = await context.supabase.rpc("grading_followup_context");
    if (error) throw new Error("تعذر تحميل متابعة التصحيح أو ليس لديك صلاحية المتابعة");
    const details = directory as unknown as { observer_name: string; teachers: GradingTeacher[] };
    const visits: GradingVisit[] = [];
    for (let from = 0; ; from += 500) {
      const { data, error: e } = await context.supabase.from("grading_followups").select("id,teacher_id,visit_date,follow_type,result,notes,feedback,photos,observer_name,created_at").order("visit_date", { ascending: false }).order("created_at", { ascending: false }).order("id").range(from, from + 499);
      if (e) throw new Error("تعذر تحميل الزيارات؛ حاول مرة أخرى");
      visits.push(...(data ?? []).map((r) => ({ ...r, photos: Array.isArray(r.photos) ? r.photos.filter((p): p is string => typeof p === "string") : [] })) as GradingVisit[]);
      if (!data || data.length < 500) break;
    }
    return { ...details, visits };
  });