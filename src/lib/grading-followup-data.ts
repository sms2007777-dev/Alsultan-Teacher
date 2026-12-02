import { supabase } from "@/integrations/supabase/client";
import type { GradingVisit } from "./grading-followup";

export async function loadGradingVisits(teacherId?: string): Promise<GradingVisit[]> {
  const visits: GradingVisit[] = [];
  for (let from = 0; ; from += 500) {
    let q = supabase.from("grading_followups").select("id,teacher_id,visit_date,follow_type,result,notes,feedback,photos,observer_name,created_at").order("visit_date", { ascending: false }).order("created_at", { ascending: false }).order("id");
    if (teacherId) q = q.eq("teacher_id", teacherId);
    const { data, error } = await q.range(from, from + 499);
    if (error) throw new Error("تعذر تحميل زيارات متابعة التصحيح");
    visits.push(...(data ?? []).map((r) => ({ ...r, photos: Array.isArray(r.photos) ? r.photos.filter((p): p is string => typeof p === "string") : [] })) as GradingVisit[]);
    if (!data || data.length < 500) break;
  }
  return visits;
}