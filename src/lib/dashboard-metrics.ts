export type DailyMetricsSource = {
  absences: unknown[];
  lateness: unknown[];
  substitutions: unknown[];
  circulars: { total: number; signed: number }[];
};
export function dailyMetrics(source: DailyMetricsSource) {
  return { abs: source.absences.length, late: source.lateness.length, sub: source.substitutions.length, circ: source.circulars.reduce((sum, row) => sum + row.total - row.signed, 0) };
}
export function metricChange(now: number, previous: number): number | null {
  return previous === 0 ? null : Math.round((now - previous) / previous * 100);
}