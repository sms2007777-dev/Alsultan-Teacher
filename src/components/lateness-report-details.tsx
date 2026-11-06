import { summarizeLateness, type LatenessReportRow } from "@/lib/lateness-report";

const ar = (value: number) => value.toLocaleString("ar-SA", { useGrouping: false });

export function LatenessReportDetails({ rows, nameOf, weekday, hijri, kindLabel, printed = false, collective = false }: {
  rows: LatenessReportRow[];
  nameOf: (id: string) => string;
  weekday: (date: string) => string;
  hijri: (date: string) => string;
  kindLabel: (kind: string) => string;
  printed?: boolean;
  collective?: boolean;
}) {
  const summary = summarizeLateness(rows);
  const cell = printed ? "border border-foreground p-1.5 text-right align-top" : "border-b border-border px-3 py-3 text-right align-top";
  const metrics = [
    ["مرات التأخر", ar(summary.count)],
    [collective ? "الأيام المسجلة على المنسوبين" : "أيام التأخر", ar(collective ? summary.personDays : summary.days)],
    ["إجمالي الدقائق", ar(summary.totalMinutes)],
    ["دقائق بدون عذر", ar(summary.unexcusedMinutes)],
    ["دقائق بعذر", ar(summary.excusedMinutes)],
  ];
  return <div className={printed ? "space-y-3 text-[9pt]" : "space-y-5"}>
    <div className={`grid ${printed ? "grid-cols-5 gap-2" : "grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"}`}>
      {metrics.map(([label, value]) => <div key={label} className={printed ? "border border-foreground p-2 text-center" : "rounded-lg border border-border bg-card p-4"}>
        <div className={printed ? "text-[8pt]" : "text-xs text-muted-foreground"}>{label}</div>
        <div className={printed ? "mt-1 text-base font-bold" : "mt-2 font-display text-2xl text-primary"}>{value}</div>
      </div>)}
    </div>
    <p className={printed ? "text-[9pt]" : "text-xs text-muted-foreground"}>بدون عذر: {ar(summary.unexcusedCount)} مرة · بعذر: {ar(summary.excusedCount)} مرة{collective ? ` · تواريخ التأخر المختلفة: ${ar(summary.days)}` : ""}</p>
    <div className={printed ? "" : "overflow-x-auto"}>
      <h3 className="mb-2 font-display text-base font-semibold">تفاصيل أيام التأخر وتواريخه</h3>
      <table className={`w-full border-collapse ${printed ? "table-fixed text-[8pt]" : "min-w-[850px] text-sm"}`}>
        <thead className="bg-muted/50"><tr>
          {[...(collective ? ["الاسم"] : []), "اليوم والتاريخ", "نوع التأخر", "الوقت / الحصة", "الدقائق", "العذر", "الملاحظات"].map((title) => <th key={title} className={`${cell} font-semibold`}>{title}</th>)}
        </tr></thead>
        <tbody>{rows.map((row) => <tr key={`${row.teacher_id}-${row.id}`} className="break-inside-avoid">
          {collective && <td className={`${cell} break-words font-medium`}>{nameOf(row.teacher_id)}</td>}
          <td className={cell}><span className="block font-medium">{weekday(row.late_date)}</span><span dir="ltr" className="block">{row.late_date}</span><span className="block text-[0.85em]">{hijri(row.late_date)}</span></td>
          <td className={cell}>{kindLabel(row.kind)}</td>
          <td className={cell}>{row.event_time ? <span dir="ltr">{row.event_time.slice(0, 5)}</span> : "—"}{row.period_no != null && <span className="block">الحصة {ar(row.period_no)}</span>}</td>
          <td className={cell}>{ar(row.minutes)}</td>
          <td className={cell}>{row.excused ? "بعذر" : "بدون عذر"}</td>
          <td className={`${cell} whitespace-pre-wrap break-words`}>{row.note || "—"}</td>
        </tr>)}
        {!rows.length && <tr><td colSpan={collective ? 7 : 6} className={`${cell} text-center`}>لا توجد سجلات تأخر في الفترة المحددة</td></tr>}
        </tbody>
      </table>
    </div>
  </div>;
}