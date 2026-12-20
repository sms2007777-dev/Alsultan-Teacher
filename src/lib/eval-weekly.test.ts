import { describe, expect, it } from "vitest";
import { readWeekly, weeklyNextState } from "./eval-weekly";

describe("eval weekly reminder", () => {
  it("does not send when the setting is off, even outside holidays", () => {
    expect(weeklyNextState({ enabled: false, next_off: null })).toBe("off");
  });
  it("skips a Sunday that falls in a school-calendar holiday", () => {
    expect(weeklyNextState({ enabled: true, next_off: "إجازة منتصف العام" })).toBe("holiday");
    expect(weeklyNextState({ enabled: true, next_off: null })).toBe("scheduled");
  });
  it("reads the manager summary and rejects an unusable payload", () => {
    expect(readWeekly({})).toBeNull();
    const s = readWeekly({ enabled: true, next_run: "2026-12-27", next_off: null, recipients: 4, summary: { from: "2026-12-13", to: "2026-12-20", done: { files: 3, submitted: 2 }, no_upload: [{ user_id: "u", name: "أحمد", uncovered: 5, assigned: 7 }], pending: [{ id: "a", title: "خطة" }], overdue: [] } });
    expect(s?.summary.done).toEqual({ files: 3, covered: 0, submitted: 2, approved: 0, returned: 0 });
    expect(s?.summary.no_upload[0]).toEqual({ user_id: "u", name: "أحمد", uncovered: 5, assigned: 7 });
    expect(s?.summary.pending).toHaveLength(1);
  });
});
