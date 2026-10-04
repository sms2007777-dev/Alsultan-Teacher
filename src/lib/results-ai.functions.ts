import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callModel, extractJson } from "./madrasati-ai.functions";

export type PlanRow = { group: string; skills: string; goals: string; actions: string; programs: string; extra_periods: string; activities: string; strategies: string; duration: string; owner: string; tools: string; indicator: string };
export type EnrichRow = { programs: string; challenges: string; projects: string; competitions: string; thinking: string; activities: string; goals: string };
export type ResultsAI = { diagnosis: string[]; recommendations: string[]; priorities: string[]; remedial: PlanRow[]; enrichment: EnrichRow[]; suggestions: { text: string; kind: string }[] };

async function assertStaff(supabase: any, userId: string) {
  for (const r of ["admin", "teacher"]) {
    const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: r });
    if (data) return;
  }
  throw new Error("غير مصرح");
}

const SYS = "أنت خبير تقويم تربوي في المدارس السعودية. أجب بالعربية الفصحى وبصيغة JSON فقط دون أي نص آخر. لا تختلق أسبابًا أو مهارات غير موجودة في البيانات؛ إن لم تتوفر مهارات تفصيلية فاذكر ذلك واقترح مهارات عامة للمادة مع التصريح بأنها مقترحة.";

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
