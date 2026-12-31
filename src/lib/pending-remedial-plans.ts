import { remedialPlanFamily } from './remedial-continuity';
import { resultsFolderRows } from './results-folders';
import type { AnalysisLike } from './results-progress';

export type SignablePlan = { id: string; type: string; title: string; continuityKey?: string; originAnalysisId?: string; continuedFromPeriod?: string; closureDecision?: string };
export const approvalKey = (analysisId: string, plan: SignablePlan) => `${plan.originAnalysisId || analysisId}:${plan.id}`;

/** Match the editor's lock: an existing approval or a continued plan is never offered for re-signing. */
export function signableRemedialPlans<A extends AnalysisLike, P extends SignablePlan>(analyses: A[], plansOf: (a: A) => P[]) {
  const latest = new Map<string, { a: A; p: P; order: string }>();
  const rank = { p1: 1, p2: 2, final: 3, other: 0 };
  for (const { analysis: a, scope } of resultsFolderRows(analyses)) {
    if (!a.id || a.wizard?.distributionEmpty) continue;
    for (const p of plansOf(a)) {
      const key = remedialPlanFamily(a.id, p);
      const order = `${rank[scope.period]}:${a.created_at ?? ''}:${a.id}`;
      if ((latest.get(key)?.order ?? '') < order) latest.set(key, { a, p, order });
    }
  }
  return [...latest.values()].filter(({ a, p }) => p.type === 'rem' && !p.title.trim().startsWith('خطة دعم') && !p.closureDecision && !p.continuedFromPeriod && (!p.originAnalysisId || p.originAnalysisId === a.id));
}

export function pendingRemedialPlans<A extends AnalysisLike, P extends SignablePlan>(analyses: A[], plansOf: (a: A) => P[], approved: ReadonlySet<string>) {
  return signableRemedialPlans(analyses, plansOf).filter(({ a, p }) => !approved.has(approvalKey(a.id!, p)));
}
