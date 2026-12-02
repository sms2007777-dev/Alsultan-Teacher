import { describe, expect, it } from "vitest";
import { commitmentPct, gradingSummary, trend, type GradingVisit } from "./grading-followup";

const v = (teacher_id: string, visit_date: string, result: GradingVisit["result"]): GradingVisit => ({ id: teacher_id + visit_date, teacher_id, visit_date, result, follow_type: "both", notes: "", feedback: "", photos: [], observer_name: "", created_at: visit_date });

describe("grading follow-up", () => {
  it("reports the proportion fully committed without treating partial as committed", () => {
    expect(commitmentPct([v("a", "2026-01-01", "committed"), v("b", "2026-01-01", "partial"), v("c", "2026-01-01", "not")])).toBe(33);
    expect(commitmentPct([])).toBeNull();
  });
  it("counts followed and remaining teachers using the latest visit", () => {
    const s = gradingSummary(["a", "b", "c"], [v("a", "2026-01-01", "not"), v("a", "2026-02-01", "committed"), v("b", "2026-01-05", "partial")]);
    expect([s.followed, s.remaining, s.committed, s.partial]).toEqual([2, 1, 1, 1]);
    expect(s.needsFollowup).toEqual(["b"]);
  });
  it("compares the two most recent visits", () => {
    expect(trend([v("a", "2026-01-01", "not"), v("a", "2026-02-01", "partial")])).toBe(1);
    expect(trend([v("a", "2026-01-01", "committed")])).toBeNull();
  });
  it("retains prior visits without mutating or replacing them", () => {
    const rows = [v("a", "2026-01-01", "not"), v("a", "2026-02-01", "committed")];
    gradingSummary(["a"], rows);
    trend(rows);
    expect(rows.map((r) => r.result)).toEqual(["not", "committed"]);
  });
});
