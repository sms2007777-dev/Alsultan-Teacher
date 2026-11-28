import { z } from "zod";

export type PlanAttachment = { path: string; name: string };
export type SchoolPlanItem = { id: string; text: string; status: "done" | "progress" | "not" | null; owner?: string; assignee_id?: string; attachments?: PlanAttachment[]; target_group?: string; due?: string; due_on?: string; indicator?: string; done_on?: string; progress?: number | undefined; evidence?: string; note?: string };
export const importedPlanRow = z.object({
  text: z.string(), owner: z.string(), target_group: z.string(), due: z.string(), indicator: z.string(),
  done_on: z.string(), status: z.enum(["done", "progress", "not"]).nullable(), progress: z.number().nullable(), evidence: z.string(), note: z.string(),
});
export const importedPlanSchema = z.object({ title: z.string(), has_followup: z.boolean(), rows: z.array(importedPlanRow) });
export type ImportedPlan = z.infer<typeof importedPlanSchema>;
const key = (text: string) => text.normalize("NFKC").replace(/[\u064B-\u0652ـ]/g, "").replace(/[أإآ]/g, "ا").replace(/\s+/g, " ").trim();

/** Exact normalized matching only; saved tracking and manual values always win. */
export function mergePlanRows(existing: SchoolPlanItem[], incoming: ImportedPlan["rows"], makeId: () => string = () => crypto.randomUUID()): SchoolPlanItem[] {
  const next = existing.map((row) => ({ ...row }));
  for (const row of incoming) {
    if (!row.text.trim()) continue;
    const match = next.find((item) => key(item.text) === key(row.text));
    if (match) {
      for (const field of ["owner", "target_group", "due", "indicator", "done_on", "evidence", "note"] as const) {
        if (!match[field] && row[field]) match[field] = row[field].trim();
      }
      // Previously recorded execution is not replaced by an imported document.
      continue;
    }
    next.push({ id: makeId(), text: row.text.trim(), status: row.status, owner: row.owner, target_group: row.target_group, due: row.due, indicator: row.indicator, done_on: /^\d{4}-\d{2}-\d{2}$/.test(row.done_on) ? row.done_on : "", progress: row.progress == null ? undefined : Math.max(0, Math.min(100, row.progress)), evidence: row.evidence, note: row.note });
  }
  return next;
}