import { describe, expect, it } from "vitest";
import { hasIndividualStudent, individualPlans } from "./individual-plans";

describe("خطط الطلاب الفردية", () => {
  for (const category of ["علاجية", "دعم", "إثرائية"]) {
    it(`${category}: خطة مستقلة لكل طالب`, () => {
      const plans = individualPlans(["أحمد", "خالد"], students => ({ category, students, post: {} as Record<string, number> }));
      expect(plans.map(p => p.students)).toEqual([["أحمد"], ["خالد"]]);
      if (plans[0]) plans[0].post["أحمد"] = 15;
      expect(plans[1]?.post).toEqual({});
    });
  }
  it("حفظ الخطة يقبل طالبًا واحدًا فقط", () => {
    expect(hasIndividualStudent(["أحمد"])).toBe(true);
    expect(hasIndividualStudent(["أحمد", "خالد"])).toBe(false);
    expect(hasIndividualStudent([])).toBe(false);
  });
});
import { prunePlansByScores } from "./individual-plans";
describe("prunePlansByScores", () => {
  it("removes a remedial plan when the student's edited score is now excellent", () => {
    const plans = [{ type: "rem", students: ["أحمد"] }, { type: "rem", students: ["خالد"] }];
    const r = prunePlansByScores(plans, new Map([["أحمد", 95], ["خالد", 30]]), 50, 10);
    expect(r.removed.map((p) => p.students[0])).toEqual(["أحمد"]);
    expect(r.kept.map((p) => p.students[0])).toEqual(["خالد"]);
  });
  it("keeps support plan while score is still within the near band", () => {
    const r = prunePlansByScores([{ type: "rem", students: ["سعد"] }], new Map([["سعد", 55]]), 50, 10);
    expect(r.kept).toHaveLength(1);
  });
});
describe("حد حذف خطة الدعم", () => {
  it("طالب ارتفع إلى ٨٠ من ١٠٠ تُحذف خطته حتى لو كان الهامش ٤٠", () => {
    const margin = (Math.min(40, 10) / 100) * 100;
    const r = prunePlansByScores([{ type: "rem", students: ["خلف صابر  غالب"] }], new Map([["خلف صابر غالب", 80]]), 50, margin);
    expect(r.removed.length).toBe(1);
  });
});
import { supportCeiling } from "./individual-plans";
describe("حدود الدعم حسب الدرجة العظمى", () => {
  const run = (max: number, v: number) => prunePlansByScores([{ type: "rem", students: ["س"] }], new Map([["س", v]]), supportCeiling(max, 0), 0, true).removed.length;
  it("من ١٠٠: ٧٠ تبقى خطته و٧١ تنحذف", () => { expect(run(100, 70)).toBe(0); expect(run(100, 71)).toBe(1); });
  it("من ٦٠: ٤٠ تبقى خطته و٤١ تنحذف", () => { expect(run(60, 40)).toBe(0); expect(run(60, 41)).toBe(1); });
});
