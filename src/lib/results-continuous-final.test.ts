import { describe, expect, it } from "vitest";
import { CONTINUOUS_FINAL_TYPE, continuousFinalSync } from "./results-continuous-final";
import type { AnalysisLike } from "./results-progress";

function a(id: string, period: string, scores: Record<string, number | null>, max = 100, extra: Record<string, unknown> = {}): AnalysisLike {
  const st = Object.entries(scores).map(([n, v]) => ({ n, a: v, b: null }));
  return { id, title: "", subject: "الدراسات الإسلامية", grade: "رابع ١", section: "رابع ١", exam_type: "اختبار فتري", max_score: max, thresholds: {}, created_at: `2026-1${period === "p1" ? 0 : 1}-01`,
    students: st.map((s) => ({ name: s.n, score: s.a })),
    wizard: { info: { year: "1448هـ", term: "الأول", period, teacher: "أحمد" }, set: { mode: "single", max, pass: max === 60 ? 35 : 50, count: 1 }, classes: [{ name: "رابع ١", st }], ...extra } };
}
let n = 0; const id = () => `new-${++n}`;

describe("النهائي لمواد التقويم من ١٠٠", () => {
  it("مادة من ١٠٠ تظهر في النهائي بمعدل الفترتين: (٨٠ + ٦٠) ÷ ٢ = ٧٠", () => {
    const { inserts, updates } = continuousFinalSync([a("p1", "p1", { "علي أحمد": 80, "سعد فهد": 90 }), a("p2", "p2", { "علي أحمد": 60, "سعد فهد": 100 })], id);
    expect(updates).toHaveLength(0);
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.students).toEqual([{ name: "علي أحمد", score: 70 }, { name: "سعد فهد", score: 95 }]);
    expect(inserts[0]?.exam_type).toBe(CONTINUOUS_FINAL_TYPE);
    expect((inserts[0]?.wizard["info"] as { period: string }).period).toBe("final");
    expect((inserts[0]?.wizard["derived"] as { source: string }).source).toBe("p2");
  });
  it("مواد ٦٠ لها اختبار نهائي فلا يُنشأ لها شيء", () => {
    expect(continuousFinalSync([a("p1", "p1", { "علي أحمد": 50 }, 60), a("p2", "p2", { "علي أحمد": 40 }, 60)], id).inserts).toHaveLength(0);
  });
  it("لا تُحتسب الفترة المفقودة صفرًا ولا يُنشأ تحليل قبل رصد الفترتين", () => {
    expect(continuousFinalSync([a("p2", "p2", { "علي أحمد": 60 })], id).inserts).toHaveLength(0);
    const partial = continuousFinalSync([a("p1", "p1", { "علي أحمد": 80 }), a("p2", "p2", { "علي أحمد": 60, "سعد فهد": 100 })], id).inserts[0];
    expect(partial?.students).toEqual([{ name: "علي أحمد", score: 70 }, { name: "سعد فهد", score: null }]);
  });
  it("لا يكرر المحفوظ، ويحدّث الدرجة عند تعديل المصدر مع إبقاء ملاحظاته", () => {
    const first = [a("p1", "p1", { "علي أحمد": 80 }), a("p2", "p2", { "علي أحمد": 60 })];
    const made = continuousFinalSync(first, id).inserts[0]!;
    const saved = { ...made, thresholds: {}, wizard: { ...made.wizard, notes: "ملاحظة" } } as unknown as AnalysisLike;
    expect(continuousFinalSync([...first, saved], id)).toEqual({ inserts: [], updates: [] });
    const changed = continuousFinalSync([first[0]!, a("p2", "p2", { "علي أحمد": 90 }), saved], id);
    expect(changed.inserts).toHaveLength(0);
    expect(changed.updates[0]?.id).toBe(made.id);
    expect(changed.updates[0]?.students[0]?.score).toBe(85);
    expect(changed.updates[0]?.wizard["notes"]).toBe("ملاحظة");
  });
  it("تستمر الخطة العلاجية الموجودة إلى النهائي ولا تُنشأ خطة جديدة تلقائيًا", () => {
    const plan = { id: "pl1", type: "rem", title: "خطة علاجية — علي أحمد", students: ["علي أحمد"], status: "active" };
    const withPlan = continuousFinalSync([a("p1", "p1", { "علي أحمد": 30, "سعد فهد": 20 }), a("p2", "p2", { "علي أحمد": 40, "سعد فهد": 30 }, 100, { plans: [plan] })], id).inserts[0]!;
    const plans = withPlan.wizard["plans"] as { students: string[]; continuedFromPeriod?: string }[];
    expect(plans).toHaveLength(1);
    expect(plans[0]?.students).toEqual(["علي أحمد"]);
    expect(plans[0]?.continuedFromPeriod).toBe("p2");
  });
  it("لا يكرر الخطة المستمرة عند إعادة التحميل", () => {
    const first = [a("p1", "p1", { "علي أحمد": 30 }), a("p2", "p2", { "علي أحمد": 40 }, 100, { plans: [{ id: "pl", type: "rem", title: "خطة علاجية", students: ["علي أحمد"], status: "active" }] })];
    const made = continuousFinalSync(first, id).inserts[0]!;
    expect(continuousFinalSync([...first, made as unknown as AnalysisLike], id)).toEqual({ inserts: [], updates: [] });
  });
  it("عند حذف درجة الفترة الأولى تُحدّث النتيجة النهائية إلى غير مرصودة لا إلى صفر", () => {
    const first = [a("p1", "p1", { "علي أحمد": 80 }), a("p2", "p2", { "علي أحمد": 60 })];
    const made = continuousFinalSync(first, id).inserts[0]!;
    const changed = continuousFinalSync([a("p1", "p1", { "علي أحمد": null }), first[1]!, made as unknown as AnalysisLike], id);
    expect(changed.updates[0]?.students[0]?.score).toBeNull();
  });

});
