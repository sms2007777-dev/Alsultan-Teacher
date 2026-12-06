import { describe, expect, it } from "vitest";
import type { BuilderCard, BuilderRules, BuilderSlot } from "./timetable-builder";
import { deviation, EMPTY_FAIRNESS_LIMITS, fairnessReport, rebalanceSuggestions } from "./timetable-fairness";

const teachers = [{ id: "a", name: "المعلم أ" }, { id: "b", name: "المعلم ب" }];
const cards: BuilderCard[] = [
  { id: "ca", teacher: "a", section: "s1", subject: "math", weekly: 6 },
  { id: "cb", teacher: "b", section: "s2", subject: "math", weekly: 2 },
];
const rules: BuilderRules = { days: [0, 1], periods: [1, 2, 3, 4, 5, 6, 7], maxDaily: 7, maxConsecutive: 7, spreadSubjects: false };

describe("ميزان العدالة", () => {
  it("يحسب الأولى والسادسة والسابعة والفراغات والحضور والتتابع من الحصص الفعلية", () => {
    const slots: BuilderSlot[] = [
      { card_id: "ca", day: 0, period: 1 }, { card_id: "ca", day: 0, period: 2 }, { card_id: "ca", day: 0, period: 4 },
      { card_id: "ca", day: 1, period: 6 }, { card_id: "ca", day: 1, period: 7 },
    ];
    const row = fairnessReport(cards, slots, teachers, rules).rows.find((item) => item.teacherId === "a");
    expect(row).toMatchObject({ first: 1, sixth: 1, seventh: 1, gaps: 1, attendance: 2, maxConsecutive: 2, lateConsecutive: 2, lateWeekly: 2 });
  });

  it("يترك جميع حدود العدالة فارغة بلا رقم افتراضي", () => {
    expect(EMPTY_FAIRNESS_LIMITS).toEqual({ maxLateWeekly: null, maxLateConsecutive: null, maxGaps: null, minAttendanceDays: null });
  });

  it("يلوّن الفارق الكبير بالأحمر والأعلى بالبرتقالي والأقل بالتركوازي", () => {
    expect(deviation(6, 3)).toBe("large");
    expect(deviation(5, 3.8)).toBe("above");
    expect(deviation(3, 3.8)).toBe("below");
    expect(deviation(4, 4.8)).toBe("below");
    expect(deviation(3.8, 3.8)).toBe("normal");
  });

  it("يصنف تجاوز حد السادسة والسابقة المحدد بـ ١ كظلم واضح", () => {
    const slots: BuilderSlot[] = [{ card_id: "ca", day: 0, period: 6 }, { card_id: "ca", day: 1, period: 7 }];
    const row = fairnessReport(cards, slots, teachers, rules, { ...EMPTY_FAIRNESS_LIMITS, maxLateWeekly: 1 }).rows.find((item) => item.teacherId === "a");
    expect(row?.evaluation).toBe("ظلم واضح");
    expect(row?.violations[0]).toContain("فوق الحد 1");
  });

  it("يقترح نقلًا يقلل الفارق دون إضافة تعارض أو تغيير عدد الحصص", () => {
    const slots: BuilderSlot[] = [{ card_id: "ca", day: 0, period: 6 }, { card_id: "cb", day: 0, period: 1 }];
    const suggestions = rebalanceSuggestions(cards, slots, teachers, rules, new Set(), []);
    expect(suggestions.length).toBeGreaterThan(0);
    const best = suggestions[0];
    expect(best?.improvement).toBeGreaterThan(0);
    expect(best?.slots).toHaveLength(slots.length);
    expect(best?.changes.some((change) => change.improved)).toBe(true);
  });

  it("لا يقترح تحريك الحصص المقفلة", () => {
    const slots: BuilderSlot[] = [{ card_id: "ca", day: 0, period: 6, locked: true }, { card_id: "cb", day: 0, period: 1, locked: true }];
    expect(rebalanceSuggestions(cards, slots, teachers, rules, new Set(), [])).toEqual([]);
  });

  it("لا يقترح نقل معلم إلى وقت غير متاح", () => {
    const slots: BuilderSlot[] = [{ card_id: "ca", day: 0, period: 6 }, { card_id: "cb", day: 0, period: 1 }];
    const suggestions = rebalanceSuggestions(cards, slots, teachers, rules, new Set(["a|0|1", "a|0|2", "a|0|3", "a|0|4", "a|0|5", "a|0|7", "a|1|1", "a|1|2", "a|1|3", "a|1|4", "a|1|5", "a|1|6", "a|1|7"]), []);
    expect(suggestions.every((suggestion) => suggestion.slots.find((slot) => slot.card_id === "ca")?.period === 6)).toBe(true);
  });
});
