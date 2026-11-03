import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Row = { plan_id: string; teacher_name: string; approved_at: string };

/** Approval counters + recent approval activity for remedial/support plans. */
export function PlanApprovalAlerts({ groups }: { groups: { a: { id?: string }; plans: { id: string; type: string; students: string[] }[] }[] }) {
  const [rows, setRows] = useState<Row[]>([]);
  const ids = groups.flatMap((g) => (g.a.id ? [g.a.id] : []));
  useEffect(() => {
    if (!ids.length) return;
    void supabase.from("remedial_plan_approvals").select("plan_id,teacher_name,approved_at").in("analysis_id", ids).order("approved_at", { ascending: false }).then(({ data }) => setRows((data ?? []) as Row[]));
  }, [ids.join(",")]);
  const rem = groups.flatMap((g) => g.plans.filter((p) => p.type === "rem"));
  const done = new Set(rows.map((r) => r.plan_id));
  const approved = rem.filter((p) => done.has(p.id)).length;
  const pending = rem.length - approved;
  const pct = rem.length ? Math.round((approved / rem.length) * 100) : 0;
  const week = Date.now() - 7 * 864e5;
  const recent = rows.filter((r) => new Date(r.approved_at).getTime() >= week);
  const name = new Map(rem.map((p) => [p.id, p.students[0] ?? ""]));
  if (!rem.length) return null;
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <span className="relative"><Bell className="h-5 w-5 text-primary" />{pending > 0 && <span className="absolute -top-2 -left-2 rounded-full bg-destructive px-1.5 text-[10px] font-bold text-destructive-foreground">{pending}</span>}</span>
        <b className="text-primary">اعتماد الخطط العلاجية والدعم</b>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-muted/40 p-2"><p className="text-xl font-extrabold text-primary">{rem.length}</p><p className="text-[11px] text-muted-foreground">إجمالي الخطط</p></div>
        <div className="rounded-xl bg-emerald-500/10 p-2"><p className="text-xl font-extrabold text-emerald-700">{approved}</p><p className="text-[11px] text-muted-foreground">معتمدة</p></div>
        <div className="rounded-xl bg-destructive/10 p-2"><p className="text-xl font-extrabold text-destructive">{pending}</p><p className="text-[11px] text-muted-foreground">بانتظار الاعتماد</p></div>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} /></div>
      <p className="mt-1 text-xs text-muted-foreground">نسبة الاعتماد {pct}%</p>
      <div className="mt-3">
        <p className="mb-1 text-xs font-bold text-primary">آخر الحركات (٧ أيام): {recent.length}</p>
        {recent.length ? <ul className="max-h-40 space-y-1 overflow-auto text-xs">{recent.slice(0, 10).map((r) => <li key={r.plan_id} className="rounded-lg bg-muted/30 px-2 py-1">✓ اعتمد {r.teacher_name} خطة {name.get(r.plan_id) || ""} · {new Date(r.approved_at).toLocaleDateString("ar-SA")}</li>)}</ul> : <p className="text-xs text-muted-foreground">لا توجد اعتمادات جديدة هذا الأسبوع.</p>}
      </div>
    </div>
  );
}
