export function MetricTrend({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const points = values.map((value, i) => `${i / (values.length - 1) * 100},${30 - value / max * 26}`).join(' ');
  return <svg viewBox="0 0 100 34" className="h-8 w-full text-tech" role="img" aria-label={`السجلات اليومية: ${values.join('، ')}`}><polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></svg>;
}