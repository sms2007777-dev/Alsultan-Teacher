import { describe, expect, it } from "vitest";
import { PERF_ELEMENTS, weightedAverage, overallRating, tierOf, supportPriorities } from "./teacher-performance";

const all = (v: number) => Object.fromEntries(PERF_ELEMENTS.map((e) => [e.id, v]));

describe("teacher performance", () => {
  it("weights total 100", () => expect(PERF_ELEMENTS.reduce((a, e) => a + e.weight, 0)).toBe(100));
  it("weighted average needs every element", () => {
    const s = all(4); delete (s as Record<string, number>)["tech"];
    expect(weightedAverage(s)).toBeNull();
  });
  it("weighted average respects weights", () => {
    expect(weightedAverage({ ...all(4), environment: 2, classroom: 2 })).toBe(3.8);
  });
  it("rating bands", () => {
    expect(overallRating(4.5)).toBe("ممتاز");
    expect(overallRating(4.0)).toBe("جيد جدًا");
    expect(overallRating(2.9)).toBe("غير مرضي");
  });
  it("tiers", () => {
    expect(tierOf(4.5)).toBe("model");
    expect(tierOf(3.75)).toBe("advanced");
    expect(tierOf(3)).toBe("guided");
    expect(tierOf(2.99)).toBe("urgent");
  });
  it("priorities pick lowest scores at or below 3", () => {
    const p = supportPriorities({ ...all(5), tech: 2, classroom: 3, results: 3 });
    expect(p.map((e) => e.id)).toEqual(["tech", "results", "classroom"]);
  });
});
