import { describe, expect, it } from "vitest";
import { generateTimetable, testTimetable, type BuilderCard } from "./timetable-builder";

const rules = { days: [0, 1, 2, 3, 4], periods: [1, 2, 3, 4, 5, 6, 7], maxDaily: 5, maxConsecutive: 3, spreadSubjects: true };
const cards: BuilderCard[] = [
  { id: "m1", teacher: "t1", section: "s1", subject: "math", weekly: 5 },
  { id: "m2", teacher: "t1", section: "s2", subject: "math", weekly: 5 },
  { id: "a1", teacher: "t2", section: "s1", subject: "ar", weekly: 7 },
  { id: "a2", teacher: "t2", section: "s2", subject: "ar", weekly: 7 },
];

describe("timetable builder", () => {
  it("يضع بطاقة الحصتين المتتاليتين ككتلة واحدة ويكشف تفريقها", () => {
    const double: BuilderCard[] = [{ id: "double", teacher: "t1", section: "s1", subject: "math", weekly: 4, maxDaily: 2, consecutive: 2 }];
    const result = generateTimetable(double, rules, new Set());
    expect(result.slots).toHaveLength(4);
    expect(testTimetable(double, result.slots, rules, new Set())).toEqual([]);
    const separated = [1, 3, 5, 7].map((period) => ({ card_id: "double", day: 0, period }));
    expect(testTimetable(double, separated, rules, new Set()).some((c) => c.kind === "consecutive" && c.cardId === "double")).toBe(true);
  });
  it("places every card without teacher or class clashes", () => {
    const r = generateTimetable(cards, rules, new Set());
    expect(r.unplaced).toEqual([]);
    expect(testTimetable(cards, r.slots, rules, new Set())).toEqual([]);
  });
  it("never uses a time the teacher is unavailable", () => {
    const un = new Set(["t1|0|1", "t1|0|2"]);
    const r = generateTimetable(cards, rules, un);
    expect(r.slots.some((s) => (s.card_id === "m1" || s.card_id === "m2") && s.day === 0 && s.period <= 2)).toBe(false);
  });
  it("keeps locked lessons in place", () => {
    const r = generateTimetable(cards, rules, new Set(), [{ card_id: "m1", day: 2, period: 4 }]);
    expect(r.slots).toContainEqual({ card_id: "m1", day: 2, period: 4, locked: true });
  });
  it("reports a teacher clash and missing lessons", () => {
    const c = testTimetable(cards, [{ card_id: "m1", day: 0, period: 1 }, { card_id: "m2", day: 0, period: 1 }], rules, new Set());
    expect(c.some((x) => x.kind === "teacher")).toBe(true);
    expect(c.filter((x) => x.kind === "unplaced").length).toBe(4);
  });
});

describe("مجموعات الفصل", () => {
  it("قواعد التزامن", async () => {
    const { groupsClash } = await import("./timetable-builder");
    expect(groupsClash(["g1"], "g1")).toBe(true);
    expect(groupsClash(["g1"], null)).toBe(true);
    expect(groupsClash([null], "g1")).toBe(true);
    expect(groupsClash(["g1"], "g2")).toBe(false);
  });
  it("اختبار الجدول يقبل مجموعتين مختلفتين ويرفض الفصل بالكامل معهما", () => {
    const cs: BuilderCard[] = [
      { id: "b", teacher: "t1", section: "s1", subject: "pe", weekly: 1, group: "boys" },
      { id: "g", teacher: "t2", section: "s1", subject: "pe", weekly: 1, group: "girls" },
      { id: "w", teacher: "t3", section: "s1", subject: "ar", weekly: 1 },
    ];
    const ok = testTimetable(cs.slice(0, 2), [{ card_id: "b", day: 0, period: 1 }, { card_id: "g", day: 0, period: 1 }], rules, new Set());
    expect(ok.filter((c) => c.kind === "section")).toHaveLength(0);
    const bad = testTimetable(cs, [{ card_id: "b", day: 0, period: 1 }, { card_id: "w", day: 0, period: 1 }], rules, new Set());
    expect(bad.filter((c) => c.kind === "section")).toHaveLength(1);
  });
});

describe("قيود محرر الجدول", () => {
  it("يكشف ازدواج الغرفة فوق سعة فصل واحد ويقبل سعة فصلين", () => {
    const cs: BuilderCard[] = [{ id: "x", teacher: "t1", section: "s1", subject: "science", weekly: 1, room: "lab" }, { id: "y", teacher: "t2", section: "s2", subject: "pe", weekly: 1, room: "lab" }];
    const slots = cs.map((c) => ({ card_id: c.id, day: 0, period: 1 }));
    expect(testTimetable(cs, slots, { ...rules, rooms: { lab: 1 } }, new Set()).filter((c) => c.kind === "room")).toHaveLength(1);
    expect(testTimetable(cs, slots, { ...rules, rooms: { lab: 2 } }, new Set()).filter((c) => c.kind === "room")).toHaveLength(0);
  });
  it("يستخدم معلم الحصة البديل في فحص عدم التوفر", () => {
    const cs: BuilderCard[] = [{ id: "x", teacher: "t1", section: "s1", subject: "science", weekly: 1 }];
    const issues = testTimetable(cs, [{ card_id: "x", day: 0, period: 1, tt_teacher_id: "t2" }], rules, new Set(["t2|0|1"]));
    expect(issues.filter((c) => c.kind === "unavailable")).toHaveLength(1);
  });
  it("يرصد الحد اليومي الخاص بالمعلم", () => {
    const cs: BuilderCard[] = [{ id: "x", teacher: "t1", section: "s1", subject: "science", weekly: 2, teacherMaxDaily: 1 }];
    expect(testTimetable(cs, [1, 3].map((period) => ({ card_id: "x", day: 0, period })), rules, new Set()).some((c) => c.kind === "daily")).toBe(true);
  });
  it("يرصد تكرار المادة فوق الحد", () => {
    const cs: BuilderCard[] = [{ id: "x", teacher: "t1", section: "s1", subject: "science", weekly: 2, maxDaily: 1 }];
    expect(testTimetable(cs, [1, 3].map((period) => ({ card_id: "x", day: 0, period })), rules, new Set()).some((c) => c.kind === "subject_daily")).toBe(true);
  });
  it("يرصد الحصص الفارغة والزيادة فوق النصاب", () => {
    const cs: BuilderCard[] = [{ id: "x", teacher: "t1", section: "s1", subject: "science", weekly: 1, teacherMaxGaps: 0 }];
    const issues = testTimetable(cs, [1, 3].map((period) => ({ card_id: "x", day: 0, period })), rules, new Set());
    expect(issues.filter((c) => c.kind === "gaps")).toHaveLength(1);
    expect(issues.filter((c) => c.kind === "quota")).toHaveLength(1);
  });
});

it("يظهر تفضيل المادة في الاختبار عند التفعيل فقط", () => {
  const cs: BuilderCard[] = [{ id: "x", teacher: "t1", section: "s1", subject: "science", weekly: 2, avoidFirst: true, avoidAfterBreak: true }];
  const slots = [1,4].map((period) => ({ card_id: "x", day: 0, period }));
  expect(testTimetable(cs, slots, { ...rules, afterBreak: [4] }, new Set()).filter((c) => c.kind === "undesirable")).toHaveLength(2);
});
