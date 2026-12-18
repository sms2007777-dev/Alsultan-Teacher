import { describe, expect, it } from "vitest";
import { evalBulkDueDefault, evalBulkDuePlan, evalVisitCountdown } from "./eval-due-dates";
import { evalDisplayState } from "./eval-presentation";

const rows = [
  { id: "a", due_date: null, due_manual: false },
  { id: "b", due_date: "2027-01-10", due_manual: true },
  { id: "c", due_date: "2027-01-05", due_manual: false },
];

describe("تحديد مواعيد التقويم بالجملة", () => {
  it("لا يختار المتطلب ذا الموعد اليدوي تلقائيًا", () => {
    expect(evalBulkDueDefault(rows)).toEqual(["a", "c"]);
    expect(evalBulkDuePlan(rows, new Set(evalBulkDueDefault(rows)), "2027-02-01")).toEqual({ ids: ["a", "c"], manualIds: [], changes: 2 });
  });
  it("يغيّر الموعد اليدوي فقط عند اختياره صراحة", () => {
    expect(evalBulkDuePlan(rows, new Set(["a", "b"]), "2027-02-01")).toEqual({ ids: ["a", "b"], manualIds: ["b"], changes: 2 });
  });
  it("بعد تحديد الموعد يصبح غير المكتمل متأخرًا إذا مضى موعده", () => {
    expect(evalDisplayState({ status: "not_started", due_date: "2027-02-01" }, 0, "2027-02-02")).toBe("late");
    expect(evalDisplayState({ status: "not_started", due_date: "2027-02-01" }, 0, "2027-02-01")).toBe("not_started");
  });
});

describe("العد التنازلي لموعد الزيارة", () => {
  it("يحسب الأيام المتبقية ويوم الزيارة وما بعدها", () => {
    expect(evalVisitCountdown("2027-01-10", "2027-01-03")).toEqual({ days: 7, text: "باقي 7 أيام" });
    expect(evalVisitCountdown("2027-01-10", "2027-01-09")?.text).toBe("باقي يوم واحد");
    expect(evalVisitCountdown("2027-01-10", "2027-01-10")?.text).toBe("الزيارة اليوم");
    expect(evalVisitCountdown("2027-01-10", "2027-01-12")?.text).toBe("مضى على الزيارة يومان");
    expect(evalVisitCountdown("2027-03-01", "2026-12-18")?.days).toBe(73);
  });
  it("لا يعرض شيئًا دون موعد", () => { expect(evalVisitCountdown(null, "2027-01-01")).toBeNull(); });
});
