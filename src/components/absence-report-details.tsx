type AbsenceDetail = {
  teacher_id: string;
  absence_date: string;
  excused: boolean | null;
  excuse_note?: string | null;
};

export function AbsenceReportDetails({ rows, nameOf, weekday, hijri, printed = false }: {
  rows: AbsenceDetail[];
  nameOf: (id: string) => string;
  weekday: (date: string) => string;
  hijri: (date: string) => string;
  printed?: boolean;
}) {
  const cell = printed
    ? "border border-foreground px-2 py-1 text-right align-top"
    : "border-b border-border px-3 py-3 text-right align-top";
  return (
    <div className={printed ? "mt-4" : "mt-4 overflow-x-auto"}>
      <h3 className="mb-2 font-display text-base font-semibold">تفاصيل أيام الغياب</h3>
      <table className={`w-full border-collapse ${printed ? "text-[9pt]" : "min-w-[680px] text-sm"}`}>
        <thead className="bg-muted/50">
          <tr>{["الاسم", "اليوم", "التاريخ الميلادي", "التاريخ الهجري", "الحالة", "سبب العذر"].map((title) => <th key={title} className={`${cell} font-semibold`}>{title}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.teacher_id}-${row.absence_date}-${index}`} className="break-inside-avoid">
              <td className={`${cell} font-medium`}>{nameOf(row.teacher_id)}</td>
              <td className={cell}>{weekday(row.absence_date)}</td>
              <td className={`${cell} whitespace-nowrap`} dir="ltr">{row.absence_date}</td>
              <td className={cell}>{hijri(row.absence_date)}</td>
              <td className={cell}>{row.excused ? "بعذر" : "بدون عذر"}</td>
              <td className={`${cell} max-w-48 whitespace-pre-wrap break-words`}>{row.excused ? row.excuse_note || "—" : "—"}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={6} className={`${cell} text-center`}>لا توجد غيابات مسجلة في هذه الفترة</td></tr>}
        </tbody>
      </table>
    </div>
  );
}