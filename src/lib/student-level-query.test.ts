import { describe, expect, it } from "vitest";
import { loadStudentLevelSource } from "./student-level-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const children = [
  { source_key: "import-student:1", student_name: "عبدالله بن مصطفى بن عبدالله الهتلان", grade: "خامس ٢", phone: "966506918004", result_links: [] },
  { source_key: "import-student:2", student_name: "ريان مصطفى عبدالله الهتلان", grade: "ثاني ٢", phone: "966559678099", result_links: [] },
  { source_key: "import-student:3", student_name: "سعد مصطفى علي الهتلان", grade: "رابع ١", phone: "966500000000", result_links: [] },
  { source_key: "import-student:4", student_name: "محمد مصطفى الهتلان", grade: "ثالث ١", phone: "966511111111", result_links: [] },
];
function client() {
  return { from: (table: string) => {
    const q = { select: () => q, eq: () => q, order: () => q,
      range: async () => ({ data: table === "communication_contacts" ? children : [], error: null }),
      maybeSingle: async () => ({ data: { school_name: "المدرسة" }, error: null }),
    }; return q;
  } } as unknown as SupabaseClient<Database>;
}
describe("اختيار أبناء رقم ولي الأمر مع الإخوة", () => {
  it.each(["966506918004", "966559678099"])("أي من رقمي الهتلان يعرض عبدالله وريان وحدهما (%s)", async (phone) => {
    const p = await loadStudentLevelSource(client(), phone);
    expect(p.cards.map(c => c.name).sort()).toEqual([children[0]!.student_name, children[1]!.student_name].sort());
  });
  it("رقم غير مسجل لا يعرض أي طالب", async () => {
    expect((await loadStudentLevelSource(client(), "966599999999")).cards).toHaveLength(0);
  });
});
