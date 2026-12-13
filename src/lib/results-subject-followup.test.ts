import { describe, expect, it } from "vitest";
import type { AnalysisLike } from "./results-progress";
import { resultsSubjectFollowup } from "./results-subject-followup";

const scope = { grade: 4, year: "1448هـ", term: "الأول", period: "p2" as const };
function a(subject: string, period = "p1", grade = "رابع الكل", term = "الأول", year = "1448هـ", id = subject + period): AnalysisLike {
  return { id, subject, grade, section: grade, exam_type: "اختبار فتري", max_score: 100, students: [{ name: "طالب", score: 50 }], wizard: { info: { period, year, term } } };
}
describe("subject analysis follow-up", () => {
  it.each([[1, "أول الكل"], [2, "ثاني الكل"]] as const)("tracks only mathematics and science for grade %i", (grade, label) => {
    const result = resultsSubjectFollowup([a("اللغة العربية", "p2", label), a("رياضيات", "p2", label), a("التربية البدنية", "p2", label)], { ...scope, grade });
    expect(result).toMatchObject({ total: 2, completed: ["الرياضيات"], remaining: ["العلوم"] });
  });
  it("uses first-period subjects plus physical and art education for higher grades", () => {
    const result = resultsSubjectFollowup([a("اللغة العربية"), a("العلوم"), a("العلوم", "p2"), a("التربية البدنية والصحية", "p2")], scope);
    expect(result).toMatchObject({ total: 4, completed: ["العلوم", "التربية البدنية"], remaining: ["اللغة العربية", "التربية الفنية"] });
  });
  it("does not count another grade, year, semester or period as completed", () => {
    const list = [a("العلوم"), a("العلوم", "p2", "خامس الكل"), a("العلوم", "p2", "رابع الكل", "الثاني"), a("العلوم", "p2", "رابع الكل", "الأول", "1447هـ"), a("العلوم", "final")];
    expect(resultsSubjectFollowup(list, scope).completed).toEqual([]);
    expect(resultsSubjectFollowup(list, { ...scope, period: "final" }).completed).toEqual(["العلوم"]);
  });
  it("counts duplicate class analyses once and leaves records unchanged", () => {
    const list = [a("العلوم"), a("العلوم", "p2", "رابع ١"), a("العلوم", "p2", "رابع ٢")];
    const before = JSON.stringify(list);
    expect(resultsSubjectFollowup(list, scope).completed).toEqual(["العلوم"]);
    expect(JSON.stringify(list)).toBe(before);
  });
  it("uses the first semester baseline also for the second semester", () => {
    expect(resultsSubjectFollowup([a("العلوم"), a("اللغة العربية"), a("العلوم", "p2", "رابع الكل", "الثاني")], { ...scope, term: "الثاني" }).remaining).toEqual(["اللغة العربية", "التربية البدنية", "التربية الفنية"]);
  });
  it("warns when the baseline is unknown instead of claiming full completion", () => {
    expect(resultsSubjectFollowup([], scope)).toMatchObject({ referenceMissing: true, total: 2, remaining: ["التربية البدنية", "التربية الفنية"] });
  });
  it("keeps legacy first-period inference consistent with the existing folders", () => {
    const legacy = { ...a("العلوم"), wizard: { info: { year: "1448هـ", term: "الأول" } } };
    expect(resultsSubjectFollowup([legacy], { ...scope, period: "p1" }).completed).toEqual(["العلوم"]);
  });
});