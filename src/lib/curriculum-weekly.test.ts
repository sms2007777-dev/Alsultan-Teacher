import { describe, it, expect } from "vitest";
import { agrees, credit, cumulative, teacherWeek, weekLessonNames, type GItem, type WExec } from "./curriculum-weekly";
const L = (id: string, week: number) => ({ lesson: { id, plan_id: "p", periods: 1 }, week });
const items = [L("a", 1), L("b", 1), L("c", 2), L("d", 2)];
const ex = new Map([["a", { lesson_id: "a", status: "full" as const, exec_date: "2026-01-02", updated_at: "x" }], ["c", { lesson_id: "c", status: "partial" as const, exec_date: "2026-01-09", updated_at: "y" }]]);
describe("المتابعة الأسبوعية", () => {
  const namedLesson = (id: string, week: number | null, title: string, section = "1", subject = "رياضيات"): GItem => ({
    lesson: { id, plan_id: `p-${section}`, periods: 1 }, week,
    l: { id, seq: 1, title, pages: "" },
    p: { id: `p-${section}`, teacher_id: "teacher", grade: "الأول", section, subject },
  });
  it("يعرض أسماء دروس الأسبوع المختار وحده دون السابق أو القادم أو غير المؤرخ", () => {
    const list = [namedLesson("a", 1, "سابق"), namedLesson("b", 2, "الجمع"), namedLesson("c", 3, "قادم"), namedLesson("d", null, "بلا موعد")];
    expect(weekLessonNames(list, 2).map((r) => r.title)).toEqual(["الجمع"]);
    expect(weekLessonNames(list, 4)).toEqual([]);
  });
  it("يجمع اسم الدرس المتطابق عبر الفصول مع إبقاء العناوين والمواد المختلفة", () => {
    const rows = weekLessonNames([namedLesson("a", 2, "الجمع", "2"), namedLesson("b", 2, "الجمع"), namedLesson("c", 2, "الطرح"), namedLesson("d", 2, "الجمع", "1", "لغتي")], 2);
    expect(rows.map((r) => [r.title, r.subject, r.sections])).toEqual([["الجمع", "رياضيات", ["1", "2"]], ["الطرح", "رياضيات", ["1"]], ["الجمع", "لغتي", ["1"]]]);
  });
  it("أسبوع بلا رصد = لم يحدّث، والمتبقي ينتقل للأسبوع التالي", () => {
    expect(teacherWeek(items, new Map(), 1).state).toBe("none");
    const w2 = teacherWeek(items, ex, 2);
    expect(w2.state).toBe("partial"); expect(w2.carried).toBe(0); expect(w2.pct).toBe(100);
  });
  it("التأخر التراكمي = المخطط − المنفذ", () => {
    const r = cumulative(items, ex, [{ number: 1, end: "2026-01-07" }, { number: 2, end: "2026-01-14" }], 2);
    expect(r[0]?.lag).toBe(0); expect(r[1]?.planned).toBe(4); expect(r[1]?.executed).toBe(2); expect(r[1]?.lag).toBe(0);
  });
  it.each(["full", "partial"])("%s موافق بوزن كامل", (status) => {
    expect(agrees({ status })).toBe(true);
  });
  it("التقدم المناسب فقط موافق، وليس الكبير أو غير المراجع", () => {
    expect(agrees({ status: "ahead", ahead_agrees: true })).toBe(true);
    expect(agrees({ status: "ahead", ahead_agrees: false })).toBe(false);
    expect(agrees({ status: "ahead", ahead_agrees: null })).toBe(false);
  });
  it.each(["not", "postponed"])("الحالة السابقة %s متأخر وغير موافق", (status) => {
    expect(agrees({ status })).toBe(false);
  });
  it("الموافقة من المرصود ولا يحسب غير المرصود تأخرًا", () => {
    const map = new Map<string, WExec>(ex);
    map.set("b", { lesson_id: "b", status: "not", exec_date: "2026-01-02", updated_at: "z" });
    expect(teacherWeek(items, map, 1).pct).toBe(50);
    expect(teacherWeek(items, map, 2).carried).toBe(1);
    expect(credit(undefined)).toBe(0);
  });
});
