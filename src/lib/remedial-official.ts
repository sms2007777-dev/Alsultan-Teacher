import type { RemedialAction } from "./remedial-continuity";

export type RemedialOfficial = {
  sources: string[]; diagnosis: string; causes: string; baseline: string;
  goals: { skill: string; current: string; target: string; after?: string }[];
  steps: RemedialAction[];
  weekly: { week: string; work: string; notes: string; date?: string; status?: string }[];
  evaluations: { indicator: string; before: string; after: string }[];
  decision: string; next: string; recommendations: string; counselor: string; evaluationDate: string;
  subjectReviewed?: string;
};
export function officialOf(p: { official?: RemedialOfficial; activities: string; skills: string; notes: string }): RemedialOfficial {
  return { sources: [], diagnosis: '', causes: '', baseline: '', goals: [], steps: [], weekly: [], evaluations: [], decision: '', next: '', recommendations: '', counselor: '', evaluationDate: '', ...p.official };
}
export function canApproveSteps(o: RemedialOfficial): boolean { return o.steps.some(s => s.action.trim().length > 0); }
/** Legacy values remain readable in the four-section model without rewriting approved JSON. */
export function officialGoalRows(o: RemedialOfficial) {
  return o.goals.map((goal, index) => {
    const legacy = o.evaluations.find(e => e.indicator.trim() && e.indicator.trim() === goal.skill.trim());
    return { ...goal, current: goal.current || legacy?.before || (index === 0 ? o.baseline : ''), after: goal.after || legacy?.after || '' };
  });
}
export function subjectGoalReview(o: RemedialOfficial, subject: string) {
  const goals = o.goals.filter(g => g.skill.trim());
  return { subject, goals: goals.length, incomplete: goals.filter(g => !g.current.trim() || !g.target.trim()).length, reviewed: Boolean(subject && o.subjectReviewed === subject) };
}
export function planApprovalSnapshot(p: Record<string, unknown>) {
  const { sessions, post, parentCards, status, periodFollowups, continuityKey, originAnalysisId, continuedFromPeriod, closureDecision, ...snapshot } = p;
  return snapshot;
}
export function sameSnapshot(a: unknown, b: unknown): boolean {
  const canonical = (v: unknown): string => {
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k,x]) => JSON.stringify(k) + ':' + canonical(x)).join(',') + '}';
    return JSON.stringify(v) ?? 'null';
  };
  return canonical(a) === canonical(b);
}