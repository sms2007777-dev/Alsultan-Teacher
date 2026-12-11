import { describe, expect, it } from "vitest";
import { buildEssayPageMap, resolveEssayPages, type EssayItem, type ExamPart } from "./omr-layout";
import { omrPageResult, type PageScan } from "./omr-page-results";

const parts: ExamPart[] = [{ id: "p", subject: "المقالي", question_count: 1, answer_key: [{ answer: 0, points: 1, skill: "", outcome: "" }] }];
const essays: EssayItem[] = [7, 19].map((number, index) => ({ id: String(index), number, text: "اشرح", subject: "علوم", points: 5, lines: 15 }));
const map = buildEssayPageMap(parts, 4, false, essays);
const scans: PageScan[] = [{ page_index: 0, kind: "mcq", status: "read", answers: [], scores: [{ subject: "المقالي", score: 1, maximum: 1 }] }, ...[1, 2].map((page_index) => ({ page_index, kind: "essay", status: "read", answers: [], scores: [{ subject: "المقالي", score: 4, maximum: 5 }] }))];
const result = (s: PageScan[]) => omrPageResult(s, parts, essays, 4, false, map);
describe("المقالي متعدد الصفحات", () => {
  it("keeps printed page offsets and global indices through a locked map round-trip", () => {
    expect(map.essayPages.map((p) => [p.pageIndex, p.blocks.map((b) => b.index)])).toEqual([[1, [0]], [2, [1]]]);
    expect(resolveEssayPages(essays, JSON.parse(JSON.stringify(map))).map((p) => p.items.map((b) => b.essay.number))).toEqual([[7], [19]]);
  });
  it("does not turn an unscanned page into a zero or confirmed total", () => {
    const r = result([scans[2]!]);
    expect(r.essay).toBe(4); expect(r.missing).toHaveLength(2); expect(r.complete).toBe(false); expect(r.percentage).toBeNull();
  });
  it("sums each page once, without counting essay scores as MCQ scores", () => {
    const r = result([...scans, scans[2]!]);
    expect(r.subj).toEqual([1]); expect(r.essay).toBe(8); expect(r.total).toBe(9); expect(r.maxTotal).toBe(11); expect(r.complete).toBe(true);
  });
  it("keeps unresolved marks provisional even after every page arrives", () => {
    const r = result(scans.map((s) => s.page_index === 2 ? { ...s, status: "review" } : s));
    expect(r.review).toBe(true); expect(r.complete).toBe(false); expect(r.percentage).toBeNull();
  });
  it("returns to incomplete when only one essay page is deleted", () => {
    expect(result(scans.filter((s) => s.page_index !== 1)).missing).toEqual([{ page: 1, kind: "essay" }]);
  });
  it("rejects missing and duplicate global indices in a stored map", () => {
    expect(() => resolveEssayPages(essays, { ...map, essayPages: [map.essayPages[0]!] })).toThrow();
    expect(() => resolveEssayPages(essays, { ...map, essayPages: [map.essayPages[0]!, { pageIndex: 2, blocks: [{ index: 0, y: 66 }] }] })).toThrow();
  });
});