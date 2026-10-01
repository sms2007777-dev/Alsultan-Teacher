import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// قائمة أسماء فقط (بدون أي بيانات شخصية) لاستبيان مفتوح برمز صالح
export const getSurveyDirectory = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ token: z.string().min(4).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: s } = await supabaseAdmin.from("pd_surveys").select("audience, is_open").eq("token", data.token).maybeSingle();
    if (!s || !s.is_open) return { names: [] as string[] };
    const { data: rows } = s.audience === "staff"
      ? await supabaseAdmin.from("staff").select("full_name").eq("is_active", true).limit(500)
      : await supabaseAdmin.from("teachers").select("full_name").limit(500);
    const names = Array.from(new Set((rows ?? []).map((r) => r.full_name.trim()).filter(Boolean)));
    names.sort((a, b) => a.localeCompare(b, "ar"));
    return { names };
  });
