import { describe, expect, it } from "vitest";
import { readQuestionDecision, writeQuestionDecision, questionDecisionIssue, type QuestionDecisionData } from "./question-decision";
const decision: QuestionDecisionData = { teacher: "معلم", sem: "الأول", yr: "١٤٤٨هـ", crit: "معيار أول\nمعيار ثان", items: [{ subject: "رياضيات", grade: "الرابع", examTypes: ["نهاية فصل", "دور ثاني"] }, { subject: "علوم", grade: "الخامس", examTypes: ["بديل"] }] };
describe("قرارات تكليف الأسئلة", () => {
  it("يحفظ عدة مواد وأنواع كل مادة وكل حقول القرار لإعادة الطباعة", () => {
    expect(readQuestionDecision(writeQuestionDecision(decision))).toEqual(decision);
    expect(questionDecisionIssue(decision)).toBeNull();
  });
  it("يمنع حفظ قرار دون نوع أسئلة أو مادة وصف", () => {
    expect(questionDecisionIssue({ ...decision, items: [{ subject: "رياضيات", grade: "الرابع", examTypes: [] }] })).toBe("اختر نوع الأسئلة لكل مادة");
    expect(questionDecisionIssue({ ...decision, items: [{ subject: "", grade: "الرابع", examTypes: ["بديل"] }] })).toBe("حدد المادة والصف في كل سطر");
    expect(questionDecisionIssue({ ...decision, items: [] })).toBe("أضف مادة واحدة على الأقل");
  });
  it("يعرض أنواع الأسئلة القديمة دون فقد المواد", () => {
    expect(readQuestionDecision({ items: '[{"subject":"رياضيات","grade":"الرابع"}]', rounds: "الدور الأول + الدور الثاني + البديل" }).items).toEqual([{ subject: "رياضيات", grade: "الرابع", examTypes: ["نهاية فصل", "دور ثاني", "بديل"] }]);
  });
});
