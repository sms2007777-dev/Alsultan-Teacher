import { PD_ANNUAL_TARGET } from "./pd-points";

export type AnnualProgram = { id: string; teacher_id: string; name: string; provider: string; date_from: string | null; duration: number; duration_unit: string; year: number };
export type AnnualTeacher = { id: string; full_name: string; user_id: string | null };
export function annualTraining(programs: AnnualProgram[], teacherId: string, year: number) {
  const items = programs.filter((p) => p.teacher_id === teacherId && p.year === year)
    .sort((a, b) => String(a.date_from ?? "").localeCompare(String(b.date_from ?? "")));
  const hours = items.reduce((sum, p) => sum + Math.max(0, Number(p.duration) || 0) * (p.duration_unit === "days" ? 5 : 1), 0);
  return { items, hours, target: PD_ANNUAL_TARGET, remaining: Math.max(0, PD_ANNUAL_TARGET - hours), done: hours >= PD_ANNUAL_TARGET, pct: Math.min(100, hours / PD_ANNUAL_TARGET * 100) };
}