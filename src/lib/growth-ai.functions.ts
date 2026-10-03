import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AUD, AUD_ROLE } from "./survey-audiences";
import { assertAdmin, callModel, extractJson } from "./madrasati-ai.functions";

export type Question = { id: string; text: string; type: "scale" | "choice" | "multi" | "text"; options?: string[] };
export type PersonAnalysis = { summary: string; needs: { title: string; priority: "عالية" | "متوسطة" | "منخفضة"; reason: string }[]; recommendations: string[] };
export type OverallAnalysis = { summary: string; top_needs: { title: string; count: number; priority: string }[]; groups: { title: string; members: string[] }[]; school_goals: string[]; recommendations: string[] };
export type PlanItem = { task: string; activity_type: string; exec_date: string; method: string; targets: string; owner: string; indicator: string };

function render(questions: Question[], answers: Record<string, unknown>) {
  return questions.map((q, i) => `${i + 1}. ${q.text}\nالإجابة: ${Array.isArray(answers[q.id]) ? (answers[q.id] as string[]).join("، ") : String(answers[q.id] ?? "—")}`).join("\n");
}

const SYS = "أنت خبير في التطوير المهني التعليمي في المدارس السعودية (وزارة التعليم). أجب بالعربية الفصحى وبصيغة JSON فقط دون أي نص آخر.";

export const analyzeGrowthResponse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ responseId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: r } = await context.supabase.from("pd_responses").select("id, answers, respondent_role, survey_id").eq("id", data.responseId).single();
    if (!r) throw new Error("الاستجابة غير موجودة");
    const { data: s } = await context.supabase.from("pd_surveys").select("audience, questions").eq("id", r.survey_id).single();
    const role = AUD_ROLE[s?.audience ?? ""] ?? "معلم";
    const prompt = `حلل إجابات ${role} (${r.respondent_role || role}) على استبيان الاحتياجات التدريبية وحدد احتياجاته للنمو المهني.\n\n${render((s?.questions as Question[]) ?? [], (r.answers as Record<string, unknown>) ?? {})}\n\nأعد JSON بالشكل: {"summary": "ملخص من سطرين", "needs": [{"title": "اسم الاحتياج التدريبي", "priority": "عالية|متوسطة|منخفضة", "reason": "سبب مختصر"}], "recommendations": ["برنامج أو نشاط مقترح"]} بحد أقصى ٦ احتياجات و٥ توصيات.`;
    const out = extractJson(await callModel(SYS, [{ type: "text", text: prompt }])) as PersonAnalysis;
    await context.supabase.from("pd_responses").update({ analysis: out as never }).eq("id", r.id);
    return out;
  });

export const analyzeGrowthSurvey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ surveyId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: s } = await context.supabase.from("pd_surveys").select("id, audience, questions").eq("id", data.surveyId).single();
    const { data: rs } = await context.supabase.from("pd_responses").select("respondent_name, answers").eq("survey_id", data.surveyId).limit(200);
    if (!s || !rs?.length) throw new Error("لا توجد استجابات لتحليلها");
    const qs = (s.questions as Question[]) ?? [];
    const body = rs.map((r) => `### ${r.respondent_name}\n${render(qs, (r.answers as Record<string, unknown>) ?? {})}`).join("\n\n");
    const role = AUD[s.audience] ?? "المعلمين";
    const prompt = `هذه استجابات ${role} على استبيان الاحتياجات التدريبية في مدرسة ابتدائية. حللها تحليلًا شاملًا يخدم المدرسة وأهدافها.\n\n${body}\n\nأعد JSON: {"summary": "ملخص تنفيذي", "top_needs": [{"title": "الاحتياج", "count": عدد من يحتاجه, "priority": "عالية|متوسطة|منخفضة"}], "groups": [{"title": "مجموعة تدريبية", "members": ["أسماء"]}], "school_goals": ["هدف مدرسي يخدمه التطوير"], "recommendations": ["توصية"]} مرتبة حسب الأولوية بحد أقصى ٨ احتياجات.`;
    const out = extractJson(await callModel(SYS, [{ type: "text", text: prompt }])) as OverallAnalysis;
    await context.supabase.from("pd_surveys").update({ overall_analysis: out as never }).eq("id", s.id);
    return out;
  });

export const generateGrowthPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ year: z.string().max(40) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: ss } = await context.supabase.from("pd_surveys").select("audience, overall_analysis").not("overall_analysis", "is", null);
    if (!ss?.length) throw new Error("حلّل استبيانًا واحدًا على الأقل أولًا من تبويب الاستجابات");
    const ctx = ss.map((s) => `تحليل ${AUD[s.audience] ?? "المعلمين"}:\n${JSON.stringify(s.overall_analysis)}`).join("\n\n");
    const prompt = `بناءً على تحليل الاحتياجات التدريبية التالي، ضع خطة نمو مهني احترافية ومتميزة للمدرسة للعام الدراسي ${data.year}.\n\n${ctx}\n\nأعد JSON: {"items": [{"task": "المهمة / النشاط", "activity_type": "ورشة عمل|دورة تدريبية|مجتمع تعلم مهني|درس تطبيقي|زيارة تبادلية|قراءة موجهة|تدريب ذاتي|لقاء تربوي", "exec_date": "الأسبوع أو الشهر بالهجري", "method": "أسلوب التنفيذ (حضوري/عن بعد/...)", "targets": "المستهدفون", "owner": "مسؤول التنفيذ (وظيفة)", "indicator": "مؤشر تحقق الهدف قابل للقياس"}]} من ١٠ إلى ١٤ بندًا موزعة على العام.`;
    const out = extractJson(await callModel(SYS, [{ type: "text", text: prompt }])) as { items: PlanItem[] };
    return (out.items ?? []).map((i) => ({ task: String(i.task ?? ""), activity_type: String(i.activity_type ?? ""), exec_date: String(i.exec_date ?? ""), method: String(i.method ?? ""), targets: String(i.targets ?? ""), owner: String(i.owner ?? ""), indicator: String(i.indicator ?? "") }));
  });

export type PdAnalysis = { summary: string; strengths: string[]; needs: { title: string; reason: string }[]; recommendations: string[]; generated_at?: string };

export const analyzePdPrograms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ teacherId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: t } = await context.supabase.from("teachers").select("full_name, specialization").eq("id", data.teacherId).single();
    const { data: ps } = await context.supabase.from("pd_programs").select("name, provider, program_type, mode, duration, duration_unit, year, date_from").eq("teacher_id", data.teacherId).limit(300);
    if (!ps?.length) throw new Error("لا توجد برامج مسجلة لهذا المعلم");
    const list = ps.map((p, i) => `${i + 1}. ${p.name} — ${p.program_type}، ${p.mode}، ${p.provider}، ${p.duration} ${p.duration_unit === "days" ? "يوم" : "ساعة"}، سنة ${p.year}`).join("\n");
    const prompt = `حلّل سجل التطوير المهني المستمر للمعلم (التخصص: ${t?.specialization || "غير محدد"}). المطلوب سنويًا ٢٥ ساعة (اليوم = ٥ ساعات).\n\n${list}\n\nحدد نقاط القوة (المجالات التي تغطيها البرامج جيدًا وتنوعها والتزامه بالساعات) ونقاط الاحتياج (مجالات تعليمية مهمة غير مغطاة أو ضعيفة كالتقويم، التعلم النشط، التقنية، إدارة الصف، الفروق الفردية، تخصصه). أعد JSON: {"summary": "ملخص من سطرين", "strengths": ["نقطة قوة"], "needs": [{"title": "نقطة احتياج", "reason": "سبب مختصر"}], "recommendations": ["برنامج مقترح محدد"]} بحد أقصى ٥ لكل قائمة.`;
    const out = extractJson(await callModel(SYS, [{ type: "text", text: prompt }])) as PdAnalysis;
    const clean: PdAnalysis = { summary: String(out.summary ?? ""), strengths: (out.strengths ?? []).map(String), needs: (out.needs ?? []).map((n) => ({ title: String(n.title ?? ""), reason: String(n.reason ?? "") })), recommendations: (out.recommendations ?? []).map(String), generated_at: new Date().toISOString() };
    await context.supabase.from("pd_program_analyses").upsert({ teacher_id: data.teacherId, analysis: clean as never });
    return clean;
  });
