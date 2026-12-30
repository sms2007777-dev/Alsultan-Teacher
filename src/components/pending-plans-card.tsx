import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, ClipboardSignature, PenLine } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ar } from "@/lib/schedule-utils";
import { remedialPlanFamily } from "@/lib/remedial-continuity";
import { planApprovalSnapshot, sameSnapshot } from "@/lib/remedial-official";

type PlanLike = { id: string; type: string; title?: string; continuityKey?: string; originAnalysisId?: string; continuedFromPeriod?: string; closureDecision?: string };
type AnalysisLike = { id: string; subject?: string; created_at?: string; wizard?: { plans?: PlanLike[]; info?: { period?: string } } };
type State = { pending: number; total: number; subjects: string[] };

const PERIOD_RANK: Record<string, number> = { p1: 1, p2: 2, final: 3 };

/**
 * بطاقة بارزة في لوحة المعلم: عدد خططه العلاجية المسندة إليه التي لم يعتمدها بعد،
 * مع زر يفتحها مباشرة في صفحة النتائج للتوقيع. بياناته هو فقط عبر teacher_ids.
 */
export function PendingPlansCard({ uid }: { uid: string }) {
  const [state, setState] = useState<State | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void (async () => {
      const { data: teacher, error: tErr } = await supabase.from("teachers").select("id").eq("user_id", uid).maybeSingle();
      if (!active) return;
      if (tErr || !teacher) { if (tErr) console.error("pending plans: teacher lookup failed", tErr.code, tErr.message); setState(null); return; }
      const analyses: AnalysisLike[] = [];
      for (;;) {
        const { data: page, error } = await supabase
          .from("result_analyses")
          .select("id,subject,created_at,wizard")
          .contains("teacher_ids", [teacher.id])
          .order("created_at", { ascending: false })
          .order("id")
          .range(analyses.length, analyses.length + 299);
        if (!active) return;
        if (error) { console.error("pending plans: analyses load failed", error.code, error.message); setState(null); return; }
        if (!page?.length) break;
        analyses.push(...(page as AnalysisLike[]));
        if (page.length < 300) break;
      }
      // أحدث نسخة من كل خطة مستمرة، كما في صفحة النتائج
      const latest = new Map<string, { a: AnalysisLike; p: PlanLike; order: string }>();
      for (const a of analyses) for (const p of a.wizard?.plans ?? []) {
        if (p.type !== "rem" || p.closureDecision) continue;
        const key = p.continuityKey ? remedialPlanFamily(a.id, p) : `${a.id}:${p.id}`;
        const order = `${String(PERIOD_RANK[a.wizard?.info?.period ?? ""] ?? 0).padStart(2, "0")}:${a.created_at ?? ""}`;
        if ((latest.get(key)?.order ?? "") < order) latest.set(key, { a, p, order });
      }
      const plans = [...latest.values()];
      if (!plans.length) { setState({ pending: 0, total: 0, subjects: [] }); return; }
      const ids = [...new Set(plans.map(({ a, p }) => p.originAnalysisId || a.id))];
      const { data: approvals, error: aErr } = await supabase
        .from("remedial_plan_approvals")
        .select("analysis_id,plan_id,snapshot")
        .in("analysis_id", ids);
      if (!active) return;
      if (aErr) { console.error("pending plans: approvals load failed", aErr.code, aErr.message); setState(null); return; }
      const approved = new Set((approvals ?? []).filter((r) => {
        const hit = plans.find(({ a, p }) => (p.originAnalysisId || a.id) === r.analysis_id && p.id === r.plan_id);
        return hit && sameSnapshot(r.snapshot, planApprovalSnapshot(hit.p as unknown as Record<string, unknown>));
      }).map((r) => `${r.analysis_id}:${r.plan_id}`));
      const pendingPlans = plans.filter(({ a, p }) => !approved.has(`${p.originAnalysisId || a.id}:${p.id}`));
      setState({
        pending: pendingPlans.length,
        total: plans.length,
        subjects: [...new Set(pendingPlans.map(({ a }) => a.subject ?? "").filter(Boolean))].slice(0, 3),
      });
    })();
    return () => { active = false; };
  }, [uid]);

  if (state === undefined || state === null || state.total === 0) return null;
  const done = state.total - state.pending;
  const pct = Math.round((done / state.total) * 100);

  if (state.pending === 0) {
    return (
      <section className="ds-card mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-tech/40 bg-card p-5" aria-label="الخطط العلاجية">
        <span className="grid size-10 place-items-center rounded-xl bg-tech/15 text-tech"><CheckCircle2 className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-extrabold">الخطط العلاجية</h2>
          <p className="text-xs text-muted-foreground">اعتمدت جميع خططك المسندة إليك ({ar(state.total)}) — لا توجد خطط تنتظر توقيعك.</p>
        </div>
        <Link to="/teacher-work/results" search={{ plans: "pending" }} className="rounded-full border border-tech/50 px-4 py-2 text-xs font-bold text-tech transition hover:bg-tech/10">عرض خططي</Link>
      </section>
    );
  }

  return (
    <section className="ds-card mt-6 overflow-hidden rounded-2xl border-2 border-gold bg-card shadow-brand" aria-label="خطط علاجية تنتظر توقيعك">
      <div className="flex flex-wrap items-center gap-4 bg-gold/10 p-5">
        <span className="relative grid size-14 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground">
          <ClipboardSignature className="h-7 w-7" aria-hidden="true" />
          <span className="absolute -top-2 -start-2 grid min-w-7 place-items-center rounded-full bg-destructive px-1.5 py-0.5 text-xs font-extrabold text-destructive-foreground" aria-hidden="true">{ar(state.pending)}</span>
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-extrabold text-primary sm:text-2xl">
            لديك {ar(state.pending)} {state.pending === 1 ? "خطة علاجية تنتظر" : state.pending === 2 ? "خطتان علاجيتان تنتظران" : "خطط علاجية تنتظر"} توقيعك
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            اعتمدها الآن ليظهر أثرها للمشرف وتبدأ متابعتها{state.subjects.length ? <> · {state.subjects.join("، ")}</> : null}
          </p>
          <div className="mt-3 max-w-md">
            <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="نسبة الخطط المعتمدة">
              <div className="h-full rounded-full bg-gradient-to-l from-tech to-gold transition-all" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">اعتمدت {ar(done)} من {ar(state.total)} خطة ({ar(pct)}٪)</p>
          </div>
        </div>
        <Link
          to="/teacher-work/results"
          search={{ plans: "pending" }}
          className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-gold px-6 text-base font-extrabold text-primary shadow-brand transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
        >
          <PenLine className="h-5 w-5" aria-hidden="true" />
          فتح الخطط للتوقيع
        </Link>
      </div>
    </section>
  );
}
