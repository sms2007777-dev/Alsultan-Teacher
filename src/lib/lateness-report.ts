export type LatenessReportRow = {
  id: string;
  teacher_id: string;
  late_date: string;
  kind: string;
  minutes: number;
  excused: boolean;
  note?: string | null;
  event_time?: string | null;
  period_no?: number | null;
};

export function summarizeLateness(rows: LatenessReportRow[]) {
  const dates = new Set(rows.map((row) => row.late_date));
  const personDays = new Set(rows.map((row) => `${row.teacher_id}:${row.late_date}`));
  const excused = rows.filter((row) => row.excused);
  const totalMinutes = rows.reduce((total, row) => total + row.minutes, 0);
  const excusedMinutes = excused.reduce((total, row) => total + row.minutes, 0);
  return {
    count: rows.length,
    days: dates.size,
    personDays: personDays.size,
    totalMinutes,
    excusedMinutes,
    unexcusedMinutes: totalMinutes - excusedMinutes,
    excusedCount: excused.length,
    unexcusedCount: rows.length - excused.length,
  };
}

export function filterLatenessReport(rows: LatenessReportRow[], matches: (id: string) => boolean) {
  return rows.filter((row) => matches(row.teacher_id)).sort((a, b) => b.late_date.localeCompare(a.late_date) || a.teacher_id.localeCompare(b.teacher_id) || a.id.localeCompare(b.id));
}