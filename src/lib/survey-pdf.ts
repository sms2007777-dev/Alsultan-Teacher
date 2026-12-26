import { z } from "zod";
import { LIKERT, type QQuestion } from "./quality-surveys";

export const SURVEY_AUDIENCES = ["المعلمون", "الإداريون", "الطلاب", "أولياء الأمور", "المجتمع المحلي"];
export const surveyPdfDraft = z.object({
  title: z.string().trim().max(300),
  intro: z.string().trim().max(3000),
  questions: z.array(z.object({
    text: z.string().trim().min(1).max(3000),
    axis: z.string().trim().max(200),
    type: z.enum(["scale", "choice", "multi", "text"]),
    options: z.array(z.string().trim().min(1).max(300)).max(30),
  })).min(1).max(150),
});
export type SurveyPdfDraft = { title: string; intro: string; questions: QQuestion[] };
export function parseSurveyPdfDraft(value: unknown): SurveyPdfDraft {
  const draft = surveyPdfDraft.parse(value);
  return { ...draft, questions: draft.questions.map(q => ({ ...q, id: crypto.randomUUID(), options: q.type === "text" ? [] : q.type === "scale" && !q.options.length ? [...LIKERT] : q.options })) };
}
export function validateSurveyPdfFile(file: Pick<File, "name" | "size">) {
  if (!/\.pdf$/i.test(file.name)) throw new Error("اختر ملف PDF فقط");
  if (!file.size || file.size > 12 * 1024 * 1024) throw new Error("حجم ملف PDF يجب أن يكون من ١ بايت إلى ١٢ ميجابايت");
}
export function toggleSurveyAudience(current: string, audience: string) {
  const values = current.split("،").map(x => x.trim()).filter(Boolean);
  return (values.includes(audience) ? values.filter(x => x !== audience) : [...values, audience]).join("، ");
}