import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callModel, extractJson } from "./madrasati-ai.functions";

export type PlanRow = { group: string; skills: string; goals: string; actions: string; programs: string; extra_periods: string; activities: string; strategies: string; duration: string; owner: string; tools: string; indicator: string };
export type EnrichRow = { programs: string; challenges: string; projects: string; competitions: string; thinking: string; activities: string; goals: string };
export type ResultsAI = { diagnosis: string[]; recommendations: string[]; priorities: string[]; remedial: PlanRow[]; enrichment: EnrichRow[]; suggestions: { text: string; kind: string }[] };
export type DiagAI = { diagnosis: string[]; recommendations: string[] };

async function assertStaff(supabase: any, userId: string) {
  for (const r of ["admin", "teacher"]) {
    const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: r });
    if (data) return;
  }
  throw new Error("غير مصرح");
}

const DIAG_SYS = "أنت خبير إرشاد أكاديمي وتقويم تربوي في المدارس السعودية. أجب بالعربية الفصحى وبصيغة JSON فقط دون أي نص آخر. اعتمد حصرًا على الأرقام والبيانات المعطاة: لا تخترع أسباب غياب أو ظروفًا أو معلومات عن الطالب أو المعلم غير موجودة في البيانات، وإن لم تكفِ البيانات لاستنتاج سبب فصرّح بذلك واقترح خطوة للتحقق.";
const SYS = "أنت خبير تقويم تربوي في المدارس السعودية. أجب بالعربية الفصحى وبصيغة JSON فقط دون أي نص آخر. لا تختلق أسبابًا أو مهارات غير موجودة في البيانات؛ إن لم تتوفر مهارات تفصيلية فاذكر ذلك واقترح مهارات عامة للمادة مع التصريح بأنها مقترحة.";

/** قائمة معلمي المدرسة من دليل المنصة (إسقاط خادمي بعد التحقق من الصلاحية) */
export const teacherDirectory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ names: string[] }> => {
    await assertStaff(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("teachers").select("full_name").order("full_name");
    if (error) throw new Error("تعذر جلب قائمة المعلمين");
    return { names: (data ?? []).map((t: any) => String(t.full_name ?? "").trim()).filter(Boolean) };
  });

/** تشخيص وتوصيات ذكية لطالب واحد من درجاته الفعلية في التحليلات المحفوظة */
export const diagnoseStudent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    name: z.string().max(120), grade: z.string().max(80), cls: z.string().max(80),
    avg: z.number(), failing: z.array(z.string().max(80)).max(40),
    subjects: z.array(z.object({ subject: z.string().max(80), teacher: z.string().max(300).optional(), type: z.string().max(80).optional(), pct: z.number(), trend: z.number().nullable().optional(), status: z.string().max(20) })).max(60),
  }).parse(d))
  .handler(async ({ data, context }): Promise<DiagAI> => {
    await assertStaff(context.supabase, context.userId);
    const lines = [
      `الطالب: ${data.name} — الصف: ${data.grade} ${data.cls}`,
      `متوسط النسبة العامة: ${Math.round(data.avg * 10) / 10}%`,
      `مواد التعثر: ${data.failing.join("، ") || "لا يوجد"}`,
      "الدرجات (النسبة، الاتجاه عن الاختبار السابق، الحالة):",
      ...data.subjects.map((s) => `- ${s.subject}${s.teacher ? ` (المعلم: ${s.teacher})` : ""}${s.type ? ` — ${s.type}` : ""}: ${Math.round(s.pct * 10) / 10}%${s.trend != null ? `، الاتجاه ${s.trend >= 0 ? "+" : ""}${Math.round(s.trend * 10) / 10}` : ""}، ${s.status}`),
    ].join("\n");
    const prompt = `${lines}\n\nاكتب تشخيصًا وتوصيات عملية لهذا الطالب مبنية على هذه الدرجات فقط. أعد JSON: {"diagnosis":["ملاحظة تشخيصية"],"recommendations":["توصية إجرائية"]} بحد أقصى ٤ عناصر لكل قائمة.`;
    const o = extractJson(await callModel(DIAG_SYS, [{ type: "text", text: prompt }]));
    const arr = (v: any) => (Array.isArray(v) ? v : []).map((x: any) => String(x ?? "").trim()).filter(Boolean).slice(0, 6);
    return { diagnosis: arr(o.diagnosis), recommendations: arr(o.recommendations) };
  });

/** تشخيص وتوصيات ذكية لمعلم من نتائج طلابه الفعلية */
export const diagnoseTeacher = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    name: z.string().max(120),
    avg: z.number(), passPct: z.number(), struggling: z.number(), count: z.number(),
    classes: z.array(z.object({ subject: z.string().max(80), grade: z.string().max(80), cls: z.string().max(80), n: z.number(), fail: z.number(), avg: z.number(), passPct: z.number() })).max(40),
    strugglers: z.array(z.object({ name: z.string().max(120), grade: z.string().max(80), cls: z.string().max(80), subs: z.array(z.object({ subject: z.string().max(80), score: z.number(), max: z.number(), status: z.string().max(20) })).max(15) })).max(40),
  }).parse(d))
  .handler(async ({ data, context }): Promise<DiagAI> => {
    await assertStaff(context.supabase, context.userId);
    const lines = [
      `المعلم: ${data.name}`,
      `عدد نتائج الطلاب ${data.count}، متوسط التحصيل ${Math.round(data.avg * 10) / 10}%، نسبة النجاح ${Math.round(data.passPct * 10) / 10}%، عدد المتعثرين ${data.struggling}`,
      "الفصول والمواد:",
      ...data.classes.map((c) => `- ${c.subject} — ${c.grade} ${c.cls}: الطلاب ${c.n}، المتعثرون ${c.fail}، المتوسط ${Math.round(c.avg * 10) / 10}%، النجاح ${Math.round(c.passPct * 10) / 10}%`),
      "أمثلة الطلاب المتعثرين:",
      ...data.strugglers.slice(0, 20).map((s) => `- ${s.name} (${s.grade} ${s.cls}): ${s.subs.map((x) => `${x.subject} ${x.score}/${x.max} ${x.status}`).join("، ")}`),
    ].join("\n");
    const prompt = `${lines}\n\nاكتب تشخيصًا وتوصيات تربوية لهذا المعلم مبنية على هذه النتائج فقط. أعد JSON: {"diagnosis":["ملاحظة تشخيصية"],"recommendations":["توصية تربوية إجرائية"]} بحد أقصى ٤ عناصر لكل قائمة.`;
    const o = extractJson(await callModel(DIAG_SYS, [{ type: "text", text: prompt }]));
    const arr = (v: any) => (Array.isArray(v) ? v : []).map((x: any) => String(x ?? "").trim()).filter(Boolean).slice(0, 6);
    return { diagnosis: arr(o.diagnosis), recommendations: arr(o.recommendations) };
  });

export const extractResults = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ images: z.array(z.string().startsWith("data:image/").max(5_000_000)).max(12).default([]), text: z.string().max(200_000).default("") }).parse(d))
  .handler(async ({ data, context }) => {
    await assertStaff(context.supabase, context.userId);
    const content: any[] = data.images.map((url) => {
      const [head, b64 = ""] = url.split(",");
      return { type: "file", data: b64, mediaType: head?.match(/data:(.*?);/)?.[1] ?? "image/jpeg" };
    });
    content.push({ type: "text", text: (data.text ? `محتوى الملف:\n${data.text}\n\n` : "") + "استخرج أسماء الطلاب ودرجاتهم كما هي حرفيًا." });
    const sys = 'استخرج من كشف الدرجات أسماء الطلاب ودرجاتهم فقط. لا تخترع طلابًا. إن كانت الدرجة غير واضحة ضع null و"unclear":true. إن ظهر مجموع الدرجة الكلية (من كم) فأعده في max. أجب JSON فقط: {"max": number|null, "students":[{"name":"...","score":number|null,"unclear":boolean}]}';
    const p = extractJson(await callModel(sys, content));
    const students = (Array.isArray(p.students) ? p.students : []).map((s: any) => ({ name: String(s.name ?? "").trim(), score: typeof s.score === "number" ? s.score : s.score == null || s.score === "" ? null : Number(s.score) || null, unclear: Boolean(s.unclear) || s.score == null })).filter((s: any) => s.name);
    if (!students.length) throw new Error("لم أجد أسماء ودرجات في الملف");
    return { max: typeof p.max === "number" ? p.max : null, students };
  });

export const analyzeResults = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ summary: z.string().max(30_000) }).parse(d))
  .handler(async ({ data, context }): Promise<ResultsAI> => {
    await assertStaff(context.supabase, context.userId);
    const prompt = `هذه إحصاءات نتائج اختبار محسوبة بدقة (لا تعِد حسابها):\n${data.summary}\n\nأعد JSON:
{"diagnosis":["ملاحظة تشخيصية مبنية على الأرقام"],"priorities":["أولوية تدخل مرتبة"],"recommendations":["توصية تربوية"],
"remedial":[{"group":"الفئة المستهدفة (المتعثرون/منخفضو التحصيل)","skills":"المهارات المستهدفة","goals":"الأهداف","actions":"الإجراءات","programs":"البرامج العلاجية","extra_periods":"الحصص الإضافية المقترحة (عددها وتوقيتها)","activities":"الأنشطة","strategies":"الاستراتيجيات","duration":"مدة التنفيذ","owner":"المسؤول","tools":"أدوات القياس","indicator":"مؤشر النجاح القابل للقياس"}],
"enrichment":[{"programs":"برامج إثرائية","challenges":"تحديات","projects":"مشروعات","competitions":"مسابقات","thinking":"مهارات التفكير العليا","activities":"أنشطة متقدمة","goals":"أهداف رفع التحصيل"}],
"suggestions":[{"text":"اقتراح برنامج أو حصة إضافية أو نشاط","kind":"علاج|حصص إضافية|رفع التحصيل"}]}
بحد أقصى ٥ لكل قائمة، وصفّين في remedial (فئة المتعثرين وفئة منخفضي التحصيل إن وجدوا)، وصف واحد في enrichment.`;
    const o = extractJson(await callModel(SYS, [{ type: "text", text: prompt }]));
    const S = (v: any) => String(v ?? "");
    const arr = (v: any) => (Array.isArray(v) ? v : []).map(S).filter(Boolean);
    return {
      diagnosis: arr(o.diagnosis), priorities: arr(o.priorities), recommendations: arr(o.recommendations),
      remedial: (o.remedial ?? []).map((r: any) => ({ group: S(r.group), skills: S(r.skills), goals: S(r.goals), actions: S(r.actions), programs: S(r.programs), extra_periods: S(r.extra_periods), activities: S(r.activities), strategies: S(r.strategies), duration: S(r.duration), owner: S(r.owner), tools: S(r.tools), indicator: S(r.indicator) })),
      enrichment: (o.enrichment ?? []).map((r: any) => ({ programs: S(r.programs), challenges: S(r.challenges), projects: S(r.projects), competitions: S(r.competitions), thinking: S(r.thinking), activities: S(r.activities), goals: S(r.goals) })),
      suggestions: (o.suggestions ?? []).map((s: any) => ({ text: S(s.text ?? s), kind: S(s.kind) })).filter((s: any) => s.text),
    };
  });
