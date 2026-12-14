import { describe, expect, it } from "vitest";
import { editedMirrorRows, readMirrorEdits } from "./question-mirror";
import { isPrimaryGrade, MIRROR_STATUSES, mirrorRows, mirrorStatus, mirrorTitle, mirrorCellKey } from "./question-mirror";

const rec = (teacher: string, sem: string, yr: string, items: { subject: string; grade: string }[]) => ({ data: { record_type: "question_decision", teacher, sem, yr, items: JSON.stringify(items.map(x => ({ ...x, examTypes: ["نهاية فصل"] }))) } });

describe("question mirror", () => {
  const source = () => mirrorRows([rec("معلم المصدر", "الأول", "١٤٤٨هـ", [{ subject: "رياضيات", grade: "أول" }])], "الأول", "١٤٤٨هـ");
  it("removes a subject only from the mirror without changing source decisions", () => {
    const rows = source();
    expect(editedMirrorRows(rows, { additions: [], excluded: [rows[0]!.key] })).toEqual([]);
    expect(rows[0]?.subject).toBe("رياضيات");
  });
  it("adds a manual subject with its assigned teacher and keeps the source row", () => {
    const edits = readMirrorEdits({ additions: JSON.stringify([{ subject: "علوم", grade: "رابع", teachers: ["معلم العلوم"] }]) });
    const rows = editedMirrorRows(source(), edits);
    expect(rows).toHaveLength(2);
    expect(rows.find(r => r.subject === "علوم")?.teachers).toEqual(["معلم العلوم"]);
  });
  it("retains additions and exclusions after serialization without duplicate subjects", () => {
    const rows = source();
    const edits = readMirrorEdits({ additions: JSON.stringify([{ ...rows[0], teachers: ["معلم إضافي"] }]), excluded: "[]" });
    expect(editedMirrorRows(rows, edits)).toEqual([{ ...rows[0], teachers: ["معلم المصدر", "معلم إضافي"] }]);
    expect(editedMirrorRows(rows, readMirrorEdits({ excluded: JSON.stringify([rows[0]!.key]) }))).toEqual([]);
    expect(editedMirrorRows(rows, readMirrorEdits())).toHaveLength(1);
  });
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
  it("orders source and manual rows from first to sixth for screen and print", () => {
    const grades = ["سادس", "ثاني", "أول", "خامس", "ثالث", "رابع"];
    const rows = mirrorRows([rec("معلم", "الأول", "١٤٤٨هـ", grades.map(grade => ({ subject: "رياضيات", grade })))], "الأول", "١٤٤٨هـ");
    expect(rows.map(row => row.grade)).toEqual(["أول", "ثاني", "ثالث", "رابع", "خامس", "سادس"]);
    const edited = editedMirrorRows(rows, { additions: [{ key: "علوم|ثاني", subject: "علوم", grade: "ثاني", teachers: ["معلم العلوم"] }], excluded: [] });
    expect(edited.map(row => row.grade)).toEqual(["أول", "ثاني", "ثاني", "ثالث", "رابع", "خامس", "سادس"]);
  });
  it("uses the requested print title", () => {
    expect(mirrorTitle("الأول", "١٤٤٨هـ")).toBe("مرآة متابعة تسليم نماذج الأسئلة والإجابة لاختبارات الفصل الدراسي الأول ١٤٤٨هـ");
  });
});
