import { isTrainingAbsence } from './absence-accountability';
import { buildWeeks, isoDate, parseDate, type SchoolCalendar } from './school-weeks';

export type WeeklyCounts = { date: string; absences: number; lateTeachers: number; waitingTeachers: number; waitingPeriods: number; waitingSubjects: number }[];
export function calendarForYear(calendar: SchoolCalendar, year: number): SchoolCalendar {
  const offset = year - 1448;
  const shift = (date: string) => { const d = parseDate(date); d.setFullYear(d.getFullYear() + offset); return isoDate(d); };
  return { ...calendar, first_week_start: shift(calendar.first_week_start), second_semester_start: calendar.second_semester_start ? shift(calendar.second_semester_start) : null, holidays: calendar.holidays.map(h => ({ ...h, start: shift(h.start), ...(h.end ? { end: shift(h.end) } : {}) })), week_overrides: Object.fromEntries(Object.entries(calendar.week_overrides ?? {}).map(([date, value]) => [shift(date), value])) };
}
export function weeklyPlanCounts(start: string, calendar: SchoolCalendar,
  absences: { teacher_id: string; absence_date: string; excused: boolean; excuse_note: string | null }[],
  lates: { teacher_id: string; late_date: string; kind: string; minutes: number }[],
  substitutions: { absent_teacher_id: string; sub_date: string; period: number; substitute_teacher_id: string | null; subject?: string | null }[],
): WeeklyCounts {
  const week = buildWeeks(calendar).find(w => w.start === start);
  if (!week) throw new Error('الأسبوع غير موجود في التقويم المدرسي');
  return Array.from({ length: 5 }, (_, i) => {
    const d = parseDate(start); d.setDate(d.getDate() + i); const date = isoDate(d);
    const off = !week.number || week.offDays?.some(day => day.date === date);
    const training = new Set(absences.filter(a => a.absence_date === date && isTrainingAbsence(a)).map(a => a.teacher_id));
    const subs = substitutions.filter(s => s.sub_date === date);
    return { date,
      absences: off ? 0 : new Set(absences.filter(a => a.absence_date === date && !isTrainingAbsence(a)).map(a => a.teacher_id)).size,
      lateTeachers: off ? 0 : new Set(lates.filter(l => l.late_date === date && l.kind === 'morning' && l.minutes > 0 && !training.has(l.teacher_id)).map(l => l.teacher_id)).size,
      waitingTeachers: off ? 0 : new Set(subs.flatMap(s => s.substitute_teacher_id ? [s.substitute_teacher_id] : [])).size,
      waitingPeriods: off ? 0 : new Set(subs.map(s => `${s.absent_teacher_id}:${s.period}`)).size,
      waitingSubjects: off ? 0 : new Set(subs.flatMap(s => { const v = (s.subject ?? '').trim().replace(/\s+/g, ' '); return v ? [v] : []; })).size,
    };
  });
}
export function linkedWeeklyMetric(variant: string, id: string): keyof Omit<WeeklyCounts[number], 'date'> | null {
  if (variant === 'school') return id === 'source-9' ? 'lateTeachers' : id === 'source-10' ? 'absences' : null;
  if (variant === 'academic') return id === 'source-9' ? 'waitingPeriods' : id === 'source-10' ? 'waitingTeachers' : id === 'source-11' ? 'waitingSubjects' : null;
  return null;
}