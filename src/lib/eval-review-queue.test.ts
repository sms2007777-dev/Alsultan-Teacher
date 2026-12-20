import { describe, expect, it } from "vitest";
import { evalIsImage, evalReviewProblem, evalReviewQueue, evalReviewSelection } from "./eval-review-queue";

const req = (id: string, status: string, due_date: string | null = null, archived = false) => ({ id, status, archived, due_date, title: id });

describe("قائمة بانتظار المراجعة", () => {
  it("تعرض المرسل للمراجعة فقط دون المؤرشف، بالأقرب موعدًا", () => {
    const rows = [req("a", "submitted"), req("b", "in_progress"), req("c", "submitted", "2026-12-25"), req("d", "submitted", "2026-12-21"), req("e", "submitted", "2026-12-20", true), req("f", "completed")];
    expect(evalReviewQueue(rows).map((r) => r.id)).toEqual(["d", "c", "a"]);
  });
  it("التحديد يسقط ما خرج من القائمة", () => {
    expect(evalReviewSelection(["a", "x", "a"], [{ id: "a" }, { id: "b" }])).toEqual(["a"]);
  });
  it("الإعادة تشترط ملاحظة والاعتماد لا يشترطها", () => {
    expect(evalReviewProblem("needs_completion", ["a"], "  ")).toBe("اكتب ملاحظة الاستكمال قبل الإعادة");
    expect(evalReviewProblem("needs_completion", ["a"], "ينقص محضر")).toBeNull();
    expect(evalReviewProblem("completed", ["a"], "")).toBeNull();
  });
  it("لا إجراء دون تحديد", () => {
    expect(evalReviewProblem("completed", [], "ملاحظة")).toBe("اختر متطلبًا واحدًا على الأقل");
  });
  it("يميز الصور للمعاينة المصغرة", () => {
    expect(evalIsImage("image/jpeg", "x")).toBe(true);
    expect(evalIsImage("", "شاهد.PNG")).toBe(true);
    expect(evalIsImage("application/pdf", "a.pdf")).toBe(false);
  });
});
