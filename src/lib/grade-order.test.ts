import { describe, expect, it } from "vitest";
import { cleanSections, gradeDisplay, gradeSectionLabel } from "./grade-order";

describe("عرض الصف والفصل دون تكرار «الكل»", () => {
  it("يحذف بند «الكل» المكرر مع صف «… الكل»", () => {
    expect(gradeSectionLabel("الرابع ابتدائي الكل", "الكل، الرابع ابتدائي / 2، الرابع ابتدائي / 3"))
      .toBe("الرابع ابتدائي / 2، 3");
    expect(gradeSectionLabel("الرابع ابتدائي الكل", "الكل، الفصل 2، الفصل 3"))
      .toBe("الرابع ابتدائي / الفصل 2، الفصل 3");
  });

  it("يعرض «الصف / الكل» عندما يكون الفصل الكل فقط", () => {
    expect(gradeSectionLabel("الرابع ابتدائي الكل", "")).toBe("الرابع ابتدائي / الكل");
    expect(gradeSectionLabel("الأول الابتدائي أ", "الكل")).toBe("الأول الابتدائي أ / الكل");
    expect(gradeDisplay("الرابع ابتدائي الكل")).toBe("الرابع ابتدائي / الكل");
  });

  it("لا يغيّر الصف العادي ويعرض فصله بعد الشرطة", () => {
    expect(gradeSectionLabel("الثالث ابتدائي", "الفصل 1")).toBe("الثالث ابتدائي / الفصل 1");
    expect(gradeDisplay("الثالث ابتدائي")).toBe("الثالث ابتدائي");
  });

  it("لا يرجع أي عرض يحتوي تكرار «الكل الكل»", () => {
    for (const [g, s] of [
      ["الرابع ابتدائي الكل", "الكل، الرابع ابتدائي / 2"],
      ["الخامس ابتدائي الكل", "الكل، الخامس ابتدائي / 2، الخامس ابتدائي / 3، الخامس ابتدائي / 4"],
      ["الأول الابتدائي أ", "الكل"],
    ] as [string, string][]) {
      expect(gradeSectionLabel(g, s)).not.toContain("الكل الكل");
      expect(cleanSections(g, s).join("،")).not.toContain("الكل،الكل");
    }
  });
});
