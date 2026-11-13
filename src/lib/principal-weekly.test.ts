import { expect, it } from 'vitest';
import { completedWeek, weekEnd, weeklySections, type WeeklyData } from './principal-weekly';
it('reports Sunday through Thursday and selects a completed week', () => {
  expect(completedWeek('2026-11-13')).toBe('2026-11-08');
  expect(completedWeek('2026-11-11')).toBe('2026-11-01');
  expect(weekEnd('2026-11-08')).toBe('2026-11-12');
});
it('separates leave and training from absence and counts uncovered substitutions', () => {
  const data: WeeklyData = { attendance: [{ name: 'أ', kind: 'absence', detail: '' }, { name: 'ب', kind: 'leave', detail: '' }, { name: 'ج', kind: 'training', detail: '' }, { name: 'أ', kind: 'substitution', detail: '', substitute: null }], performance: [], plans: [], students: [], note: '' };
  expect(weeklySections(data)[0]?.metrics[0]?.[1]).toBe(1);
  expect(weeklySections(data)[0]?.metrics[1]?.[1]).toBe(1);
  expect(weeklySections(data)[0]?.metrics[2]?.[1]).toBe(1);
  expect(weeklySections(data)[0]?.metrics[6]?.[1]).toBe(1);
});