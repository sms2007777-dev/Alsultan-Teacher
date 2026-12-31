import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, ClipboardSignature, PenLine } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ar } from "@/lib/schedule-utils";
import { pendingRemedialPlans, signableRemedialPlans, type SignablePlan } from '@/lib/pending-remedial-plans';
import { loadPlanApprovalKeys } from '@/lib/pending-remedial-plans.data';
import type { AnalysisLike } from '@/lib/results-progress';
import { getMyIdentity } from "@/lib/identity-cache";

type State = { pending: number; total: number; subjects: string[]; first?: { analysis: string; plan: string } };

/**
 * بطاقة بارزة في لوحة المعلم: عدد خططه العلاجية المسندة إليه التي لم يعتمدها بعد،
 * مع زر يفتحها مباشرة في صفحة النتائج للتوقيع. بياناته هو فقط عبر teacher_ids.
 */
export function PendingPlansCard({ uid }: { uid: string }) {
  const [state, setState] = useState<State | null | undefined>(undefined);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void (async () => {
      setError(false);
      setState(undefined);
      const teacherId = (await getMyIdentity(uid))?.teacherId;
      if (!active) return;
      if (!teacherId) { setState(null); return; }
      const teacher = { id: teacherId };
      const analyses: AnalysisLike[] = [];
      for (;;) {
        const { data: page, error } = await supabase
          .from("result_analyses")
          .select("id,subject,grade,section,exam_type,title,max_score,students,created_at,wizard")
          .contains("teacher_ids", [teacher.id])
          .order("created_at", { ascending: false })
          .order("id")
          .range(analyses.length, analyses.length + 299);
        if (!active) return;
        if (error) throw error;
        if (!page?.length) break;
        analyses.push(...(page as AnalysisLike[]));

      }
      const plansOf = (a: AnalysisLike) => (a.wizard?.plans ?? []) as SignablePlan[];
      const plans = signableRemedialPlans(analyses, plansOf);
      const approved = await loadPlanApprovalKeys(plans.map(({ a, p }) => p.originAnalysisId || a.id!));
      if (!active) return;
      const pendingPlans = pendingRemedialPlans(analyses, plansOf, approved);
      const first = pendingPlans[0];
      setState({
        pending: pendingPlans.length,
        total: plans.length,
        subjects: [...new Set(pendingPlans.map(({ a }) => a.subject ?? "").filter(Boolean))].slice(0, 3),
        ...(first ? { first: { analysis: first.a.id!, plan: first.p.id } } : {}),
      });
    })().catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [uid, retry]);

  if (error) return <section className="ds-card mt-6 rounded-2xl border border-border bg-card p-5"><p>تعذر تحميل الخطط المنتظرة للتوقيع.</p><button className="mt-2 font-bold text-primary" onClick={() => setRetry(n => n + 1)}>إعادة تحميل الخطط</button></section>;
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
        <Link to="/teacher-work/results" search={{ plans: "all" }} className="rounded-full border border-tech/50 px-4 py-2 text-xs font-bold text-tech transition hover:bg-tech/10">عرض خططي</Link>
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
          search={{ plans: "pending", ...(state.first ? { openAnalysis: state.first.analysis, openPlan: state.first.plan } : {}) }}
          className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-gold px-6 text-base font-extrabold text-primary shadow-brand transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
        >
          <PenLine className="h-5 w-5" aria-hidden="true" />
          فتح الخطط للتوقيع
        </Link>
      </div>
    </section>
  );
}
