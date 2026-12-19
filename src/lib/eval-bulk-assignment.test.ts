import { describe, expect, it } from "vitest";
import {
  evalAssignmentPlan,
  evalAssignmentSuggestion,
  evalUnassigned,
} from "./eval-bulk-assignment";
const req = { id: "r", title: "سجل", role_id: "role", updated_at: "2026-12-18T00:00:00Z" };
const roles = [{ id: "role", name: "مدير المدرسة" }];
describe("إسناد التقويم بالجملة", () => {
  it("يحصي بلا إسناد لا من لديه مساعد فقط", () =>
    expect(evalUnassigned([{ id: "r" }, { id: "b" }], [{ req_id: "b" }])).toEqual([{ id: "r" }]));
  it("يقترح العضو الوحيد للدور", () =>
    expect(
      evalAssignmentSuggestion(
        req,
        roles,
        [{ role_id: "role", user_id: "u", name: "مدير" }],
        [{ user_id: "u", name: "مدير", title: "إداري" }],
      ).primary,
    ).toBe("u"));
  it("لا يختار أحدًا عشوائيًا عند تعدد أعضاء الدور", () =>
    expect(
      evalAssignmentSuggestion(
        req,
        roles,
        ["u", "v"].map((user_id) => ({ role_id: "role", user_id, name: user_id })),
        ["u", "v"].map((user_id) => ({ user_id, name: user_id, title: "مدير المدرسة" })),
      ).primary,
    ).toBe(""));
  it("يعرض المنسوب بلا حساب دون اختلاق هوية", () => {
    const s = evalAssignmentSuggestion(
      req,
      roles,
      [],
      [{ user_id: null, name: "عبدالحكيم", title: "مدير المدرسة" }],
    );
    expect(s.primary).toBe("");
    expect(s.reason).toContain("عبدالحكيم");
    expect(s.reason).toContain("لا يوجد حساب");
  });
  it("يطابق الدور كاملًا ولا يخلط الوكلاء", () =>
    expect(
      evalAssignmentSuggestion(
        req,
        [{ id: "role", name: "وكيل شؤون الطلاب" }],
        [],
        [{ user_id: "u", name: "وكيل", title: "وكيل الشؤون التعليمية" }],
      ).primary,
    ).toBe(""));
  it("لا يقترح مسؤولًا للمتطلب بلا دور", () =>
    expect(evalAssignmentSuggestion({ ...req, role_id: null }, roles, [], []).primary).toBe(""));
  it("يرسل المختار فقط وينقي تكرار المساعدين والأساسي", () => {
    const plan = evalAssignmentPlan(
      [req, { ...req, id: "b" }],
      new Set(["r"]),
      { r: { primary: "u", helpers: ["u", "v", "v"] } },
      [],
    );
    expect(plan).toHaveLength(1);
    expect(plan[0]?.helpers).toEqual(["v"]);
    expect(plan[0]?.expected).toEqual([]);
  });
  it("يحمل نسخة الإسناد لحماية التعديل المتزامن", () =>
    expect(
      evalAssignmentPlan([req], new Set(["r"]), { r: { primary: "u", helpers: [] } }, [
        { id: "z", req_id: "r", user_id: "v", is_primary: false },
        { id: "a", req_id: "r", user_id: "u", is_primary: true },
      ])[0]?.expected.map((a) => a.id),
    ).toEqual(["a", "z"]));
});
