import { useEffect, useMemo, useState } from "react";
import { Bell, CheckCircle2, Clock, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Row = { plan_id: string; teacher_name: string; approved_at: string };
type G = { a: { id?: string; subject?: string; title?: string; wizard?: any }; plans: { id: string; type: string; students: string[]; title?: string }[] };

const teacherOf = (a: G["a"]) => String(a.wizard?.info?.teacher ?? "").trim() || "غير محدد";
const dt = (s: string) => new Date(s).toLocaleDateString("ar-SA");

/** Approval follow-up for remedial/support plans: counters, per-teacher breakdown, recent activity and pending list. */
export function PlanApprovalAlerts({ groups }: { groups: G[] }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [tab, setTab] = useState<"t" | "recent" | "pending">("t");
  const [who, setWho] = useState("");
  const ids = groups.flatMap((g) => (g.a.id ? [g.a.id] : []));
  useEffect(() => {
    if (!ids.length) return;
    void supabase.from("remedial_plan_approvals").select("plan_id,teacher_name,approved_at").in("analysis_id", ids).order("approved_at", { ascending: false }).then(({ data }) => setRows((data ?? []) as Row[]));
  }, [ids.join(",")]);

  const apr = useMemo(() => new Map(rows.map((r) => [r.plan_id, r])), [rows]);
  const all = useMemo(() => groups.flatMap((g) => g.plans.filter((p) => p.type === "rem").map((p) => ({ p, teacher: teacherOf(g.a), subject: g.a.subject ?? "" }))), [groups]);
  const byT = useMemo(() => {
    const m = new Map<string, { total: number; ok: number; last: string | null }>();
    for (const x of all) {
      const e = m.get(x.teacher) ?? { total: 0, ok: 0, last: null };
      e.total++; const r = apr.get(x.p.id);
      if (r) { e.ok++; if (!e.last || r.approved_at > e.last) e.last = r.approved_at; }
      m.set(x.teacher, e);
    }
    return [...m.entries()].map(([name, v]) => ({ name, ...v, pct: Math.round((v.ok / v.total) * 100) })).sort((a, b) => b.pct - a.pct || b.ok - a.ok);
  }, [all, apr]);

  if (!all.length) return null;
  const approved = all.filter((x) => apr.has(x.p.id)).length;
  const pending = all.length - approved;
  const pct = Math.round((approved / all.length) * 100);
  const week = Date.now() - 7 * 864e5;
  const recent = rows.filter((r) => new Date(r.approved_at).getTime() >= week);
  const stu = new Map(all.map((x) => [x.p.id, x]));
  const pendList = all.filter((x) => !apr.has(x.p.id) && (!who || x.teacher === who));
  const active = byT.filter((t) => t.ok > 0).length;
  const tabBtn = (k: typeof tab, l: string) => <button onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${tab === k ? "bg-primary text-primary-foreground" : "bg-muted text-primary"}`}>{l}</button>;

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <span className="relative"><Bell className="h-5 w-5 text-primary" />{pending > 0 && <span className="absolute -top-2 -left-2 rounded-full bg-destructive px-1.5 text-[10px] font-bold text-destructive-foreground">{pending}</span>}</span>
        <b className="text-primary">متابعة اعتماد الخطط العلاجية والدعم</b>
      </div>
      <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <div className="rounded-xl bg-muted/40 p-2"><p className="text-xl font-extrabold text-primary">{all.length}</p><p className="text-[11px] text-muted-foreground">إجمالي الخطط</p></div>
        <div className="rounded-xl bg-emerald-500/10 p-2"><p className="text-xl font-extrabold text-emerald-700">{approved}</p><p className="text-[11px] text-muted-foreground">معتمدة</p></div>
        <div className="rounded-xl bg-destructive/10 p-2"><p className="text-xl font-extrabold text-destructive">{pending}</p><p className="text-[11px] text-muted-foreground">بانتظار الاعتماد</p></div>
        <div className="rounded-xl bg-accent/15 p-2"><p className="text-xl font-extrabold text-primary">{active} / {byT.length}</p><p className="text-[11px] text-muted-foreground">معلمون بدؤوا الاعتماد</p></div>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} /></div>
      <p className="mt-1 text-xs text-muted-foreground">نسبة الاعتماد الكلية {pct}%</p>

      <div className="mt-3 flex flex-wrap gap-1.5">{tabBtn("t", "حسب المعلم")}{tabBtn("recent", `آخر الحركات (${recent.length})`)}{tabBtn("pending", `المتبقية (${pending})`)}</div>

      {tab === "t" && <div className="mt-2 max-h-72 overflow-auto"><table className="w-full text-xs"><thead><tr className="bg-muted text-primary"><th className="p-1.5 text-start">المعلم</th><th>الخطط</th><th>معتمدة</th><th>متبقية</th><th>النسبة</th><th>آخر اعتماد</th></tr></thead><tbody>
        {byT.map((t) => <tr key={t.name} className="border-b border-border text-center"><td className="p-1.5 text-start font-bold"><button className="hover:underline" onClick={() => { setWho(t.name); setTab("pending"); }}>{t.name}</button></td><td>{t.total}</td><td className="text-emerald-700">{t.ok}</td><td className="text-destructive">{t.total - t.ok}</td>
          <td><div className="flex items-center gap-1"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className={`h-full ${t.pct === 100 ? "bg-emerald-600" : "bg-accent"}`} style={{ width: `${t.pct}%` }} /></div>{t.pct}%</div></td>
          <td>{t.last ? dt(t.last) : <span className="text-muted-foreground">لم يبدأ</span>}</td></tr>)}
      </tbody></table></div>}

      {tab === "recent" && <div className="mt-2">{recent.length ? <ul className="max-h-60 space-y-1 overflow-auto text-xs">{recent.map((r) => <li key={r.plan_id} className="flex items-center gap-1.5 rounded-lg bg-muted/30 px-2 py-1"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />اعتمد <b>{r.teacher_name}</b> خطة <b>{stu.get(r.plan_id)?.p.students[0] ?? ""}</b>{stu.get(r.plan_id)?.subject ? ` · ${stu.get(r.plan_id)?.subject}` : ""} · {dt(r.approved_at)}</li>)}</ul> : <p className="text-xs text-muted-foreground">لا توجد اعتمادات خلال آخر ٧ أيام.</p>}</div>}

      {tab === "pending" && <div className="mt-2">
        <div className="mb-2 flex items-center gap-2 text-xs"><Users className="h-4 w-4 text-primary" /><select className="h-8 rounded-lg border border-border bg-background px-2" value={who} onChange={(e) => setWho(e.target.value)}><option value="">كل المعلمين</option>{byT.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}</select><span className="text-muted-foreground">{pendList.length} خطة</span></div>
        {pendList.length ? <ul className="max-h-60 space-y-1 overflow-auto text-xs">{pendList.slice(0, 200).map((x) => <li key={x.p.id} className="flex items-center gap-1.5 rounded-lg bg-destructive/5 px-2 py-1"><Clock className="h-3.5 w-3.5 text-destructive" /><b>{x.p.students[0] ?? x.p.title}</b> · {x.subject} · {x.teacher}</li>)}</ul> : <p className="text-xs text-emerald-700">كل الخطط معتمدة 🎉</p>}
      </div>}
    </div>
  );
}
