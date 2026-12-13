import { describe, expect, it } from "vitest";
import { isPrimaryGrade, MIRROR_STATUSES, mirrorRows, mirrorStatus, mirrorTitle, mirrorCellKey } from "./question-mirror";

const rec = (teacher: string, sem: string, yr: string, items: { subject: string; grade: string }[]) => ({ data: { record_type: "question_decision", teacher, sem, yr, items: JSON.stringify(items.map(x => ({ ...x, examTypes: ["نهاية فصل"] }))) } });

describe("question mirror", () => {
  it("lists subjects only from decisions of the chosen term and year, merged per subject and grade", () => {
    const rows = mirrorRows([rec("أ", "الأول", "١٤٤٨هـ", [{ subject: "رياضيات", grade: "أول" }]), rec("ب", "الأول", "١٤٤٨هـ", [{ subject: "رياضيات", grade: "أول" }]), rec("ج", "الثاني", "١٤٤٨هـ", [{ subject: "علوم", grade: "خامس" }])], "الأول", "١٤٤٨هـ");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.teachers).toEqual(["أ", "ب"]);
  });
  it("separates primary grades from upper grades", () => {
    expect(["أول", "الثاني", "ثالث ١", "الصف الثالث"].every(isPrimaryGrade)).toBe(true);
    expect(["رابع", "خامس", "السادس"].some(isPrimaryGrade)).toBe(false);
  });
  it("defaults to not delivered and keeps a saved status", () => {
    expect(mirrorStatus({}, "x", "البديل")).toBe("لم يتم التسليم");
    expect(mirrorStatus({ [mirrorCellKey("x", "البديل")]: "اختبار مركزي" }, "x", "البديل")).toBe("اختبار مركزي");
  });
  it("offers لا يوجد as a saved status meaning no exam for it", () => {
    expect(MIRROR_STATUSES).toContain("لا يوجد");
    expect(mirrorStatus({ [mirrorCellKey("x", "نماذج الإجابة")]: "لا يوجد" }, "x", "نماذج الإجابة")).toBe("لا يوجد");
  });
  it("uses the requested print title", () => {
    expect(mirrorTitle("الأول", "١٤٤٨هـ")).toBe("مرآة متابعة تسليم نماذج الأسئلة والإجابة لاختبارات الفصل الدراسي الأول ١٤٤٨هـ");
  });
});
