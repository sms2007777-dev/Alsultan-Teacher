import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// إضافة الشخص نفسه كمعلم وكعضو في الهيئة الإدارية بحساب دخول واحد مشترك.
export const addAsOtherRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({
      source: z.enum(["teacher", "staff"]),
      id: z.string().uuid(),
      position: z.string().min(2).max(60).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!ok) throw new Error("غير مصرح");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.source === "teacher") {
      const { data: t } = await supabaseAdmin.from("teachers").select("*").eq("id", data.id).single();
      if (!t) throw new Error("المعلم غير موجود");
      const { data: exist } = await supabaseAdmin.from("staff").select("id").eq("national_id", t.national_id).maybeSingle();
      if (exist) throw new Error("مضاف مسبقًا في الهيئة الإدارية");
      const { error } = await supabaseAdmin.from("staff").insert({
        full_name: t.full_name,
        national_id: t.national_id,
        phone: t.phone,
        email: t.email,
        position: data.position ?? "وكيل",
        permissions: ["عرض لوحة القيادة"],
        user_id: t.user_id,
      });
      if (error) throw new Error("تعذر الإضافة");
      if (t.user_id) await supabaseAdmin.from("user_roles").upsert({ user_id: t.user_id, role: "staff" }, { onConflict: "user_id,role", ignoreDuplicates: true });
      return { linked: Boolean(t.user_id) };
    }

    const { data: s } = await supabaseAdmin.from("staff").select("*").eq("id", data.id).single();
    if (!s) throw new Error("العضو غير موجود");
    const { data: exist } = await supabaseAdmin.from("teachers").select("id").eq("national_id", s.national_id).maybeSingle();
    if (exist) throw new Error("مضاف مسبقًا في المعلمين");
    const { error } = await supabaseAdmin.from("teachers").insert({
      full_name: s.full_name,
      national_id: s.national_id,
      phone: s.phone,
      email: s.email,
      specialization: "",
      user_id: s.user_id,
    });
    if (error) throw new Error("تعذر الإضافة");
    if (s.user_id) await supabaseAdmin.from("user_roles").upsert({ user_id: s.user_id, role: "teacher" }, { onConflict: "user_id,role", ignoreDuplicates: true });
    return { linked: Boolean(s.user_id) };
  });
