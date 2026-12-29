import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin, callModel, extractJson } from "./madrasati-ai.functions";
import { fetchAllRows, LIKERT, LIKERT_SCORE, likertScore, axisStats, interpret, type QIndividual, type QOverall, type QPlanItem, type QQuestion } from "./quality-surveys";

const SYS = "أنت خبير في الجودة والتقويم المدرسي وبناء الاستبانات وتحليلها في المدارس السعودية. أجب بالعربية الفصحى وبصيغة JSON فقط.";

export const generateQualityQuestions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ title: z.string().max(300), audience: z.string().max(200), idea: z.string().trim().min(5).max(3000) }).parse(d))
  .handler(async ({ data, context }): Promise<{ intro: string; questions: QQuestion[] }> => {
    await assertAdmin(context.supabase, context.userId);
    const prompt = `صمّم بنود استبانة بعنوان «${data.title}» للفئة المستهدفة: ${data.audience || "غير محددة"}.\nفكرة الاستبانة من المستخدم (هي المرجع الأساسي): ${data.idea}\n\nأنشئ من ١٠ إلى ١٨ عبارة واضحة قابلة للقياس بصياغة تقريرية (ليست أسئلة) مناسبة للفئة، موزعة على ٣ إلى ٥ محاور منطقية، واختر أسماء المحاور من هذا السجل كلما ناسب الموضوع: القيادة المدرسية، البيئة التعليمية، الممارسات التعليمية، نواتج التعلم، التقويم والمتابعة، الشراكة المجتمعية، التحفيز والدافعية — وإذا كان الموضوع عن التعلم والتحصيل فوجب محور «نواتج التعلم». اذكر اسم المحور لكل عبارة، ثم أضف سؤالًا أو سؤالين مفتوحين في النهاية للمقترحات. أعد JSON: {"intro":"مقدمة قصيرة للمستجيب","questions":[{"text":"العبارة","type":"scale","axis":"اسم المحور"},{"text":"سؤال مفتوح","type":"text","axis":"المقترحات"}]}`;
    const out = extractJson(await callModel(SYS, [{ type: "text", text: prompt }])) as { intro?: string; questions?: { text?: string; type?: string; axis?: string }[] };
    const questions: QQuestion[] = (out.questions ?? []).filter((q) => String(q.text ?? "").trim()).map((q) => {
      const type = q.type === "text" ? "text" : "scale";
      return { id: crypto.randomUUID(), text: String(q.text).trim(), type, axis: String(q.axis ?? "").trim(), ...(type === "scale" ? { options: LIKERT } : {}) };
    });
    if (!questions.length) throw new Error("لم تُولَّد بنود، أعد المحاولة");
    return { intro: String(out.intro ?? ""), questions };
  });

function stats(questions: QQuestion[], rows: { answers: unknown }[]) {
  return questions.map((q, i) => {
    const vals = rows.map((r) => (r.answers as Record<string, unknown>)?.[q.id]).filter((v) => v !== undefined && v !== "");
    if (q.type === "text") return { n: i + 1, text: q.text, type: "text", total: vals.length, answers: vals.map(String).sort(() => Math.random() - 0.5).slice(0, 150) };
    const counts: Record<string, number> = {};
    vals.flat().forEach((v) => { counts[String(v)] = (counts[String(v)] ?? 0) + 1; });
    const scored = vals.flatMap((v) => (Array.isArray(v) ? v : [v]).map(likertScore).filter((x): x is number => x !== undefined));
    const mean = scored.length ? +(scored.reduce((a, b) => a + b, 0) / scored.length).toFixed(2) : null;
    return { n: i + 1, axis: q.axis || "عام", text: q.text, type: q.type, counts, mean, level: interpret(mean).label, agree_pct: scored.length ? Math.round((scored.filter((x) => x >= 4).length / scored.length) * 100) : null };
  });
}

export const analyzeQualityResponse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ responseId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<QIndividual> => {
    await assertAdmin(context.supabase, context.userId);
    const { data: r } = await context.supabase.from("quality_responses").select("id, survey_id, respondent_name, answers").eq("id", data.responseId).single();
    if (!r) throw new Error("الاستجابة غير موجودة");
    const { data: s } = await context.supabase.from("quality_surveys").select("title, audience, questions").eq("id", r.survey_id).single();
    const qs = (s?.questions as QQuestion[]) ?? [];
    const ans = (r.answers as Record<string, unknown>) ?? {};
    const body = qs.map((q, i) => `${i + 1}. ${q.text}\nالإجابة: ${Array.isArray(ans[q.id]) ? (ans[q.id] as string[]).join("، ") : String(ans[q.id] ?? "لم يُجب")}`).join("\n");
    const prompt = `حلّل استجابة فردية على استبانة «${s?.title}» (الفئة: ${s?.audience}). اعتمد على الإجابات الفعلية فقط ولا تفترض ما لم يُذكر؛ «محايد» لا تعني رضا ولا عدم رضا.\n\n${body}\n\nأعد JSON: {"summary":"ملخص من سطرين","strengths":["جوانب الرضا أو القوة"],"concerns":["جوانب عدم الرضا أو الاحتياج"],"recommendations":["توصية عملية"]} بحد أقصى ٥ لكل قائمة.`;
    const out = extractJson(await callModel(SYS, [{ type: "text", text: prompt }])) as QIndividual;
    const clean: QIndividual = { summary: String(out.summary ?? ""), strengths: (out.strengths ?? []).map(String), concerns: (out.concerns ?? []).map(String), recommendations: (out.recommendations ?? []).map(String) };
    await context.supabase.from("quality_responses").update({ analysis: clean as never }).eq("id", r.id);
    return clean;
  });

export const analyzeQualitySurvey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ surveyId: z.string().uuid(), compareId: z.string().uuid().nullable().optional() }).parse(d))
  .handler(async ({ data, context }): Promise<QOverall> => {
    await assertAdmin(context.supabase, context.userId);
    const { data: s } = await context.supabase.from("quality_surveys").select("id, title, audience, questions").eq("id", data.surveyId).single();
    const rs = await fetchAllRows<{ answers: unknown }>((a, b) => context.supabase.from("quality_responses").select("answers").eq("survey_id", data.surveyId).order("id").range(a, b));
    if (!s || !rs?.length) throw new Error("لا توجد استجابات لتحليلها");
    const st = stats((s.questions as QQuestion[]) ?? [], rs);
    let cmp = "";
    if (data.compareId) {
      const { data: c } = await context.supabase.from("quality_surveys").select("title, questions").eq("id", data.compareId).single();
      const crs = await fetchAllRows<{ answers: unknown }>((a, b) => context.supabase.from("quality_responses").select("answers").eq("survey_id", data.compareId!).order("id").range(a, b));
      if (c && crs?.length) cmp = `\n\nإحصاءات الاستبيان القبلي للمقارنة «${c.title}» (${crs.length} مستجيب):\n${JSON.stringify(stats((c.questions as QQuestion[]) ?? [], crs))}`;
    }
    const scored = st.filter((x) => "mean" in x && x.mean != null) as { mean: number; agree_pct: number | null }[];
    const validAgree = scored.map((x) => x.agree_pct).filter((x): x is number => x != null);
    const sat = validAgree.length ? Math.round(validAgree.reduce((a, b) => a + b, 0) / validAgree.length) : null;
    const axes = axisStats((s.questions as QQuestion[]) ?? [], rs).map((a) => ({ ...a, mean: a.mean == null ? null : +a.mean.toFixed(2), level: interpret(a.mean).label }));
    const prompt = `حلّل نتائج استبانة «${s.title}» (الفئة: ${s.audience}) تحليلًا احترافيًا مبنيًا على الإحصاءات الفعلية فقط. عدد المستجيبين: ${rs.length}. نسبة الموافقة العامة المحسوبة: ${sat ?? "—"}٪. مقياس المتوسط من ٥، والتفسير: ٤٫٢ فأكثر مرتفع جدًا، ٣٫٤ مرتفع، ٢٫٦ متوسط، ١٫٨ منخفض، أقل منخفض جدًا.\nإحصاءات المحاور:\n${JSON.stringify(axes)}\nإحصاءات البنود:\n${JSON.stringify(st)}${cmp}\n\nاستشهد بأرقام البنود والمحاور ومتوسطاتها. ضع خطة تحسين من ٣ إلى ٨ إجراءات لكل جانب ضعيف أو متوسط فقط. صنّف البنود ذات المتوسط ٤ فأكثر قوة، وأقل من ٣ ضعفًا. لخص الإجابات المفتوحة في محاور. ${cmp ? "قارن القبلي بالبعدي وقدّر الأثر بالأرقام في pre_post." : ""}\nأعد JSON: {"summary":"ملخص تنفيذي","strengths":["..."],"weaknesses":["..."],"themes":["محاور الإجابات المفتوحة"],"recommendations":["توصية إجرائية قابلة للتنفيذ"],"plan":[{"weakness":"الجانب الضعيف (المحور/البند ومتوسطه)","action":"إجراء تحسين محدد","owner":"المسؤول (وظيفة)","due":"موعد التنفيذ","indicator":"مؤشر نجاح قابل للقياس مثل رفع المتوسط إلى ٣٫٨"}],"pre_post":"${cmp ? "تحليل الأثر" : ""}"}`;
    const out = extractJson(await callModel(SYS, [{ type: "text", text: prompt }])) as QOverall;
    const clean: QOverall = { summary: String(out.summary ?? ""), satisfaction_pct: sat, strengths: (out.strengths ?? []).map(String), weaknesses: (out.weaknesses ?? []).map(String), themes: (out.themes ?? []).map(String), recommendations: (out.recommendations ?? []).map(String), pre_post: out.pre_post ? String(out.pre_post) : "", plan: (out.plan ?? []).map((p) => ({ weakness: String(p.weakness ?? ""), action: String(p.action ?? ""), owner: String(p.owner ?? ""), due: String(p.due ?? ""), indicator: String(p.indicator ?? "") })) };
    await context.supabase.from("quality_surveys").update({ overall_analysis: clean as never }).eq("id", s.id);
    return clean;
  });

export const generateImprovementIdeas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ surveyId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<QPlanItem[]> => {
    await assertAdmin(context.supabase, context.userId);
    const { data: s } = await context.supabase.from("quality_surveys").select("id, title, audience, questions, overall_analysis").eq("id", data.surveyId).single();
    if (!s) throw new Error("الاستبانة غير موجودة");
    const rs = await fetchAllRows<{ answers: unknown }>((a, b) => context.supabase.from("quality_responses").select("answers").eq("survey_id", data.surveyId).order("id").range(a, b));
    if (!rs?.length) throw new Error("لا توجد استجابات؛ ولّد الأفكار بعد وصول الاستجابات");
    const st = stats((s.questions as QQuestion[]) ?? [], rs);
    const axes = axisStats((s.questions as QQuestion[]) ?? [], rs).map((a) => ({ ...a, mean: a.mean == null ? null : +a.mean.toFixed(2), level: interpret(a.mean).label }));
    const existing = ((s.overall_analysis as QOverall | null)?.plan ?? []).map((p) => `${p.weakness} | ${p.action}`).join("\n");
    const prompt = `استبانة «${s.title}» (الفئة: ${s.audience})، عدد المستجيبين: ${rs.length}.\nإحصاءات المحاور:\n${JSON.stringify(axes)}\nإحصاءات البنود:\n${JSON.stringify(st)}\n${existing ? `خطة التحسين الموجودة (لا تكرر أفكارها):\n${existing}\n` : ""}اقترح أفكارًا إضافية محددة وعملية لخطة التحسين: ابدأ بأضعف المحاور والبنود (متوسط أقل من ٣٫٤) ثم المتوسط، واعتمد على الأرقام الفعلية فقط. كل فكرة إجراء يمكن تنفيذه خلال الفصل الدراسي في مدرسة ابتدائية سعودية، والمسؤول وظيفة مدرسية معروفة.\nأعد JSON: {"ideas":[{"weakness":"المحور أو البند ومتوسطه","action":"إجراء تحسين محدد","owner":"المسؤول (وظيفة)","due":"الأسبوع أو الشهر","indicator":"مؤشر قابل للقياس مثل رفع المتوسط إلى ٣٫٨"}]} من ٣ إلى ٦ أفكار لا تتكرر.`;
    const out = extractJson(await callModel(SYS, [{ type: "text", text: prompt }])) as { ideas?: QPlanItem[] };
    const ideas = (out.ideas ?? []).map((p) => ({ weakness: String(p.weakness ?? ""), action: String(p.action ?? ""), owner: String(p.owner ?? ""), due: String(p.due ?? ""), indicator: String(p.indicator ?? "") })).filter((p) => p.action.trim());
    if (!ideas.length) throw new Error("لم تُولَّد أفكار، أعد المحاولة");
    return ideas;
  });
