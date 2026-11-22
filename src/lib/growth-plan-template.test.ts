import { describe, expect, it } from "vitest";
import { initialGrowthPlan } from "./growth-plan-template";

describe("proposed growth plan", () => {
  it("provides a complete editable proposal without survey inputs", () => {
    const rows = initialGrowthPlan([]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every(row => Object.values(row).every(value => typeof value === "string" && value.trim().length > 0))).toBe(true);
  });
  it("keeps a saved plan instead of substituting the proposal", () => {
    const saved = [{ id: "saved", task: "نشاط محفوظ", activity_type: "ورشة", exec_date: "موعد محفوظ", method: "حضوري", targets: "المعلمون", owner: "المدير", indicator: "قياس محفوظ" }];
    expect(initialGrowthPlan(saved)).toBe(saved);
    expect(initialGrowthPlan(saved)).toHaveLength(1);
  });
  it("gives each draft independent editable rows", () => {
    const first = initialGrowthPlan([]);
    const second = initialGrowthPlan([]);
    const row = first[0];
    if (!row) throw new Error("Missing proposal");
    row.task = "تعديل يدوي";
    expect(second[0]?.task).not.toBe("تعديل يدوي");
  });
});