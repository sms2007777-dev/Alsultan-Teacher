import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const extractSchoolPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ planId: z.string().uuid(), images: z.array(z.string().regex(/^data:image\/(jpeg|png);base64,/).max(8_000_000)).min(1).max(4) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: plan, error } = await context.supabase.from("school_plans").select("id").eq("id", data.planId).maybeSingle();
    if (error || !plan) throw new Error("غير مصرح بقراءة هذه الخطة");
    const { readSchoolPlan } = await import("./ai/school-plan.server");
    return readSchoolPlan(data.images);
  });