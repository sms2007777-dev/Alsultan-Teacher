import { describe, expect, it } from "vitest";
import { weightedResults, type AssessmentKind } from "./results-periods";
import { buildResults, buildTracks, explicitPeriod, type AnalysisLike } from "./results-progress";
function result(id: string, period: string, score: number, max: number, term = "الأول", assessment: AssessmentKind = "exam", pass = max / 2): AnalysisLike {
  return { id, subject: "رياضيات", grade: "الرابع", section: "1", exam_type: period, max_score: max, thresholds: {}, students: [{ name: "علي أحمد", score }], wizard: { info: { period, term, year: "1448هـ" }, set: { assessment, max, pass } } };
}
describe("احتساب الفترات المستقلة", () => {
  it("يحسب متوسط فترتين من ٦٠ ثم يضيف النهائي من ٤٠", () => {
    const rows = weightedResults([result("a", "p1", 30, 60), result("b", "p2", 50, 60), result("c", "final", 25, 40)]);
    expect(rows[0]?.score).toBeCloseTo(65); expect(rows[0]?.max).toBe(100);
  });
  it("يحسب متوسط فترتين من ١٠٠ دون نهائي", () => {
    const rows = weightedResults([result("a", "p1", 40, 100, "الأول", "continuous"), result("b", "p2", 80, 100, "الأول", "continuous")]);
    expect(rows[0]?.score).toBe(60); expect(rows[0]?.need).toBe("support");
  });
  it("يفصل الفصلين ولا يدمج الدرجات", () => {
    const rows = weightedResults([result("a", "p1", 30, 60), result("b", "p2", 50, 60), result("c", "p1", 10, 60, "الثاني"), result("d", "p2", 20, 60, "الثاني")]);
    expect(rows).toHaveLength(2); expect(rows.map((r) => r.score)).toEqual([40, 15]);
  });
  it("يستخدم حد النجاح في التحليل لا حد ٣٠ الثابت", () => {
    expect(weightedResults([result("a", "p1", 32, 60, "الأول", "exam", 35), result("b", "p2", 32, 60, "الأول", "exam", 35)])[0]?.need).toBe("remedial");
  });
  it("لا يحتسب الفترة المفقودة صفرًا", () => {
    const row = weightedResults([result("a", "p1", 30, 60)])[0];
    expect(row?.score).toBeNull(); expect(row?.need).toBe("pending");
  });
  it("النتيجة ٣٥ من ٦٠ دعم وليست علاجية حتى لو اختلف حد النجاح المحفوظ", () => {
    const row = weightedResults([result("a", "p1", 35, 60, "الأول", "exam", 40), result("b", "p2", 35, 60, "الأول", "exam", 40)])[0];
    expect(row?.pass).toBe(35); expect(row?.need).toBe("support");
  });
  it("يعامل النهائي والفصلي كنهاية فصل واحدة", () => expect(explicitPeriod("الاختبار الفصلي")).toBe("final"));
  it("يحافظ على مسار مستقل لكل فصل", () => {
    expect(buildTracks(buildResults([result("a", "p1", 30, 60), result("b", "p1", 50, 60, "الثاني")]))).toHaveLength(2);
  });
  it("يربط الفترة الأولى المرصودة للكل بالفترة الثانية المرصودة لكل فصل على حدة دون خلط طالبين متشابهي الاسم", () => {
    const p1All = { ...result("p1-all", "p1", 54, 60), grade: "السادس ابتدائي الكل", section: "السادس / الكل" };
    const p2A = { ...result("p2-a", "p2", 48, 60), grade: "السادس", section: "السادس / أ" };
    const rows = weightedResults([p1All, p2A]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.score).toBe(51);
    expect(rows[0]?.cls).toBe("السادس / أ");
    const tracks = buildTracks(buildResults([p1All, p2A]));
    expect(tracks).toHaveLength(1);
    expect(tracks[0]?.by.p1?.score).toBe(54);
    expect(tracks[0]?.by.p2?.score).toBe(48);
    // نفس الاسم في فصلين مختلفين يبقى مستقلًا
    const p2B = { ...result("p2-b", "p2", 30, 60), grade: "السادس", section: "السادس / ب" };
    const separated = weightedResults([p2A, p2B]);
    expect(separated).toHaveLength(2);
  });
});