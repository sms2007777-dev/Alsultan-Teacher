import { describe, expect, it } from "vitest";
import { applyPlacement, compareVersions, evaluatePlacement, suggestPlacements, teacherReplacementPlan } from "./timetable-editor";
import type { BuilderCard } from "./timetable-builder";

const rules = { days: [0, 1, 2], periods: [1, 2, 3], maxDaily: 3, maxConsecutive: 3, spreadSubjects: true };
const cards: BuilderCard[] = [
  { id: "a", teacher: "t1", section: "s1", subject: "math", weekly: 1 },
  { id: "b", teacher: "t2", section: "s1", subject: "ar", weekly: 1 },
  { id: "c", teacher: "t3", section: "s2", subject: "science", weekly: 1 },
];

describe("محرر الجدول", () => {
  it("يبدل حصتين بدل حذف إحداهما", () => {
    const result = applyPlacement([{ card_id: "a", day: 0, period: 1 }, { card_id: "b", day: 1, period: 2 }], "a", 0, 1, 2, 1);
    expect(result).toEqual([{ card_id: "a", day: 1, period: 2 }, { card_id: "b", day: 0, period: 1 }]);
  });
  it("يصنف التزامن الممنوع بالأحمر والخانة السليمة بالأخضر", () => {
    const slots = [{ card_id: "a", day: 0, period: 1 }, { card_id: "c", day: 1, period: 1 }];
    expect(evaluatePlacement(cards, slots, rules, new Set(), [], "c", 1, 0, 1).status).toBe("suitable");
    const conflictCards = [...cards, { id: "d", teacher: "t1", section: "s3", subject: "math", weekly: 1 }];
    const withD = [...slots, { card_id: "d", day: 2, period: 1 }];
    expect(evaluatePlacement(conflictCards, withD, rules, new Set(), [], "d", 2, 0, 1).status).toBe("blocked");
  });
  it("يعرض خمسة أماكن كحد أقصى ويتجنب الموضع الحالي", () => {
    const suggestions = suggestPlacements(cards, [{ card_id: "a", day: 0, period: 1 }], rules, new Set(), [], "a", 0);
    expect(suggestions).toHaveLength(5);
    expect(suggestions.some((s) => s.day === 0 && s.period === 1)).toBe(false);
  });
  it("يرفض الاستبدال غير المؤهل أو فوق النصاب مع تقرير السبب", () => {
    const source = [{ id: "a", teacher: "t1", section: "s1", subject: "math", weekly: 2 }, { id: "b", teacher: "t1", section: "s2", subject: "ar", weekly: 1 }];
    const result = teacherReplacementPlan(source, [{ card_id: "a", day: 0, period: 1 }], "t1", "t2", undefined, { qualified: (c) => c.id === "a", capacity: 1, currentLoad: 0, unavailable: new Set() });
    expect(result.updates).toEqual([]);
    expect(result.failed).toHaveLength(2);
    expect(result.failed.some((f) => f.reason.includes("النصاب"))).toBe(true);
  });
  it("يقارن النسخ ويكشف النقل والقاعة", () => {
    const diff = compareVersions([{ card_id: "a", day: 0, period: 1 }], [{ card_id: "a", day: 0, period: 1, room_id: "r1" }]);
    expect(diff).toHaveLength(1);
    expect(diff[0]?.change).toBe("قاعة");
  });
});
