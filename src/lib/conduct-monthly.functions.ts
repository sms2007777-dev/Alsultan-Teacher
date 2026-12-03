import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import type { ConductMarks } from "./conduct-monthly";

type Tables = Database["public"]["Tables"];
export type MonthlyEvaluation = Omit<Tables["conduct_monthly_evaluations"]["Row"], "items"> & { items: ConductMarks };
export type BehaviorNote = Tables["conduct_behavior_notes"]["Row"];
export type ConductAcknowledgment = Tables["conduct_acknowledgments"]["Row"];
export type ConductDisclosure = Tables["conduct_conflict_disclosures"]["Row"];
export type ConductPerson = { person_key: string; full_name: string; job_title: string };

export const getConductOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [permission, admin, directory] = await Promise.all([
      context.supabase.rpc("conduct_can_evaluate"),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("conduct_directory"),
    ]);
    if (permission.error || admin.error || directory.error) throw new Error("تعذر تحميل صلاحيات السلوك الوظيفي");
    const evaluations: MonthlyEvaluation[] = [];
    const notes: BehaviorNote[] = [];
    const acknowledgments: ConductAcknowledgment[] = [];
    const disclosures: ConductDisclosure[] = [];
    for (let from = 0; ; from += 500) {
      const result = await context.supabase.from("conduct_monthly_evaluations").select("*").order("month", { ascending: false }).order("id").range(from, from + 499);
      if (result.error) throw new Error("تعذر تحميل التقييمات");
      evaluations.push(...(result.data ?? []).map((r) => ({ ...r, items: r.items as ConductMarks })));
      if (!result.data || result.data.length < 500) break;
    }
    for (let from = 0; ; from += 500) {
      const [a, d, n] = await Promise.all([
        context.supabase.from("conduct_acknowledgments").select("*").order("id").range(from, from + 499),
        context.supabase.from("conduct_conflict_disclosures").select("*").order("created_at", { ascending: false }).order("id").range(from, from + 499),
        permission.data ? context.supabase.from("conduct_behavior_notes").select("*").order("note_date", { ascending: false }).order("created_at", { ascending: false }).order("id").range(from, from + 499) : Promise.resolve({ data: [] as BehaviorNote[], error: null }),
      ]);
      if (a.error || d.error || n.error) throw new Error("تعذر تحميل سجلات المتابعة");
      acknowledgments.push(...(a.data ?? [])); disclosures.push(...(d.data ?? [])); notes.push(...(n.data ?? []));
      if ((a.data?.length ?? 0) < 500 && (d.data?.length ?? 0) < 500 && (n.data?.length ?? 0) < 500) break;
    }
    return { canEvaluate: Boolean(permission.data), isAdmin: Boolean(admin.data), people: directory.data ?? [], evaluations, notes, acknowledgments, disclosures };
  });
export type ConductOverview = Awaited<ReturnType<typeof getConductOverview>>;