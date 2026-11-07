import { describe, expect, it } from "vitest";
import { assignmentWork, committeeDirectory, decisionData, readDecision, validateDecision, type CommitteeDecision } from "./exam-committees";

const draft: CommitteeDecision = { committee: "لجنة التحكم والضبط", phrase: "عبارة القرار", tasks: "مهام اللجنة", principal: "عبدالحكيم الأحمري", members: [{ name: "سلطان", work: "وكيل الشؤون التعليمية", capacity: "رئيس" }] };
describe("committee decisions", () => {
  it("retains every recorded job for a person to choose one", () => {
    expect(committeeDirectory([{ name: "سلطان", work: "معلم" }, { name: " سلطان ", work: "وكيل الشؤون التعليمية" }, { name: "سلطان", work: "معلم" }])).toEqual([{ name: "سلطان", works: ["معلم", "وكيل الشؤون التعليمية"] }]);
  });
  it("resolves the education deputy job from the assignment", () => { expect(assignmentWork("وكيل", "وكيل الشؤون التعليمية")).toBe("وكيل الشؤون التعليمية"); });
  it("resolves the student affairs deputy job from the assignment", () => { expect(assignmentWork("وكيل", "وكيل شؤون الطلاب")).toBe("وكيل شؤون الطلاب"); });
  it("keeps the saved phrase unchanged when the shared phrase changes", () => {
    const saved = decisionData(draft);
    const changed = { ...draft, phrase: "عبارة جديدة" };
    expect(readDecision(saved).phrase).toBe("عبارة القرار");
    expect(readDecision(decisionData(changed)).phrase).toBe("عبارة جديدة");
  });
  it("retains long pasted tasks and the selected work in a round trip", () => {
    const long = { ...draft, tasks: "مراجعة النتائج والتدقيق\n".repeat(1000) };
    expect(readDecision(decisionData(long))).toEqual(long);
  });
  it("rejects a duplicate member", () => { expect(validateDecision({ ...draft, members: [...draft.members, { name: " سلطان ", work: "معلم", capacity: "عضو" }] })).toBe("لا يمكن تكرار الشخص في اللجنة نفسها"); });
  it("requires pasted tasks without inventing them", () => { expect(validateDecision({ ...draft, tasks: " " })).toBe("الصق مهام اللجنة"); });
  it("accepts custom committee names", () => { expect(validateDecision({ ...draft, committee: "لجنة مكتوبة يدويًا" })).toBeNull(); });
  it("keeps the selected member capacity", () => { for (const capacity of ["رئيس", "نائب الرئيس", "مقرر", "عضو"]) expect(readDecision(decisionData({ ...draft, members: [{ ...draft.members[0], name: "سلطان", work: "معلم", capacity }] })).members[0]?.capacity).toBe(capacity); });
});