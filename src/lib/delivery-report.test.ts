import { describe, expect, it } from "vitest";
import { teacherDeliveryItems } from "./delivery-report";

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
});
