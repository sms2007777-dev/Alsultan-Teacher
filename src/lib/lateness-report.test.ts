import { describe, expect, it } from "vitest";
import { filterLatenessReport, summarizeLateness, type LatenessReportRow } from "./lateness-report";

const row = (id: string, date: string, kind: string, minutes: number, excused = false, teacher = "teacher"): LatenessReportRow => ({ id, teacher_id: teacher, late_date: date, kind, minutes, excused });

describe("detailed lateness reports", () => {
  it("retains every type, including morning and all other lateness kinds", () => {
    const kinds = ["morning", "early_leave", "late_entry", "early_exit", "missed_standby", "missed_duty"];
    expect(filterLatenessReport(kinds.map((kind, i) => row(String(i), "2026-11-05", kind, 5)), () => true)).toHaveLength(6);
  });
  it("counts separate events on the same day once as a day but twice as events", () => {
    expect(summarizeLateness([row("a", "2026-11-05", "morning", 10), row("b", "2026-11-05", "late_entry", 7)])).toMatchObject({ count: 2, days: 1, totalMinutes: 17 });
  });
  it("totals saved summer and winter minutes without recalculating historical lateness", () => {
    expect(summarizeLateness([row("a", "2026-11-05", "morning", 25), row("b", "2026-11-08", "morning", 10, true)])).toMatchObject({ totalMinutes: 35, unexcusedMinutes: 25, excusedMinutes: 10, excusedCount: 1, unexcusedCount: 1 });
  });
  it("uses only the searched person's records for both details and summary", () => {
    const selected = filterLatenessReport([row("a", "2026-11-05", "morning", 10), row("b", "2026-11-05", "morning", 40, false, "staff")], (id) => id === "staff");
    expect(selected.map((r) => r.id)).toEqual(["b"]);
    expect(summarizeLateness(selected).totalMinutes).toBe(40);
  });
  it("includes teacher and staff events and distinguishes people-days from calendar days", () => {
    expect(summarizeLateness([row("a", "2026-11-05", "morning", 10), row("b", "2026-11-05", "early_leave", 15, false, "staff")])).toMatchObject({ count: 2, days: 1, personDays: 2, totalMinutes: 25 });
  });
});