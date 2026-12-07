import { describe, it, expect } from "vitest";
import { questionLayout, fiducialCenters, FIDUCIAL, QR, GRID, PAGE, parseSheetCode, sheetCode, keyMissing, blankKey } from "./omr-layout";

describe("ورقة التظليل", () => {
  for (const count of [20, 40, 60] as const) for (const opts of [2, 4, 5]) it(`${count} سؤالًا و${opts} خيارات داخل الإطار بلا تداخل`, () => {
    const all = Array.from({ length: count }, (_, q) => questionLayout(q, count, opts).bubbles).flat();
    const r = GRID.bubble / 2; const inner = FIDUCIAL.margin + FIDUCIAL.size;
    for (const b of all) {
      expect(b.x - r).toBeGreaterThan(inner); expect(b.x + r).toBeLessThan(PAGE.w - inner);
      expect(b.y - r).toBeGreaterThan(QR.y + QR.size); expect(b.y + r).toBeLessThan(PAGE.h - inner);
    }
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(Math.hypot(all[i]!.x - all[j]!.x, all[i]!.y - all[j]!.y)).toBeGreaterThan(GRID.bubble);
  });
  it("العلامات المرجعية في الزوايا الأربع", () => { expect(fiducialCenters()).toHaveLength(4); });
  it("رمز QR يعرّف الاختبار والطالب ويرفض غيره", () => {
    const id = "11111111-2222-3333-4444-555555555555";
    expect(parseSheetCode(sheetCode(id, id))).toEqual({ examId: id, contactId: id });
    expect(parseSheetCode("random")).toBeNull();
  });
  it("لا يكتمل نموذج الإجابة قبل تحديد كل الإجابات", () => {
    const k = blankKey(3); k[0]!.answer = 1; k[1]!.answer = 4;
    expect(keyMissing(k, 4)).toEqual([2, 3]);
  });
});
