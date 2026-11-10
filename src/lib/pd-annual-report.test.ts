import { describe, expect, it } from "vitest";
import { annualTraining, type AnnualProgram } from "./pd-annual-report";
const p = (duration: number, extra: Partial<AnnualProgram> = {}): AnnualProgram => ({ id: "p", teacher_id: "teacher", name: "دورة", provider: "", date_from: null, duration, duration_unit: "hours", year: 2026, ...extra });
describe("annual training requirement", () => {
  it("completes exactly at 25 training hours", () => {
    expect(annualTraining([p(25)], "teacher", 2026)).toMatchObject({ target: 25, hours: 25, done: true, remaining: 0, pct: 100 });
  });
  it("shows remaining hours below 25", () => {
    expect(annualTraining([p(24.5)], "teacher", 2026)).toMatchObject({ done: false, remaining: 0.5, hours: 24.5 });
  });
  it("keeps years and teachers separate", () => {
    expect(annualTraining([p(10), p(25, { year: 2025 }), p(30, { teacher_id: "other" })], "teacher", 2026)).toMatchObject({ hours: 10, remaining: 15, done: false });
  });
  it("converts five training days to 25 hours", () => {
    expect(annualTraining([p(5, { duration_unit: "days" })], "teacher", 2026)).toMatchObject({ hours: 25, done: true });
  });
  it("keeps excess hours without negative remaining or excess percentage", () => {
    expect(annualTraining([p(40)], "teacher", 2026)).toMatchObject({ hours: 40, remaining: 0, pct: 100 });
  });
  it("includes teachers with no recorded programs", () => {
    expect(annualTraining([], "teacher", 2026)).toMatchObject({ hours: 0, remaining: 25, done: false });
  });
});