import { describe, expect, it } from "vitest";
import { parentMessage, proposedCard, studentMeasurement } from "./parent-cards";
describe("individual family cards", () => {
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