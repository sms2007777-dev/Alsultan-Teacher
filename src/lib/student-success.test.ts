import { describe, it, expect } from "vitest";
import { successTracks, excellenceRows, type SuccessAnalysis } from "./student-success";
const a = (id: string, score: number | null, section = "1", max = 100): SuccessAnalysis => ({ id, subject: "رياضيات", grade: "الخامس", section, max_score: max, exam_type: "اختبار", created_at: id === "a" ? "2026-10-01" : "2026-11-01", students: [{ name: "أحمد", score }] });
describe("student excellence and follow-up", () => {
  it("includes full marks and exactly five missing points but excludes six", () => {
    expect(excellenceRows(successTracks([a("a", 100)]), ["a"])).toHaveLength(1);
    expect(excellenceRows(successTracks([a("a", 95)]), ["a"])).toHaveLength(1);
    expect(excellenceRows(successTracks([a("a", 94)]), ["a"])).toHaveLength(0);
  });
  it("applies five points to the cumulative total rather than each test", () => {
    expect(excellenceRows(successTracks([a("a", 97), a("b", 97)]), ["a", "b"])).toHaveLength(0);
    expect(excellenceRows(successTracks([a("a", 98), a("b", 97)]), ["a", "b"])[0]?.missing).toBe(5);
  });
  it("uses actual points not five percent", () => { expect(excellenceRows(successTracks([a("a", 15, "1", 20)]), ["a"])).toHaveLength(1); });
  it("respects manual number", () => { expect(excellenceRows(successTracks([a("a", 100)]), ["a"], 5, 0)).toHaveLength(0); });
  it("does not merge same names in different classes", () => { expect(successTracks([a("a", 50), a("b", 90, "2")])).toHaveLength(2); });
  it("requires actual marks for every selected test", () => { expect(excellenceRows(successTracks([a("a", 100), a("b", null)]), ["a", "b"])).toHaveLength(0); });
  it("follows chronological score changes", () => { const t = successTracks([a("b", 80), a("a", 40)])[0]; expect(t?.points.map((p) => p.score)).toEqual([40, 80]); });
});