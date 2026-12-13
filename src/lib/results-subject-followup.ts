import { resultsFolderRows, type ResultsFolderScope } from "./results-folders";
import type { AnalysisLike } from "./results-progress";

/** Canonical display keys only; never rename a saved analysis. */
export function followupSubject(value: string): string {
  const key = value.trim().replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/\s+/g, " ");
  if (/^(ال)?رياضيات$/.test(key)) return "الرياضيات";
  if (/^(ال)?علوم$/.test(key)) return "العلوم";
  if (/^(التربيه )?ال?بدني/.test(key) || key === "بدنيه") return "التربية البدنية";
  if (/^(التربيه )?ال?فني/.test(key) || key === "فنيه") return "التربية الفنية";
  return key;
}

export function resultsSubjectFollowup(list: AnalysisLike[], scope: ResultsFolderScope) {
  const rows = resultsFolderRows(list);
  const reference = rows.filter((r) => r.scope.grade === scope.grade && r.scope.year === scope.year && r.scope.term === "الأول" && r.scope.period === "p1");
  const expected = new Map<string, string>();
  const add = (subject: string) => { if (subject.trim()) expected.set(followupSubject(subject), subject.trim()); };
  if (scope.grade === 1 || scope.grade === 2) {
    add("الرياضيات"); add("العلوم");
  } else {
    reference.forEach((r) => add(r.analysis.subject));
    add("التربية البدنية"); add("التربية الفنية");
  }
  const completedKeys = new Set(rows.filter((r) => r.scope.grade === scope.grade && r.scope.year === scope.year && r.scope.term === scope.term && r.scope.period === scope.period).map((r) => followupSubject(r.analysis.subject)));
  const completed: string[] = [], remaining: string[] = [];
  expected.forEach((label, key) => (completedKeys.has(key) ? completed : remaining).push(label));
  return { completed, remaining, total: expected.size, referenceMissing: scope.grade > 2 && reference.length === 0 };
}