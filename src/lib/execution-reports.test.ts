import { describe, expect, it } from "vitest";
import { DEFAULT_EXEC_TYPES, fillEmpty, mergeTypes, toLines } from "./execution-reports";

describe("execution reports", () => {
  it("has the 11 requested default types", () => {
    expect(DEFAULT_EXEC_TYPES.length).toBe(11);
    expect(DEFAULT_EXEC_TYPES[10]).toBe("تقرير تنفيذ أعمال أخرى");
  });
  it("keeps manually added types without duplicates", () => {
    const t = mergeTypes(["تقرير تنفيذ يوم مفتوح", " تقرير تنفيذ ورشة عمل ", "تقرير تنفيذ يوم مفتوح"]);
    expect(t.length).toBe(12);
    expect(t[11]).toBe("تقرير تنفيذ يوم مفتوح");
  });
  it("AI fills empty fields only and never writes results", () => {
    const out = fillEmpty({ objectives: "هدف المستخدم", results: "", intro: "" }, { objectives: "بديل", results: "نتيجة مختلقة", intro: "مقدمة" }, ["results"]);
    expect(out).toEqual({ objectives: "هدف المستخدم", results: "", intro: "مقدمة" });
  });
  it("splits numbered lines", () => {
    expect(toLines("1- أ\n٢) ب\n- ج")).toEqual(["أ", "ب", "ج"]);
  });
});
