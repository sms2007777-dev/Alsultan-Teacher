import { gradeRank } from "./grade-order";
import { normName } from "./schedule-utils";

export type RemedialReportPlan = { aid: string; id: string; subject: string; grade: string; students: string[]; continuityKey?: string; originAnalysisId?: string; year: string; term: string };
export type LegacyRemedialReportPlan = { student_name: string; subject: string; grade: string; term: string };

function identity(student: string, subject: string, grade: string, term: string): string {
  const rank = gradeRank(grade);
  return JSON.stringify([normName(student), normName(subject), rank === 99 ? normName(grade) : rank, term.trim()]);
}

/** One current family per continued plan; legacy standalone rows remain unless the same actual plan covers them. */
export function combinedRemedialReportPlans(actual: RemedialReportPlan[], legacy: LegacyRemedialReportPlan[]) {
  const families = new Map<string, { key: string; subject: string }>();
  const actualIdentities = new Set<string>();
  for (const plan of actual) {
    const key = plan.continuityKey || `${plan.originAnalysisId || plan.aid}:${plan.id}`;
    if (!families.has(key)) families.set(key, { key, subject: plan.subject || "غير محدد" });
    for (const student of plan.students) actualIdentities.add(identity(student, plan.subject, plan.grade, plan.term));
  }
  const legacyRows = new Map<string, { key: string; subject: string }>();
  for (const plan of legacy) {
    const id = identity(plan.student_name, plan.subject, plan.grade, plan.term);
    if (actualIdentities.has(id)) continue;
    const key = `legacy:${id}`;
    if (!legacyRows.has(key)) legacyRows.set(key, { key, subject: plan.subject || "غير محدد" });
  }
  return [...families.values(), ...legacyRows.values()];
}
