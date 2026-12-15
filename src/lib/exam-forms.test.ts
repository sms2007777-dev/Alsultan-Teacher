import { describe, expect, it } from "vitest";
import { EXAM_FORMS, examFieldText, examFormData, examFormDef, examFormIssue, fillExamText, gridLabel, signerKey } from "./exam-forms";

const fmt = { date: (iso: string) => `H(${iso})`, day: () => "الأحد" };
describe("exam forms", () => {
  it("keeps every referenced field defined and ids unique", () => {
    expect(new Set(EXAM_FORMS.map((f) => f.id)).size).toBe(EXAM_FORMS.length);
    for (const def of EXAM_FORMS) {
      const keys = new Set(def.fields.map((f) => f.key));
      const used = def.blocks.flatMap((b) => b.t === "grid" ? b.keys : b.t === "area" || b.t === "choice" ? [b.key] : b.t === "text" ? b.lines.flatMap((l) => [...l.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!)) : []);
      for (const token of used) { const key = token.split(":")[0]!; if (key !== "sign") expect(keys.has(key), `${def.id}:${key}`).toBe(true); }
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
});
