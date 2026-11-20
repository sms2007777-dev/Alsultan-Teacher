import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** كل المستخدمين المسجلين في المنصة (للمدير فقط) */
export const listPlatformUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("غير مصرح");
    const {data:people,error} = await context.supabase.rpc('platform_people_directory', {});
    if (error) throw new Error('تعذّر تحميل جميع المستخدمين');
    return (people ?? [])
      .flatMap(p => p.user_id ? [{id:p.user_id,name:p.full_name,role:p.job_title}] : [])
      .sort((a, b) => a.name.localeCompare(b.name, "ar"));
  });
