import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** كل المستخدمين المسجلين في المنصة (للمدير فقط) */
export const listPlatformUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("غير مصرح");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const users: { id: string; email: string }[] = [];
    for (let page = 1; page < 50; page++) {
      const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error(error.message);
      users.push(...data.users.map((u) => ({ id: u.id, email: u.email ?? "" })));
      if (data.users.length < 1000) break;
    }
    const { data: profs } = await supabaseAdmin.from("profiles").select("user_id, display_name, job_title");
    const pm = new Map((profs ?? []).map((p) => [p.user_id, p]));
    return users
      .map((u) => {
        const p = pm.get(u.id);
        return { id: u.id, name: p?.display_name?.trim() || u.email.split("@")[0] || "مستخدم", role: p?.job_title ?? "" };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "ar"));
  });
