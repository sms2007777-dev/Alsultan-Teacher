import { describe, it, expect } from "vitest";
import { buildResults, buildTracks, explicitPeriod } from "./results-progress";
const A = (id: string, type: string, at: string, sc: number) => ({ id, subject: "رياضيات", grade: "الرابع", section: "1", exam_type: type, max_score: 100, thresholds: { struggling: 50 }, created_at: at, students: [{ name: "علي أحمد", score: sc }] });
describe("ربط الفترات", () => {
  it("يتعرف على النهائي", () => expect(explicitPeriod("اختبار نهاية الفصل")).toBe("final"));
  it("يرتب الفترية زمنيًا ويحسب التحسن", () => {
    const t = buildTracks(buildResults([A("a", "اختبار فتري", "2026-01-01", 40), A("b", "اختبار فتري", "2026-03-01", 60), A("c", "اختبار نهاية الفصل", "2026-05-01", 70)]));
    expect(t).toHaveLength(1);
    expect(t[0]!.by.p1!.score).toBe(40); expect(t[0]!.by.p2!.score).toBe(60); expect(t[0]!.by.final!.score).toBe(70);
    expect(t[0]!.change).toBe(30);
  });
});
