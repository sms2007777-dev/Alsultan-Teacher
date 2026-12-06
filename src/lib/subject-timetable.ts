import type { BuilderSlot } from './timetable-builder';
import type { LessonCard } from './lesson-card-assignment';

export function subjectTimetable(cards: LessonCard[], slots: BuilderSlot[], subjectId: string, options: { days: number[]; maxDaily: number; capacity: number; firstPeriod: number; afterBreak: number[]; avoidFirst: boolean; avoidAfterBreak: boolean }) {
  const selected = cards.filter((c) => c.subject_id === subjectId);
  const map = new Map(selected.map((c) => [c.id, c]));
  const rows = slots.filter((s) => map.has(s.card_id));
  const cells = new Map<string, { day: number; period: number; sections: string[]; slots: BuilderSlot[]; over: boolean; undesirable: boolean }>();
  rows.forEach((s) => {
    const card = map.get(s.card_id); if (!card) return;
    const key = `${s.day}|${s.period}`;
    const cell = cells.get(key) ?? { day: s.day, period: s.period, sections: [], slots: [], over: false, undesirable: false };
    if (!cell.sections.includes(card.section_id)) cell.sections.push(card.section_id);
    cell.slots.push(s);
    cell.over = cell.sections.length > options.capacity;
    cell.undesirable = (options.avoidFirst && s.period === options.firstPeriod) || (options.avoidAfterBreak && options.afterBreak.includes(s.period));
    cells.set(key, cell);
  });
  const daily = new Map<string, number>();
  rows.forEach((s) => { const card = map.get(s.card_id); if (!card) return; const key = `${card.section_id}|${s.day}`; daily.set(key, (daily.get(key) ?? 0) + 1); });
  const violations = [...daily.entries()].filter(([, n]) => n > options.maxDaily).map(([key, count]) => ({ sectionId: key.split('|')[0] ?? '', day: Number(key.split('|')[1]), count }));
  const totals = options.days.map((day) => ({ day, count: rows.filter((s) => s.day === day).length }));
  const maximum = Math.max(0, ...totals.map((d) => d.count));
  return { cells, daily, violations, total: rows.length, overCapacity: [...cells.values()].filter((c) => c.over), undesirable: [...cells.values()].filter((c) => c.undesirable), busiest: maximum ? totals.filter((d) => d.count === maximum).map((d) => d.day) : [], sections: [...new Set(selected.map((c) => c.section_id))] };
}