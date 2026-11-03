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