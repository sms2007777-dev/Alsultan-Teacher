import { describe, expect, it } from "vitest";
import { subjectDayDistribution, teacherLoadReports } from "./timetable-reporting";
import type { BuilderCard, BuilderSlot } from "./timetable-builder";

const cards: BuilderCard[] = [{ id: "a", teacher: "t", section: "s", subject: "رياضيات", weekly: 3 }, { id: "b", teacher: "t", section: "s2", subject: "علوم", weekly: 1 }];
const slots: BuilderSlot[] = [{ card_id: "a", day: 0, period: 1 }, { card_id: "a", day: 0, period: 3 }, { card_id: "a", day: 1, period: 2 }];

describe("إحصاءات تقارير الجدول", () => {
  it("تحسب المسند والمنقول والصافي والفراغات وأيام الحضور", () => {
    expect(teacherLoadReports(cards, slots, [{ id: "t", name: "معلم", maxLoad: 24, reduction: 4 }], { days: [0, 1], periods: [1, 2, 3] })).toEqual([{ teacherId: "t", teacherName: "معلم", assigned: 4, placed: 3, netLoad: 20, remaining: 16, gaps: 1, attendanceDays: 2 }]);
  });
  it("تحسب توزيع كل مادة على الأيام دون تغيير الإجمالي", () => {
    const rows = subjectDayDistribution(cards, slots, [0, 1]);
    expect(rows.find((row) => row.subjectId === "رياضيات")).toEqual({ subjectId: "رياضيات", counts: [2, 1], total: 3 });
    expect(rows.find((row) => row.subjectId === "علوم")?.total).toBe(0);
  });
});
