import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

const ADMIN_EMAIL = "s.m.s.2007777@gmail.com";

type AdminContext = { userId: string; supabase: SupabaseClient<Database> };

export async function ensureAdminHandler({ context }: { context: AdminContext }) {
  const { data: isAdmin, error: accessError } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (accessError || isAdmin !== true) throw new Error("غير مصرح بتنفيذ هذا الإجراء");

  const initialPassword = process.env["ADMIN_INITIAL_PASSWORD"];
  if (!initialPassword) throw new Error("تعذر تهيئة حساب المسؤول");

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // An admin already exists (possibly with a changed email): never recreate the original account.
  const { data: existingAdmins, error: adminQueryError } = await supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin").limit(1);
  if (adminQueryError) throw new Error("تعذر التحقق من حساب المسؤول");
  if (existingAdmins && existingAdmins.length > 0) return { ready: true };
  const { data: users, error: listError } = await supabaseAdmin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listError) throw listError;

  let admin = users.users.find((user) => user.email?.toLowerCase() === ADMIN_EMAIL);
  if (!admin) {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: ADMIN_EMAIL,
      password: initialPassword,
      email_confirm: true,
      user_metadata: { display_name: "سلطان العفري" },
    });
    if (error) throw error;
    admin = data.user;
  }

  const { error: profileError } = await supabaseAdmin.from("profiles").upsert(
    {
      user_id: admin.id,
      display_name: "سلطان العفري",
      job_title: "وكيل الشؤون التعليمية",
    },
    { onConflict: "user_id", ignoreDuplicates: true },
  );
  if (profileError) throw profileError;

  const { error: roleError } = await supabaseAdmin.from("user_roles").upsert(
    { user_id: admin.id, role: "admin" },
    { onConflict: "user_id,role", ignoreDuplicates: true },
  );
  if (roleError) throw roleError;

  return { ready: true };
}

export const ensureAdminAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(ensureAdminHandler);