export const EVAL_ACTIONS = [['pending','بانتظار الاعتماد'],['unassigned','بلا مسؤول'],['undated','بلا موعد'],['overdue','متأخر'],['stalled','متوقف منذ أكثر من ٧ أيام بلا نشاط']] as const;
export type ActionHeatmap = { actions: Record<typeof EVAL_ACTIONS[number][0], string[]>; employees: { id: string; name: string }[]; domains: { id: string; title: string }[]; cells: { domain_id: string; user_id: string; req_ids: string[]; total: number; covered: number }[] };
export function heatCoverage(covered: number, total: number) { return total > 0 ? Math.round(covered * 100 / total) : 0; }
export function heatTone(covered: number, total: number) {
  if (!total) return 'none';
  const rate = heatCoverage(covered, total);
  return rate === 0 ? 'zero' : rate < 50 ? 'low' : rate < 100 ? 'medium' : 'full';
}
/** Mirrors the aggregate's exact seven-day cutoff; approval excludes a requirement. */
export function evalStalled(status: string, timestamps: (string | null)[], now = Date.now()) {
  const latest = Math.max(...timestamps.filter((t): t is string => t !== null).map(t => Date.parse(t)));
  return status !== 'completed' && Number.isFinite(latest) && latest < now - 7 * 86400000;
}
