import { gradeRank } from "@/lib/grade-order";
import { explicitPeriod, inferredPeriodicPeriods, type AnalysisLike, type PeriodKey } from "@/lib/results-progress";

export type ResultsFolderScope = { grade: number; year: string; term: string; period: PeriodKey };
export type ResultsFolderSearch = { resultGrade?: number | undefined; resultYear?: string | undefined; resultTerm?: string | undefined; resultPeriod?: string | undefined; resultClass?: string | undefined; resultSubject?: string | undefined; q?: string | undefined; weakTeacher?: string | undefined; weakQ?: string | undefined; plans?: string | undefined; openAnalysis?: string | undefined; openPlan?: string | undefined };
export const RESULTS_DEFAULT_YEAR = "1448هـ";

/** Use the same legacy-period inference as student cards, never rewrite source records. */
export function resultsFolderRows<T extends AnalysisLike>(list: T[]): { analysis: T; scope: ResultsFolderScope }[] {
  const inferred = inferredPeriodicPeriods(list);
  return list.map((analysis) => {
    const info = analysis.wizard?.info;
    const candidate = info?.period || explicitPeriod(`${analysis.exam_type} ${analysis.title ?? ""}`) || inferred.get(analysis.id ?? "") || "other";
    const period: PeriodKey = ["p1", "p2", "final"].includes(candidate) ? candidate : "other";
    return { analysis, scope: { grade: gradeRank(analysis.grade), year: String(info?.year ?? "").trim(), term: String(info?.term ?? "").trim(), period } };
  });
}

export function matchesResultsFolder(scope: ResultsFolderScope, search: ResultsFolderSearch): boolean {
  return scope.year === (search.resultYear ?? RESULTS_DEFAULT_YEAR)
    && (search.resultGrade === undefined || scope.grade === search.resultGrade)
    && (search.resultTerm === undefined || scope.term === search.resultTerm)
    && (search.resultPeriod === undefined || scope.period === search.resultPeriod);
}

/** Changing a saved academic scope starts a new record rather than replacing history. */
export function resultsScopeChanged(before: Pick<ResultsFolderScope, "year" | "term" | "period">, after: { year: string; term: string; period?: string | undefined }): boolean {
  return before.year !== after.year || before.term !== after.term || before.period !== after.period;
}
