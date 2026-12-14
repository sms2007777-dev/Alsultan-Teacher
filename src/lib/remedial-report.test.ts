import { describe, expect, it } from "vitest";
import { combinedRemedialReportPlans, type RemedialReportPlan } from "./remedial-report";
import { buildPlans, type AnalysisLike } from "./results-progress";

const actual = (aid: string): RemedialReportPlan => ({ aid, id: "p", subject: "رياضيات", grade: "الرابع", students: ["طالب"], continuityKey: "first:p", originAnalysisId: "first", year: "1448هـ", term: "الفصل الأول" });

describe("تقرير الخطط العلاجية", () => {
  it("يحسب المستمر خطة واحدة ويحتفظ بالسجل القديم المستقل", () => {
    const rows = combinedRemedialReportPlans([actual("first"), actual("second")], [{ student_name: "طالب آخر", subject: "علوم", grade: "الرابع", term: "الفصل الأول" }]);
    expect(rows).toHaveLength(2);
    expect(rows.map(r => r.subject).sort()).toEqual(["رياضيات", "علوم"]);
  });
  it("لا يكرر السجل القديم عندما تغطيه الخطة الفعلية نفسها", () => {
    const rows = combinedRemedialReportPlans([actual("first"), actual("second")], [{ student_name: "طالب", subject: "رياضيات", grade: "الرابع", term: "الفصل الأول" }]);
    expect(rows).toHaveLength(1);
  });
  it("يعرض أحدث نسخة فقط عند عدّ الخطة المستمرة في المتابعة", () => {
    const make = (id: string, period: string): AnalysisLike => ({ id, subject: "رياضيات", grade: "الرابع", section: "١", exam_type: "فتري", max_score: 100, students: [{ name: "طالب", score: 45 }], wizard: { info: { year: "1448هـ", term: "الأول", period }, set: { max: 100, pass: 50 }, plans: [{ id: "p", type: "rem", title: "خطة علاجية", students: ["طالب"], status: "active", continuityKey: "first:p", originAnalysisId: "first" }] } });
    const rows = buildPlans([make("first", "p1"), make("second", "p2")]);
    expect(rows).toHaveLength(1); expect(rows[0]?.aid).toBe("second");
  });
  it("لا يدمج مواد أو فصولًا دراسية مختلفة", () => {
    const rows = combinedRemedialReportPlans([actual("first")], [{ student_name: "طالب", subject: "علوم", grade: "الرابع", term: "الفصل الأول" }, { student_name: "طالب", subject: "رياضيات", grade: "الرابع", term: "الفصل الثاني" }]);
    expect(rows).toHaveLength(3);
  });
});
