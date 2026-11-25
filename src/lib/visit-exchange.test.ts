import { describe, expect, it } from "vitest";
import { SEMESTER2_START, VISIT_TARGET_PER_SEMESTER, emptyVisitItems, semesterFromDate, visitFollowup } from "@/lib/visit-exchange";

describe("semesterFromDate", () => {
  it("يعيد الفصل الأول قبل بداية الفصل الثاني", () => {
    expect(semesterFromDate("2026-11-25")).toBe(1);
    expect(semesterFromDate("2027-01-16")).toBe(1);
  });
  it("يعيد الفصل الثاني من يوم بدايته", () => {
    expect(semesterFromDate(SEMESTER2_START)).toBe(2);
    expect(semesterFromDate("2027-03-01")).toBe(2);
  });
});

describe("visitFollowup", () => {
  const teachers = [
    { id: "t1", full_name: "خالد" },
    { id: "t2", full_name: "أحمد" },
    { id: "t3", full_name: "بدر" },
  ];
  const visits = [
    { visitor_teacher_id: "t1", semester: 1, academic_year: "1448هـ" },
    { visitor_teacher_id: "t1", semester: 1, academic_year: "1448هـ" },
    { visitor_teacher_id: "t2", semester: 1, academic_year: "1448هـ" },
    { visitor_teacher_id: "t2", semester: 2, academic_year: "1448هـ" },
    { visitor_teacher_id: "t3", semester: 1, academic_year: "1447هـ" },
  ];

  it("يحسب زيارات الفصل والعام المحددين فقط", () => {
    const rows = visitFollowup(teachers, visits, 1, "1448هـ");
    expect(rows.find((r) => r.teacher_id === "t1")?.count).toBe(2);
    expect(rows.find((r) => r.teacher_id === "t2")?.count).toBe(1);
    expect(rows.find((r) => r.teacher_id === "t3")?.count).toBe(0);
  });

  it("يتحقق الحد الأدنى بزيارتين في الفصل", () => {
    const rows = visitFollowup(teachers, visits, 1, "1448هـ");
    expect(VISIT_TARGET_PER_SEMESTER).toBe(2);
    expect(rows.find((r) => r.teacher_id === "t1")?.done).toBe(true);
    expect(rows.find((r) => r.teacher_id === "t2")?.done).toBe(false);
    expect(rows.find((r) => r.teacher_id === "t3")?.done).toBe(false);
  });

  it("يرتب الأسماء أبجديًا ويضم كل المعلمين", () => {
    const rows = visitFollowup(teachers, visits, 2, "1448هـ");
    expect(rows.map((r) => r.full_name)).toEqual(["أحمد", "بدر", "خالد"]);
    expect(rows.find((r) => r.teacher_id === "t2")?.count).toBe(1);
  });
});

describe("emptyVisitItems", () => {
  it("ينشئ تسعة بنود فارغة مطابقة للنموذج", () => {
    const items = emptyVisitItems();
    expect(items).toHaveLength(9);
    expect(items.every((i) => i.rating === null && i.note === "")).toBe(true);
  });
});
