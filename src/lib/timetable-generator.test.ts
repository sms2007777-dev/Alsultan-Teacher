import { describe, expect, it } from "vitest";
import { explainUnplaced, generateTimetable, generationSoftScore, type BuilderCard, type BuilderRelation, type BuilderRules, type GeneratorWeights } from "./timetable-builder";

const rules: BuilderRules = { days: [0, 1, 2, 3, 4], periods: [1, 2, 3, 4, 5], maxDaily: 7, maxConsecutive: 7, spreadSubjects: true };
const zero: GeneratorWeights = { spread: 0, heavy: 0, gaps: 0, doubles: 0, preferences: 0, relations: 0, fairness: 0 };
const card = (patch: Partial<BuilderCard> = {}): BuilderCard => ({ id: "a", teacher: "t", section: "s", subject: "math", weekly: 2, ...patch });

describe("مولد الجدول متعدد المحاولات", () => {
  it("يبقي الحصص المقفلة وحصص النطاق الآخر دون تغيير حالتها", () => {
    const cards = [card({ id: "a", section: "s1", weekly: 2 }), card({ id: "b", teacher: "t2", section: "s2", weekly: 1 })];
    const fixed = [{ card_id: "a", day: 0, period: 1, locked: true }, { card_id: "b", day: 2, period: 3, locked: false }];
    const result = generateTimetable(cards, rules, new Set(), fixed, 3, [], { targetIds: new Set(["a"]), weights: zero });
    expect(result.slots).toContainEqual(fixed[0]);
    expect(result.slots).toContainEqual(fixed[1]);
    expect(result.slots.filter((s) => s.card_id === "a")).toHaveLength(2);
    expect(result.slots.filter((s) => s.card_id === "b")).toHaveLength(1);
    expect(result.unplaced).toEqual([]);
  });

  it("يقدم المادة الثقيلة عند رفع وزنها", () => {
    const heavy = card({ heavy: true, weekly: 1 });
    const early = generationSoftScore([heavy], [{ card_id: "a", day: 0, period: 1 }], rules, { ...zero, heavy: 10 });
    const late = generationSoftScore([heavy], [{ card_id: "a", day: 0, period: 5 }], rules, { ...zero, heavy: 10 });
    expect(early).toBeLessThan(late);
    const result = generateTimetable([heavy], rules, new Set(), [], 1, [], { weights: { ...zero, heavy: 10 } });
    expect(result.slots[0]?.period).toBe(1);
  });

  it("يوزع المادة على أيام مختلفة بحسب الوزن", () => {
    const c = card();
    const spread = generationSoftScore([c], [{ card_id: "a", day: 0, period: 1 }, { card_id: "a", day: 1, period: 1 }], rules, { ...zero, spread: 10 });
    const repeated = generationSoftScore([c], [{ card_id: "a", day: 0, period: 1 }, { card_id: "a", day: 0, period: 2 }], rules, { ...zero, spread: 10 });
    expect(spread).toBeLessThan(repeated);
  });

  it("يقلل فجوات المعلم بحسب الوزن", () => {
    const c = card();
    const contiguous = generationSoftScore([c], [{ card_id: "a", day: 0, period: 1 }, { card_id: "a", day: 0, period: 2 }], rules, { ...zero, gaps: 10 });
    const gaps = generationSoftScore([c], [{ card_id: "a", day: 0, period: 1 }, { card_id: "a", day: 0, period: 4 }], rules, { ...zero, gaps: 10 });
    expect(contiguous).toBeLessThan(gaps);
  });

  it("يفضل الحصتين المتتاليتين للبطاقة المعدة لذلك", () => {
    const c = card({ consecutive: 2 });
    const contiguous = generationSoftScore([c], [{ card_id: "a", day: 0, period: 1 }, { card_id: "a", day: 0, period: 2 }], rules, { ...zero, doubles: 10 });
    const separated = generationSoftScore([c], [{ card_id: "a", day: 0, period: 1 }, { card_id: "a", day: 0, period: 3 }], rules, { ...zero, doubles: 10 });
    expect(contiguous).toBeLessThan(separated);
  });

  it("يسمح بفصل الحصتين عند تعذر التتابع لأنه تفضيل مرن", () => {
    const c = card({ weekly: 2, consecutive: 2 });
    const oneDay = { ...rules, days: [0], periods: [1, 2, 3] };
    const result = generateTimetable([c], oneDay, new Set(["t|0|2"]), [], 3, [], { weights: { ...zero, doubles: 10 }, softDoubles: true });
    expect(result.unplaced).toEqual([]);
    expect(result.slots.map((s) => s.period).sort()).toEqual([1, 3]);
  });

  it("يراعي الوقت المفضل ويوم الراحة", () => {
    const preferred = new Set(["t|2|4"]);
    const c = card({ restDay: 1 });
    const good = generationSoftScore([c], [{ card_id: "a", day: 2, period: 4 }], rules, { ...zero, preferences: 10 }, preferred);
    const ordinary = generationSoftScore([c], [{ card_id: "a", day: 0, period: 1 }], rules, { ...zero, preferences: 10 }, preferred);
    const rest = generationSoftScore([c], [{ card_id: "a", day: 1, period: 1 }], rules, { ...zero, preferences: 10 }, preferred);
    expect(good).toBeLessThan(ordinary);
    expect(ordinary).toBeLessThan(rest);
  });

  it("يضاعف مخالفة العلاقة المفضلة بوزنها ووزن العلاقة", () => {
    const cards = [card({ id: "a" }), card({ id: "b", teacher: "t2", section: "s2" })];
    const relation: BuilderRelation = { id: "r", name: "نفس اليوم", kind: "same_day", cardIds: ["a", "b"], strength: "preferred", weight: 4 };
    const good = generationSoftScore(cards, [{ card_id: "a", day: 0, period: 1 }, { card_id: "b", day: 0, period: 2 }], rules, { ...zero, relations: 2 }, new Set(), [relation]);
    const bad = generationSoftScore(cards, [{ card_id: "a", day: 0, period: 1 }, { card_id: "b", day: 1, period: 2 }], rules, { ...zero, relations: 2 }, new Set(), [relation]);
    expect(good).toBe(0);
    expect(bad).toBe(8);
  });

  it("يوازن أيام المعلم بوزن العدالة", () => {
    const cards = [card({ id: "a", section: "s1", weekly: 1 }), card({ id: "b", section: "s2", weekly: 1 })];
    const balanced = generationSoftScore(cards, [{ card_id: "a", day: 0, period: 1 }, { card_id: "b", day: 1, period: 1 }], rules, { ...zero, fairness: 10 });
    const concentrated = generationSoftScore(cards, [{ card_id: "a", day: 0, period: 1 }, { card_id: "b", day: 0, period: 2 }], rules, { ...zero, fairness: 10 });
    expect(balanced).toBeLessThan(concentrated);
  });

  it("يذكر عدم التوفر ضمن سبب الحصة المتعذرة", () => {
    const c = card({ weekly: 1 });
    const oneCell = { ...rules, days: [0], periods: [1] };
    const rows = explainUnplaced([c], oneCell, new Set(["t|0|1"]), [], ["a"], []);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.missing).toBe(1);
    expect(rows[0]?.reasons).toContain("المعلم غير متاح في الأوقات الممكنة");
  });
});
