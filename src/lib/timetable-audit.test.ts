import { describe, expect, it } from "vitest";
import { buildTimetableAudit, qualityScore, type TimetableAuditIssue } from "./timetable-audit";
import type { BuilderCard, BuilderRules } from "./timetable-builder";

const cards: BuilderCard[] = [{ id: "a", teacher: "t", section: "s", subject: "m", weekly: 1 }];
const rules: BuilderRules = { days: [0], periods: [1, 2], maxDaily: 6, maxConsecutive: 4, spreadSubjects: true };

describe("فحص الجدول الشامل", () => {
  it("يحسب درجة الجودة بأوزان الأخطاء والتحذيرات والعدالة", () => {
    expect(qualityScore(1, 3, 2)).toBe(92);
    expect(qualityScore(30, 0, 0)).toBe(0);
    expect(qualityScore(0, 0, 0)).toBe(100);
  });
  it("يعد النقص خطأ حرجًا ويمنع الجاهزية", () => {
    const audit = buildTimetableAudit({ cards, slots: [], rules, unavailable: new Set() });
    expect(audit.ready).toBe(false);
    expect(audit.critical).toHaveLength(1);
    expect(audit.critical[0]?.kind).toBe("unplaced");
    expect(audit.passedChecks).not.toContain("نصاب البطاقات والحدود اليومية مكتمل");
  });
  it("يرتب الأخطاء ثم التحذيرات ثم العدالة ويحسب الفحوصات الناجحة", () => {
    const audit = buildTimetableAudit({
      cards, slots: [{ card_id: "a", day: 0, period: 1 }], rules, unavailable: new Set(["t|0|1"]),
      extraCritical: [{ kind: "section", cardId: "a", day: 0, period: 1, message: "تعارض إضافي" }],
    });
    expect(audit.issues.every((issue: TimetableAuditIssue) => issue.severity === "critical")).toBe(true);
    expect(new Set(audit.issues.map((issue) => issue.kind))).toEqual(new Set(["unavailable", "section"]));
    expect(audit.totalChecks).toBe(8);
    expect(audit.passedChecks).toHaveLength(6);
  });
});
