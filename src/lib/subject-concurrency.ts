/** حدود المادة مستقلة عن القاعة، وتعد الفصول المختلفة لا عدد البطاقات. */
export type SubjectConcurrency = { capacity: number | null; sharedDaily: number | null; days: Record<string, number>; name: string };
export type SubjectConcurrencyRow = { id: string; name: string; concurrent_capacity?: number | null; shared_daily_limit?: number | null; shared_day_limits?: unknown };
export type SubjectCell = { subject: string; day: number; period: number; sections: Set<string>; cardId: string };
export function readSharedDays(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([k, v]) => /^[0-6]$/.test(k) && typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100));
}
export function subjectConcurrencyRules(subjects: SubjectConcurrencyRow[]): Record<string, SubjectConcurrency> {
  return Object.fromEntries(subjects.map(s => [s.id, { capacity: s.concurrent_capacity ?? null, sharedDaily: s.shared_daily_limit ?? null, days: readSharedDays(s.shared_day_limits), name: s.name }]));
}
export function addSubjectCell(cells: Map<string, SubjectCell>, subject: string, section: string, cardId: string, day: number, period: number) {
  const key = `${subject}|${day}|${period}`;
  const cell = cells.get(key) ?? { subject, day, period, sections: new Set<string>(), cardId };
  cell.sections.add(section); cells.set(key, cell);
}
export function sharedDayCount(cells: Map<string, SubjectCell>, subject: string, day: number) {
  return [...cells.values()].filter(c => c.subject === subject && c.day === day && c.sections.size >= 2).length;
}
export function subjectPlacementIssue(cells: Map<string, SubjectCell>, subject: string, section: string, day: number, period: number, rule?: SubjectConcurrency): string | null {
  if (!rule) return null;
  const cell = cells.get(`${subject}|${day}|${period}`);
  const before = cell?.sections.size ?? 0;
  const after = before + (cell?.sections.has(section) ? 0 : 1);
  if (rule.capacity != null && after > rule.capacity) return `${rule.name}: تجاوز عدد الفصول المتزامنة (${after}/${rule.capacity})`;
  const limit = rule.days[String(day)] ?? rule.sharedDaily;
  const count = sharedDayCount(cells, subject, day) + (before < 2 && after >= 2 ? 1 : 0);
  if (limit != null && after >= 2 && count > limit) return `${rule.name}: تجاوز الحصص المشتركة اليومية (${count}/${limit})`;
  return null;
}
export function subjectConcurrencyIssues(cells: Map<string, SubjectCell>, rules: Record<string, SubjectConcurrency> = {}) {
  const issues: { kind: 'subject_capacity' | 'subject_shared'; cardId: string; day: number; period: number; message: string }[] = [];
  const seen = new Set<string>();
  for (const cell of cells.values()) {
    const rule = rules[cell.subject]; if (!rule) continue;
    if (rule.capacity != null && cell.sections.size > rule.capacity) issues.push({ kind: 'subject_capacity', cardId: cell.cardId, day: cell.day, period: cell.period, message: `${rule.name}: تجاوز عدد الفصول المتزامنة (${cell.sections.size}/${rule.capacity})` });
    const key = `${cell.subject}|${cell.day}`, limit = rule.days[String(cell.day)] ?? rule.sharedDaily;
    const count = sharedDayCount(cells, cell.subject, cell.day);
    if (cell.sections.size >= 2 && limit != null && count > limit && !seen.has(key)) {
      seen.add(key); issues.push({ kind: 'subject_shared', cardId: cell.cardId, day: cell.day, period: cell.period, message: `${rule.name}: ${count} حصص مشتركة في اليوم فوق الحد ${limit}` });
    }
  }
  return issues;
}
