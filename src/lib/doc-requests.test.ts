import { describe, expect, it } from "vitest";
import { canSubmit, dedupeKey, fileIssue, requestState, requestStats } from "./doc-requests";
const r = { closed: false, start_date: "2026-11-01", due_date: "2026-11-10", allow_update: false };
describe("doc requests", () => {
  it("closes automatically after the deadline", () => { expect(requestState(r, "2026-11-11")).toBe("closed"); expect(requestState(r, "2026-11-10")).toBe("open"); });
  it("is not open before start", () => expect(requestState(r, "2026-10-31")).toBe("scheduled"));
  it("blocks duplicate upload unless updates allowed", () => {
    expect(canSubmit(r, { status: "submitted" }, "2026-11-05")).toBe(false);
    expect(canSubmit({ ...r, allow_update: true }, { status: "submitted" }, "2026-11-05")).toBe(true);
  });
  it("allows re-upload when returned, never after approval", () => {
    expect(canSubmit(r, { status: "returned" }, "2026-11-05")).toBe(true);
    expect(canSubmit({ ...r, allow_update: true }, { status: "approved" }, "2026-11-05")).toBe(false);
  });
  it("rejects multiple files when not allowed and disallowed types", () => {
    const p = { allow_image: true, allow_pdf: false, allow_multiple: false };
    expect(fileIssue(p, [{ name: "a.png", type: "image/png", size: 1 }, { name: "b.png", type: "image/png", size: 1 }])).toMatch("واحدًا");
    expect(fileIssue(p, [{ name: "a.pdf", type: "application/pdf", size: 1 }])).toMatch("غير مسموح");
  });
  it("computes completion over targets", () => {
    expect(requestStats({ audience: "teachers", targets: ["a", "b", "c", "d"], expected_count: null }, [{ status: "approved" }]).rate).toBe(25);
  });
  it("normalizes student identity for dedupe", () => expect(dedupeKey(" أحمد  علي ", "الثالث", "1")).toBe(dedupeKey("احمد علي", "الثالث", "1")));
});

import { linkState, memberEligible } from "./doc-requests";
describe("روابط الطلبات المستقلة", () => {
  const r = { closed: false, start_date: "2026-11-01", due_date: "2026-11-30" };
  it("الرابط الموقوف لا يقبل الرفع", () => expect(linkState({ active: false, expires_on: null, scope: "all" }, r, "2026-11-10")).toBe("stopped"));
  it("انتهاء صلاحية الرابط يوقفه قبل موعد الطلب", () => expect(linkState({ active: true, expires_on: "2026-11-05", scope: "all" }, r, "2026-11-06")).toBe("expired"));
  it("إعادة التفعيل والتمديد تفتح الرابط", () => expect(linkState({ active: true, expires_on: "2026-11-20", scope: "all" }, r, "2026-11-10")).toBe("open"));
  const req = { audience: "teachers" as const, targets: ["a"] };
  it("المستهدفون فقط: غير المستهدف مرفوض", () => expect(memberEligible(req, "targets", "b", "teachers")).toBe(false));
  it("متاح للجميع: يقبل معلمًا من الفئة نفسها فقط", () => { expect(memberEligible(req, "all", "b", "teachers")).toBe(true); expect(memberEligible(req, "all", "b", "staff")).toBe(false); });
});
