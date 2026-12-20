import { safeSpreadsheetCell } from './spreadsheet-security';
export type EvalTeamRow = { user_id: string; name: string; job_title: string; assigned: number; started: number; covered: number; submitted: number; approved: number; returned: number; overdue: number; files: number; last_activity: string | null; last_entry: string | null };
export const TEAM_COLUMNS = [
  ['name', 'الموظف'], ['assigned', 'المسند له'], ['started', 'ما بدأه'], ['covered', 'بشواهد'], ['submitted', 'أرسله للمراجعة'], ['approved', 'المعتمد'], ['returned', 'المعاد للاستكمال'], ['overdue', 'المتأخر'], ['files', 'عدد الملفات'], ['last_activity', 'آخر نشاط'], ['last_entry', 'آخر دخول'],
] as const;
export type TeamSort = typeof TEAM_COLUMNS[number][0];
export function teamDate(value: string | null) { return value ? new Date(value).toLocaleString('ar-SA', { calendar: 'gregory', dateStyle: 'short', timeStyle: 'short' }) : 'غير مسجل'; }
export function teamFlags(row: EvalTeamRow, now = Date.now()) {
  return { noEvidence: row.files === 0, inactive: row.last_entry !== null && now - Date.parse(row.last_entry) > 7 * 86400000, unknownEntry: row.last_entry === null };
}
export function sortTeam(rows: EvalTeamRow[], key: TeamSort, direction: 'asc' | 'desc') {
  return [...rows].sort((a, b) => {
    const av = a[key], bv = b[key];
    if (av === null || bv === null) return av === bv ? a.name.localeCompare(b.name, 'ar') : av === null ? 1 : -1;
    const n = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv), 'ar', { numeric: true });
    return (direction === 'asc' ? n : -n) || a.name.localeCompare(b.name, 'ar') || a.user_id.localeCompare(b.user_id);
  });
}
export function teamCsv(rows: EvalTeamRow[]) {
  const cells = [TEAM_COLUMNS.map(([,label]) => label).concat('التنبيهات'), ...rows.map(row => [...TEAM_COLUMNS.map(([key]) => key === 'last_activity' || key === 'last_entry' ? teamDate(row[key]) : String(row[key])), teamAlerts(row).join('؛ ')])];
  return '\uFEFF' + cells.map(row => row.map(cell => `"${String(safeSpreadsheetCell(cell)).replace(/"/g, '""')}"`).join(',')).join('\r\n');
}
export function teamAlerts(row: EvalTeamRow) {
  const flags = teamFlags(row);
  return [flags.noEvidence ? 'لم يرفع أي شاهد حالي' : '', flags.inactive ? 'لم يدخل منذ أكثر من ٧ أيام' : '', flags.unknownEntry ? 'لا يوجد دخول مسجل' : ''].filter(Boolean);
}
