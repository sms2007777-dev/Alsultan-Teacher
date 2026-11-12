import type { SchoolPlanItem } from "./school-plan-import";

export type PlanPerson = { user_id: string; full_name: string; job_title: string };
export type PlanTask = { plan_id: string; title: string; category: string; item: SchoolPlanItem };
export function assignPlanItem(item: SchoolPlanItem, userId: string, people: PlanPerson[]): SchoolPlanItem {
  const person = people.find((p) => p.user_id === userId);
  return { ...item, assignee_id: person?.user_id ?? "", ...(person ? { owner: person.full_name } : {}) };
}
export function executionPatch(item: SchoolPlanItem) {
  return { status: item.status, progress: item.progress ?? null, done_on: item.done_on ?? "", evidence: item.evidence ?? "", note: item.note ?? "", attachments: item.attachments ?? [] };
}
export function usesUploadedEditor(plan: { uploaded_plan?: boolean; category: string }, hasNewFile: boolean) {
  return !!plan.uploaded_plan || hasNewFile;
}