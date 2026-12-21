import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const extractLearningOutcomes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ lastDomain: z.string().max(200), images: z.array(z.string().regex(/^data:image\/(jpeg|png);base64,/).max(8_000_000)).min(1).max(4) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: allowed, error } = await context.supabase.rpc("can_manage_learning_outcomes");
    if (error || !allowed) throw new Error("رفع نواتج التعلم للمدير والوكيل فقط");
    const { readLearningOutcomes } = await import("./ai/learning-outcomes.server");
    return readLearningOutcomes(data.images, data.lastDomain);
  });

export const extractTextbookLessons = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ lastUnit: z.string().max(200), images: z.array(z.string().regex(/^data:image\/(jpeg|png);base64,/).max(8_000_000)).min(1).max(4) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: allowed, error } = await context.supabase.rpc("can_manage_learning_outcomes");
    if (error || !allowed) throw new Error("رفع دروس الكتب للمدير والوكيل فقط");
    const { readTextbookIndex } = await import("./ai/textbook-lessons.server");
    return readTextbookIndex(data.images, data.lastUnit);
  });
