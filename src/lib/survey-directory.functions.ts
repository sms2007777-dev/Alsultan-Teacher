import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { AUD_POSITION_KEYS } from "./survey-audiences";

// قائمة أسماء فقط (بدون أي بيانات شخصية) لاستبيان مفتوح برمز صالح
// preferred: الأسماء المطابقة لمسمى الاستبيان (مثل الموجه الطلابي) بحسب بيانات المنصة
export const getSurveyDirectory = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ token: z.string().min(4).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: s } = await supabaseAdmin.from("pd_surveys").select("audience, is_open").eq("token", data.token).maybeSingle();
    if (!s || !s.is_open) return { names: [] as string[], preferred: [] as string[] };
    const clean = (xs: string[]) => Array.from(new Set(xs.map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean)));
    const sortAr = (xs: string[]) => xs.sort((a, b) => a.localeCompare(b, "ar"));
    if (s.audience === "teacher") {
      const { data: rows } = await supabaseAdmin.from("teachers").select("full_name").limit(500);
      return { names: sortAr(clean((rows ?? []).map((r) => r.full_name))), preferred: [] as string[] };
    }
    const { data: rows } = await supabaseAdmin.from("staff").select("full_name, position").eq("is_active", true).limit(500);
    const keys = AUD_POSITION_KEYS[s.audience] ?? [];
    const match = (rows ?? []).filter((r) => keys.some((k) => (r.position ?? "").includes(k)));
    const preferred = sortAr(clean(match.map((r) => r.full_name)));
    const rest = sortAr(clean((rows ?? []).map((r) => r.full_name))).filter((n) => !preferred.includes(n));
    return { names: [...preferred, ...rest], preferred };
  });

// بيانات استبيان مفتوح برابطه الخاص فقط (دون كشف الرموز)
export const getOpenSurvey = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ token: z.string().min(4).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: s } = await supabaseAdmin.from("pd_surveys").select("id, title, intro, audience, questions").eq("token", data.token).eq("is_open", true).maybeSingle();
    return s ? { id: s.id as string, title: s.title as string, intro: (s.intro ?? null) as string | null, audience: s.audience as string, questionsJson: JSON.stringify(s.questions ?? []) } : null;
  });
