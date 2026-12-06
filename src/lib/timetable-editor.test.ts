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

it("يحافظ على الحصة المقفلة ويمنع نقلها", () => {
  const slots = [{ card_id: "a", day: 0, period: 1, locked: true }];
  expect(applyPlacement(slots, "a", 0, 1, 2)).toEqual(slots);
  expect(evaluatePlacement(cards, slots, rules, new Set(), [], "a", 0, 1, 2).status).toBe("blocked");
});
it("لا يبدل حصة فصل آخر دون اختيار هدف التبديل", () => {
  const slots = [{ card_id: "a", day: 0, period: 1 }, { card_id: "c", day: 1, period: 2 }];
  expect(applyPlacement(slots, "a", 0, 1, 2)[1]).toEqual(slots[1]);
});
it("يصنف تجاوز الحد اليومي كتحذير أصفر", () => {
  const cs = [{ id: "a", teacher: "t1", section: "s1", subject: "math", weekly: 2, teacherMaxDaily: 1 }];
  const slots = [{ card_id: "a", day: 0, period: 1 }, { card_id: "a", day: 1, period: 2 }];
  expect(evaluatePlacement(cs, slots, rules, new Set(), [], "a", 1, 0, 3).status).toBe("warning");
});
it("يضيف الحصة غير الموزعة دون حذف الحصص الموجودة", () => {
  const slots = [{ card_id: "a", day: 0, period: 1 }];
  expect(applyPlacement(slots, "b", undefined, 1, 2)).toHaveLength(2);
});
it("يستبدل فصولًا محددة فقط ويمنع وقتًا غير متاح", () => {
  const cs = [{ id: "a", teacher: "t1", section: "s1", subject: "math", weekly: 1 }, { id: "b", teacher: "t1", section: "s2", subject: "ar", weekly: 1 }];
  const opts = { qualified: () => true, capacity: 24, currentLoad: 0, unavailable: new Set<string>() };
  expect(teacherReplacementPlan(cs, [], "t1", "t2", ["s1"], opts).updates).toEqual([{ id: "a", tt_teacher_id: "t2" }]);
  expect(teacherReplacementPlan(cs, [{ card_id: "a", day: 0, period: 1 }], "t1", "t2", ["s1"], { ...opts, unavailable: new Set(["t2|0|1"]) }).failed).toHaveLength(1);
});
it("يقارن المعلم والقفل ويحافظ على عدد الحصص المكررة", () => {
  expect(compareVersions([{ card_id: "a", day: 0, period: 1 }], [{ card_id: "a", day: 0, period: 1, tt_teacher_id: "t2" }])[0]?.change).toBe("معلم");
  expect(compareVersions([{ card_id: "a", day: 0, period: 1 }], [{ card_id: "a", day: 0, period: 1, locked: true }])[0]?.change).toBe("قفل");
  expect(compareVersions([{ card_id: "a", day: 0, period: 1 }, { card_id: "a", day: 0, period: 1 }], [{ card_id: "a", day: 0, period: 1 }])).toHaveLength(1);
});
