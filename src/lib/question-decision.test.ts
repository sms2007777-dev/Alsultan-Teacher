import { describe, expect, it } from "vitest";
import { readQuestionDecision, writeQuestionDecision, questionDecisionIssue, questionDecisionUpdateId, type QuestionDecisionData } from "./question-decision";
const decision: QuestionDecisionData = { teacher: "معلم", sem: "الأول", yr: "١٤٤٨هـ", crit: "معيار أول\nمعيار ثان", items: [{ subject: "رياضيات", grade: "الرابع", examTypes: ["نهاية فصل", "دور ثاني"] }, { subject: "علوم", grade: "الخامس", examTypes: ["بديل"] }] };
describe("قرارات تكليف الأسئلة", () => {
  it("يحفظ قرار المعلم التالي مستقلاً ولا يستبدل القرار السابق", () => {
    expect(questionDecisionUpdateId("first-id", "المعلم الأول", "المعلم الثاني")).toBeNull();
    expect(questionDecisionUpdateId("first-id", undefined, "المعلم الثاني")).toBeNull();
  });
  it("يبقي التعديل في السجل المفتوح للمعلم نفسه", () => {
    expect(questionDecisionUpdateId("first-id", "المعلم  الأول", "المعلم الأول")).toBe("first-id");
    expect(questionDecisionUpdateId(null, "المعلم الأول", "المعلم الأول")).toBeNull();
  });
  it("يحفظ عدة مواد وأنواع كل مادة وكل حقول القرار لإعادة الطباعة", () => {
    expect(readQuestionDecision(writeQuestionDecision(decision))).toEqual(decision);
    expect(questionDecisionIssue(decision)).toBeNull();
  });
  it("يمنع حفظ قرار دون نوع أسئلة أو مادة وصف", () => {
    expect(questionDecisionIssue({ ...decision, items: [{ subject: "رياضيات", grade: "الرابع", examTypes: [] }] })).toBe("اختر نوع الأسئلة لكل مادة");
    expect(questionDecisionIssue({ ...decision, items: [{ subject: "", grade: "الرابع", examTypes: ["بديل"] }] })).toBe("حدد المادة والصف في كل سطر");
    expect(questionDecisionIssue({ ...decision, items: [] })).toBe("أضف مادة واحدة على الأقل");
  });
  it("يرتب مواد القرار للعرض وإعادة الطباعة حسب الصف دون تغيير السجل", () => {
    const data = writeQuestionDecision({ ...decision, items: [decision.items[1]!, decision.items[0]!] });
    expect(readQuestionDecision(data).items.map(item => item.grade)).toEqual(["الرابع", "الخامس"]);
    expect(JSON.parse(data["items"]!).map((item: { grade: string }) => item.grade)).toEqual(["الخامس", "الرابع"]);
  });
  it("يعرض أنواع الأسئلة القديمة دون فقد المواد", () => {
    expect(readQuestionDecision({ items: '[{"subject":"رياضيات","grade":"الرابع"}]', rounds: "الدور الأول + الدور الثاني + البديل" }).items).toEqual([{ subject: "رياضيات", grade: "الرابع", examTypes: ["نهاية فصل", "دور ثاني", "بديل"] }]);
  });
});
