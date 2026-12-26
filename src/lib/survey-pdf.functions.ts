import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseSurveyPdfDraft } from "./survey-pdf";

export const extractSurveyPdf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value) => z.object({
    images: z.array(z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/).max(1500000)).min(1).max(12),
  }).refine(d => d.images.reduce((n, image) => n + image.length, 0) <= 10000000, "الملف كبير؛ قلّل عدد الصفحات").parse(value))
  .handler(async ({ data, context }) => {
    const { data: admin, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (error || !admin) throw new Error("غير مصرح");
    const { readSurveyPdf } = await import("./survey-pdf.server");
    return parseSurveyPdfDraft(await readSurveyPdf(data.images));
  });