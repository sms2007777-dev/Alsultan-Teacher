export type RotationEntry = { period: number; classes: string[]; teacher_id: string; teacher_name: string };
export type RotationDay = { id: string; rotation_date: string; academic_year: string; grade: string; updated_at: string; entries: RotationEntry[] };
export type RotationTeacher = { id: string; full_name: string };
export const ROTATION_GRADES = ["أول", "ثاني", "ثالث", "رابع", "خامس", "سادس"];
export function rotationClassGroups(counts: number[]) {
  return ROTATION_GRADES.map((grade, index) => ({ grade, classes: Array.from({ length: Math.max(0, Math.floor(counts[index] ?? 0)) }, (_, i) => `${grade} ${new Intl.NumberFormat("ar-SA").format(i + 1)}`) }));
}
export function resizeRotation(entries: RotationEntry[], count: number): RotationEntry[] {
  const size = Math.max(1, Math.floor(count));
  const next = entries.slice(0, size);
  let period = Math.max(0, ...entries.map(e => e.period));
  while (next.length < size) next.push({ period: ++period, classes: [], teacher_id: "", teacher_name: "" });
  return next;
}

export function removeRotationPeriod(entries: RotationEntry[], period: number) {
  return entries.filter(e => e.period !== period);
}

export function rotationPrintGroups(grades: Record<string, { rows: RotationEntry[] }>) {
  return ROTATION_GRADES.flatMap(grade => {
    const rows = grades[grade]?.rows ?? [];
    return rows.some(r => r.classes.length || r.teacher_id) ? [{ grade, rows }] : [];
  });
}

/** طباعة الكل: الحصص التي أُدخل فيها معلمون فقط، ويُستبعد الصف الذي لا معلم فيه */
export function rotationAssignedPrintGroups(grades: Record<string, { rows: RotationEntry[] }>) {
  return ROTATION_GRADES.flatMap(grade => {
    const rows = (grades[grade]?.rows ?? []).filter(r => r.teacher_id);
    return rows.length ? [{ grade, rows }] : [];
  });
}

/** عدد تكليفات المعلم في اليوم عبر كل جداول الصفوف (حد الحصتين يوميًا) */
export function teacherDailyCount(dayEntries: RotationEntry[][], teacherId: string, excludePeriod?: number, excludeEntries?: RotationEntry[]) {
  let count = 0;
  for (const entries of dayEntries) for (const e of entries) {
    if (excludeEntries && entries === excludeEntries && e.period === excludePeriod) continue;
    if (e.teacher_id === teacherId) count++;
  }
  return count;
}

export function rotationErrors(entries: RotationEntry[], otherDayEntries: RotationEntry[][] = []) {
  const errors: string[] = [];
  for (const e of entries) {
    if (!e.classes.length && !e.teacher_id) continue;
    if (!e.classes.length || !e.teacher_id) errors.push(`أكمل الفصول والمعلم في الحصة ${e.period}`);
  }
  const teachers = new Set(entries.map(e => e.teacher_id).filter(Boolean));
  for (const id of teachers) if (teacherDailyCount([entries, ...otherDayEntries], id) > 2) { errors.push("لا يمكن تكليف المعلم أكثر من مرتين في اليوم"); break; }
  return errors;
}

/** آخر يوم مداورة سابق لنفس الصف (الجداول المختلطة القديمة تُحسب سابقة لأي صف) */
export function previousRotation(history: RotationDay[], date: string, year: string, grade: string) {
  return history.filter(d => d.rotation_date < date && d.academic_year === year && (d.grade === grade || d.grade === "")).sort((a, b) => b.rotation_date.localeCompare(a.rotation_date))[0];
}

export function repeatsFirstPeriod(entries: RotationEntry[], previous?: RotationDay) {
  const first = entries.find(e => e.period === 1)?.teacher_id;
  return Boolean(first && previous?.entries.some(e => e.period === 1 && e.teacher_id === first));
}

export function rankRotationTeachers(teachers: RotationTeacher[], history: RotationDay[], date: string, year: string, period: number, entries: RotationEntry[], otherDayEntries: RotationEntry[][] = [], grade = "") {
  const past = history.filter(d => d.rotation_date < date && d.academic_year === year);
  const previous = previousRotation(history, date, year, grade);
  return teachers.map(t => {
    const assigned = past.flatMap(d => d.entries).filter(e => e.teacher_id === t.id);
    const today = teacherDailyCount([entries, ...otherDayEntries], t.id, period, entries);
    return { ...t, total: assigned.length, samePeriod: assigned.filter(e => e.period === period).length, today, repeatedFirst: period === 1 && Boolean(previous?.entries.some(e => e.period === 1 && e.teacher_id === t.id)) };
  }).sort((a, b) => Number(a.today >= 2) - Number(b.today >= 2) || Number(a.repeatedFirst) - Number(b.repeatedFirst) || (a.total + a.today) - (b.total + b.today) || a.samePeriod - b.samePeriod || a.full_name.localeCompare(b.full_name, "ar"));
}

export function suggestRotation(entries: RotationEntry[], teachers: RotationTeacher[], history: RotationDay[], date: string, year: string, otherDayEntries: RotationEntry[][] = [], grade = "") {
  let next = entries.map(e => ({ ...e }));
  for (const entry of next) {
    if (!entry.classes.length || entry.teacher_id) continue;
    const teacher = rankRotationTeachers(teachers, history, date, year, entry.period, next, otherDayEntries, grade).find(t => t.today < 2 && !t.repeatedFirst);
    if (teacher) next = next.map(e => e.period === entry.period ? { ...e, teacher_id: teacher.id, teacher_name: teacher.full_name } : e);
  }
  return next;
}
