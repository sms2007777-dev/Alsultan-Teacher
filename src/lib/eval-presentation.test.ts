import { describe, expect, it } from "vitest";
import { evalRates, evalLinkTargets, splitEvidenceText, readEvidenceItems, evalItemProgress, evalSharedRequirements, evalEvidenceRows, currentEvidenceCount, evalDisplayState, evalRequirementPage, evalStatusNote, EVAL_STATUS_LABELS, EVAL_STATUS_PATH, evalMyRequirementOrder, evalCanSubmit } from "./eval-presentation";

describe("ترتيب متطلباتي والإرسال", () => {
  it("يقدم أقرب موعد ولا يغير القائمة الأصلية", () => {
    const rows = [{ id: "a", status: "needs_completion", due_date: "2026-12-25" }, { id: "b", status: "in_progress", due_date: "2026-12-20" }, { id: "c", status: "not_started", due_date: null }];
    expect(evalMyRequirementOrder(rows).map((r) => r.id)).toEqual(["b", "a", "c"]);
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });
  it("عند تساوي الموعد أو غيابه يقدم الاستكمال ثم ما لم يبدأ", () => {
    for (const due_date of [null, "2026-12-20"]) {
      const rows = ["in_progress", "not_started", "needs_completion"].map((status) => ({ id: status, status, due_date }));
      expect(evalMyRequirementOrder(rows).map((r) => r.status)).toEqual(["needs_completion", "not_started", "in_progress"]);
    }
  });
  it("لا يتيح إعادة إرسال المعتمد أو المنتظر للاعتماد", () => {
    expect(evalCanSubmit("completed")).toBe(false);
    expect(evalCanSubmit("submitted")).toBe(false);
    for (const status of ["not_started", "in_progress", "needs_completion"]) expect(evalCanSubmit(status)).toBe(true);
  });
});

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

describe("ربط الشاهد بمتطلبات أخرى", () => {
  const reqs = [
    { id: "a", title: "أ", status: "in_progress", archived: false },
    { id: "b", title: "ب", status: "not_started", archived: false },
    { id: "c", title: "ج", status: "completed", archived: false },
    { id: "d", title: "د", status: "in_progress", archived: false },
    { id: "e", title: "هـ", status: "in_progress", archived: true },
  ];
  const asg = [{ req_id: "a", user_id: "u" }, { req_id: "b", user_id: "u" }, { req_id: "c", user_id: "u" }, { req_id: "e", user_id: "u" }, { req_id: "d", user_id: "x" }];
  it("يعرض المتطلبات المسندة للموظف نفسه فقط دون الحالي والمعتمد", () => {
    expect(evalLinkTargets(reqs, asg, "u", "a").map((r) => r.id)).toEqual(["b"]);
    expect(evalLinkTargets(reqs, asg, "x", "a").map((r) => r.id)).toEqual(["d"]);
  });
  it("يحفظ الملف مرة واحدة بسجل لكل متطلب مرتبط", () => {
    const rows = evalEvidenceRows({ req_id: "a", path: "a/u/f.pdf", replaces_id: null }, ["b", "b", "a"]);
    expect(rows.map((r) => r.req_id)).toEqual(["a", "b"]);
    expect(new Set(rows.map((r) => r.path)).size).toBe(1);
  });
  it("الاستبدال لا يُربط بمتطلبات أخرى", () => {
    expect(evalEvidenceRows({ req_id: "a", path: "p", replaces_id: "old" }, ["b"])).toHaveLength(1);
  });
  it("سحب الشاهد من متطلب لا يسحبه من بقية المتطلبات", () => {
    const evs = [{ req_id: "a", path: "p", superseded: true }, { req_id: "b", path: "p", superseded: false }, { req_id: "d", path: "q", superseded: false }];
    expect(currentEvidenceCount(evs, "a")).toBe(0);
    expect(currentEvidenceCount(evs, "b")).toBe(1);
    expect(evalSharedRequirements(evs, { req_id: "b", path: "p" })).toEqual([]);
    expect(evalSharedRequirements(evs, { req_id: "a", path: "p" })).toEqual(["b"]);
  });
});

describe("عناصر الشواهد المقبولة", () => {
  it("يقسم النص حسب الأسطر دون الأسطر الفارغة وعلامات التعداد", () => {
    expect(splitEvidenceText("- سجل الاجتماعات\n\n• خطة المتابعة\r\nسجل / الكتب")).toEqual(["سجل الاجتماعات", "خطة المتابعة", "سجل / الكتب"]);
    expect(splitEvidenceText("  ")).toEqual([]);
  });
  it("يهمل العناصر غير الصالحة والمكررة", () => {
    expect(readEvidenceItems([{ id: "a", title: " أ " }, { id: "a", title: "ب" }, { id: "", title: "ج" }, null, "x"])).toEqual([{ id: "a", title: "أ" }]);
    expect(readEvidenceItems(null)).toEqual([]);
  });
  it("يحسب المكتمل من الإجمالي مثل ٢ من ٤ ويلغي التأشير عند سحب الشاهد", () => {
    const items = ["a", "b", "c", "d"].map((id) => ({ id, title: id }));
    const evs = [{ req_id: "r", superseded: false, item_id: "a" }, { req_id: "r", superseded: false, item_id: "a" }, { req_id: "r", superseded: false, item_id: "b" }, { req_id: "r", superseded: true, item_id: "c" }, { req_id: "other", superseded: false, item_id: "d" }, { req_id: "r", superseded: false, item_id: null }];
    const p = evalItemProgress(items, evs, "r");
    expect([p.done, p.total]).toEqual([2, 4]);
    expect(p.rows.map((r) => r.count)).toEqual([2, 1, 0, 0]);
  });
  it("العنصر لا ينتقل إلى المتطلبات المرتبطة", () => {
    const rows = evalEvidenceRows({ req_id: "a", path: "p", replaces_id: null, item_id: "x" }, ["b"]);
    expect(rows.map((r) => r.item_id)).toEqual(["x", null]);
  });
});

describe("نسبتا التغطية والاعتماد", () => {
  const rows = [{ id: "a", status: "in_progress" }, { id: "b", status: "completed" }, { id: "c", status: "not_started" }, { id: "d", status: "submitted" }];
  const ev = (req_id: string, superseded = false) => ({ req_id, superseded });
  it("التغطية تحسب المتطلب الذي له شاهد واحد على الأقل مرة واحدة", () => {
    const r = evalRates(rows, [ev("a"), ev("a"), ev("d"), ev("zz")]);
    expect(r).toMatchObject({ total: 4, covered: 2, coverage: 50 });
  });
  it("الشاهد المسحوب لا يُحتسب في التغطية", () => {
    expect(evalRates(rows, [ev("a", true)]).coverage).toBe(0);
  });
  it("الاعتماد يبقى المعتمد من الإجمالي ولا يتأثر بالشواهد", () => {
    expect(evalRates(rows, []).approval).toBe(25);
    expect(evalRates(rows, [ev("a"), ev("c"), ev("d")])).toMatchObject({ approved: 1, approval: 25, coverage: 75 });
  });
  it("القائمة الفارغة صفر للنسبتين", () => {
    expect(evalRates([], [ev("a")])).toEqual({ total: 0, covered: 0, approved: 0, coverage: 0, approval: 0 });
  });
});
