import type { SchoolPlanItem } from './school-plan-import';

export type MentorCategory = 'counselor' | 'health';
export type MentorProgram = SchoolPlanItem;
export type MentorProgramInput = Omit<MentorProgram, 'id'>;
export const mentorTitles: Record<MentorCategory, string> = { counselor: 'الموجه الطلابي', health: 'الموجه الصحي' };
const normalized = (v: string) => v.normalize('NFKC').replace(/[\u064B-\u0652ـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').trim();
export function validProgramDate(value: string) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function programIssues(row: MentorProgramInput) {
  return [!row.text.trim() ? 'اسم البرنامج مطلوب' : '', !validProgramDate(row.due_on ?? '') ? 'موعد التنفيذ غير صالح' : '', !validProgramDate(row.done_on ?? '') ? 'تاريخ التنفيذ الفعلي غير صالح' : ''].filter(Boolean);
}
/** A repeated program with a different planned date is a separate execution. Saved tracking always wins. */
export function mergeMentorPrograms(existing: MentorProgram[], incoming: MentorProgramInput[], makeId: () => string = () => crypto.randomUUID()) {
  const result = existing.map(row => ({ ...row }));
  for (const row of incoming) {
    if (programIssues(row).length) continue;
    const key = `${normalized(row.text)}|${normalized(row.due_on || row.due || '')}`;
    const match = result.find(r => `${normalized(r.text)}|${normalized(r.due_on || r.due || '')}` === key);
    if (!match) result.push({ ...row, text: row.text.trim(), id: makeId() });
  }
  return result;
}
export function mentorProgramStats(rows: MentorProgram[], today: string) {
  return { total: rows.length, done: rows.filter(r => r.status === 'done').length, not: rows.filter(r => r.status === 'not').length, pending: rows.filter(r => r.status !== 'done' && r.status !== 'not').length, overdue: rows.filter(r => r.status !== 'done' && validProgramDate(r.due_on ?? '') && !!r.due_on && r.due_on < today).length };
}
export function markMentorProgram(row: MentorProgram, status: 'done' | 'not'): MentorProgram {
  return { ...row, status, progress: status === 'done' ? 100 : 0 };
}
export function mentorPlans<T extends { category: string; plan_kind?: string }>(rows: T[], category: MentorCategory, kind: 'plan' | 'noor_programs') {
  return rows.filter(r => r.category === category && (r.plan_kind ?? 'plan') === kind);
}