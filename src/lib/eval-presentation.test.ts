import { describe, expect, it } from "vitest";
import { currentEvidenceCount, evalDisplayState, evalRequirementPage } from "./eval-presentation";

it("يعرض جميع سجلات الشخص المختار دون الاكتفاء بأول تسعة", () => {
  const rows = Array.from({ length: 15 }, (_, id) => ({ id }));
  expect(evalRequirementPage(rows, 0, true)).toEqual(rows);
  expect(evalRequirementPage(rows, 0)).toHaveLength(9);
});

describe("حالة الشواهد دون اعتماد تلقائي", () => {
  it("يميّز رفع الشواهد عن مجرد بدء التنفيذ", () => {
    expect(evalDisplayState({ status: "in_progress", due_date: null }, 1)).toBe("uploaded");
    expect(evalDisplayState({ status: "in_progress", due_date: null }, 0)).toBe("in_progress");
    expect(evalDisplayState({ status: "not_started", due_date: null }, 1)).toBe("uploaded");
  });
  it("لا يحوّل الرفع إلى اعتماد ولا يخفي المراجعة أو الاستكمال", () => {
    for (const status of ["submitted", "needs_completion", "completed"]) {
      expect(evalDisplayState({ status, due_date: null }, 3)).toBe(status);
    }
  });
  it("يبقي التأخر بحسب الموعد والاعتماد مستثنى منه", () => {
    expect(evalDisplayState({ status: "in_progress", due_date: "2026-11-08" }, 1, "2026-11-09")).toBe("late");
    expect(evalDisplayState({ status: "completed", due_date: "2026-11-08" }, 1, "2026-11-09")).toBe("completed");
  });
  it("لا يحتسب الشواهد المسحوبة أو شواهد متطلب آخر", () => {
    expect(currentEvidenceCount([{ req_id: "a", superseded: false }, { req_id: "a", superseded: true }, { req_id: "b", superseded: false }], "a")).toBe(1);
  });
});