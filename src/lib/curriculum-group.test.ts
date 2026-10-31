import { describe, expect, it } from "vitest";
import { groupClasses, groupTargets } from "./curriculum-weekly";
const mk = (pid: string, t: string, grade: string, sec: string, seq: number) => ({ p: { id: pid, teacher_id: t, subject: "رياضيات", grade, section: sec }, l: { id: `${pid}-${seq}`, seq, title: `د${seq}`, pages: "" }, lesson: { id: `${pid}-${seq}`, plan_id: pid, periods: 1 }, week: 1 });
describe("تجميع الفصول", () => {
  it("يجمع فصول الصف نفسه لمعلم واحد في مجموعة واحدة", () => {
    const g = groupClasses([mk("a", "T1", "الخامس", "1", 1), mk("b", "T1", "الخامس", "2", 1), mk("a", "T1", "الخامس", "1", 2)]);
    expect(g).toHaveLength(1); expect(g[0]!.plans).toHaveLength(2); expect(g[0]!.rows[0]!.items).toHaveLength(2);
  });
  it("معلمان في الصف نفسه لكل منهما مجموعة مستقلة", () => {
    expect(groupClasses([mk("a", "T1", "الخامس", "1", 1), mk("b", "T2", "الخامس", "2", 1)])).toHaveLength(2);
  });
  it("التطبيق على غير المعدل فرديًا يستثني الفصل المعدل", () => {
    const items = [mk("a", "T1", "الخامس", "1", 1), mk("b", "T1", "الخامس", "2", 1)];
    const ex = new Map([["a-1", { lesson_id: "a-1", status: "full" as const, exec_date: "", updated_at: "", edit_mode: "individual" }]]);
    expect(groupTargets(items, ex, "untouched").map((d) => d.l.id)).toEqual(["b-1"]);
    expect(groupTargets(items, ex, "all")).toHaveLength(2);
  });
});
