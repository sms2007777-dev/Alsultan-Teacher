import { describe, expect, it } from "vitest";
import { celebrationFor, computeProgress, levelFor, nearestItem } from "./perf-progress";

describe("perf progress", () => {
  it("counts an item complete at 3 evidences with partial credit", () => {
    const p = computeProgress(["1", "2"], ["1", "1", "1", "2"]);
    expect(p.done).toBe(1);
    expect(p.pct).toBe(67);
  });
  it("levels at 25/50/75/100", () => {
    expect(levelFor(24).key).toBe("start");
    expect(levelFor(25).key).toBe("bronze");
    expect(levelFor(50).key).toBe("silver");
    expect(levelFor(75).key).toBe("gold");
    expect(levelFor(100).key).toBe("diamond");
  });
  it("detects evidence, item and full completion", () => {
    const items = ["1", "2", "3", "4", "5"];
    expect(celebrationFor(computeProgress(items, []), computeProgress(items, ["1"]))).toBe("evidence");
    expect(celebrationFor(computeProgress(items, ["1", "1"]), computeProgress(items, ["1", "1", "1"]))).toBe("item");
    expect(celebrationFor(computeProgress(["1"], ["1", "1"]), computeProgress(["1"], ["1", "1", "1"]))).toBe("all");
  });
  it("suggests the item closest to completion", () => {
    expect(nearestItem(["1", "2"], { "1": 1, "2": 2 })).toEqual({ no: "2", left: 1 });
  });
});
