import { describe, it, expect } from "vitest";
import { rankRows } from "./leaderboard-rank";
describe("rankRows", () => {
  it("من أكمل ١٠٠٪ أولًا يتقدّم", () => {
    const r = rankRows([{ uid: "b", pct: 100, last: "2026-02-01" }, { uid: "a", pct: 100, last: "2026-01-01" }]);
    expect(r.map((x) => x.uid)).toEqual(["a", "b"]);
    expect(r[1]!.rank).toBe(2);
  });
  it("التساوي التام مرتبة مشتركة", () => {
    const r = rankRows([{ uid: "a", pct: 80, count: 3 }, { uid: "b", pct: 80, count: 3 }, { uid: "c", pct: 50 }]);
    expect(r.map((x) => x.rank)).toEqual([1, 1, 3]);
    expect(r[0]!.tied).toBe(true);
  });
});
