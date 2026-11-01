import { describe, it, expect } from "vitest";
import { successTracks, excellenceRows, quickExcellenceRows, type SuccessAnalysis } from "./student-success";
import { blankWizard } from "@/components/results-wizard";
const a = (id: string, score: number | null, section = "1", max = 100): SuccessAnalysis => ({ id, subject: "رياضيات", grade: "الخامس", section, max_score: max, exam_type: "اختبار", created_at: id === "a" ? "2026-10-01" : "2026-11-01", students: [{ name: "أحمد", score }] });
describe("student excellence and follow-up", () => {
  it('latest results include eligible students from independent class analyses', () => {
    const rows = quickExcellenceRows(successTracks([a('a',100,'1'),a('b',95,'2')]),'latest','');
    expect(rows.map(r=>r.section).sort()).toEqual(['1','2']);
  });
  it('latest mode uses newest score while total keeps aggregate five-point rule', () => {
    const tracks=successTracks([a('a',97),a('b',97)]);
    expect(quickExcellenceRows(tracks,'latest','')[0]?.missing).toBe(3);
    expect(quickExcellenceRows(tracks,'total','')).toHaveLength(0);
  });
  it('period chooses actual matching period', () => {
    const tracks=successTracks([{...a('a',100),exam_type:'الفترة الأولى'},{...a('b',94),exam_type:'النهائي'}]);
    expect(quickExcellenceRows(tracks,'period','الفترة الأولى')[0]?.score).toBe(100);
    expect(quickExcellenceRows(tracks,'period','النهائي')).toHaveLength(0);
  });
  it("includes full marks and exactly five missing points but excludes six", () => {
    expect(excellenceRows(successTracks([a("a", 100)]), ["a"])).toHaveLength(1);
    expect(excellenceRows(successTracks([a("a", 95)]), ["a"])).toHaveLength(1);
    expect(excellenceRows(successTracks([a("a", 94)]), ["a"])).toHaveLength(0);
  });
  it("applies five points to the cumulative total rather than each test", () => {
    expect(excellenceRows(successTracks([a("a", 97), a("b", 97)]), ["a", "b"])).toHaveLength(0);
    expect(excellenceRows(successTracks([a("a", 98), a("b", 97)]), ["a", "b"])[0]?.missing).toBe(5);
  });
  it("uses actual points not five percent", () => { expect(excellenceRows(successTracks([a("a", 15, "1", 20)]), ["a"])).toHaveLength(1); });
  it("respects manual number", () => { expect(excellenceRows(successTracks([a("a", 100)]), ["a"], 5, 0)).toHaveLength(0); });
  it("does not merge same names in different classes", () => { expect(successTracks([a("a", 50), a("b", 90, "2")])).toHaveLength(2); });
  it("requires actual marks for every selected test", () => { expect(excellenceRows(successTracks([a("a", 100), a("b", null)]), ["a", "b"])).toHaveLength(0); });
  it("follows chronological score changes", () => { const t = successTracks([a("b", 80), a("a", 40)])[0]; expect(t?.points.map((p) => p.score)).toEqual([40, 80]); });
  it("keeps both compare-mode scores in their order", () => {
    const w = blankWizard(); w.set.mode = "compare"; w.classes = [{ name: "1", st: [{ n: "أحمد", a: 40, b: 90 }] }];
    expect(successTracks([{ ...a("a", 90), wizard: w }])[0]?.points.map((p) => p.score)).toEqual([40, 90]);
  });
  it("isolates different academic years and terms", () => {
    const w = blankWizard(); w.classes = [{ name: "1", st: [{ n: "أحمد", a: 90, b: null }] }];
    const w2 = { ...w, info: { ...w.info, year: "1447هـ" } };
    const w3 = { ...w, info: { ...w.info, term: "الثاني" } };
    expect(successTracks([{ ...a("a", 90), wizard: w }, { ...a("b", 90), wizard: w2 }, { ...a("c", 90), wizard: w3 }])).toHaveLength(3);
  });
});import { wholeStudentExcellence as W } from './student-success';
describe('whole-student excellence', () => {
  const tr = (name: string, subject: string, score: number) => ({ key: name+subject, name, subject, grade: 'الرابع', section: '1', year: '1448هـ', term: '', ambiguous: false, points: [{ aid: subject, label: 'ف1', date: '', dated: false, score, max: 20, pct: score*5, slot: subject }] });
  it('sums deficit across all subjects and requires every subject', () => {
    const r = W([tr('أ','رياضيات',20), tr('أ','علوم',17), tr('ب','رياضيات',19), tr('ب','علوم',19), tr('ج','رياضيات',20)], 'latest', '', 2);
    expect(r.map(x => x.name)).toEqual(['ب']);
    expect(r[0]?.missing).toBe(2);
  });
});
