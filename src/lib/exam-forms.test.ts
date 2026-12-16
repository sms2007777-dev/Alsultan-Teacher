import { COMMITTEES, committeeFileText } from "./exam-committees";
import { QUESTION_FILE_CRITERIA } from "./exam-file-texts";
import { describe, expect, it } from "vitest";
import { EXAM_FORMS, orderedExamRows, addDays, examRowsTally, examRowsTotal, readExamRows, examFieldText, examFormData, examFormDef, examFormIssue, fillExamText, gridLabel, matrixKey, signerKey } from "./exam-forms";

const fmt = { date: (iso: string) => `H(${iso})`, day: () => "الأحد" };
describe("exam forms", () => {
  it("keeps every referenced field defined and ids unique", () => {
    expect(new Set(EXAM_FORMS.map((f) => f.id)).size).toBe(EXAM_FORMS.length);
    for (const def of EXAM_FORMS) {
      const keys = new Set(def.fields.map((f) => f.key));
      const used = def.blocks.flatMap((b) => b.t === "grid" ? b.keys : b.t === "area" || b.t === "choice" ? [b.key] : b.t === "text" ? b.lines.flatMap((l) => [...l.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!)) : []);
      for (const token of used) { const key = token.split(":")[0]!.split("+")[0]!; if (key !== "sign") expect(keys.has(key), `${def.id}:${key}`).toBe(true); }
    }
  });
  it("requires the mandatory fields before saving", () => {
    const def = examFormDef("absence")!;
    expect(examFormIssue(def, { date: "2026-12-15" })).toBe("أدخل اسم الطالب");
    expect(examFormIssue(def, { date: "2026-12-15", student: "طالب" })).toBeNull();
  });
  it("prints the day and Hijri date from the chosen date and blanks for empty values", () => {
    const def = examFormDef("sub_proctor")!;
    expect(fillExamText(def, { date: "2026-12-15", period: "الأولى" }, "يوم: {date:day} وتاريخ: {date} / {reserve}", fmt)).toBe("يوم: الأحد وتاريخ: H(2026-12-15) / ....................");
    expect(examFieldText(def, { period: "الثانية" }, "period", fmt)).toBe("☐ الأولى    ☑ الثانية");
    expect(gridLabel(def, "date:day")).toBe("اليوم");
  });
  it("saves only the form's own values with default signer roles", () => {
    const def = examFormDef("absence")!;
    const data = examFormData(def, { student: " طالب ", stray: "x", [signerKey("auth", 0, "name")]: "سلطان" }, "عبدالحكيم الأحمري");
    expect(data).toMatchObject({ form: "absence", student: "طالب", principal: "عبدالحكيم الأحمري", auth_0_name: "سلطان", auth_0_role: "رئيس لجنة الإشراف والملاحظة" });
    expect(data["stray"]).toBeUndefined();
  });
  it("saves list rows without empty lines or signature cells and totals numeric columns", () => {
    const def = examFormDef("papers_receipt")!;
    const data = examFormData(def, { date: "2026-12-15", rows: JSON.stringify([{ committee_no: "1", applicants: "20", absent: "2" }, { committee_no: " " }, { committee_no: "2", applicants: "18", absent: "x" }]) }, "");
    const rows = readExamRows(data, "rows");
    expect(rows).toHaveLength(2);
    expect(examRowsTotal(rows, "applicants")).toBe(38);
    expect(examRowsTotal(rows, "absent")).toBe(2);
    expect(readExamRows({ rows: "{bad" }, "rows")).toEqual([]);
  });
  it("keeps receiver names and orders printed grades without changing source rows", () => {
    const def = examFormDef("papers_flow")!;
    const values = examFormData(def, { rows: JSON.stringify([{ subject: "العلوم", r1: "مستلم تجريبي" }]) }, "");
    expect(readExamRows(values, "rows")[0]?.["r1"]).toBe("مستلم تجريبي");
    const source = [{ grade: "السادس" }, { grade: "الأول" }, { grade: "الثالث" }];
    expect(orderedExamRows(source).map((r) => r["grade"])).toEqual(["الأول", "الثالث", "السادس"]);
    expect(source[0]?.grade).toBe("السادس");
  });
  it("counts absent students per subject and shifts week dates", () => {
    expect(examRowsTally([{ subject: "العلوم" }, { subject: "الرياضيات" }, { subject: " العلوم " }, { subject: "" }], "subject")).toEqual([{ label: "العلوم", count: 2 }, { label: "الرياضيات", count: 1 }]);
    expect(addDays("2026-12-13", 4)).toBe("2026-12-17");
    expect(examFieldText(examFormDef("proctor_plan")!, { week: "2026-12-13" }, "week+2", fmt)).toBe("H(2026-12-15)");
  });
  it("keeps every file form reachable with the approved year and without the file author's name", () => {
    expect(EXAM_FORMS).toHaveLength(46);
    expect(new Set(EXAM_FORMS.map((f) => f.id)).size).toBe(46);
    const text = JSON.stringify(EXAM_FORMS);
    expect(text).not.toContain("1447");
    expect(text).not.toContain("المطيري");
  });
  it("saves only the marks and notes of a follow-up card", () => {
    const def = examFormDef("card_needs")!;
    const data = examFormData(def, { [matrixKey("m", 0, "st")]: "تم", [matrixKey("m", 1, "note")]: " جاهز ", stray: "x" }, "المدير");
    expect(data[matrixKey("m", 0, "st")]).toBe("تم");
    expect(data[matrixKey("m", 1, "note")]).toBe("جاهز");
    expect(data[matrixKey("m", 18, "st")]).toBe("");
    expect(data["stray"]).toBeUndefined();
  });
  it("requires the meeting date and fills the curriculum deadline in the first meeting minutes", () => {
    const def = examFormDef("meeting_first")!;
    expect(examFormIssue(def, {})).toBe("أدخل تاريخ الاجتماع");
    const line = def.blocks.flatMap((b) => b.t === "text" ? b.lines : []).find((l) => l.includes("{finish}"))!;
    expect(fillExamText(def, { finish: "2026-12-10" }, line, { date: (iso) => `H(${iso})`, day: (iso) => `D(${iso})` })).toContain("يوم ( D(2026-12-10) ) الموافق H(2026-12-10)");
  });
  it("offers the file's phrase and tasks for its committees only", () => {
    expect(committeeFileText("لجنة التحكم والضبط")?.tasks).toContain("1. تحديد عدد الطلبة في كل لجنة");
    expect(committeeFileText("لجنة التحصيل الدراسي")?.phrase).toContain("يقرر تشكيل لجنة التحصيل الدراسي");
    expect(COMMITTEES.every((c) => committeeFileText(c))).toBe(true);
    expect(committeeFileText("لجنة يدوية")).toBeNull();
    expect(QUESTION_FILE_CRITERIA).toContain("تطبيق جدول مواصفات كل مادة دراسية.");
  });
});
