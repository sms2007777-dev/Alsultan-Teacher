import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const KIND_LABELS: Record<string, string> = {
  morning: "تأخر صباحي",
  early_leave: "خروج قبل نهاية الدوام",
  late_entry: "تأخر عن دخول الحصة",
  early_exit: "خروج قبل نهاية الحصة",
  missed_standby: "عدم حضور حصة انتظار",
};

const resultSchema = z.object({
  summary: z.string(),
  patterns: z.array(z.object({ title: z.string(), detail: z.string() })).default([]),
  follow_up: z
    .array(z.object({ code: z.string(), reason: z.string(), severity: z.enum(["high", "medium", "low"]) }))
    .default([]),
});

export type LatenessInsights = {
  summary: string;
  patterns: { title: string; detail: string }[];
  followUp: { teacherId: string; name: string; reason: string; severity: "high" | "medium" | "low" }[];
  recordCount: number;
};

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!data) throw new Error("غير مصرح");
}

function extractJson(text: string) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("bad_output");
  return JSON.parse(text.slice(start, end + 1));
}

export const analyzeLateness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<LatenessInsights> => {
    await assertAdmin(context.supabase, context.userId);

    let q = context.supabase
      .from("teacher_lateness")
      .select("teacher_id, late_date, kind, minutes, excused, note")
      .order("late_date", { ascending: true })
      .limit(2000);
    if (data.from) q = q.gte("late_date", data.from);
    if (data.to) q = q.lte("late_date", data.to);
    const { data: rows, error } = await q;
    if (error) throw new Error("تعذّر قراءة سجلات التأخر");
    if (!rows || rows.length === 0) throw new Error("لا توجد سجلات تأخر في هذه الفترة");

    const { data: teachers } = await context.supabase.from("teachers").select("id, full_name");
    const names = new Map((teachers ?? []).map((t: any) => [t.id, t.full_name as string]));

    // Anonymise: the model only sees codes, never names.
    const codes = new Map<string, string>();
    const byCode = new Map<string, string>();
    const codeOf = (id: string) => {
      let c = codes.get(id);
      if (!c) {
        c = `T${codes.size + 1}`;
        codes.set(id, c);
        byCode.set(c, id);
      }
      return c;
    };
    const dayName = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
    const lines = rows.map(
      (r: any) =>
        `${codeOf(r.teacher_id)}|${r.late_date}|${dayName(r.late_date)}|${KIND_LABELS[r.kind] ?? r.kind}|${r.minutes}min|${r.excused ? "excused" : "unexcused"}${r.note ? `|${String(r.note).slice(0, 80)}` : ""}`,
    );

    const system = [
      "أنت محلل بيانات انضباط مدرسي يساعد قائد المدرسة. تحلل سجلات تأخر المعلمين المجهولة (رموز T1, T2...).",
      "اكتشف الأنماط المتكررة: أيام معينة من الأسبوع، أنواع تأخر متكررة، تصاعد أو تحسن مع الزمن، تركّز الدقائق بدون عذر، وكثرة الأعذار.",
      "أبرز فقط الحالات التي تستحق المتابعة فعلًا مع ذكر سبب مبني على الأرقام. لا تخترع بيانات ولا تتهم، وكن موضوعيًا ومختصرًا.",
      "أجب بعربية فصحى بسيطة، وبصيغة JSON فقط دون أي نص خارجه وبالشكل:",
      '{"summary":"ملخص من 2 إلى 4 جمل","patterns":[{"title":"عنوان قصير","detail":"جملة أو جملتان"}],"follow_up":[{"code":"T1","reason":"سبب مختصر بالأرقام","severity":"high|medium|low"}]}',
      "الحد الأقصى: 5 أنماط و6 حالات متابعة. severity=high لمن يتكرر تأخره بدون عذر بشكل واضح.",
    ].join("\n");
    const prompt = `السجلات (الرمز|التاريخ|اليوم|النوع|الدقائق|العذر|ملاحظة):\n${lines.join("\n")}`;

    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("خدمة الذكاء الاصطناعي غير مهيأة");

    const { createOpenAI } = await import("@ai-sdk/openai");
    const { streamText } = await import("ai");
    const { createLovableAiGatewayRunIdFetch } = await import("./ai/run-id.server");

    const runIdFetch = createLovableAiGatewayRunIdFetch(undefined);
    const provider = createOpenAI({
      baseURL: "https://ai.gateway.lovable.dev/v1",
      apiKey,
      headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
      fetch: runIdFetch.fetch,
    });

    let text = "";
    try {
      const { cachedAi } = await import("./ai/cache.server.ts");
      text = await cachedAi(["lateness", system, prompt], async () => {
      const result = streamText({
        model: provider.responses("openai/gpt-6-astra"),
        system,
        prompt,
        providerOptions: {
          openai: {
            store: false,
            forceReasoning: true,
            reasoningEffort: "medium",
            reasoningSummary: "auto",
            include: ["reasoning.encrypted_content"],
          },
        },
      });
      return await result.text;
    }, (t) => !!t.trim());
    } catch (e: any) {
      const status = e?.statusCode ?? e?.status;
      if (status === 402) throw new Error("رصيد الذكاء الاصطناعي غير كافٍ. أضف رصيدًا من إعدادات مساحة العمل ثم أعد المحاولة.");
      if (status === 429) throw new Error("الخدمة مشغولة حاليًا. انتظر قليلًا ثم أعد المحاولة.");
      if (status === 403) throw new Error("لا يمكن تنفيذ التحليل حاليًا بسبب قيود على الخدمة.");
      console.error("lateness insights failed", status, e?.message);
      throw new Error("تعذّر إجراء التحليل الآن");
    }
    if (!text.trim()) throw new Error("لم يصل رد من النموذج، أعد المحاولة");

    let parsed;
    try {
      parsed = resultSchema.parse(extractJson(text));
    } catch {
      throw new Error("تعذّر فهم نتيجة التحليل، أعد المحاولة");
    }

    return {
      summary: parsed.summary,
      patterns: parsed.patterns.slice(0, 5),
      followUp: parsed.follow_up
        .map((f) => {
          const id = byCode.get(f.code.trim().toUpperCase());
          return id ? { teacherId: id, name: names.get(id) ?? "—", reason: f.reason, severity: f.severity } : null;
        })
        .filter((x): x is NonNullable<typeof x> => !!x)
        .slice(0, 6),
      recordCount: rows.length,
    };
  });
