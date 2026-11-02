import { describe, expect, it } from "vitest";
import { parentMessage, proposedCard, studentMeasurement, automaticCardMeasurement, cardSnapshot, canShareCard, mayShareParentCard, singleCardTeacher } from "./parent-cards";
import type { SuccessAnalysis } from "./student-success";
const testAnalysis = (id: string, score: number | null, max = 20, section = "1"): SuccessAnalysis => ({ id, subject: "رياضيات", grade: "الخامس", section, max_score: max, exam_type: id, created_at: id === "a" ? "2026-10-01" : "2026-11-01", students: [{ name: "أحمد", score }] });
describe("individual family cards", () => {
  it("automatically reflects actual test scores and normalizes different maximum marks", () => {
    const result = automaticCardMeasurement([testAnalysis("a", 8), testAnalysis("b", 70, 100)], "a", "أحمد");
    expect(result.before).toBe(8); expect(result.after).toBe(70); expect(result.delta).toBe(30);
    expect(automaticCardMeasurement([testAnalysis("a", 8), testAnalysis("b", 20)], "a", "أحمد").delta).toBe(60);
  });
  it("does not invent automatic progress from a single or missing score", () => {
    const result = automaticCardMeasurement([testAnalysis("a", 8), testAnalysis("b", null)], "a", "أحمد");
    expect(result.after).toBeNull(); expect(result.delta).toBeNull();
  });
  it("keeps automatic progress in the same class and subject", () => {
    const result = automaticCardMeasurement([testAnalysis("a", 8), testAnalysis("b", 20, 20, "2"), { ...testAnalysis("c", 20), subject: "علوم" }], "a", "أحمد");
    expect(result.after).toBeNull();
  });
  it("shows excellence progress across actual earlier and latest tests", () => {
    const result = automaticCardMeasurement([testAnalysis("a", 8), testAnalysis("b", 20)], "b", "أحمد", undefined, true);
    expect(result.before).toBe(8); expect(result.after).toBe(20); expect(result.delta).toBe(60);
  });
  it("journey total is the actual sum of scores over the assumed total of the same tests", () => {
    const result = automaticCardMeasurement([testAnalysis("a", 8), testAnalysis("b", 70, 100)], "a", "أحمد", undefined, true);
    expect(result.total).toBe(78); expect(result.totalMax).toBe(120); expect(result.testCount).toBe(2);
    expect(automaticCardMeasurement([testAnalysis("a", null)], "a", "أحمد", undefined, true).total).toBeNull();
  });
  it("does not use earlier tests as progress after a remedial anchor", () => {
    expect(automaticCardMeasurement([testAnalysis("a", 8), testAnalysis("b", 20)], "b", "أحمد").delta).toBeNull();
  });
  it('card teacher is exactly one name',()=>{
    expect(singleCardTeacher('أحمد، خالد')).toBe('أحمد');
    expect(singleCardTeacher('خالد')).toBe('خالد');
    expect(singleCardTeacher('')).toBe('');
  });
  it("allows excellence cards without approval while remedial cards remain gated", () => {
    expect(mayShareParentCard("excellence", null, "card")).toBe(true);
    expect(mayShareParentCard(undefined, null, "card")).toBe(false);
  });
  it("blocks sharing without a teacher signature and approval", () => {
    expect(canShareCard(null, "card")).toBe(false);
    expect(canShareCard({ teacher_name: "معلم", signature: "", approved_at: "date", snapshot_key: "card" }, "card")).toBe(false);
  });
  it("invalidates approval when the saved card changes", () => {
    const plan = { id: "plan1", skills: "الضرب", end: "" }; const draft = proposedCard("الضرب", "");
    const m = studentMeasurement([], "أحمد", {}, 20);
    const snapshot = cardSnapshot(plan, "أحمد", draft, m, 20, { subject: "رياضيات" });
    const approval = { teacher_name: "معلم", signature: "data:image/png;base64,abc", approved_at: "date", snapshot_key: snapshot };
    expect(canShareCard(approval, snapshot)).toBe(true);
    expect(canShareCard(approval, cardSnapshot(plan, "أحمد", { ...draft, goal: "القسمة" }, m, 20, { subject: "رياضيات" }))).toBe(false);
  });
  it("provides three proposed weekly challenges without claimed completion", () => {
    const card = proposedCard("الضرب", "2026-11-08");
    expect(card.tasks).toHaveLength(3); expect(card.completed).toEqual([false, false, false]); expect(card.goal).toBe("الضرب");
  });
  it("uses only the selected student's actual measurements", () => {
    const r = studentMeasurement([{ n: "أحمد", c: "1", score: 8 }, { n: "خالد", c: "2", score: 19 }], "أحمد", { أحمد: 12, خالد: 20 }, 20);
    expect(r.before).toBe(8); expect(r.after).toBe(12); expect(r.delta).toBe(20);
  });
  it("does not invent progress without a post measurement", () => {
    expect(studentMeasurement([{ n: "أحمد", c: "1", score: 8 }], "أحمد", {}, 20).delta).toBeNull();
  });
  it("does not link duplicate names across classes", () => {
    const r = studentMeasurement([{ n: "أحمد", c: "1", score: 8 }, { n: "أحمد", c: "2", score: 9 }], "أحمد", { أحمد: 12 }, 20);
    expect(r.ambiguous).toBe(true); expect(r.before).toBeNull(); expect(r.after).toBeNull();
  });
  it("excludes invalid scores rather than presenting a false impact", () => {
    expect(studentMeasurement([{ n: "أحمد", c: "1", score: 8 }], "أحمد", { أحمد: 22 }, 20).delta).toBeNull();
  });
  it("does not include other students in shared message", () => {
    const message = parentMessage("أحمد", "رياضيات", proposedCard("الضرب", ""));
    expect(message).toContain("أحمد"); expect(message).not.toContain("خالد");
  });
});
import { waPhone } from "./parent-cards";
describe("waPhone", () => {
  it("converts Saudi local mobile", () => { expect(waPhone("0551234567")).toBe("966551234567"); });
  it("converts Arabic digits", () => { expect(waPhone("٠٥٥١٢٣٤٥٦٧")).toBe("966551234567"); });
  it("rejects short numbers", () => { expect(waPhone("1234")).toBeNull(); });
});

import { strugglingMessage } from "./parent-cards";
describe("strugglingMessage", () => {
  it("lists every subject with its measured percent", () => {
    const m = strugglingMessage("أحمد", "مدرسة", [{ subject: "رياضيات", pct: 40, change: 5 }, { subject: "علوم", pct: 35.25, change: null }]);
    expect(m).toContain("رياضيات: 40٪ (تحسّن 5");
    expect(m).toContain("علوم: 35.3٪");
    expect(m).toContain("التحسّن مستمر");
  });
});
