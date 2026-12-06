import type { BuilderCard, BuilderRules, BuilderSlot } from "./timetable-builder";

export type ReportingTeacher = { id: string; name: string; maxLoad: number; reduction?: number };
export type TeacherLoadReport = { teacherId: string; teacherName: string; assigned: number; placed: number; netLoad: number; remaining: number; gaps: number; attendanceDays: number };

export function teacherLoadReports(cards: BuilderCard[], slots: BuilderSlot[], teachers: ReportingTeacher[], rules: Pick<BuilderRules, "days" | "periods">): TeacherLoadReport[] {
  const cardMap = new Map(cards.map((card) => [card.id, card]));
  return teachers.map((teacher) => {
    const assigned = cards.filter((card) => card.teacher === teacher.id).reduce((sum, card) => sum + card.weekly, 0);
    const own = slots.filter((slot) => (slot.tt_teacher_id ?? cardMap.get(slot.card_id)?.teacher) === teacher.id);
    let gaps = 0;
    for (const day of rules.days) {
      const used = new Set(own.filter((slot) => slot.day === day).map((slot) => slot.period));
      const indexes = rules.periods.map((period, index) => used.has(period) ? index : -1).filter((index) => index >= 0);
      const first = indexes[0], last = indexes[indexes.length - 1];
      if (first !== undefined && last !== undefined) gaps += rules.periods.filter((_, index) => index > first && index < last && !used.has(rules.periods[index] ?? -1)).length;
    }
    const netLoad = Math.max(0, teacher.maxLoad - (teacher.reduction ?? 0));
    return { teacherId: teacher.id, teacherName: teacher.name, assigned, placed: own.length, netLoad, remaining: netLoad - assigned, gaps, attendanceDays: new Set(own.map((slot) => slot.day)).size };
  });
}

export function subjectDayDistribution(cards: BuilderCard[], slots: BuilderSlot[], days: number[]) {
  const cardMap = new Map(cards.map((card) => [card.id, card]));
  const rows = new Map<string, number[]>();
  cards.forEach((card) => { if (!rows.has(card.subject)) rows.set(card.subject, days.map(() => 0)); });
  slots.forEach((slot) => {
    const subject = cardMap.get(slot.card_id)?.subject; if (!subject) return;
    const counts = rows.get(subject) ?? days.map(() => 0);
    const index = days.indexOf(slot.day); if (index >= 0) counts[index] = (counts[index] ?? 0) + 1;
    rows.set(subject, counts);
  });
  return [...rows].map(([subjectId, counts]) => ({ subjectId, counts, total: counts.reduce((sum, count) => sum + count, 0) }));
}
