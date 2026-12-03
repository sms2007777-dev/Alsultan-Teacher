import { describe, expect, it } from "vitest";
import { CONDUCT_ITEMS, conductMetrics, conductLevel, markRemainingCommitted, noteOverdue, conductCsv, type ConductMarks } from "./conduct-monthly";
describe("monthly conduct rules", () => {
  it("has the fifteen specified items", () => { expect(CONDUCT_ITEMS.map((i) => i.id)).toEqual(Array.from({ length: 15 }, (_, i) => `i${i + 1}`)); });
  it("excludes NA and rounds the score", () => { expect(conductMetrics({ i1: { s: 4, v: false, n: "" }, i2: { s: 3, v: true, n: "" }, i3: { s: "na", v: false, n: "" } }).percentage).toBe(88); });
  it("requires all fifteen scores or NA for completion", () => { const marks: ConductMarks = Object.fromEntries(CONDUCT_ITEMS.map((i) => [i.id, { s: "na", v: false, n: "" }])); expect(conductMetrics(marks).completed).toBe(true); delete marks["i15"]; expect(conductMetrics(marks).completed).toBe(false); });
  it("does not turn all NA into zero compliance", () => { expect(conductMetrics({ i1: { s: "na", v: false, n: "" } }).percentage).toBeNull(); });
  it.each([[90, "ممتاز"], [89, "جيد"], [75, "جيد"], [74, "يحتاج متابعة"], [60, "يحتاج متابعة"], [59, "يحتاج خطة علاجية"]])("classifies %s", (score, label) => { expect(conductLevel(Number(score)).label).toBe(label); });
  it("alerts on i5 i6 i13 at two or below and any one", () => { const marks: ConductMarks = { i5: { s: 2, v: false, n: "" }, i6: { s: 2, v: false, n: "" }, i13: { s: 2, v: false, n: "" }, i2: { s: 1, v: false, n: "" }, i3: { s: 2, v: false, n: "" } }; expect(conductMetrics(marks).alerts.map((i) => i.id)).toEqual(["i2", "i5", "i6", "i13"]); });
  it("fills only unrated items without claiming verification", () => { const marks: ConductMarks = { i1: { s: 1, v: true, n: "محفوظ" }, i2: { s: "na", v: false, n: "" } }; const next = markRemainingCommitted(marks); expect(next["i1"]).toEqual(marks["i1"]); expect(next["i2"]?.s).toBe("na"); expect(next["i3"]).toEqual({ s: 3, v: false, n: "" }); });
  it("flags only open notes older than fourteen days", () => { expect(noteOverdue("2026-11-19", "open", "2026-12-03")).toBe(false); expect(noteOverdue("2026-11-18", "open", "2026-12-03")).toBe(true); expect(noteOverdue("2026-11-18", "closed", "2026-12-03")).toBe(false); });
  it("exports BOM and neutralizes Excel formula values", () => { expect(conductCsv([["=1+1", "اسم"]])).toBe('\uFEFF"\'=1+1","اسم"'); });
});