import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AUD, AUD_ROLE } from "./survey-audiences";
import { assertAdmin, callModel, extractJson } from "./madrasati-ai.functions";
import { growthRoleContext } from "./growth-role-context.server";
import { QUESTIONS_BY_AUDIENCE } from "./growth-questions";

export type Question = { id: string; text: string; type: "scale" | "choice" | "multi" | "text"; options?: string[]; sourceTasks?: string[] };
export type PersonAnalysis = { summary: string; needs: { title: string; priority: "عالية" | "متوسطة" | "منخفضة"; reason: string }[]; recommendations: string[] };
export type OverallAnalysis = { summary: string; top_needs: { title: string; count: number; priority: string }[]; groups: { title: string; members: string[] }[]; school_goals: string[]; recommendations: string[] };
export type PlanItem = { task: string; activity_type: string; exec_date: string; method: string; targets: string; owner: string; indicator: string };

function render(questions: Question[], answers: Record<string, unknown>) {
  return questions.map((q, i) => `${i + 1}. ${q.text}${q.sourceTasks?.length ? `\nالمهام المرتبطة: ${q.sourceTasks.join("؛ ")}` : ""}\nالإجابة: ${Array.isArray(answers[q.id]) ? (answers[q.id] as string[]).join("، ") : String(answers[q.id] ?? "—")}`).join("\n");
}

const SYS = "أنت خبير في التطوير المهني التعليمي في المدارس السعودية (وزارة التعليم). أجب بالعربية الفصحى وبصيغة JSON فقط دون أي نص آخر.";

export const generateRoleGrowthSurvey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ audience: z.enum(["counselor", "activity"]) }).parse(d))
  .handler(async ({ data, context }): Promise<{ questions: Question[]; intro: string }> => {
    await assertAdmin(context.supabase, context.userId);
    const role = await growthRoleContext(context.supabase, data.audience);
    if (!role) throw new Error("لم تُحدد الوظيفة");
    const schema = z.object({ questions: z.array(z.object({ text: z.string().trim().min(10).max(600), sourceTaskIds: z.array(z.string()).min(1) })).min(10).max(18) });
    const prompt = `${role.prompt}\nأنشئ استبياناً لتشخيص الاحتياجات التدريبية والنمو المهني الخاص بهذه الوظيفة، وليس قائمة رصد تنفيذ المهام. اجمع المهام المتشابهة في ١٠ إلى ١٨ كفاية تدريبية تغطي المجالات الأساسية. كل سؤال يبدأ بـ «ما مدى حاجتك للتدريب على» ويحدد مهارة عملية تساعد على أداء مهام محددة. يشمل التخطيط والتنفيذ والتعامل مع الطلاب والشراكة والتوثيق وتقويم أثر البرامج بحسب المهام المتاحة فقط. لكل سؤال أعد معرفات المهام المرتبطة من القائمة دون اختراع معرفات. لا تسأل عن تخصص التدريس أو مواد المعلم. أعد JSON: {"questions":[{"text":"ما مدى حاجتك للتدريب على ...؟","sourceTaskIds":["task-1"]}]}.`;
    const out = schema.parse(extractJson(await callModel(SYS, [{ type: "text", text: prompt }])));
    const byId = new Map(role.sources.map((t) => [t.id, t.text]));
    if (out.questions.some((q) => q.sourceTaskIds.some((id) => !byId.has(id)))) throw new Error("تعذّر مطابقة الأسئلة بمهام الوظيفة، أعد التوليد");
    const questions: Question[] = out.questions.map((q) => ({ id: `role-${crypto.randomUUID()}`, text: q.text, type: "scale", options: ["لا أحتاج", "احتياج منخفض", "احتياج متوسط", "احتياج عالٍ"], sourceTasks: [...new Set(q.sourceTaskIds)].flatMap((id) => { const text = byId.get(id); return text ? [text] : []; }) }));
    const common = (QUESTIONS_BY_AUDIENCE[data.audience] ?? []).filter((q) => q.type !== "scale");
    return { questions: [common[0], ...questions, ...common.slice(1)].filter((q): q is Question => Boolean(q)), intro: `حدد مدى احتياجك للتدريب على الكفايات المرتبطة بمهام ${role.role}؛ لتحديد أولويات نموك المهني وبناء برامج تطوير تلبي احتياجاتك. اختر «لا أحتاج» للمجال الذي تتقنه، وأضف أي احتياجات أخرى في نهاية الاستبيان.` };
  });

export const analyzeGrowthResponse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ responseId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: r } = await context.supabase.from("pd_responses").select("id, answers, respondent_role, survey_id").eq("id", data.responseId).single();
    if (!r) throw new Error("الاستجابة غير موجودة");
    const { data: s } = await context.supabase.from("pd_surveys").select("audience, questions").eq("id", r.survey_id).single();
    const role = AUD_ROLE[s?.audience ?? ""] ?? "معلم";
    const roleContext = await growthRoleContext(context.supabase, s?.audience ?? "");
    const prompt = `حلل إجابات ${role} (${r.respondent_role || role}) على استبيان الاحتياجات التدريبية وحدد احتياجاته للنمو المهني.\n${roleContext?.prompt ?? ""}\n\n${render((s?.questions as Question[]) ?? [], (r.answers as Record<string, unknown>) ?? {})}\n\nأعد JSON بالشكل: {"summary": "ملخص من سطرين", "needs": [{"title": "اسم الاحتياج التدريبي", "priority": "عالية|متوسطة|منخفضة", "reason": "سبب مختصر يربط الإجابة بالمهمة الوظيفية"}], "recommendations": ["برنامج أو نشاط مهني مخصص للوظيفة والاحتياج"]} بحد أقصى ٦ احتياجات و٥ توصيات.`;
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
    const roleContext = await growthRoleContext(context.supabase, s.audience);
    const prompt = `هذه استجابات ${role} على استبيان الاحتياجات التدريبية في مدرسة ابتدائية. حللها تحليلًا شاملًا يخدم المدرسة وأهدافها.\n${roleContext?.prompt ?? ""}\n\n${body}\n\nأعد JSON: {"summary": "ملخص تنفيذي", "top_needs": [{"title": "الاحتياج", "count": عدد من يحتاجه من الإجابات الفعلية فقط, "priority": "عالية|متوسطة|منخفضة"}], "groups": [{"title": "مجموعة تدريبية مخصصة للوظيفة", "members": ["أسماء"]}], "school_goals": ["هدف مدرسي يخدمه التطوير المرتبط بالمهام"], "recommendations": ["برنامج مهني مرتبط بالمهمة والاحتياج"]} مرتبة حسب الأولوية بحد أقصى ٨ احتياجات.`;
    const out = extractJson(await callModel(SYS, [{ type: "text", text: prompt }])) as OverallAnalysis;
    await context.supabase.from("pd_surveys").update({ overall_analysis: out as never }).eq("id", s.id);
    return out;
  });

export const generateGrowthPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ year: z.string().max(40) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: ss } = await context.supabase.from("pd_surveys").select("id, audience, overall_analysis");
    const { data: rs } = await context.supabase.from("pd_responses").select("survey_id, respondent_name, analysis").not("analysis", "is", null).limit(500);
    if (!ss?.length) throw new Error("لا يوجد استبيان");
    const audById = new Map(ss.map((s) => [s.id, s.audience] as const));
    const groups = new Map<string, string[]>();
    for (const s of ss) if (s.overall_analysis) {
      const roleContext = await growthRoleContext(context.supabase, s.audience);
      const g = groups.get(s.audience) ?? [];
      g.push(`التحليل الشامل:\n${roleContext?.prompt ?? ""}\n${JSON.stringify(s.overall_analysis)}`);
      groups.set(s.audience, g);
    }
    for (const r of rs ?? []) {
      const aud = audById.get(r.survey_id);
      if (!aud) continue;
      const a = (r.analysis as { summary?: string; needs?: { title?: string }[] } | null);
      const needs = (a?.needs ?? []).map((n) => n?.title).filter(Boolean).join("، ");
      const g = groups.get(aud) ?? [];
      g.push(`تحليل ${r.respondent_name}: ${a?.summary ?? ""}${needs ? `\nالاحتياجات: ${needs}` : ""}`);
      groups.set(aud, g);
    }
    const analyzed = [...groups.entries()].filter(([, g]) => g.length);
    if (!analyzed.length) throw new Error("حلّل استبيانًا واحدًا على الأقل أولًا من تبويب الاستجابات");
    const ctx = (await Promise.all(analyzed.map(async ([aud, g]) => {
      const roleContext = await growthRoleContext(context.supabase, aud);
      return `تحليل ${AUD[aud] ?? "المعلمين"}:\n${roleContext?.prompt ?? ""}\n${g.join("\n\n")}`;
    }))).join("\n\n");
    const prompt = `بناءً على تحليل الاحتياجات التدريبية التالي، ضع خطة نمو مهني احترافية ومتميزة للمدرسة للعام الدراسي ${data.year}. خصص أنشطة كل وظيفة حسب مهامها والاحتياجات المثبتة في تحليلها، وسمِّ المستهدفين بدقة. لا تعمم برامج التدريس على الموجه الطلابي أو رائد النشاط ولا تخلط بينهما. يجب أن تتضمن الخطة بندًا واحدًا على الأقل لتطوير صياغة نواتج التعلم وقياسها وتحليل نتائج التعلم وخطط المعالجة.\n\n${ctx}\n\nأعد JSON: {"items": [{"task": "المهمة / النشاط", "activity_type": "ورشة عمل|دورة تدريبية|مجتمع تعلم مهني|درس تطبيقي|زيارة تبادلية|قراءة موجهة|تدريب ذاتي|لقاء تربوي", "exec_date": "الأسبوع أو الشهر بالهجري", "method": "أسلوب التنفيذ (حضوري/عن بعد/...)", "targets": "المستهدفون", "owner": "مسؤول التنفيذ (وظيفة)", "indicator": "مؤشر تحقق الهدف قابل للقياس مرتبط بالمهمة الوظيفية"}]} من ١٠ إلى ١٤ بندًا موزعة على العام.`;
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
