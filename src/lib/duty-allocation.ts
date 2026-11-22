import munkres from 'munkres-js';
import { buildWeeks, dayOffMap, isoDate, parseDate, type SchoolCalendar } from './school-weeks';

export const DUTY_LOW_LOAD_LIMIT = 10;
export type DutyPerson = { id: string; full_name: string; staff: boolean; role: string; teacherIds: string[] };
export type DutySchedule = { teacher_id: string; day: number; period: number };
export type SemesterDuty = { duty_date: string; person_id: string; person_name: string; is_staff: boolean; status: 'done' | 'inactive' | 'absent'; assignment_mode: 'manual' | 'auto' };
export type DutyTargets = Record<string, number>;
export const dutyPersonKey = (p: { id: string; staff: boolean }) => `${p.staff ? 'staff' : 'teacher'}:${p.id}`;
export const dutyRowKey = (p: { person_id: string; is_staff: boolean }) => `${p.is_staff ? 'staff' : 'teacher'}:${p.person_id}`;

export function secondSemesterDays(calendar: SchoolCalendar): string[] {
  if (!calendar.second_semester_start) return [];
  const holidays = dayOffMap(calendar);
  const output: string[] = [];
  for (const week of buildWeeks(calendar)) {
    if (week.holiday) continue;
    const date = parseDate(week.start);
    for (let day = 0; day < 5; day++, date.setDate(date.getDate() + 1)) {
      const key = isoDate(date);
      if (key >= calendar.second_semester_start && !holidays.has(key)) output.push(key);
    }
  }
  return output;
}
export function dutyEligibility(person: DutyPerson, schedule: DutySchedule[]) {
  const lessons = schedule.filter(s => person.teacherIds.includes(s.teacher_id));
  const count = new Set(lessons.map(s => `${s.day}:${s.period}`)).size;
  const sixthDays = new Set(lessons.filter(s => s.period === 6).map(s => s.day));
  return { count, sixthDays, anyDay: count <= DUTY_LOW_LOAD_LIMIT };
}
export function dutyCounts(rows: SemesterDuty[], days: string[]): DutyTargets {
  const allowed = new Set(days);
  return rows.reduce<DutyTargets>((result, row) => {
    if (allowed.has(row.duty_date)) { const key = dutyRowKey(row); result[key] = (result[key] ?? 0) + 1; }
    return result;
  }, {});
}
/** Minimum-cost bipartite matching preserves manual rows and finds a full feasible quota assignment when one exists. */
export function allocateSemesterDuty(days: string[], people: DutyPerson[], schedule: DutySchedule[], targets: DutyTargets, current: SemesterDuty[]) {
  const daySet = new Set(days);
  const manual = current.filter(r => daySet.has(r.duty_date) && r.assignment_mode !== 'auto');
  const filled = new Set(manual.map(r => r.duty_date));
  const open = days.filter(d => !filled.has(d));
  const counts = dutyCounts(manual, days);
  const slots: { person: DutyPerson; eligibility: ReturnType<typeof dutyEligibility>; rank: number }[] = [];
  const collator = new Intl.Collator('ar-SA');
  for (const person of [...people].sort((a, b) => collator.compare(a.full_name, b.full_name))) {
    const key = dutyPersonKey(person), target = targets[key] ?? 0, previous = counts[key] ?? 0;
    for (let slot = 1; slot <= Math.min(Math.max(0, target - previous), open.length); slot++) {
      slots.push({ person, eligibility: dutyEligibility(person, schedule), rank: (previous + slot) / Math.max(target, 1) });
    }
  }
  const rows = [...manual];
  if (open.length && slots.length) {
    const matrix = open.map((date, dayIndex) => {
      const day = parseDate(date).getDay();
      const costs = slots.map((slot, slotIndex) => {
        if (!slot.eligibility.anyDay && !slot.eligibility.sixthDays.has(day)) return 1_000_000_000;
        const nearManual = manual.filter(r => dutyRowKey(r) === dutyPersonKey(slot.person)).some(r => Math.abs(parseDate(r.duty_date).getTime() - parseDate(date).getTime()) <= 2 * 86400000);
        return Math.round(slot.rank * 1000) + (nearManual ? 100 : 0) + ((dayIndex * 17 + slotIndex * 13) % 29);
      });
      return [...costs, ...open.map(() => 1_000_000)];
    });
    for (const [dayIndex, slotIndex] of munkres(matrix)) {
      const date = open[dayIndex], slot = slots[slotIndex];
      if (!date || !slot || (matrix[dayIndex]?.[slotIndex] ?? Infinity) >= 1_000_000) continue;
      rows.push({ duty_date: date, person_id: slot.person.id, person_name: slot.person.full_name, is_staff: slot.person.staff, status: 'done', assignment_mode: 'auto' });
    }
  }
  rows.sort((a, b) => a.duty_date.localeCompare(b.duty_date));
  const actual = dutyCounts(rows, days);
  const gaps = days.filter(d => !rows.some(r => r.duty_date === d));
  const unmet = people.filter(p => (actual[dutyPersonKey(p)] ?? 0) < (targets[dutyPersonKey(p)] ?? 0));
  const excess = people.filter(p => (counts[dutyPersonKey(p)] ?? 0) > (targets[dutyPersonKey(p)] ?? 0));
  return { rows, gaps, actual, unmet, excess };
}