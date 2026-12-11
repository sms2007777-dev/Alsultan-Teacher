import { describe, expect, it } from "vitest";
import { buildResults, type AnalysisLike } from "@/lib/results-progress";
import { matchesResultsFolder, resultsFolderRows, resultsScopeChanged } from "./results-folders";

function analysis(id: string, term: string, period?: string, grade = "خامس الكل", year = "1448هـ"): AnalysisLike {
  return { id, subject: "العلوم", grade, section: grade, exam_type: "اختبار فتري", max_score: 100, students: [{ name: "طالب اختبار", score: 80 }], created_at: id, wizard: { info: { year, term, period } } };
}

describe("semester analysis folders", () => {
  it("keeps both semesters and all three assessments independent", () => {
    const list = ["الأول", "الثاني"].flatMap((t) => ["p1", "p2", "final"].map((p) => analysis(t + p, t, p)));
    const rows = resultsFolderRows(list);
    for (const t of ["الأول", "الثاني"]) for (const p of ["p1", "p2", "final"]) {
      expect(rows.filter((r) => matchesResultsFolder(r.scope, { resultGrade: 5, resultTerm: t, resultPeriod: p })).map((r) => r.analysis.id)).toEqual([t + p]);
    }
  });
  it("uses the student-card inference for legacy periodic records without mutating them", () => {
    const list = [analysis("1", "الأول"), analysis("2", "الأول")];
    const original = JSON.stringify(list);
    expect(resultsFolderRows(list).map((r) => r.scope.period)).toEqual(buildResults(list).map((r) => r.period));
    expect(resultsFolderRows(list).map((r) => r.scope.period)).toEqual(["p1", "p2"]);
    expect(JSON.stringify(list)).toBe(original);
  });
  it("combines whole-grade and individual-class records within the same semester and period", () => {
    const rows = resultsFolderRows([analysis("1", "الأول", "p2", "خامس ١"), analysis("2", "الأول", "p2", "خامس ٢")]);
    expect(rows.filter((r) => matchesResultsFolder(r.scope, { resultGrade: 5, resultTerm: "الأول", resultPeriod: "p2" }))).toHaveLength(2);
  });
  it("keeps other years and unknown academic metadata out of the chosen year", () => {
    const rows = resultsFolderRows([analysis("1", "الأول", "p1"), analysis("2", "الأول", "p1", "خامس الكل", "1447هـ"), analysis("3", "", undefined, "خامس الكل", "")]);
    expect(rows.filter((r) => matchesResultsFolder(r.scope, {})).map((r) => r.analysis.id)).toEqual(["1"]);
    expect(rows.filter((r) => matchesResultsFolder(r.scope, { resultYear: "" })).map((r) => r.analysis.id)).toEqual(["3"]);
  });
  it.each([{"year": "1447هـ", "term": "الأول", "period": "p1"}, {"year": "1448هـ", "term": "الثاني", "period": "p1"}, {"year": "1448هـ", "term": "الأول", "period": "p2"}])("starts an independent record when academic scope changes: %j", (after) => {
    expect(resultsScopeChanged({ year: "1448هـ", term: "الأول", period: "p1" }, after)).toBe(true);
  });
  it("edits the opened record when the scope remains unchanged", () => {
    expect(resultsScopeChanged({ year: "1448هـ", term: "الأول", period: "p1" }, { year: "1448هـ", term: "الأول", period: "p1" })).toBe(false);
  });
});