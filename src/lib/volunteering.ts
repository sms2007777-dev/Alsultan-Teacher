export type VolunteerEntry = {
  id: string; teacher_id: string; academic_year: string; activity_name: string;
  organization: string; activity_date: string | null; end_date?: string | null; hours: number; notes: string;
};
export function validVolunteerDates(from: string, to: string) {
  if (!to) return true;
  return !!from && to >= from;
}
export type VolunteerTeacher = { id: string; full_name: string; kind?: string };
export function validVolunteerHours(value: number) {
  return Number.isFinite(value) && value > 0 && value <= 99999999.99 && Math.abs(value * 100 - Math.round(value * 100)) < 0.00001;
}
export function volunteerSummary(teachers: VolunteerTeacher[], entries: VolunteerEntry[], year: string) {
  return teachers.map((teacher) => {
    const records = entries.filter((entry) => entry.teacher_id === teacher.id && entry.academic_year === year);
    return { ...teacher, records, hours: records.reduce((sum, entry) => sum + Math.round(Number(entry.hours) * 100), 0) / 100 };
  }).sort((a, b) => b.hours - a.hours || a.full_name.localeCompare(b.full_name, 'ar'));
}