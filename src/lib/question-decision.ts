import { compareGradeLabels } from "./grade-order";

export const QUESTION_TYPES = ["فتري", "نهاية فصل", "دور ثاني", "بديل"] as const;
export type QuestionDecisionItem = { subject: string; grade: string; examTypes: string[] };
export type QuestionDecisionData = { teacher: string; sem: string; yr: string; crit: string; items: QuestionDecisionItem[] };

// An opened record belongs to its saved teacher, never to the next selection.
export function questionDecisionUpdateId(id: string | null, savedTeacher: string | undefined, selectedTeacher: string): string | null {
  const identity = (name: string) => name.trim().replace(/\s+/g, " ");
  return id && savedTeacher && identity(savedTeacher) === identity(selectedTeacher) ? id : null;
}

const normalizeType = (v: string) => v === "الدور الأول" ? "نهاية فصل" : v === "الدور الثاني" ? "دور ثاني" : v === "البديل" ? "بديل" : v;
export function readQuestionDecision(data: Record<string, string>): QuestionDecisionData {
  const fallback = (data["rounds"] || "").split(/\s*\+\s*|،\s*/).filter(Boolean).map(normalizeType);
  let raw: unknown = [];
  try { raw = JSON.parse(data["items"] || "[]"); } catch { /* Keep other saved fields readable. */ }
  const items: QuestionDecisionItem[] = Array.isArray(raw) ? raw.flatMap((v: unknown) => {
    if (!v || typeof v !== "object") return [];
    const x = v as Record<string, unknown>;
    return [{ subject: typeof x["subject"] === "string" ? x["subject"] : "", grade: typeof x["grade"] === "string" ? x["grade"] : "", examTypes: Array.isArray(x["examTypes"]) ? x["examTypes"].filter((t): t is string => typeof t === "string").map(normalizeType) : fallback }];
  }) : [];
  return { teacher: data["teacher"] || "", sem: data["sem"] || "", yr: data["yr"] || "", crit: data["crit"] || "", items: items.sort((a, b) => compareGradeLabels(a.grade, b.grade) || a.subject.localeCompare(b.subject, "ar")) };
}
export function questionDecisionIssue(data: QuestionDecisionData): string | null {
  if (!data.teacher.trim()) return "اختر المعلم";
  if (!data.sem || !data.yr) return "حدد الفصل والعام الدراسي";
  if (!data.items.length) return "أضف مادة واحدة على الأقل";
  if (data.items.some(x => !x.subject.trim() || !x.grade.trim())) return "حدد المادة والصف في كل سطر";
  if (data.items.some(x => !x.examTypes.length || x.examTypes.some(t => !QUESTION_TYPES.some(v => v === t)))) return "اختر نوع الأسئلة لكل مادة";
  return null;
}
export function writeQuestionDecision(data: QuestionDecisionData): Record<string, string> {
  return { record_type: "question_decision", teacher: data.teacher, sem: data.sem, yr: data.yr, crit: data.crit, items: JSON.stringify(data.items), rounds: [...new Set(data.items.flatMap(x => x.examTypes))].join(" + ") };
}
