import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

function generatePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  let out = "";
  for (const b of bytes) out += chars[b % chars.length];
  // ensure letters + digits
  return out.slice(0, 8) + "7" + "k";
}

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!data) throw new Error("غير مصرح");
}

export const provisionTeacherAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ teacherId: z.string().uuid(), password: z.string().min(8).max(72).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: t, error } = await supabaseAdmin.from("teachers").select("*").eq("id", data.teacherId).single();
    if (error || !t) throw new Error("المعلم غير موجود");
    if (!t.email) throw new Error("أضف البريد الإلكتروني للمعلم أولًا");
    const password = data.password ?? generatePassword();
    let uid = t.user_id;
    if (uid) {
      const { error: e } = await supabaseAdmin.auth.admin.updateUserById(uid, { email: t.email, password, email_confirm: true });
      if (e) throw new Error(e.message.includes("already") ? "البريد مستخدم لحساب آخر" : "تعذر تحديث الحساب");
    } else {
      const { data: created, error: e } = await supabaseAdmin.auth.admin.createUser({
        email: t.email, password, email_confirm: true, user_metadata: { display_name: t.full_name },
      });
      if (e || !created.user) throw new Error(e?.message.includes("already") ? "البريد مستخدم لحساب آخر" : "تعذر إنشاء الحساب");
      uid = created.user.id;
      await supabaseAdmin.from("user_roles").upsert({ user_id: uid, role: "teacher" }, { onConflict: "user_id,role", ignoreDuplicates: true });
      await supabaseAdmin.from("profiles").upsert({ user_id: uid, display_name: t.full_name, job_title: "معلم" }, { onConflict: "user_id", ignoreDuplicates: true });
      await supabaseAdmin.from("teachers").update({ user_id: uid }).eq("id", t.id);
    }
    return { password, email: t.email };
  });

export const deleteTeachers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ids: z.array(z.string().uuid()).min(1).max(500) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows } = await supabaseAdmin.from("teachers").select("user_id").in("id", data.ids);
    for (const r of rows ?? []) if (r.user_id) await supabaseAdmin.auth.admin.deleteUser(r.user_id);
    const { error } = await supabaseAdmin.from("teachers").delete().in("id", data.ids);
    if (error) throw new Error("تعذر الحذف");
    return { ok: true };
  });
