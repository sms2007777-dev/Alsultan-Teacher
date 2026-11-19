import { describe, expect, it } from "vitest";
import { evalPersonalScope, evalVisibleTab } from "./eval-presentation";

describe("التقويم الشخصي", () => {
  const reqs = [{ id: "activity" }, { id: "guidance" }];
  const asg = [{ req_id: "activity", user_id: "aziz" }, { req_id: "activity", user_id: "other" }, { req_id: "guidance", user_id: "other" }];
  const evidence = [{ req_id: "activity", user_id: "aziz" }, { req_id: "activity", user_id: "other" }, { req_id: "guidance", user_id: "aziz" }];
  it("يعرض المسند للشخص فقط دون أسماء أو شواهد الآخرين حتى في المتطلب المشترك", () => {
    expect(evalPersonalScope(reqs, asg, evidence, "aziz", false)).toEqual({ requirements: [{ id: "activity" }], assignments: [asg[0]], evidence: [evidence[0]] });
  });
  it("يحجب الشواهد القديمة عند إلغاء الإسناد", () => {
    expect(evalPersonalScope(reqs, [], evidence, "aziz", false).evidence).toEqual([]);
  });
  it("يبقي متابعة الإدارة كاملة", () => {
    expect(evalPersonalScope(reqs, asg, evidence, "admin", true)).toEqual({ requirements: reqs, assignments: asg, evidence });
  });
  it("لا ينقل المدير من متطلباته عند التحديث ولا يفتح لوحة الآخرين للمستخدم", () => {
    expect(evalVisibleTab("mine", true)).toBe("mine");
    expect(evalVisibleTab("dash", false)).toBe("mine");
  });
});