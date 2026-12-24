import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { normalizeWhatsAppPhone } from "./communication";
import { buildStudentLevelPayload, siblingKey, type StudentLevelAnalysis, type StudentLevelContact, type StudentLevelPayload, type StudentLevelPlan } from "./student-level";

export async function loadStudentLevelSource(client: SupabaseClient<Database>, parentPhone?: string): Promise<StudentLevelPayload> {
  const contacts: StudentLevelContact[] = [];
  for (let from = 0; ; from += 500) {
    const result = await client.from("communication_contacts").select("source_key,student_name,grade,phone,result_links").eq("category", "parent").order("student_name").range(from, from + 499);
    if (result.error) throw new Error("تعذر تحميل بيانات الطلاب.");
    contacts.push(...(result.data ?? []).map(c => ({...c, result_links: Array.isArray(c.result_links) ? c.result_links.filter((link): link is { analysis_id: string; name: string; grade: string } => !!link && typeof link === "object" && !Array.isArray(link) && typeof link["analysis_id"] === "string" && typeof link["name"] === "string" && typeof link["grade"] === "string") : []})));
    if ((result.data ?? []).length < 500) break;
  }
  const analyses: StudentLevelAnalysis[] = [];
  for (let from = 0; ; from += 500) {
    const result = await client.from("result_analyses").select("id,title,subject,grade,section,exam_type,exam_date,max_score,created_at,updated_at,students,wizard").order("created_at", { ascending: false }).range(from, from + 499);
    if (result.error) throw new Error("تعذر تحميل تحليل النتائج.");
    analyses.push(...((result.data ?? []) as unknown as StudentLevelAnalysis[]));
    if ((result.data ?? []).length < 500) break;
  }
  const remedial: StudentLevelPlan[] = [];
  for (let from = 0; ; from += 500) {
    const result = await client.from("remedial_plans").select("student_name,subject").order("updated_at", { ascending: false }).range(from, from + 499);
    if (result.error) throw new Error("تعذر تحميل الخطط العلاجية.");
    remedial.push(...(result.data ?? []));
    if ((result.data ?? []).length < 500) break;
  }
  const school = await client.from("school_profile").select("school_name,print_school,print_dept,edu_dept").eq("id", 1).maybeSingle();
  if (school.error) throw new Error("تعذر تحميل بيانات المدرسة.");
  let selected = contacts;
  if (parentPhone !== undefined) {
    const own = contacts.filter(c => normalizeWhatsAppPhone(c.phone ?? "") === parentPhone);
    // الإخوة المسجلون برقم آخر: تطابق تام في اسم الأب والجد والعائلة مع أحد أبناء هذا الرقم.
    const families = new Set(own.flatMap(c => { const key = siblingKey(c.student_name); return key ? [key] : []; }));
    selected = contacts.filter(c => own.includes(c) || families.has(siblingKey(c.student_name) ?? "\u0000"));
  }
  return buildStudentLevelPayload(selected, analyses, remedial, school.data, contacts);
}
