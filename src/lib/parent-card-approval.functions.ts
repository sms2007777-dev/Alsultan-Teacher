import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { WState } from "@/components/results-wizard";
import { cardSnapshot, studentMeasurement, automaticCardMeasurement } from "@/lib/parent-cards";
import type { SuccessAnalysis } from "@/lib/student-success";
import { gradeDisplay } from "@/lib/grade-order";

const identity = z.object({ analysisId: z.string().uuid(), planId: z.string().min(1).max(100), student: z.string().min(1).max(200) });
export const getCardApproval = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(identity).handler(async ({ data, context }) => {
  const { data: rows, error } = await context.supabase.from("parent_card_approvals").select("teacher_name, signature, approved_at, snapshot_key").eq("analysis_id", data.analysisId).eq("plan_id", data.planId).eq("student_name", data.student).maybeSingle();
  if (error) throw error;
  return rows;
});
export const approveParentCard = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(identity.extend({ signature: z.string().min(100).max(500000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/), snapshot: z.string().max(20000) })).handler(async ({ data, context }) => {
  const { data: teacher, error: te } = await context.supabase.from("teachers").select("id,full_name").eq("user_id", context.userId).maybeSingle();
  if (te || !teacher) throw new Error("يجب أن يعتمد البطاقة معلم مرتبط بحسابه في المنصة.");
  const { data: role } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "teacher" });
  if (!role) throw new Error("الاعتماد متاح لحساب المعلم فقط.");
  const { data: analysis, error } = await context.supabase.from("result_analyses").select("wizard,subject,grade,max_score,teacher_ids,created_by").eq("id", data.analysisId).single();
  if (error || !analysis) throw new Error("الخطة غير متاحة.");
  const wizard = analysis.wizard as unknown as WState;
  if (!analysis.teacher_ids.includes(teacher.id) && !(wizard.info?.teacher ?? "").split("،").map((v) => v.trim()).includes(teacher.full_name)) throw new Error("لا يمكنك اعتماد بطاقة خطة غير مسندة لك.");
  const plan = wizard.plans?.find((p) => p.id === data.planId);
  const draft = plan?.parentCards?.[data.student];
  if (!plan || !draft || !plan.students.includes(data.student)) throw new Error("احفظ بطاقة الطالب قبل اعتمادها.");
  const students = wizard.classes.slice(0, wizard.set.count).flatMap((c) => c.st.map((s) => ({ n: s.n, c: c.name, score: wizard.set.mode === "compare" ? s.b : s.a })));
  const max = Number(wizard.set.max) || analysis.max_score;
  const { data: tests, error: testsError } = await context.supabase.from("result_analyses").select("id,title,subject,grade,section,max_score,exam_type,exam_date,created_at,students,wizard").eq("subject", analysis.subject);
  if (testsError) throw new Error("تعذّر التحقق من درجات الاختبارات؛ حاول مجددًا.");
  const measurement = automaticCardMeasurement((tests ?? []) as unknown as SuccessAnalysis[], data.analysisId, data.student, undefined, draft.kind === "excellence");
  const snapshot = JSON.stringify({ card: cardSnapshot(plan, data.student, draft, studentMeasurement(students, data.student, plan.post, max), max, { subject: analysis.subject, grade: gradeDisplay(analysis.grade), school: wizard.info.school, teacher: wizard.info.teacher }), tests: measurement });
  if (snapshot !== data.snapshot) throw new Error("تغيرت البطاقة؛ احفظها وأعد مراجعتها قبل التوقيع.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: approval, error: write } = await supabaseAdmin.from("parent_card_approvals").upsert({ analysis_id: data.analysisId, plan_id: data.planId, student_name: data.student, teacher_user_id: context.userId, teacher_name: teacher.full_name, signature: data.signature, snapshot_key: snapshot, approved_at: new Date().toISOString() }, { onConflict: "analysis_id,plan_id,student_name" }).select("teacher_name,signature,approved_at,snapshot_key").single();
  if (write) throw write;
  return approval;
});