import { addDays } from './accountability';
import { buildWeeks, type SchoolCalendar } from './school-weeks';

export const LATENESS_DAY_MINUTES = 420;
export function latenessEntitlement(totalMinutes: number, executedDays: number) {
  const earnedDays = Math.floor(Math.max(0, totalMinutes) / LATENESS_DAY_MINUTES);
  return { earnedDays, dueDays: Math.max(0, earnedDays - executedDays), remainingMinutes: Math.max(0, totalMinutes) % LATENESS_DAY_MINUTES };
}
export function deductionAcademicRange(calendar: SchoolCalendar, year: number) {
  const weeks = buildWeeks(calendar);
  const offset = year - 1448;
  const shift = (iso: string) => { const d = new Date(iso + 'T12:00:00'); d.setFullYear(d.getFullYear() + offset); return d.toISOString().slice(0,10); };
  return { from: shift(calendar.first_week_start), to: shift(addDays(weeks.at(-1)?.start ?? calendar.first_week_start,4)) };
}