import { describe, expect, it } from "vitest";
import { dueInfo } from "./delivery-due";

describe("dueInfo", () => {
  const now = new Date("2026-11-03T12:00:00Z");
  it("بلا موعد يعيد null", () => {
    expect(dueInfo(null, now)).toBeNull();
    expect(dueInfo(undefined, now)).toBeNull();
  });
  it("موعد قادم بعيد يظهر متبقٍ أيام", () => {
    const d = dueInfo("2026-11-20", now)!;
    expect(d.state).toBe("ok");
    expect(d.label).toBe("متبقٍ ١٧ يومًا");
  });
  it("ثلاثة أيام أو أقل تظهر تنبيهًا قريبًا", () => {
    expect(dueInfo("2026-11-06", now)!.state).toBe("soon");
    expect(dueInfo("2026-11-05", now)!.label).toBe("متبقٍ يومين");
    expect(dueInfo("2026-11-04", now)!.label).toBe("متبقٍ يوم واحد");
  });
  it("اليوم هو آخر موعد", () => {
    const d = dueInfo("2026-11-03", now)!;
    expect(d.state).toBe("today");
    expect(d.label).toBe("اليوم آخر موعد");
  });
  it("موعد فائت يظهر انتهى الموعد", () => {
    const d = dueInfo("2026-10-30", now)!;
    expect(d.state).toBe("over");
    expect(d.label).toBe("انتهى الموعد قبل ٤ أيام");
  });
  it("الفائت بيوم واحد", () => {
    expect(dueInfo("2026-11-02", now)!.label).toBe("انتهى الموعد قبل يوم واحد");
  });
});
