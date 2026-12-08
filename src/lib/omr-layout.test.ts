import { describe, it, expect } from "vitest";
import { questionLayout, fiducialCenters, pageRows, pageSheetCode, parsePageSheetCode, FIDUCIAL, QR, GRID, PAGE, parseSheetCode, sheetCode, keyMissing, blankKey, distributePoints, keyTotal, paginateParts, partRanges, rebalanceParts, ESSAY, GRADE, essayGradeBubbles, essayIssues, paginateEssays, type EssayItem, type ExamPart } from "./omr-layout";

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
  it("ترتفع المربعات السفلية إلى ما بعد آخر سؤال في الورقة الجديدة فقط", () => {
    const parts: ExamPart[] = ["الرياضيات", "العلوم", "القراءة"].map((subject, i) => ({ id: String(i), subject, question_count: 15, answer_key: blankKey(15) }));
    const page = paginateParts(parts, 4, true)[0]!, rows = pageRows(page), fid = fiducialCenters(rows);
    expect(rows).toBe(15);
    const lastBubble = Math.max(...page.items.flatMap((i) => i.layout.bubbles.map((b) => b.y))) + GRID.bubble / 2;
    expect(fid[2]!.y - FIDUCIAL.size / 2).toBeGreaterThan(lastBubble);
    expect(fid[2]!.y).toBeLessThan(fiducialCenters()[2]!.y - 40);
    expect(fiducialCenters(20)[2]!.y).toBeLessThanOrEqual(PAGE.h - FIDUCIAL.margin - FIDUCIAL.size / 2);
  });
  it("الرمز الجديد المضغوط يعرّف الطالب والصفحة، والقديم يبقى مقروءًا", () => {
    const exam = "51dd9d07-b1ef-4e2b-9d37-6978c55732de", student = "e2f304d1-7f66-44d8-af63-872065e0b48f";
    const code = pageSheetCode(exam, student, 2);
    expect(code).toMatch(/^[0-9A-Z:]+$/);
    expect(parsePageSheetCode(code)).toEqual({ examId: exam, contactId: student, pageIndex: 2, version: 3 });
    expect(parsePageSheetCode(pageSheetCode(exam, "KEY", 0))).toMatchObject({ contactId: "KEY" });
    expect(parsePageSheetCode(`SLTN|${exam}|${student}|1|2`)).toEqual({ examId: exam, contactId: student, pageIndex: 1, version: 2 });
    expect(parsePageSheetCode(`SLTN|${exam}|${student}`)).toMatchObject({ pageIndex: 0, version: 1 });
  });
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
  it("نافس اختياري: ثلاث مواد في ورقة واحدة بترقيم ١–١٥ و١٥ درجة لكل مادة", () => {
    const parts: ExamPart[] = ["الرياضيات", "العلوم", "القراءة"].map((subject, i) => ({ id: String(i), subject, question_count: 15, answer_key: blankKey(15).map((k, j) => ({ ...k, answer: (i + j) % 4 })) }));
    const pages = paginateParts(parts, 4, true);
    expect(pages).toHaveLength(1);
    expect(pages[0]!.items).toHaveLength(45);
    expect(partRanges(parts, true).map((p) => [p.start, p.end, p.total])).toEqual([[1, 15, 15], [1, 15, 15], [1, 15, 15]]);
    for (let i = 0; i < 3; i++) {
      const items = pages[0]!.items.filter((q) => q.partIndex === i);
      expect(items.map((q) => q.number)).toEqual(Array.from({ length: 15 }, (_, j) => j + 1));
      expect(new Set(items.map((q) => q.layout.numX)).size).toBe(1);
      for (const q of items) expect(q.key).toBe(parts[i]!.answer_key[q.localIndex]);
    }
    expect(new Set(pages[0]!.items.map((q) => q.layout.numX)).size).toBe(3);
    expect(paginateParts(parts, 4)[0]!.items.map((q) => q.number)).toEqual(Array.from({ length: 45 }, (_, j) => j + 1));
  });
  it("المواد الثلاث تبقى في أقسام مستقلة حتى دون إعادة الترقيم", () => {
    const parts: ExamPart[] = ["الرياضيات", "العلوم", "القراءة"].map((subject, i) => ({ id: String(i), subject, question_count: 15, answer_key: blankKey(15) }));
    const pages = paginateParts(parts, 4, false);
    expect(pages).toHaveLength(1);
    const items = pages[0]!.items;
    expect(items.map((item) => item.number)).toEqual(Array.from({ length: 45 }, (_, i) => i + 1));
    for (let i = 0; i < 3; i++) {
      const section = items.filter((item) => item.partIndex === i);
      expect(section).toHaveLength(15);
      expect(new Set(section.map((item) => item.layout.numX)).size).toBe(1);
      expect(section[0]!.layout.y).toBe(items[0]!.layout.y);
    }
    expect(new Set(items.map((item) => item.layout.numX)).size).toBe(3);
  });
  it("ترقيم المادة الطويلة يستمر داخل مادتها عبر الأعمدة والصفحات دون فقد الإجابات", () => {
    const parts: ExamPart[] = [{ id: "long", subject: "مادة", question_count: 60, answer_key: blankKey(60) }, { id: "next", subject: "أخرى", question_count: 1, answer_key: blankKey(1) }];
    const pages = paginateParts(parts, 4, true);
    expect(pages).toHaveLength(2);
    expect(pages[0]!.items.map((q) => q.number)).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
    expect(pages[1]!.items[0]!.number).toBe(1);
    expect(pages[1]!.items[0]!.partIndex).toBe(1);
  });
  it("ترقيم المواد يبقى متصلًا عند انتقال القسم التالي إلى صفحة مستقلة", () => {
    const parts: ExamPart[] = [
      { id: "math", subject: "الرياضيات", question_count: 50, answer_key: distributePoints(blankKey(50), 15) },
      { id: "science", subject: "العلوم", question_count: 10, answer_key: distributePoints(blankKey(10), 15) },
    ];
    const ranges = partRanges(parts);
    expect(ranges.map((r) => [r.start, r.end])).toEqual([[1, 50], [51, 60]]);
    const pages = paginateParts(parts, 4);
    expect(pages).toHaveLength(2);
    expect(pages.flatMap((page) => page.items.map((q) => q.number))).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
    expect(pages[1]!.items[0]!.partIndex).toBe(1);
    expect(pages[1]!.items[0]!.number).toBe(51);
  });
});
