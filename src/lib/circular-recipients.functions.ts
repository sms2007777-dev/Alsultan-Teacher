import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CircularPerson } from "./circular-recipients";

export const getCircularRecipients = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CircularPerson[]> => {
    const { data: admin, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (roleError || !admin) throw new Error("غير مصرح بعرض المستلمين");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const [profiles, teachers, staff, assignments] = await Promise.all([
      db.from("profiles").select("user_id,display_name,job_title"),
      db.from("teachers").select("user_id,full_name").not("user_id", "is", null),
      db.from("staff").select("user_id,full_name,position").not("user_id", "is", null),
      db.from("assignments").select("person_name,task,expires_on"),
    ]);
    if ([profiles, teachers, staff, assignments].some((r) => r.error)) throw new Error("تعذّر تحميل قائمة المستلمين كاملة");
    const people = new Map<string, CircularPerson>();
    for (const row of profiles.data ?? []) people.set(row.user_id, { user_id: row.user_id, name: row.display_name, kind: row.job_title });
    for (const row of teachers.data ?? []) {
      if (!row.user_id) continue;
      people.set(row.user_id, { user_id: row.user_id, name: row.full_name, kind: "معلم" });
    }
    for (const row of staff.data ?? []) {
      if (!row.user_id) continue;
      const previous = people.get(row.user_id);
      people.set(row.user_id, { user_id: row.user_id, name: previous?.name || row.full_name, kind: previous?.kind === "معلم" ? `معلم · ${row.position || "إداري"}` : row.position || previous?.kind || "إداري" });
    }
    // Auth is authoritative: include accounts without a directory/profile row,
    // and exclude deleted accounts left in directory data. Never return emails.
    const accounts = new Map<string, CircularPerson>();
    for (let page = 1; ; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error("تعذّر تحميل جميع حسابات المنصة");
      for (const account of data.users) {
        accounts.set(account.id, people.get(account.id) ?? { user_id: account.id, name: `مستخدم المنصة ${account.id.slice(0, 8)}`, kind: "مستخدم" });
      }
      if (data.users.length < 1000) break;
    }
    const today = new Date().toISOString().slice(0, 10);
    for (const person of accounts.values()) {
      const tasks = (assignments.data ?? []).filter((a) => a.person_name?.trim() === person.name.trim() && a.task && (!a.expires_on || a.expires_on >= today)).map((a) => a.task.trim());
      const extra = [...new Set(tasks)].filter((task) => !person.kind.includes(task));
      if (extra.length) person.kind = `${person.kind} · ${extra.join(" · ")}`;
    }
    return [...accounts.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
  });