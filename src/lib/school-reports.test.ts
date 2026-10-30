import { describe, expect, it } from "vitest";
import { analyze, previousRange, type Block } from "./school-reports";

const b = (o: Partial<Block>): Block => ({ key: "attendance", title: "الغياب", count: 5, metrics: [], rates: [], chart: [], ...o });

describe("school reports analysis", () => {
  it("warns instead of inventing numbers when a source has no data", () => {
    const a = analyze([b({ count: 0 })]);
    expect(a.warnings).toHaveLength(1);
    expect(a.strengths).toHaveLength(0);
  });
  it("flags low rate as improvement and adds recommendation", () => {
    const a = analyze([b({ rates: [{ label: "نسبة الإنجاز", pct: 40, goodHigh: true }] })]);
    expect(a.improvements).toHaveLength(1);
    expect(a.recommendations).toHaveLength(1);
  });
  it("previous range has same length right before", () => {
    expect(previousRange("2026-10-08", "2026-10-14")).toEqual({ from: "2026-10-01", to: "2026-10-07" });
  });
});
