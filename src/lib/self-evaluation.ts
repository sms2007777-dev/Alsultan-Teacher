export type EvalNode = { id: string; parent_id: string | null; level: string; title: string; archived: boolean };
export type EvalRequirement = { id: string; node_id: string | null; title: string; archived?: boolean };
export type SelfEvidence = { id: string; req_id: string; file_name: string; path: string; superseded?: boolean };
export type SelfItem = {
  id: string; sourceId: string; title: string; path: string; requirementIds: string[];
  rating: number | null; evidence: SelfEvidence[]; rationale: string; strengths: string; opportunities: string;
  action: string; responsible: string; due: string; status: string; target: string; followup: string;
};
export type SelfData = { items: SelfItem[] };
export const SELF_RATINGS = { 1: 'تحقق محدود', 2: 'تحقق جزئي', 3: 'تحقق كبير', 4: 'تحقق كامل' };
export const SELF_ACTION_STATUS: Record<string, string> = { not_started: 'لم يبدأ', in_progress: 'قيد التنفيذ', completed: 'مكتمل' };
export function evaluationPath(nodes: EvalNode[], id: string | null) {
  const path: EvalNode[] = [], visited = new Set<string>();
  let node = nodes.find(n => n.id === id);
  while (node && !visited.has(node.id)) { visited.add(node.id); path.unshift(node); const parentId = node.parent_id; node = nodes.find(n => n.id === parentId); }
  return path;
}
export function buildSelfItems(nodes: EvalNode[], requirements: EvalRequirement[]): SelfItem[] {
  const active = nodes.filter(n => !n.archived && evaluationPath(nodes, n.id).every(p => !p.archived));
  const indicators = active.filter(n => n.level === 'indicator');
  // Existing imports sometimes store indicator codes as root domain nodes; retain their identity without rewriting them.
  const sources = indicators.length ? indicators : active.filter(n => !active.some(c => c.parent_id === n.id));
  const items = sources.map(n => ({
    id: n.id, sourceId: n.id, title: n.title, path: evaluationPath(nodes, n.id).map(p => p.title).join(' › '),
    requirementIds: requirements.filter(r => !r.archived && evaluationPath(nodes, r.node_id).some(p => p.id === n.id)).map(r => r.id),
    rating: null, evidence: [], rationale: '', strengths: '', opportunities: '', action: '', responsible: '', due: '',
    status: 'not_started', target: '', followup: '',
  } as SelfItem));
  const unlinked = requirements.filter(r => !r.archived && !items.some(i => i.requirementIds.includes(r.id)));
  return [...items, ...unlinked.map(r => ({ id: `req:${r.id}`, sourceId: r.id, title: r.title, path: 'غير مصنف', requirementIds: [r.id], rating: null, evidence: [], rationale: '', strengths: '', opportunities: '', action: '', responsible: '', due: '', status: 'not_started', target: '', followup: '' }))];
}
export function selfSummary(items: SelfItem[], date: string) {
  const rated = items.filter(i => i.rating !== null);
  const plans = items.filter(i => i.action.trim());
  return { total: items.length, rated: rated.length, completion: items.length ? Math.round(rated.length / items.length * 100) : 0,
    average: rated.length ? rated.reduce((s, i) => s + (i.rating ?? 0), 0) / rated.length : null,
    plans: plans.length, completed: plans.filter(i => i.status === 'completed').length,
    overdue: plans.filter(i => i.status !== 'completed' && i.due && i.due < date).length };
}
export function selfAccountAllowed(ownerId: string, userId: string, canApprove: boolean) { return ownerId === userId && canApprove; }