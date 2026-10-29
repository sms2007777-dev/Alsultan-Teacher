import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ExtractedRow = {
  teacherId: string | null;
  name: string;
  prep: number;
  homework: number;
  enrichment: number;
  exams: number;
  other: number;
  note: string;
};

const num = z.union([z.number(), z.string()]).transform((v) => {
  const n = Number(String(v).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}).catch(0);

const rowSchema = z.object({
  name: z.string().default(""),
  prep: num.default(0),
  homework: num.default(0),
  enrichment: num.default(0),
  exams: num.default(0),
  other: num.default(0),
  note: z.string().default(""),
});

export async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!data) throw new Error("غير مصرح");
}

const norm = (s: string) =>
  s.replace(/[إأآا]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[ًٌٍَُِّْـ]/g, "").replace(/\s+/g, " ").trim();

export function extractJson(text: string) {
  const s = text.indexOf("{");
  const e = text.lastIndexOf("}");
  if (s < 0 || e <= s) throw new Error("bad");
  return JSON.parse(text.slice(s, e + 1));
}

export async function callModel(system: string, content: any[]) {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) throw new Error("خدمة الذكاء الاصطناعي غير مهيأة");
  const { createOpenAI } = await import("@ai-sdk/openai");
  const { generateText } = await import("ai");
  const { createLovableAiGatewayRunIdFetch } = await import("./ai/run-id.server");
  const runIdFetch = createLovableAiGatewayRunIdFetch(undefined);
  const provider = createOpenAI({
    baseURL: "https://ai.gateway.lovable.dev/v1",
    apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: runIdFetch.fetch,
  });
  // تخزين مؤقت: الطلب المطابق تمامًا (نفس البيانات والتعليمات) يُعاد من الحفظ دون استهلاك رصيد
  let cacheKey: string | null = null;
  let admin: any = null;
  try {
    const raw = JSON.stringify([system, content]);
    if (raw.length < 400_000) {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
      cacheKey = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
      admin = (await import("@/integrations/supabase/client.server")).supabaseAdmin;
      const { data } = await admin.from("ai_cache").select("response,created_at").eq("key", cacheKey).maybeSingle();
      if (data?.response && Date.now() - new Date(data.created_at).getTime() < 30 * 864e5) return data.response as string;
    }
  } catch { cacheKey = null; }
  try {
    const r = await generateText({
      model: provider.responses("openai/gpt-6-astra"),
      system: `${system}\n\nقواعد إلزامية: اعتمد فقط على الأرقام والبيانات المعطاة والإحصاءات المحسوبة فيها، لا تخترع أرقامًا أو أسبابًا، ولا تكرر الفكرة نفسها بصيغ مختلفة، وكن موجزًا.`,
      messages: [{ role: "user", content }],
      providerOptions: { openai: { store: false, reasoningEffort: "low" } },
    });
    if (!r.text.trim()) throw Object.assign(new Error("empty"), { empty: true });
    if (cacheKey && admin) await admin.from("ai_cache").upsert({ key: cacheKey, response: r.text, created_at: new Date().toISOString() }).then(() => {}, () => {});
    return r.text;
  } catch (e: any) {
    if (e?.empty) throw new Error("لم يصل رد من التحليل، أعد المحاولة");
    const status = e?.statusCode ?? e?.status;
    if (status === 402) throw new Error("رصيد الذكاء الاصطناعي غير كافٍ. أضف رصيدًا من إعدادات مساحة العمل.");
    if (status === 429) throw new Error("الخدمة مشغولة حاليًا. انتظر قليلًا ثم أعد المحاولة.");
    if (status === 403) throw new Error("لا يمكن تنفيذ التحليل حاليًا بسبب قيود على الخدمة.");
    console.error("madrasati ai failed", status, e?.message);
    throw new Error("تعذّر تحليل الملف الآن");
  }
}

export const extractMadrasatiReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({
      text: z.string().max(200_000).optional(),
      images: z.array(z.string().startsWith("data:image/").max(5_000_000)).max(10).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }): Promise<{ rows: ExtractedRow[]; summary: string }> => {
    await assertAdmin(context.supabase, context.userId);
    if (!data.text?.trim() && !data.images?.length) throw new Error("الملف فارغ");
    const { data: teachers } = await context.supabase.from("teachers").select("id, full_name");
    const list = (teachers ?? []) as { id: string; full_name: string }[];

    const system = [
      "أنت محلل تقارير «منصة مدرستي» السعودية. استخرج لكل معلم في التقرير أعداد أعماله على المنصة.",
      "الفئات: prep = الدروس المحضرة/التحضير، homework = الواجبات، enrichment = الإثراءات/المحتوى الإثرائي، exams = الاختبارات، other = باقي أعمال المنصة (حصص افتراضية، تفاعل، نقاشات، ...).",
      "إن ورد اسم المعلم مطابقًا أو قريبًا من أحد الأسماء في القائمة المرفقة فاكتبه كما في القائمة تمامًا. لا تخترع معلمين ولا أرقامًا؛ الخانة غير الموجودة = 0.",
      "إن ظهر المعلم أكثر من مرة (عدة مواد أو فصول) فاجمع أرقامه في عنصر واحد. note: ملاحظة قصيرة جدًا إن وجدت وإلا فارغة.",
      'أجب بـ JSON فقط: {"summary":"جملة أو جملتان عن التقرير","rows":[{"name":"","prep":0,"homework":0,"enrichment":0,"exams":0,"other":0,"note":""}]}',
    ].join("\n");
    const content: any[] = [{ type: "text", text: `أسماء المعلمين في المدرسة:\n${list.map((t) => t.full_name).join("\n")}` }];
    if (data.text?.trim()) content.push({ type: "text", text: `محتوى التقرير:\n${data.text.slice(0, 180_000)}` });
    for (const url of data.images ?? []) {
      const [head, b64 = ""] = url.split(",");
      content.push({ type: "file", data: b64, mediaType: head?.match(/data:(.*?);/)?.[1] ?? "image/jpeg" });
    }

    const text = await callModel(system, content);
    let parsed: any;
    try { parsed = extractJson(text); } catch { throw new Error("تعذّر فهم نتيجة التحليل، أعد المحاولة"); }

    const byNorm = new Map(list.map((t) => [norm(t.full_name), t]));
    const find = (name: string) => {
      const n = norm(name);
      if (byNorm.has(n)) return byNorm.get(n)!;
      const parts = n.split(" ").filter(Boolean);
      return list.find((t) => {
        const tn = norm(t.full_name);
        return parts.length >= 2 && parts.slice(0, 2).every((p) => tn.includes(p));
      }) ?? null;
    };
    const merged = new Map<string, ExtractedRow>();
    for (const it of parsed.rows ?? []) {
      const r = rowSchema.safeParse(it);
      if (!r.success || !r.data.name.trim()) continue;
      const t = find(r.data.name);
      const key = t?.id ?? norm(r.data.name);
      const prev = merged.get(key);
      if (prev) {
        prev.prep += r.data.prep; prev.homework += r.data.homework; prev.enrichment += r.data.enrichment;
        prev.exams += r.data.exams; prev.other += r.data.other;
      } else {
        merged.set(key, { ...r.data, teacherId: t?.id ?? null, name: t?.full_name ?? r.data.name.trim(), note: r.data.note.slice(0, 200) });
      }
    }
    const rows = [...merged.values()];
    if (!rows.length) throw new Error("لم يتم التعرف على بيانات معلمين في الملف");
    return { rows, summary: String(parsed.summary ?? "").slice(0, 600) };
  });

export type CompareInsights = { summary: string; strengths: string[]; follow_up: { name: string; reason: string }[]; tips: string[] };

export const compareMadrasatiTeachers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({
      period: z.string().max(120),
      rows: z.array(z.object({
        name: z.string().max(120), prep: z.number(), homework: z.number(), enrichment: z.number(), exams: z.number(), other: z.number(),
      })).min(1).max(200),
    }).parse(d),
  )
  .handler(async ({ data, context }): Promise<CompareInsights> => {
    await assertAdmin(context.supabase, context.userId);
    const codes = data.rows.map((_, i) => `T${i + 1}`);
    const lines = data.rows.map((r, i) => `${codes[i]}|${r.prep}|${r.homework}|${r.enrichment}|${r.exams}|${r.other}`);
    const system = [
      "أنت محلل أداء يساعد قائد مدرسة في مقارنة أعمال المعلمين على منصة مدرستي. البيانات مجهولة برموز T1, T2...",
      "قارن بموضوعية: المتوسطات، المتميزون، من يحتاج متابعة ودعمًا، والتوازن بين الفئات. لا تتهم ولا تخترع أرقامًا.",
      'أجب بـ JSON فقط بعربية فصحى بسيطة: {"summary":"2-4 جمل","strengths":["حتى 4 نقاط"],"follow_up":[{"code":"T1","reason":"سبب مختصر بالأرقام"}],"tips":["حتى 4 توصيات عملية"]}',
      "الحد الأقصى 6 حالات متابعة.",
    ].join("\n");
    const text = await callModel(system, [{ type: "text", text: `الفترة: ${data.period}\nالرمز|تحضير|واجبات|إثراءات|اختبارات|أخرى\n${lines.join("\n")}` }]);
    let p: any;
    try { p = extractJson(text); } catch { throw new Error("تعذّر فهم نتيجة التحليل، أعد المحاولة"); }
    return {
      summary: String(p.summary ?? ""),
      strengths: (p.strengths ?? []).map(String).slice(0, 4),
      tips: (p.tips ?? []).map(String).slice(0, 4),
      follow_up: (p.follow_up ?? [])
        .map((f: any) => {
          const i = codes.indexOf(String(f.code ?? "").trim().toUpperCase());
          return i >= 0 ? { name: data.rows[i]!.name, reason: String(f.reason ?? "") } : null;
        })
        .filter(Boolean)
        .slice(0, 6),
    };
  });
