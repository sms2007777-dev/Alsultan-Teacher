import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!data) throw new Error("غير مصرح");
}

export const provisionStaffAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ staffId: z.string().uuid(), password: z.string().min(8).max(72) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: s, error } = await supabaseAdmin.from("staff").select("*").eq("id", data.staffId).single();
    if (error || !s) throw new Error("الموظف غير موجود");
    if (!s.email) throw new Error("أضف البريد الإلكتروني أولًا");
    let uid = s.user_id;
    if (uid) {
      const { error: e } = await supabaseAdmin.auth.admin.updateUserById(uid, { email: s.email, password: data.password, email_confirm: true });
      if (e) throw new Error(e.message.includes("already") ? "البريد مستخدم لحساب آخر" : "تعذر تحديث الحساب");
    } else {
      const { data: c, error: e } = await supabaseAdmin.auth.admin.createUser({ email: s.email, password: data.password, email_confirm: true, user_metadata: { display_name: s.full_name } });
      if (e || !c.user) throw new Error(e?.message.includes("already") ? "البريد مستخدم لحساب آخر" : "تعذر إنشاء الحساب");
      uid = c.user.id;
      await supabaseAdmin.from("user_roles").upsert({ user_id: uid, role: "staff" }, { onConflict: "user_id,role", ignoreDuplicates: true });
      await supabaseAdmin.from("profiles").upsert({ user_id: uid, display_name: s.full_name, job_title: s.position }, { onConflict: "user_id", ignoreDuplicates: true });
      await supabaseAdmin.from("staff").update({ user_id: uid }).eq("id", s.id);
    }
    if (!s.is_active) await supabaseAdmin.auth.admin.updateUserById(uid, { ban_duration: "876000h" });
    return { email: s.email };
  });

export const setStaffActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ staffId: z.string().uuid(), active: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: s } = await supabaseAdmin.from("staff").select("user_id").eq("id", data.staffId).single();
    if (s?.user_id) {
      const { error } = await supabaseAdmin.auth.admin.updateUserById(s.user_id, { ban_duration: data.active ? "none" : "876000h" });
      if (error) throw new Error("تعذر تحديث حالة الحساب");
    }
    await supabaseAdmin.from("staff").update({ is_active: data.active }).eq("id", data.staffId);
    return { ok: true };
  });

export const deleteStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ids: z.array(z.string().uuid()).min(1).max(500) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows } = await supabaseAdmin.from("staff").select("user_id").in("id", data.ids);
    for (const r of rows ?? []) if (r.user_id) await supabaseAdmin.auth.admin.deleteUser(r.user_id);
    await supabaseAdmin.from("staff").delete().in("id", data.ids);
    return { ok: true };
  });
