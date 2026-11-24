import { buildWeeks, isoDate, parseDate, type SchoolCalendar } from './school-weeks';

export type RateAbsence = { teacher_id: string; absence_date: string; leave_uploaded: boolean | null; excused: boolean | null };
export type RatePerson = { id: string; full_name: string; specialization: string; staff?: boolean; sourceIds?: string[] };

export function schoolRateRange(calendar: SchoolCalendar) {
  const last = buildWeeks(calendar).at(-1);
  const end = parseDate(last?.start ?? calendar.first_week_start);
  end.setDate(end.getDate() + 4);
  return { from: calendar.first_week_start, to: isoDate(end) };
}

export function attendanceRate(calendar: SchoolCalendar, from: string, to: string, asOf: string, records: RateAbsence[]) {
  const range = schoolRateRange(calendar);
  const start = [from, range.from].sort().at(-1) ?? range.from;
  const end = [to, asOf, range.to].sort()[0] ?? asOf;
  const days = new Set<string>();
  let holidays = 0, weekends = 0;
  const holidayDates = new Set<string>();
  for (const holiday of calendar.holidays) {
    const date = parseDate(holiday.start);
    const last = parseDate(holiday.end ?? holiday.start);
    if (!holiday.end) last.setDate(last.getDate() + 6);
    for (let guard = 0; date <= last && guard < 400; guard++, date.setDate(date.getDate() + 1)) holidayDates.add(isoDate(date));
  }
  const date = parseDate(start);
  for (let guard = 0; isoDate(date) <= end && guard < 800; guard++, date.setDate(date.getDate() + 1)) {
    const key = isoDate(date);
    if (date.getDay() === 5 || date.getDay() === 6) { weekends++; continue; }
    if (holidayDates.has(key)) { holidays++; continue; }
    days.add(key);
  }
  const leave = new Set(records.filter(r => r.leave_uploaded && days.has(r.absence_date)).map(r => r.absence_date));
  const absent = new Set(records.filter(r => days.has(r.absence_date) && !leave.has(r.absence_date)).map(r => r.absence_date));
  const excused = new Set(records.filter(r => r.excused && absent.has(r.absence_date)).map(r => r.absence_date));
  const eligible = days.size - leave.size;
  const unexcused = absent.size - excused.size;
  return { eligible, absent: absent.size, excused: excused.size, unexcused, leave: leave.size, holidays, weekends, rate: eligible ? absent.size / eligible * 100 : null, unexcusedRate: eligible ? unexcused / eligible * 100 : null };
}