import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const generateAcademicWeeklyWork = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ planId: z.string().uuid(), week: z.string().max(100), tasks: z.array(z.string().max(1000)).max(100), existing: z.array(z.array(z.string().max(2000))).max(5), notes: z.string().max(5000) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: plan, error } = await context.supabase.from("school_plans").select("id,category").eq("id", data.planId).eq("category", "academic").maybeSingle();
    if (error || !plan) return { error: "غير مصرح بالوصول لهذه الخطة.", days: null };
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) return { error: "خدمة التوليد الذكي غير مهيأة حاليًا.", days: null };
    const { proposeWeeklyWork } = await import("@/lib/ai/academic-weekly.server");
    return proposeWeeklyWork(apiKey, JSON.stringify({ week: data.week, dailyTasks: data.tasks, existing: data.existing, notes: data.notes }));
  });