import { describe, expect, it } from "vitest";
import { buildDebts, compensationLesson } from "./permission-compensation";

const perm = (o = {}) => ({ id: "p1", person_name: "أحمد", request_date: "2026-11-01", status: "approved", permission_type: "with_secured_classes", secured_periods: [{ period: 3, section: "الرابع/1", substitute: "خالد" }], ...o });

describe("تعويض حصص المستأذن", () => {
  it("صف التعويض من حصة الزميل المؤمّن بالجدول وليس حصة المستأذن", () => {
    const day = { teachers: [{ id: "t1", name: "خالد" }, { id: "t2", name: "أحمد" }], schedule: [
      { teacher_id: "t1", period: 2, grade: "السادس", section: "ب", subject: "رياضيات" },
      { teacher_id: "t2", period: 2, grade: "الرابع", section: "أ", subject: "دين" },
    ] };
    expect(compensationLesson("خالد", 2, day)).toEqual(day.schedule[0]);
    expect(compensationLesson("خالد", 3, day)).toBeUndefined();
  });
  it("الحصة تُرد لنفس الزميل الذي غطّاها", () => {
    expect(buildDebts([perm()], [], "2026-11-02")[0]?.creditor).toBe("خالد");
  });
  it("المهلة أسبوع من يوم الاستئذان", () => {
    const d = buildDebts([perm()], [], "2026-11-02")[0]!;
    expect(d.due).toBe("2026-11-08");
    expect(d.state).toBe("open");
  });
  it("بعد مرور الأسبوع دون سداد تصبح متأخرة", () => {
    expect(buildDebts([perm()], [], "2026-11-09")[0]?.state).toBe("late");
  });
  it("الاستئذان غير المعتمد لا ينشئ دينًا", () => {
    expect(buildDebts([perm({ status: "pending" })], [], "2026-11-02")).toHaveLength(0);
  });
  it("تسجيل السداد يجعلها مسدّدة", () => {
    expect(buildDebts([perm()], [{ permission_id: "p1", period_index: 0, repaid_date: "2026-11-04", repaid_period: 2 }], "2026-11-20")[0]?.state).toBe("repaid");
  });
});
