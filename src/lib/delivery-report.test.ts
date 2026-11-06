import { describe, expect, it } from "vitest";
import { mergeEntries, teacherDeliveryItems, visibleEntries, type DSt } from "./delivery-report";

type Row = { user_id: string; status: DSt };

describe("teacherDeliveryItems", () => {
  it("counts a teacher's delivered and missing items including extra columns", () => {
    const r = teacherDeliveryItems([
      { title: "الخطة العلاجية", followup_date: "2026-11-01", columns: [{ key: "k", title: "رصد الدرجات" }], entries: [{ user_id: "t1", status: "delivered", cols: { k: "not" } }] },
      { title: "ملف الإنجاز", followup_date: "2026-11-02", entries: [{ user_id: "t2", status: "not" }] },
    ], "t1");
    expect(r.items.length).toBe(2);
    expect(r.done).toBe(1);
    expect(r.remaining).toBe(1);
    expect(r.pct).toBe(50);
  });
  it("counts 'no students' as done in the achievement percentage", () => {
    const r = teacherDeliveryItems([
      { title: "الخطة العلاجية", followup_date: "2026-11-01", entries: [{ user_id: "t1", status: "no_students" }] },
      { title: "ملف الإنجاز", followup_date: "2026-11-02", entries: [{ user_id: "t1", status: "delivered" }] },
    ], "t1");
    expect(r.done).toBe(2);
    expect(r.remaining).toBe(0);
    expect(r.pct).toBe(100);
  });
  it("does not let 'no students' hide an undelivered item", () => {
    const r = teacherDeliveryItems([
      { title: "الخطة العلاجية", followup_date: "2026-11-01", entries: [{ user_id: "t1", status: "no_students" }] },
      { title: "رصد الدرجات", followup_date: "2026-11-02", entries: [{ user_id: "t1", status: "not_delivered" }] },
    ], "t1");
    expect(r.done).toBe(1);
    expect(r.remaining).toBe(1);
    expect(r.pct).toBe(50);
  });
});

describe("visibleEntries", () => {
  const rec = {
    excluded: ["a2"],
    entries: [
      { user_id: "a1", status: "delivered" as const },
      { user_id: "a2", status: "not" as const },
      { user_id: "a3", status: "not" as const },
    ],
  };
  it("hides names excluded from this item only", () => {
    expect(visibleEntries(rec, []).map((e) => e.user_id)).toEqual(["a1", "a3"]);
  });
  it("also hides permanently excluded names", () => {
    expect(visibleEntries(rec, ["a3"]).map((e) => e.user_id)).toEqual(["a1"]);
  });
  it("keeps everyone when nothing is excluded", () => {
    expect(visibleEntries({ entries: rec.entries }, []).length).toBe(3);
  });
});

describe("mergeEntries", () => {
  const orig: Row[] = [
    { user_id: "a1", status: "delivered" },
    { user_id: "a2", status: "not" },
    { user_id: "a3", status: "not" },
  ];
  it("restores permanently excluded rows on save without duplicating them", () => {
    const cur: Row[] = [{ user_id: "a1", status: "finished" }];
    expect(mergeEntries(cur, orig, ["a2"])).toEqual([
      { user_id: "a1", status: "finished" },
      { user_id: "a2", status: "not" },
    ]);
  });
  it("does not bring back a name removed from this item only", () => {
    const cur: Row[] = [{ user_id: "a1", status: "finished" }];
    expect(mergeEntries(cur, orig, []).map((e) => e.user_id)).toEqual(["a1"]);
  });
});

describe("teacherDeliveryItems exclusions", () => {
  it("skips items where the teacher is excluded", () => {
    const r = teacherDeliveryItems([
      { title: "أ", followup_date: "2026-11-01", entries: [{ user_id: "u1", status: "not" }], excluded: ["u1"] } as never,
      { title: "ب", followup_date: "2026-11-01", entries: [{ user_id: "u1", status: "delivered" }] } as never,
    ], "u1");
    expect(r.items.map((i) => i.title)).toEqual(["ب"]);
    expect(r.pct).toBe(100);
  });
});
