import { describe, expect, it } from "vitest";
import { closeImprovedPlans, periodScoreRows, reconcileRemedialPlans, remedialPlanFamily, type ContinuityAnalysis, type ContinuityPlan } from "./remedial-continuity";

const plan = (id: string, name: string, title = "خطة علاجية — طالب"): ContinuityPlan => ({ id, type: "rem", title, students: [name], status: "active" });
const analysis = (id: string, period: string, score: number, extra: Partial<ContinuityAnalysis> = {}): ContinuityAnalysis => ({
  id, subject: "رياضيات", grade: "الرابع", section: "١", exam_type: "اختبار فتري", max_score: 100, created_at: `2026-01-0${period === "p1" ? 1 : period === "p2" ? 2 : 3}`,
  wizard: { info: { year: "1448هـ", term: "الفصل الأول", period }, set: { max: 100, pass: 50, count: 1, mode: "single" }, classes: [{ name: "١", st: [{ n: "طالب", a: score, b: null }] }] }, ...extra,
});
const input = (current: ContinuityPlan[], previous: ContinuityAnalysis[], score: number) => ({
  currentPlans: current, analyses: previous, currentAnalysisId: "current", scope: { year: "1448هـ", term: "الفصل الأول", period: "p2" as const, subject: "رياضيات", grade: "الرابع" },
  students: [{ n: "طالب", score }], pass: 50, supportCeiling: 70, max: 100,
  createRemedial: (name: string) => plan("new-rem", name), createSupport: (name: string) => plan("new-support", name, "خطة دعم — طالب"),
});

describe("استمرارية الخطط العلاجية", () => {
  it("تعيد الخطة السابقة بهويتها وتضيف درجتي الفترتين دون خطة جديدة", () => {
    const old = analysis("old", "p1", 40); old.wizard.plans = [plan("one", "طالب")];
    const result = reconcileRemedialPlans({ ...input([], [old], 45) });
    expect(result.created).toBe(0); expect(result.continued).toBe(1);
    expect(result.plans).toHaveLength(1); expect(result.plans[0]?.id).toBe("one");
    expect(result.plans[0]?.continuedFromPeriod).toBe("p1");
    expect(periodScoreRows(result.plans[0]!).map(r => [r.period, r.score])).toEqual([["p1", 40], ["p2", 45]]);
    expect(remedialPlanFamily("current", result.plans[0]!)).toBe("old:one");
  });
  it("لا تربط فصلًا أو عامًا أو مادة أو صفًا مختلفًا", () => {
    for (const extra of [{ wizard: { ...analysis("x", "p1", 40).wizard, info: { year: "1447هـ", term: "الفصل الأول", period: "p1" } } }, { subject: "علوم" }, { grade: "الخامس" }] satisfies Partial<ContinuityAnalysis>[]) {
      const old = analysis("old", "p1", 40, extra); old.wizard.plans = [plan("one", "طالب")];
      const result = reconcileRemedialPlans({ ...input([], [old], 45) });
      expect(result.created).toBe(1); expect(result.continued).toBe(0);
    }
    const otherTerm = analysis("old", "p1", 40); otherTerm.wizard.info.term = "الفصل الثاني"; otherTerm.wizard.plans = [plan("one", "طالب")];
    expect(reconcileRemedialPlans({ ...input([], [otherTerm], 45) }).created).toBe(1);
  });
  it("تغلق المتحسن وتحفظ قرار تحقق الأهداف والدرجات", () => {
    const old = analysis("old", "p1", 40); old.wizard.plans = [plan("one", "طالب")];
    const result = reconcileRemedialPlans({ ...input([], [old], 55) });
    expect(result.closed).toBe(1); expect(result.created).toBe(0);
    expect(result.plans[0]?.status).toBe("done"); expect(result.plans[0]?.closureDecision).toBe("تحققت الأهداف");
    expect(periodScoreRows(result.plans[0]!)[1]?.score).toBe(55);
  });
  it("تنشئ خطة مستقلة لطالب يظهر أول مرة", () => {
    const result = reconcileRemedialPlans({ ...input([], [], 40) });
    expect(result.created).toBe(1); expect(result.plans[0]?.id).toBe("new-rem");
  });
  it("لا تخمّن هوية عند تكرار الاسم في التحليل الحالي", () => {
    const old = analysis("old", "p1", 40); old.wizard.plans = [plan("one", "طالب")];
    const args = input([], [old], 45); args.students.push({ n: "طالب", score: 80 });
    const result = reconcileRemedialPlans(args);
    expect(result.plans).toHaveLength(0); expect(result.ambiguous).toEqual(["طالب"]);
  });
  it("الحفظ يغلق العلاجية عند النجاح والدعم فوق سقفه ولا يحذف", () => {
    const result = closeImprovedPlans([plan("r", "أ"), plan("s", "ب", "خطة دعم — ب")], new Map([["أ", 50], ["ب", 71]]), 50, 70);
    expect(result.plans).toHaveLength(2); expect(result.closed).toHaveLength(2);
    expect(result.plans.every(p => p.status === "done" && p.closureDecision === "تحققت الأهداف")).toBe(true);
  });
  it("تحسب فرق النسبة عندما تختلف النهاية العظمى", () => {
    const rows = periodScoreRows({ periodFollowups: [
      { period: "p1", analysisId: "a", score: 30, max: 60, actions: "", notes: "", entries: [] },
      { period: "final", analysisId: "b", score: 30, max: 40, actions: "", notes: "", entries: [] },
    ] });
    expect(rows[1]?.delta).toBe(25);
  });
});
