import { describe, expect, it } from "vitest";
import { evalModelUpdate, readEvalModel } from "./eval-model";
import { currentEvidenceCount, evalDisplayState, evalItemProgress } from "./eval-presentation";
describe("نماذج المتطلب مستقلة عن الشواهد", () => {
  it("يكتب النموذج فقط ويبقي الاعتماد والحالة والعدادات", () => {
    const model = { path: "r/example.docx", name: "مثال.docx", kind: "example" as const };
    const requirement = { status: "completed", due_date: null, model_file: null };
    const next = { ...requirement, ...evalModelUpdate(model) };
    expect(Object.keys(evalModelUpdate(model))).toEqual(["model_file"]);
    expect(evalDisplayState(next, 0)).toBe("completed");
    expect(currentEvidenceCount([], "r")).toBe(0);
    expect(evalItemProgress([{ id: "i", title: "شاهد" }], [], "r").done).toBe(0);
    expect({ ...next, ...evalModelUpdate(null) }.status).toBe("completed");
  });
  it("يقرأ النموذج ومثال الشاهد ويرفض البيانات غير الصالحة", () => {
    for (const kind of ["model", "example"]) expect(readEvalModel({ path: "r/f", name: "f", kind })?.kind).toBe(kind);
    for (const value of [null, {}, { path: "r", name: "f", kind: "evidence" }]) expect(readEvalModel(value)).toBeNull();
  });
});
