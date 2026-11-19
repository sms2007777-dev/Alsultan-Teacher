export type RotationEntry = { period: number; classes: string[]; teacher_id: string; teacher_name: string };
export type RotationDay = { id: string; rotation_date: string; academic_year: string; updated_at: string; entries: RotationEntry[] };
export type RotationTeacher = { id: string; full_name: string };
export const ROTATION_GRADES = ["أول", "ثاني", "ثالث", "رابع", "خامس", "سادس"];
export function rotationClassGroups(counts: number[]) {
  return ROTATION_GRADES.map((grade, index) => ({ grade, classes: Array.from({ length: Math.max(0, Math.floor(counts[index] ?? 0)) }, (_, i) => `${grade} ${new Intl.NumberFormat("ar-SA").format(i + 1)}`) }));
}
export function resizeRotation(entries: RotationEntry[], count: number): RotationEntry[] {
  return Array.from({ length: Math.max(1, Math.floor(count)) }, (_, i) => entries.find(e => e.period === i + 1) ?? { period: i + 1, classes: [], teacher_id: "", teacher_name: "" });
}

export function rotationErrors(entries: RotationEntry[]) {
  const errors: string[] = [];
  const counts = new Map<string, number>();
  for (const e of entries) {
    if (!e.classes.length && !e.teacher_id) continue;
    if (!e.classes.length || !e.teacher_id) errors.push(`أكمل الفصول والمعلم في الحصة ${e.period}`);
    if (e.teacher_id) counts.set(e.teacher_id, (counts.get(e.teacher_id) ?? 0) + 1);
  }
  if ([...counts.values()].some(n => n > 2)) errors.push("لا يمكن تكليف المعلم أكثر من مرتين في اليوم");
  return errors;
}

export function previousRotation(history: RotationDay[], date: string, year: string) {
  return history.filter(d => d.rotation_date < date && d.academic_year === year).sort((a, b) => b.rotation_date.localeCompare(a.rotation_date))[0];
}

export function repeatsFirstPeriod(entries: RotationEntry[], previous?: RotationDay) {
  const first = entries.find(e => e.period === 1)?.teacher_id;
  return Boolean(first && previous?.entries.some(e => e.period === 1 && e.teacher_id === first));
}

export function rankRotationTeachers(teachers: RotationTeacher[], history: RotationDay[], date: string, year: string, period: number, entries: RotationEntry[]) {
  const past = history.filter(d => d.rotation_date < date && d.academic_year === year);
  const previous = previousRotation(history, date, year);
  return teachers.map(t => {
    const assigned = past.flatMap(d => d.entries).filter(e => e.teacher_id === t.id);
    const today = entries.filter(e => e.period !== period && e.teacher_id === t.id).length;
    return { ...t, total: assigned.length, samePeriod: assigned.filter(e => e.period === period).length, today, repeatedFirst: period === 1 && Boolean(previous?.entries.some(e => e.period === 1 && e.teacher_id === t.id)) };
  }).sort((a, b) => Number(a.today >= 2) - Number(b.today >= 2) || Number(a.repeatedFirst) - Number(b.repeatedFirst) || (a.total + a.today) - (b.total + b.today) || a.samePeriod - b.samePeriod || a.full_name.localeCompare(b.full_name, "ar"));
}

export function suggestRotation(entries: RotationEntry[], teachers: RotationTeacher[], history: RotationDay[], date: string, year: string) {
  let next = entries.map(e => ({ ...e }));
  for (const entry of next) {
    if (!entry.classes.length || entry.teacher_id) continue;
    const teacher = rankRotationTeachers(teachers, history, date, year, entry.period, next).find(t => t.today < 2 && !t.repeatedFirst);
    if (teacher) next = next.map(e => e.period === entry.period ? { ...e, teacher_id: teacher.id, teacher_name: teacher.full_name } : e);
  }
  return next;
}