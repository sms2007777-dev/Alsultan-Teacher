import { describe, expect, it } from "vitest";
import { mergePlanRows, type ImportedPlan } from "./school-plan-import";
const row = (text: string): ImportedPlan["rows"][number] => ({ text, owner: "الموجه الطلابي", target_group: "", due: "", indicator: "", done_on: "", status: null, progress: null, evidence: "", note: "" });
describe("استيراد الخطة دون فقد البيانات", () => {
  it("يبقي معرف البند وحالته وملاحظاته ويملأ المعلومات الفارغة فقط", () => {
    const result = mergePlanRows([{ id: "old", text: "متابعة الطلاب", status: "done", note: "متابعة محفوظة", owner: "اختيار يدوي", progress: 100 }], [{ ...row("متابعة الطلاب"), status: "not", progress: 0, note: "ملاحظة ملف" }]);
    expect(result).toEqual([{ id: "old", text: "متابعة الطلاب", status: "done", note: "متابعة محفوظة", owner: "اختيار يدوي", progress: 100 }]);
  });
  it("يمنع تكرار بند الخطة واستمارتها ويترك التنفيذ فارغًا عندما لا يظهر", () => {
    const result = mergePlanRows([], [row("إعداد الخطة"), row("اعداد   الخطة")], () => "new");
    expect(result).toHaveLength(1); expect(result[0]?.status).toBeNull(); expect(result[0]?.progress).toBeUndefined();
  });
  it("لا يدمج بنودًا مختلفة لمجرد احتواء أحدها على الآخر", () => {
    expect(mergePlanRows([{ id: "old", text: "متابعة الطلاب", status: null }], [row("متابعة الطلاب المتعثرين")], () => "new")).toHaveLength(2);
  });
});