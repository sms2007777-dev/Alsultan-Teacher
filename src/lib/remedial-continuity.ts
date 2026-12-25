import { gradeRank } from "./grade-order";
import { resultsFolderRows } from "./results-folders";
import type { PeriodKey } from "./results-progress";
import { periodLabel } from "./results-progress";
import { normName } from "./schedule-utils";
import { resultDirectoryName } from "./results-distribution-names";

export type RemedialAction = { action: string; owner: string; duration: string; date?: string; status?: string; note?: string };
export type RemedialPeriodFollowup = {
  period: Exclude<PeriodKey, "other">;
  analysisId: string;
  score: number | null;
  max: number;
  actions: string;
  notes: string;
  entries: RemedialAction[];
  decision?: "تحققت الأهداف";
};
export type ContinuityPlan = {
  id: string;
  type: "rem" | "enr";
  title: string;
  students: string[];
  status: "active" | "done";
  continuityKey?: string;
  originAnalysisId?: string;
  continuedFromPeriod?: Exclude<PeriodKey, "other">;
  periodFollowups?: RemedialPeriodFollowup[];
  closureDecision?: "تحققت الأهداف";
};
export type ContinuityAnalysis = {
  id?: string | undefined;
  subject: string;
  grade: string;
  section: string;
  exam_type: string;
  title?: string;
  max_score: number;
  created_at?: string;
  students?: { name: string; score: number | null }[];
  wizard?: any;
};
export type RemedialScope = { year: string; term: string; period: Exclude<PeriodKey, "other">; subject: string; grade: string };
export type RemedialStudent = { n: string; score: number | null };

export function remedialPlanKind(plan: Pick<ContinuityPlan, "type" | "title">): "remedial" | "support" | "other" {
  if (plan.type !== "rem") return "other";
  return plan.title.trim().startsWith("خطة دعم") ? "support" : "remedial";
}

export function remedialPlanFamily(analysisId: string, plan: Pick<ContinuityPlan, "id" | "continuityKey" | "originAnalysisId">): string {
  return plan.continuityKey || `${plan.originAnalysisId || analysisId}:${plan.id}`;
}

export function displayPeriodScoreRows(plan: Pick<ContinuityPlan, "periodFollowups">, current?: { period: RemedialScope["period"]; analysisId: string; score: number | null; max: number }) {
  const followups = [...(plan.periodFollowups ?? [])];
  if (current && !followups.some(f => f.period === current.period)) followups.push(emptyFollowup(current.period, current.analysisId, current.score, current.max));
  return periodScoreRows({ periodFollowups: followups });
}

export function latestPeriodFollowup(plan: Pick<ContinuityPlan, "periodFollowups">): RemedialPeriodFollowup | null {
  return (plan.periodFollowups ?? []).at(-1) ?? null;
}

export function periodScoreRows(plan: Pick<ContinuityPlan, "periodFollowups">) {
  const order: Record<PeriodKey, number> = { p1: 1, p2: 2, final: 3, other: 4 };
  const rows = [...(plan.periodFollowups ?? [])].sort((a, b) => order[a.period] - order[b.period]);
  return rows.map((row, index) => {
    const previous = rows.slice(0, index).reverse().find(r => r.score !== null && r.max > 0);
    const delta = row.score !== null && row.max > 0 && previous
      ? Math.round(((row.score / row.max) - (previous.score! / previous.max)) * 1000) / 10
      : null;
    return { ...row, label: periodLabel(row.period), delta };
  });
}

function sameGrade(a: string, b: string): boolean {
  const ar = gradeRank(a), br = gradeRank(b);
  return ar !== 99 && br !== 99 ? ar === br : normName(a) === normName(b);
}

function analysisScore(analysis: ContinuityAnalysis, name: string): { score: number | null; max: number } | null {
  const key = normName(resultDirectoryName(analysis,name));
  const w = analysis.wizard;
  const max = Number(w?.set?.max ?? analysis.max_score) || 100;
  const rows = w?.classes
    ? (w.classes as any[]).slice(0, Number(w.set?.count ?? w.classes.length)).flatMap(c => (c.st ?? []).map((s: any) => ({ n: String(s.n ?? ""), score: w.set?.mode === "compare" ? s.b : s.a })))
    : (analysis.students ?? []).map(s => ({ n: s.name, score: s.score }));
  const matches = rows.filter((r: { n: string }) => normName(resultDirectoryName(analysis,r.n)) === key);
  if (matches.length !== 1) return null;
  const score = matches[0]?.score;
  return { score: typeof score === "number" && Number.isFinite(score) ? score : null, max };
}

function emptyFollowup(period: RemedialScope["period"], analysisId: string, score: number | null, max: number): RemedialPeriodFollowup {
  return { period, analysisId, score, max, actions: "", notes: "", entries: [] };
}

export function emptyRemedialFollowup(period: RemedialScope["period"], analysisId: string, score: number | null, max: number): RemedialPeriodFollowup {
  return emptyFollowup(period, analysisId, score, max);
}

export function upsertPeriodFollowup<P extends ContinuityPlan>(plan: P, followup: RemedialPeriodFollowup): P {
  const old = plan.periodFollowups ?? [];
  const existing = old.find(f => f.period === followup.period);
  const merged = { ...(existing ?? emptyFollowup(followup.period, followup.analysisId, followup.score, followup.max)), ...followup };
  const order: Record<PeriodKey, number> = { p1: 1, p2: 2, final: 3, other: 4 };
  return { ...plan, periodFollowups: [...old.filter(f => f.period !== followup.period), merged].sort((a, b) => order[a.period] - order[b.period]) };
}

function withFollowup<P extends ContinuityPlan>(plan: P, scope: RemedialScope, analysisId: string, score: number | null, max: number, closed: boolean): P {
  const current = plan.periodFollowups?.find(f => f.period === scope.period);
  const followup: RemedialPeriodFollowup = {
    ...(current ?? emptyFollowup(scope.period, analysisId, score, max)),
    analysisId, score, max,
    ...(closed ? { decision: "تحققت الأهداف" as const } : {}),
  };
  if (!closed) delete followup.decision;
  const old = plan.periodFollowups ?? [];
  const order: Record<PeriodKey, number> = { p1: 1, p2: 2, final: 3, other: 4 };
  const next: P = {
    ...plan,
    status: closed ? "done" : "active",
    periodFollowups: [...old.filter(f => f.period !== scope.period), followup].sort((a, b) => order[a.period] - order[b.period]),
  };
  if (closed) next.closureDecision = "تحققت الأهداف";
  else delete next.closureDecision;
  return next;
}

function continuedPlan<P extends ContinuityPlan>(source: P, sourceAnalysis: ContinuityAnalysis, sourcePeriod: RemedialScope["period"], scope: RemedialScope, analysisId: string, score: number | null, max: number, closed: boolean): P {
  let plan = JSON.parse(JSON.stringify(source)) as P;
  const origin = source.originAnalysisId || sourceAnalysis.id || analysisId;
  plan = { ...plan, originAnalysisId: origin, continuityKey: remedialPlanFamily(sourceAnalysis.id || origin, source), continuedFromPeriod: sourcePeriod };
  const sourceScore = analysisScore(sourceAnalysis, source.students[0] ?? "");
  if (sourceScore && !(plan.periodFollowups ?? []).some(f => f.period === sourcePeriod)) {
    plan = { ...plan, periodFollowups: [...(plan.periodFollowups ?? []), emptyFollowup(sourcePeriod, sourceAnalysis.id ?? "", sourceScore.score, sourceScore.max)] };
  }
  return withFollowup(plan, scope, analysisId, score, max, closed);
}

export function reconcileRemedialPlans<P extends ContinuityPlan>({ currentPlans, analyses, currentAnalysisId = "", scope, students, pass, supportCeiling, max, createRemedial, createSupport }: {
  currentPlans: P[];
  analyses: ContinuityAnalysis[];
  currentAnalysisId?: string;
  scope: RemedialScope;
  students: RemedialStudent[];
  pass: number;
  supportCeiling: number;
  max: number;
  createRemedial: (name: string) => P;
  createSupport: (name: string) => P;
}): { plans: P[]; created: number; continued: number; closed: number; ambiguous: string[] } {
  let plans = [...currentPlans];
  let created = 0, continued = 0, closed = 0;
  const ambiguous: string[] = [];
  const scoped = resultsFolderRows(analyses as any[]).flatMap(({ analysis, scope: candidate }) => {
    const a = analysis as ContinuityAnalysis;
    if (!a.id || a.id === currentAnalysisId || candidate.period === "other") return [];
    const rank: Record<PeriodKey, number> = { p1: 1, p2: 2, final: 3, other: 4 };
    if (rank[candidate.period] >= rank[scope.period]) return [];
    if (candidate.year !== scope.year.trim() || candidate.term !== scope.term.trim() || normName(a.subject) !== normName(scope.subject) || !sameGrade(a.grade, scope.grade)) return [];
    return [{ analysis: a, period: candidate.period, rank: rank[candidate.period], created: a.created_at ?? "" }];
  });
  const names = new Map<string, number>();
  students.forEach(s => { const key = normName(s.n); if (key) names.set(key, (names.get(key) ?? 0) + 1); });

  for (const student of students) {
    const key = normName(student.n);
    if (!key || typeof student.score !== "number" || !Number.isFinite(student.score)) continue;
    if ((names.get(key) ?? 0) !== 1) { if (!ambiguous.includes(student.n)) ambiguous.push(student.n); continue; }
    const need = student.score < pass ? "remedial" : student.score <= supportCeiling ? "support" : null;
    const existing = plans.filter(p => p.type === "rem" && p.students.length === 1 && normName(p.students[0] ?? "") === key);
    const matching = existing.find(p => remedialPlanKind(p) === need);
    const previous = scoped.flatMap(source => ((source.analysis.wizard?.plans ?? []) as P[])
      .filter(p => p.type === "rem" && p.students.length === 1 && normName(p.students[0] ?? "") === key)
      .map(plan => ({ plan, ...source })))
      .sort((a, b) => b.rank - a.rank || b.created.localeCompare(a.created))[0];

    if (matching) {
      const next = withFollowup(matching, scope, currentAnalysisId, student.score, max, false);
      plans = plans.map(p => p === matching ? next : p);
      continue;
    }
    if (existing.length && need === null) {
      plans = plans.map(p => existing.includes(p) ? withFollowup(p, scope, currentAnalysisId, student.score, max, true) : p);
      closed += existing.length;
      continue;
    }
    if (existing.some(p => remedialPlanKind(p) === "remedial") && need === "support") {
      plans = plans.map(p => remedialPlanKind(p) === "remedial" && normName(p.students[0] ?? "") === key ? withFollowup(p, scope, currentAnalysisId, student.score, max, true) : p);
      closed++;
      continue;
    }
    if (existing.length) continue;

    const previousSame = need ? scoped.flatMap(source => ((source.analysis.wizard?.plans ?? []) as P[])
      .filter(p => remedialPlanKind(p) === need && p.students.length === 1 && normName(p.students[0] ?? "") === key)
      .map(plan => ({ plan, ...source })))
      .sort((a, b) => b.rank - a.rank || b.created.localeCompare(a.created))[0] : previous;
    if (previousSame && (need !== "support" || remedialPlanKind(previousSame.plan) === "support")) {
      plans.push(continuedPlan(previousSame.plan, previousSame.analysis, previousSame.period, scope, currentAnalysisId, student.score, max, need === null));
      continued++;
      if (need === null) closed++;
      continue;
    }
    if (previous && (need === null || (need === "support" && remedialPlanKind(previous.plan) === "remedial"))) {
      plans.push(continuedPlan(previous.plan, previous.analysis, previous.period, scope, currentAnalysisId, student.score, max, true));
      continued++;
      closed++;
      continue;
    }
    if (!need) continue;
    let plan = (need === "remedial" ? createRemedial : createSupport)(student.n);
    const origin = currentAnalysisId;
    plan = { ...plan, ...(origin ? { originAnalysisId: origin } : {}), continuityKey: `${origin || "draft"}:${plan.id}` };
    plans.push(withFollowup(plan, scope, currentAnalysisId, student.score, max, false));
    created++;
  }
  return { plans, created, continued, closed, ambiguous };
}

/** Save never deletes a historical plan; improvement closes it with an explicit decision. */
export function closeImprovedPlans<P extends ContinuityPlan>(plans: P[], scores: Map<string, number | null>, pass: number, supportCeiling: number): { plans: P[]; closed: P[] } {
  const closed: P[] = [];
  const next = plans.map(plan => {
    const name = plan.type === "rem" && plan.students.length === 1 ? normName(plan.students[0] ?? "") : "";
    const score = name ? scores.get(plan.students[0]!.replace(/\s+/g, " ").trim()) : undefined;
    if (typeof score !== "number") return plan;
    const kind = remedialPlanKind(plan);
    const achieved = (kind === "remedial" && score >= pass) || (kind === "support" && score > supportCeiling);
    if (!achieved) return plan;
    const updated = { ...plan, status: "done" as const, closureDecision: "تحققت الأهداف" as const };
    closed.push(updated);
    return updated;
  });
  return { plans: next, closed };
}
