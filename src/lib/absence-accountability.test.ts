import { describe, expect, it } from "vitest";
import { countedAbsences, isTrainingAbsence, requiresAbsenceAccountability, trainingAbsencePatch } from "./absence-accountability";

describe("استثناء الدورة التدريبية من المساءلة", () => {
  it("يسجل الدورة كعذر مستقل دون الادعاء برفع إجازة", () => {
    expect(trainingAbsencePatch(true)).toEqual({ excused: true, excuse_note: "دورة تدريبية" });
  });
  it("لا تلزم مساءلة الغائب في دورة تدريبية حتى دون رفع إجازة", () => {
    expect(requiresAbsenceAccountability({ ...trainingAbsencePatch(true), leave_uploaded: false, accountability_done: false })).toBe(false);
  });
  it("إلغاء الدورة يعيد طلب المساءلة عند عدم رفع إجازة", () => {
    expect(requiresAbsenceAccountability({ ...trainingAbsencePatch(false), leave_uploaded: false })).toBe(true);
  });
  it("لا يستثني عذرًا عامًا أو نص دورة غير معتمد", () => {
    expect(requiresAbsenceAccountability({ excused: true, excuse_note: "عذر آخر" })).toBe(true);
    expect(isTrainingAbsence({ excused: false, excuse_note: "دورة تدريبية" })).toBe(false);
  });
  it("يحافظ على استثناء الإجازة المرفوعة", () => {
    expect(requiresAbsenceAccountability({ leave_uploaded: true, excused: true, excuse_note: "إجازة مرضية" })).toBe(false);
  });
});
it("يستثني الدورة من الغياب ويحفظ الإجازة المرضية والسجل الأصلي", () => {
  const rows = [trainingAbsencePatch(true), { excused: true, excuse_note: "إجازة مرضية" }, trainingAbsencePatch(false)];
  expect(countedAbsences(rows)).toEqual([rows[1], rows[2]]);
  expect(rows).toHaveLength(3);
});
