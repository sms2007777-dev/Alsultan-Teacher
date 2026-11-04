import { describe, expect, it } from "vitest";
import { recipientIds } from "./circular-recipients";
const people = [
  { user_id: "teacher", name: "معلم", kind: "معلم" },
  { user_id: "staff", name: "إداري", kind: "إداري" },
  { user_id: "profile-only", name: "مدير", kind: "مدير" },
  { user_id: "account-only", name: "مستخدم", kind: "مستخدم" },
];
describe("مستلمو الخطابات", () => {
  it("الإرسال للجميع يشمل الحسابات غير المرتبطة بدليل الموظفين", () => {
    expect(recipientIds(people, "all")).toEqual(["teacher", "staff", "profile-only", "account-only"]);
  });
  it("اختيار مستلمين محددين لا يضيف غير المختارين", () => {
    expect(recipientIds(people, "selected", ["staff", "profile-only"])).toEqual(["staff", "profile-only"]);
  });
  it("تحديد الكل يضيف جميع الحسابات دون تكرار", () => {
    expect(recipientIds(people, "selected", people.map((p) => p.user_id))).toEqual(["teacher", "staff", "profile-only", "account-only"]);
  });
});