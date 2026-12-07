import { describe, it, expect } from "vitest";
import { questionLayout, fiducialCenters, FIDUCIAL, QR, GRID, PAGE, parseSheetCode, sheetCode, keyMissing, blankKey, distributePoints, keyTotal, paginateParts, partRanges, rebalanceParts, type ExamPart } from "./omr-layout";

describe("ورقة التظليل", () => {
  for (const count of [1, 20, 33, 40, 50, 60] as const) for (const opts of [2, 4, 5]) it(`${count} سؤالًا و${opts} خيارات داخل الإطار بلا تداخل`, () => {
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
  it("توزيع ١٥ درجة على ٢٠ و٥٠ و٦٠ سؤالًا دون فقد من المجموع", () => {
    for (const count of [20, 50, 60]) {
      const key = distributePoints(blankKey(count), 15);
      expect(keyTotal(key)).toBe(15);
      expect(key.every((k) => k.points > 0)).toBe(true);
    }
  });
  it("إجمالي الاختبار يوزع بين المواد دون زيادة أو نقص", () => {
    for (const total of [20, 50, 60]) {
      const parts: ExamPart[] = [1, 2, 3].map((n) => ({ id: String(n), subject: `مادة ${n}`, question_count: 1, answer_key: distributePoints(blankKey(1), 15) }));
      const balanced = rebalanceParts(parts, total);
      expect(balanced.reduce((sum, part) => sum + part.question_count, 0)).toBe(total);
      expect(balanced.every((part) => part.answer_key.length === part.question_count && keyTotal(part.answer_key) === 15)).toBe(true);
    }
  });
  it("ترقيم المواد متصل وينتقل إلى صفحة ثانية بعد ٦٠ سؤالًا", () => {
    const parts: ExamPart[] = [
      { id: "math", subject: "الرياضيات", question_count: 50, answer_key: distributePoints(blankKey(50), 15) },
      { id: "science", subject: "العلوم", question_count: 10, answer_key: distributePoints(blankKey(10), 15) },
    ];
    const ranges = partRanges(parts);
    expect(ranges.map((r) => [r.start, r.end])).toEqual([[1, 50], [51, 60]]);
    const pages = paginateParts(parts, 4);
    expect(pages).toHaveLength(1);
    expect(pages[0]!.items.map((q) => q.number)).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
    expect(pages[0]!.items[50]!.partIndex).toBe(1);
  });
});
