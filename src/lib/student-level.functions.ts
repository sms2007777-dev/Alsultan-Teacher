import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { loadStudentLevelSource } from "./student-level-query";

export const getStudentLevelAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: admin, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (error || !admin) throw new Error("بطاقات مستوى الطلاب متاحة لمدير المنصة فقط.");
    return loadStudentLevelSource(context.supabase);
  });
