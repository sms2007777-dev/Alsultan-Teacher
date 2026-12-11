import { paginateParts, type EssayItem, type EssayPageMap, type ExamPart } from "./omr-layout";

export type PageScan = { page_index: number; kind: string; status: string; answers: unknown[]; scores: { subject: string; score: number; maximum: number }[] };
export function omrPageResult(scans: PageScan[], parts: ExamPart[], essays: EssayItem[], options: number, restart: boolean, map: EssayPageMap) {
  const mcq = paginateParts(parts, options, restart);
  const expected = [...mcq.map((p) => ({ page: p.pageIndex, kind: "mcq" })), ...map.essayPages.map((p) => ({ page: p.pageIndex, kind: "essay" }))];
  const own = expected.flatMap((p) => { const scan = scans.find((s) => s.page_index === p.page && s.kind === p.kind); return scan ? [scan] : []; });
  const missing = expected.filter((p) => !own.some((s) => s.page_index === p.page && s.kind === p.kind));
  const review = own.some((s) => s.status === "review");
  const complete = missing.length === 0 && expected.length > 0 && !review;
  const subj = parts.map((p) => own.filter((s) => s.kind === "mcq").reduce((t, s) => t + (s.scores.find((v) => v.subject === p.subject)?.score ?? 0), 0));
  const essay = own.filter((s) => s.kind === "essay").reduce((sum, s) => sum + s.scores.reduce((t, v) => t + v.score, 0), 0);
  const essayMax = essays.reduce((t, q) => t + q.points, 0);
  const max = parts.map((p) => p.answer_key.reduce((t, k) => t + k.points, 0));
  const total = subj.reduce((a, b) => a + b, 0) + essay;
  const maxTotal = max.reduce((a, b) => a + b, 0) + essayMax;
  const status = !own.length ? "لم تُقرأ" : missing.length ? `غير مكتمل — متبقٍ ${missing.length} صفحة${review ? " ويحتاج مراجعة" : ""}` : review ? "تحتاج مراجعة" : "مكتمل";
  const subjPresent = parts.map((p) => own.some((s) => s.kind === "mcq" && s.scores.some((v) => v.subject === p.subject && v.maximum > 0)));
  const essayPresent = own.some((s) => s.kind === "essay");
  return { own, subj, subjPresent, essayPresent, max, essay, essayMax, total, maxTotal, review, missing, complete, status, percentage: complete && maxTotal ? total / maxTotal * 100 : null };
}