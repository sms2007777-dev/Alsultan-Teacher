import { describe, it, expect } from "vitest";
import { assignmentExpiry, assignmentStatus, planTransfer, staleExpiryIds, type TransferSource } from "./assignment-years";

const range48 = { from: "2026-08-23", to: "2027-06-24" };
const range49 = { from: "2027-08-23", to: "2028-06-24" };
const text = (a: { task: string; start_date: string | null; end_date: string | null }) => `ب${a.task} من ${a.start_date}${a.end_date ? ` حتى ${a.end_date}` : ""}`;
const row = (p: Partial<TransferSource> = {}): TransferSource => ({ id: "a", person_name: "سعد", category: "معلم", task: "رائد النشاط", body: "", start_date: "2026-08-23", end_date: null, academic_year: 1448, ...p });

describe("assignment academic years", () => {
  it("a decision without an end date ends with its school year; an explicit end date wins", () => {
    expect(assignmentExpiry(null, range48)).toBe("2027-06-24");
    expect(assignmentExpiry("2027-06-30", range48)).toBe("2027-06-30");
  });
  it("status is active until the expiry day and ended after it", () => {
    const a = { start_date: "2026-08-23", expires_on: "2027-06-24" };
    expect(assignmentStatus(a, "2026-12-28")).toBe("active");
    expect(assignmentStatus(a, "2027-06-24")).toBe("active");
    expect(assignmentStatus(a, "2027-06-25")).toBe("ended");
    expect(assignmentStatus({ start_date: "2027-08-23", expires_on: "2028-06-24" }, "2026-12-28")).toBe("upcoming");
  });
  it("transfer creates new-year decisions with the new dates and leaves the old ones untouched", () => {
    const old = row({ body: text(row()) });
    const snapshot = JSON.stringify(old);
    const [item] = planTransfer([old], 1448, 1449, range49, "2027-06-20", text);
    expect(item?.draft).toMatchObject({ person_name: "سعد", task: "رائد النشاط", academic_year: 1449, start_date: "2027-08-23", end_date: "2028-06-24", expires_on: "2028-06-24", decision_date: "2027-06-20" });
    expect(item?.draft.body).toBe("برائد النشاط من 2027-08-23 حتى 2028-06-24");
    expect(item?.duplicate).toBe(false);
    expect(JSON.stringify(old)).toBe(snapshot);
  });
  it("flags decisions already transferred and keeps a hand-written text as is", () => {
    const items = planTransfer([row({ body: "نص كتبه المدير" }), row({ id: "b", academic_year: 1449 })], 1448, 1449, range49, "2027-06-20", text);
    expect(items).toHaveLength(1);
    expect(items[0]?.duplicate).toBe(true);
    expect(items[0]?.customBody).toBe(true);
    expect(items[0]?.draft.body).toBe("نص كتبه المدير");
  });
  it("a hand-written text gets its old start date replaced by the new year's date", () => {
    const fmt = (d: string) => `[${d}]`;
    const [item] = planTransfer([row({ body: "أولًا: تكليف سعد اعتبارًا من [2026-08-23]." })], 1448, 1449, range49, "2027-06-20", text, fmt);
    expect(item?.draft.body).toBe("أولًا: تكليف سعد اعتبارًا من [2027-08-23].");
    expect(item?.customBody).toBe(false);
  });
  it("a calendar edit moves only its own year's open decisions and never revives ended or other-year ones", () => {
    const rows = [
      { id: "same-year", end_date: null, expires_on: "2027-06-24", academic_year: 1448 },
      { id: "explicit", end_date: "2027-06-30", expires_on: "2027-06-30", academic_year: 1448 },
      { id: "other-year", end_date: null, expires_on: "2028-06-24", academic_year: 1449 },
    ];
    expect(staleExpiryIds(rows, 1448, "2027-06-17", "2026-12-28")).toEqual(["same-year"]);
    expect(staleExpiryIds(rows, 1448, "2028-06-22", "2027-09-01")).toEqual([]);
    expect(staleExpiryIds(rows, 1449, "2028-06-22", "2027-09-01")).toEqual(["other-year"]);
  });
});
