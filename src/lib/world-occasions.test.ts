import { describe, expect, it } from "vitest";
import { occasionAlerts, riyadhDay, upcomingOccasions } from "./world-occasions";
describe("تنبيهات المناسبات العالمية", () => {
  it("ينبه قبل المناسبة بأسبوع", () => expect(occasionAlerts("2026-11-13").some((e) => e.id === "children" && e.days === 7)).toBe(true));
  it("ينبه في يوم المناسبة", () => expect(occasionAlerts("2026-11-20").some((e) => e.id === "children" && e.days === 0)).toBe(true));
  it("لا ينبه في الأيام الأخرى", () => expect(occasionAlerts("2026-11-18").some((e) => e.id === "children")).toBe(false));
  it("يعتمد تاريخ الرياض حتى عند اختلاف اليوم العالمي", () => expect(riyadhDay(new Date("2026-11-19T22:00:00Z"))).toBe("2026-11-20"));
  it("يتابع مناسبات العام التالي", () => expect(upcomingOccasions("2026-12-31").find((e) => e.id === "education")?.date).toBe("2027-01-24"));
});