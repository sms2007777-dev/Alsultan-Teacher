import { describe, expect, it } from "vitest";
import { assignPlanItem, executionPatch, planSelectedPerson, usesUploadedEditor } from "./plan-execution";
import { mergePlanRows } from "./school-plan-import";

describe("مسؤوليات الخطط", () => {
  it('يحفظ اختيار مدير بلا حساب كمسؤول دون منحه صلاحيات حساب ويسترجع اختياره', () => {
    const people = [{person_key:'staff:principal',user_id:null,full_name:'عبدالحكيم سعيد الأحمري',job_title:'مدير المدرسة'}];
    const item = assignPlanItem({id:'i',text:'تحسين',status:null},'staff:principal',people);
    expect(item.owner).toBe('عبدالحكيم سعيد الأحمري');
    expect(item.assignee_id).toBe('');
    expect(planSelectedPerson(item,people)).toBe('staff:principal');
  });
  it("لا يربط الاسم الوارد بالملف تلقائيًا بحساب", () => {
    const items = mergePlanRows([], [{ text: "تنفيذ لقاء", owner: "أحمد", target_group: "", due: "", indicator: "", done_on: "", status: null, progress: null, evidence: "", note: "" }], () => "item");
    expect(items[0]?.assignee_id).toBeUndefined();
  });
  it("يربط الحساب فقط عند اختياره يدويًا", () => {
    const item = assignPlanItem({ id: "i", text: "تنفيذ لقاء", status: null }, "account", [{ user_id: "account", full_name: "أحمد", job_title: "معلم" }]);
    expect(item.assignee_id).toBe("account"); expect(item.owner).toBe("أحمد");
  });
  it("تحديث المنفذ لا يغيّر النص أو المسؤول", () => {
    const patch = executionPatch({ id: "i", text: "تنفيذ لقاء", status: "done", assignee_id: "account", progress: 100, attachments: [{ path: "p", name: "شاهد.pdf" }] });
    expect(patch).not.toHaveProperty("assignee_id"); expect(patch).not.toHaveProperty("text"); expect(patch.progress).toBe(100); expect(patch.attachments).toHaveLength(1);
  });
  it("يبقي الخطط الأسبوعية السابقة دون تحويل ويفتح المرفوع الجديد كمستخرج", () => {
    expect(usesUploadedEditor({ category: "academic" }, false)).toBe(false);
    expect(usesUploadedEditor({ category: "academic" }, true)).toBe(true);
    expect(usesUploadedEditor({ category: "students", uploaded_plan: true }, false)).toBe(true);
  });
});