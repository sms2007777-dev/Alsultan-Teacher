import { describe, expect, it } from "vitest";
import { ALL_OCCASIONS, SAUDI_OCCASIONS, occasionAlerts, riyadhDay, upcomingOccasions } from "./world-occasions";
describe("تنبيهات المناسبات العالمية", () => {
  it("ينبه قبل المناسبة بأسبوع", () => expect(occasionAlerts("2026-11-13").some((e) => e.id === "children" && e.days === 7)).toBe(true));
  it("ينبه في يوم المناسبة", () => expect(occasionAlerts("2026-11-20").some((e) => e.id === "children" && e.days === 0)).toBe(true));
  it("لا ينبه في الأيام الأخرى", () => expect(occasionAlerts("2026-11-18").some((e) => e.id === "children")).toBe(false));
  it("يعتمد تاريخ الرياض حتى عند اختلاف اليوم العالمي", () => expect(riyadhDay(new Date("2026-11-19T22:00:00Z"))).toBe("2026-11-20"));
  it("يتابع مناسبات العام التالي", () => expect(upcomingOccasions("2026-12-31").find((e) => e.id === "education")?.date).toBe("2027-01-24"));
});

describe("المناسبات السعودية", () => {
  it.each([
    ["saudi-founding", "2027-02-22", "2027-02-15"],
    ["saudi-flag", "2027-03-11", "2027-03-04"],
    ["saudi-national", "2027-09-23", "2027-09-16"],
    ["saudi-social-responsibility", "2027-03-23", "2027-03-16"],
    ["saudi-green", "2027-03-27", "2027-03-20"],
  ])("يحدد تاريخ %s وينبه قبل أسبوع وفي اليوم نفسه فقط", (id, date, weekBefore) => {
    expect(upcomingOccasions("2026-11-18").find((e) => e.id === id)?.date).toBe(date);
    expect(occasionAlerts(weekBefore).find((e) => e.id === id)?.days).toBe(7);
    expect(occasionAlerts(date).find((e) => e.id === id)?.days).toBe(0);
    const previousDay = new Date(Date.parse(`${date}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
    expect(occasionAlerts(previousDay).some((e) => e.id === id)).toBe(false);
  });
  it("يبقي المناسبات العالمية ويدمج السعودية دون تكرار", () => {
    expect(ALL_OCCASIONS).toHaveLength(31);
    expect(new Set(ALL_OCCASIONS.map((e) => e.id)).size).toBe(31);
    expect(SAUDI_OCCASIONS.filter((e) => e.scope === "وطنية")).toHaveLength(3);
    expect(SAUDI_OCCASIONS.filter((e) => e.scope === "محلية سعودية")).toHaveLength(2);
  });
});