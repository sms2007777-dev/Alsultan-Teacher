import { describe, expect, it } from "vitest";
import { generateTimetable, relationIssues, testTimetable, type BuilderCard, type BuilderRelation, type BuilderSlot, type RelationKind } from "./timetable-builder";

const rules = { days: [0, 1, 2, 3, 4], periods: [1, 2, 3, 4, 5, 6, 7], maxDaily: 7, maxConsecutive: 7, spreadSubjects: false };
const cards: BuilderCard[] = [
  { id: "a", teacher: "ta", section: "sa", subject: "math", weekly: 1 },
  { id: "b", teacher: "tb", section: "sb", subject: "lab", weekly: 1 },
  { id: "c", teacher: "tc", section: "sc", subject: "pe", weekly: 1 },
];
const relation = (kind: RelationKind, patch: Partial<BuilderRelation> = {}): BuilderRelation => ({ id: "relation-1", name: "اسم العلاقة", kind, cardIds: ["a", "b"], strength: "required", weight: 5, ...patch });
const slot = (card_id: string, day: number, period: number): BuilderSlot => ({ card_id, day, period });
const conflicts = (kind: RelationKind, slots: BuilderSlot[], patch: Partial<BuilderRelation> = {}) => testTimetable(cards, slots, rules, new Set(), { card: (id) => id }, [relation(kind, patch)]).filter((c) => c.kind === "relation");

describe("علاقات بطاقات الحصص", () => {
  it("نفس اليوم: تفرض اليوم المشترك وتظهر باسم العلاقة", () => {
    expect(conflicts("same_day", [slot("a", 0, 1), slot("b", 0, 2)])).toEqual([]);
    const bad = conflicts("same_day", [slot("a", 0, 1), slot("b", 1, 2)]);
    expect(bad).toHaveLength(1);
    expect(bad[0]?.message).toContain("اسم العلاقة");
    expect(bad[0]?.message).toContain("إلزامية");
  });
  it("يوم مختلف: تمنع اشتراك البطاقتين في اليوم", () => {
    expect(conflicts("different_day", [slot("a", 0, 1), slot("b", 1, 1)])).toEqual([]);
    expect(conflicts("different_day", [slot("a", 0, 1), slot("b", 0, 2)])).toHaveLength(1);
  });
  it("قبل وبعد: يفرضان الترتيب داخل اليوم نفسه", () => {
    expect(conflicts("before", [slot("a", 0, 1), slot("b", 0, 3)])).toEqual([]);
    expect(conflicts("before", [slot("a", 0, 3), slot("b", 0, 1)])).toHaveLength(1);
    expect(conflicts("after", [slot("a", 0, 3), slot("b", 0, 1)])).toEqual([]);
    expect(conflicts("after", [slot("a", 0, 1), slot("b", 1, 3)])).toHaveLength(1);
  });
  it("نفس الحصة: يدعم ثلاث بطاقات ويكشف اختلاف إحداها", () => {
    const rel = { cardIds: ["a", "b", "c"] };
    expect(conflicts("same_time", [slot("a", 0, 2), slot("b", 0, 2), slot("c", 0, 2)], rel)).toEqual([]);
    expect(conflicts("same_time", [slot("a", 0, 2), slot("b", 0, 2), slot("c", 0, 3)], rel)).toHaveLength(1);
  });
  it("متتالية وغير متتالية: تتحققان من الحصص المجاورة", () => {
    expect(conflicts("consecutive", [slot("a", 0, 1), slot("b", 0, 2)])).toEqual([]);
    expect(conflicts("consecutive", [slot("a", 0, 1), slot("b", 0, 3)])).toHaveLength(1);
    expect(conflicts("non_consecutive", [slot("a", 0, 1), slot("b", 0, 3)])).toEqual([]);
    expect(conflicts("non_consecutive", [slot("a", 0, 1), slot("b", 0, 2)])).toHaveLength(1);
  });
  it("أقل فاصل: يقيس المسافة بين رقمي الحصتين", () => {
    expect(conflicts("min_gap", [slot("a", 0, 1), slot("b", 0, 4)], { minGap: 3 })).toEqual([]);
    expect(conflicts("min_gap", [slot("a", 0, 1), slot("b", 0, 3)], { minGap: 3 })).toHaveLength(1);
  });
  it("القاعة المشتركة: تمنع تجاوز عدد الفصول المتزامنة للسعة", () => {
    const slots = [slot("a", 0, 1), slot("b", 0, 1), slot("c", 0, 1)];
    const rel = { cardIds: ["a", "b", "c"], roomId: "room", capacity: 2 };
    expect(conflicts("shared_room", slots, rel)).toHaveLength(1);
    expect(conflicts("shared_room", slots, { ...rel, capacity: 3 })).toEqual([]);
  });
  it("المفضلة: تظهر كتنبيه وتحتفظ بالوزن المحدد", () => {
    const bad = conflicts("same_day", [slot("a", 0, 1), slot("b", 1, 1)], { strength: "preferred", weight: 17 });
    expect(bad[0]?.strength).toBe("preferred");
    expect(bad[0]?.weight).toBe(17);
    expect(bad[0]?.message).toContain("تفضيل غير متحقق");
    expect(bad[0]?.message).toContain("17");
  });
  it("التوزيع التلقائي يطبق نفس الحصة والترتيب الإلزاميين", () => {
    const simultaneous = generateTimetable(cards.slice(0, 2), rules, new Set(), [], 30, [relation("same_time")]);
    expect(simultaneous.unplaced).toEqual([]);
    expect(new Set(simultaneous.slots.map((s) => `${s.day}|${s.period}`)).size).toBe(1);
    const ordered = generateTimetable(cards.slice(0, 2), rules, new Set(), [], 30, [relation("before")]);
    expect(relationIssues(cards, ordered.slots, [relation("before")])).toEqual([]);
  });
});
