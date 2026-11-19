import { describe, expect, it } from "vitest";
import { rotationClassGroups, resizeRotation, removeRotationPeriod, rotationPrintGroups, rotationAssignedPrintGroups, rotationErrors, previousRotation, repeatsFirstPeriod, rankRotationTeachers, suggestRotation, teacherDailyCount, type RotationDay, type RotationEntry } from "./merged-class-rotation";
const e = (period: number, teacher_id = "a"): RotationEntry => ({ period, teacher_id, teacher_name: teacher_id, classes: ["أول ١", "أول ٢"] });
const day: RotationDay = { id: "old", rotation_date: "2026-11-18", academic_year: "1448", grade: "أول", updated_at: "v1", entries: [e(1), e(2)] };
const teachers = [{ id: "a", full_name: "أحمد" }, { id: "b", full_name: "بدر" }, { id: "c", full_name: "خالد" }];
describe("merged rotation rules", () => {
  it("removes the first or any period without renumbering the remaining lessons", () => {
    expect(removeRotationPeriod([e(1), e(2), e(3)], 1).map(r => r.period)).toEqual([2, 3]);
    expect(removeRotationPeriod([e(1), e(2), e(3)], 2).map(r => r.period)).toEqual([1, 3]);
    expect(removeRotationPeriod([e(1)], 1)).toEqual([]);
  });
  it("does not recreate a deleted first period when resizing a saved table", () => {
    expect(resizeRotation([e(2), e(3)], 2).map(r => r.period)).toEqual([2, 3]);
    expect(resizeRotation([e(2), e(3)], 3).map(r => r.period)).toEqual([2, 3, 4]);
  });
  it("combines configured grades in grade order and excludes untouched grades", () => {
    const groups = rotationPrintGroups({ ثاني: { rows: [e(2, "b")] }, أول: { rows: [e(3)] }, ثالث: { rows: [{ period: 1, classes: [], teacher_id: "", teacher_name: "" }] } });
    expect(groups.map(g => g.grade)).toEqual(["أول", "ثاني"]);
    expect(groups[0]?.rows.map(r => r.period)).toEqual([3]);
    expect(groups[1]?.rows[0]?.teacher_id).toBe("b");
  });
  it("print-all includes only periods with assigned teachers and skips grades without any", () => {
    const groups = rotationAssignedPrintGroups({
      أول: { rows: [e(1), { period: 2, classes: ["أول ٣"], teacher_id: "", teacher_name: "" }] },
      ثاني: { rows: [{ period: 1, classes: [], teacher_id: "", teacher_name: "" }] },
      ثالث: { rows: [e(1, "c")] },
    });
    expect(groups.map(g => g.grade)).toEqual(["أول", "ثالث"]);
    expect(groups[0]?.rows.map(r => r.period)).toEqual([1]);
    expect(groups[1]?.rows[0]?.teacher_name).toBe("c");
  });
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
  it("allows exactly two daily assignments and rejects the third within one grade", () => {
    expect(rotationErrors([e(1), e(2)])).toEqual([]);
    expect(rotationErrors([e(1), e(2), e(3)])).toContain("لا يمكن تكليف المعلم أكثر من مرتين في اليوم");
  });
  it("counts the daily cap across all grade tables of the same day", () => {
    expect(teacherDailyCount([[e(1)], [e(2, "a")]], "a")).toBe(2);
    expect(rotationErrors([e(1)], [[e(2), e(3)]])).toContain("لا يمكن تكليف المعلم أكثر من مرتين في اليوم");
    expect(rotationErrors([e(1)], [[e(2, "b")]])).toEqual([]);
  });
  it("warns on yesterday's first host without rejecting an otherwise valid day", () => {
    expect(repeatsFirstPeriod([e(1)], day)).toBe(true);
    expect(rotationErrors([e(1)])).toEqual([]);
    expect(repeatsFirstPeriod([e(1, "b")], day)).toBe(false);
  });
  it("uses the latest prior saved date of the same grade in the same academic year", () => {
    const otherGrade: RotationDay = { ...day, id: "other-grade", grade: "ثاني", rotation_date: "2026-11-19" };
    const legacy: RotationDay = { ...day, id: "legacy", grade: "", rotation_date: "2026-11-17" };
    expect(previousRotation([day, otherGrade, legacy, { ...day, id: "other-year", academic_year: "1447" }], "2026-11-20", "1448", "أول")?.id).toBe("old");
    expect(previousRotation([day, legacy], "2026-11-20", "1448", "ثالث")?.id).toBe("legacy");
  });
  it("suggests the least assigned teacher", () => {
    expect(rankRotationTeachers(teachers, [day], "2026-11-19", "1448", 2, [], [], "أول")[0]?.id).toBe("b");
  });
  it("breaks equal totals by fewer assignments in the same period", () => {
    const history = [{ ...day, entries: [e(2, "b"), e(3, "a")] }];
    expect(rankRotationTeachers(teachers.slice(0, 2), history, "2026-11-19", "1448", 2, [])[0]?.id).toBe("a");
  });
  it("marks teachers who reached the daily cap in other grade tables", () => {
    const ranked = rankRotationTeachers(teachers, [], "2026-11-19", "1448", 1, [e(1, "")], [[e(2), e(3)]], "أول");
    expect(ranked.find(t => t.id === "a")?.today).toBe(2);
    expect(ranked[0]?.id).not.toBe("a");
  });
  it("fills only empty hosts, respects the twice daily cap and avoids repeating the first host", () => {
    const rows = suggestRotation([e(1, ""), e(2, ""), e(3, ""), e(4, ""), e(5, "b")], teachers, [day], "2026-11-19", "1448", [], "أول");
    expect(rows[0]?.teacher_id).not.toBe("a");
    expect(rows[4]?.teacher_id).toBe("b");
    expect(rotationErrors(rows)).toEqual([]);
    expect(rows.every(r => r.teacher_id)).toBe(true);
  });
});
