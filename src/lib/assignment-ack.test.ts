import { describe, it, expect } from "vitest";
import { ackState, pendingPeople, ackDateText } from "./assignment-ack";

describe("assignment acknowledgment", () => {
  it("acknowledging makes the decision signed; manual signing has no acknowledgment date", () => {
    expect(ackState({ signed: false, acknowledged_at: null })).toBe("pending");
    expect(ackState({ signed: true, acknowledged_at: "2026-12-28T12:24:00Z" })).toBe("acknowledged");
    expect(ackState({ signed: true, acknowledged_at: null })).toBe("manual");
  });
  it("lists only owners of unacknowledged decisions, once each", () => {
    const rows = [
      { person_name: "سعد ", signed: false, acknowledged_at: null },
      { person_name: "سعد", signed: false, acknowledged_at: null },
      { person_name: "خالد", signed: true, acknowledged_at: null },
      { person_name: "أحمد", signed: true, acknowledged_at: "2026-12-28T12:24:00Z" },
    ];
    expect(pendingPeople(rows)).toEqual([{ name: "سعد", count: 2 }]);
  });
  it("prints the acknowledgment date and time in Riyadh time", () => {
    const text = ackDateText("2026-12-28T21:30:00Z");
    expect(text).toContain("٢٩‏/١٢‏/٢٠٢٦");
    expect(text).toContain("١٢:٣٠");
  });
});
