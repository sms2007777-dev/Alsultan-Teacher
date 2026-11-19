import { describe, expect, it } from "vitest";
import { rotationClassGroups, resizeRotation, rotationErrors, previousRotation, repeatsFirstPeriod, rankRotationTeachers, suggestRotation, type RotationDay, type RotationEntry } from "./merged-class-rotation";
const e = (period: number, teacher_id = "a"): RotationEntry => ({ period, teacher_id, teacher_name: teacher_id, classes: ["أول ١", "أول ٢"] });
const day: RotationDay = { id: "old", rotation_date: "2026-11-18", academic_year: "1448", updated_at: "v1", entries: [e(1), e(2)] };
const teachers = [{ id: "a", full_name: "أحمد" }, { id: "b", full_name: "بدر" }, { id: "c", full_name: "خالد" }];
describe("merged rotation rules", () => {
  it("shows all six grades with independently chosen one, two or four sections", () => {
    const groups = rotationClassGroups([4, 1, 2, 2, 1, 4]);
    expect(groups.map(g => g.classes.length)).toEqual([4, 1, 2, 2, 1, 4]);
    expect(groups[0]?.classes).toEqual(["أول ١", "أول ٢", "أول ٣", "أول ٤"]);
    expect(groups[5]?.classes[3]).toBe("سادس ٤");
  });
  it("creates exactly the chosen period count and preserves existing choices", () => {
    expect(resizeRotation([e(1)], 4)).toHaveLength(4);
    expect(resizeRotation([e(1)], 4)[0]).toEqual(e(1));
    expect(resizeRotation([e(1), e(2)], 1)).toEqual([e(1)]);
  });
  it("allows exactly two daily assignments and rejects the third", () => {
    expect(rotationErrors([e(1), e(2)])).toEqual([]);
    expect(rotationErrors([e(1), e(2), e(3)])).toContain("لا يمكن تكليف المعلم أكثر من مرتين في اليوم");
  });
  it("warns on yesterday's first host without rejecting an otherwise valid day", () => {
    expect(repeatsFirstPeriod([e(1)], day)).toBe(true);
    expect(rotationErrors([e(1)])).toEqual([]);
    expect(repeatsFirstPeriod([e(1, "b")], day)).toBe(false);
  });
  it("uses the latest prior saved date in the same academic year", () => {
    expect(previousRotation([day, { ...day, id: "future", rotation_date: "2026-11-20" }, { ...day, id: "other", academic_year: "1447" }], "2026-11-19", "1448")?.id).toBe("old");
  });
  it("suggests the least assigned teacher", () => {
    expect(rankRotationTeachers(teachers, [day], "2026-11-19", "1448", 2, [])[0]?.id).toBe("b");
  });
  it("breaks equal totals by fewer assignments in the same period", () => {
    const history = [{ ...day, entries: [e(2, "b"), e(3, "a")] }];
    expect(rankRotationTeachers(teachers.slice(0, 2), history, "2026-11-19", "1448", 2, [])[0]?.id).toBe("a");
  });
  it("fills only empty hosts, respects the twice daily cap and avoids repeating the first host", () => {
    const rows = suggestRotation([e(1, ""), e(2, ""), e(3, ""), e(4, ""), e(5, "b")], teachers, [day], "2026-11-19", "1448");
    expect(rows[0]?.teacher_id).not.toBe("a");
    expect(rows[4]?.teacher_id).toBe("b");
    expect(rotationErrors(rows)).toEqual([]);
    expect(rows.every(r => r.teacher_id)).toBe(true);
  });
});