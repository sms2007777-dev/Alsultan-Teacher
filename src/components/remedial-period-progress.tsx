import { displayPeriodScoreRows, type ContinuityPlan, type RemedialScope } from "@/lib/remedial-continuity";

export function RemedialPeriodProgress({ plan, current, compact = false }: {
  plan: Pick<ContinuityPlan, "periodFollowups">;
  current?: { period: RemedialScope["period"]; analysisId: string; score: number | null; max: number };
  compact?: boolean;
}) {
  const rows = displayPeriodScoreRows(plan, current);
  if (!rows.length) return null;
  return <div className="space-y-2">
    <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] overflow-x-auto rounded-lg border border-border text-xs">
      <b className="bg-muted p-2">الفترة</b><b className="bg-muted p-2">الدرجة</b><b className="bg-muted p-2">النسبة</b><b className="bg-muted p-2">الفرق عن السابق</b>
      {rows.map(row => <div key={row.period} className="col-span-4 grid grid-cols-subgrid border-t border-border">
        <span className="p-2">{row.label}</span>
        <span className="p-2 text-center">{row.score === null ? "غير مرصودة" : `${row.score} من ${row.max}`}</span>
        <span className="p-2 text-center">{row.score === null || row.max <= 0 ? "—" : `${Math.round(row.score / row.max * 1000) / 10}٪`}</span>
        <span className={`p-2 text-center font-bold ${row.delta === null ? "" : row.delta >= 0 ? "text-success" : "text-destructive"}`}>{row.delta === null ? "—" : `${row.delta > 0 ? "+" : ""}${row.delta} نقطة`}</span>
      </div>)}
    </div>
    {!compact && <p className="text-xs text-muted-foreground">تُسحب الدرجة تلقائيًا من تحليل الفترة، ويُحسب الفرق بنقاط النسبة المئوية عند اختلاف النهاية العظمى.</p>}
  </div>;
}
