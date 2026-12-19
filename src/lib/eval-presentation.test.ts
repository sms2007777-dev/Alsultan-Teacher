import { describe, expect, it } from "vitest";
import { currentEvidenceCount, evalDisplayState, evalRequirementPage, evalStatusNote, EVAL_STATUS_LABELS, EVAL_STATUS_PATH } from "./eval-presentation";

it("يعرض جميع سجلات الشخص المختار دون الاكتفاء بأول تسعة", () => {
  const rows = Array.from({ length: 15 }, (_, id) => ({ id }));
  expect(evalRequirementPage(rows, 0, true)).toEqual(rows);
  expect(evalRequirementPage(rows, 0)).toHaveLength(9);
});

describe("حالة الشواهد دون اعتماد تلقائي", () => {
  it("وجود الشواهد لا يغيّر الحالة الظاهرة", () => {
    expect(evalDisplayState({ status: "in_progress", due_date: null }, 1)).toBe("in_progress");
    expect(evalDisplayState({ status: "in_progress", due_date: null }, 0)).toBe("in_progress");
    expect(evalDisplayState({ status: "not_started", due_date: null }, 1)).toBe("not_started");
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

describe("مسار الحالة والتسميات", () => {
  it("المسار: لم يبدأ ثم قيد التنفيذ ثم بانتظار الاعتماد ثم معتمد", () => {
    expect(EVAL_STATUS_PATH.map((k) => EVAL_STATUS_LABELS[k])).toEqual(["لم يبدأ", "قيد التنفيذ", "بانتظار الاعتماد", "معتمد"]);
  });
  it("«يحتاج إلى استكمال» حالة جانبية خارج المسار", () => {
    expect(EVAL_STATUS_LABELS["needs_completion"]).toBe("يحتاج إلى استكمال");
    expect(EVAL_STATUS_PATH as readonly string[]).not.toContain("needs_completion");
  });
  it("لا تبقى تسمية «رُفعت الشواهد» أو «مرفوع للمراجعة»", () => {
    expect(Object.values(EVAL_STATUS_LABELS)).not.toContain("رُفعت الشواهد");
    expect(Object.values(EVAL_STATUS_LABELS)).not.toContain("مرفوع للمراجعة");
  });
  it("يعرض سجل تغيير الحالة بالتسميات الجديدة", () => {
    expect(evalStatusNote("in_progress ← submitted")).toBe("قيد التنفيذ ← بانتظار الاعتماد");
  });
});
