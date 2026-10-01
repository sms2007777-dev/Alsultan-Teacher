import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// قائمة أسماء فقط (بدون أي بيانات شخصية) لاستبيان مفتوح برمز صالح
export const getSurveyDirectory = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ token: z.string().min(4).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: s } = await supabaseAdmin.from("pd_surveys").select("audience, is_open").eq("token", data.token).maybeSingle();
    if (!s || !s.is_open) return { names: [] as string[] };
    const table = s.audience === "staff" ? "staff" : "teachers";
    let q = supabaseAdmin.from(table).select("full_name").order("full_name").limit(500);
    if (table === "staff") q = q.eq("is_active", true);
    const { data: rows } = await q;
    const names = Array.from(new Set((rows ?? []).map((r: { full_name: string }) => r.full_name.trim()).filter(Boolean)));
    names.sort((a, b) => a.localeCompare(b, "ar"));
    return { names };
  });
