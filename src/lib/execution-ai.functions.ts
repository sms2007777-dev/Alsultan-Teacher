import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callModel, extractJson } from "./madrasati-ai.functions";

export type ExecDraft = { intro: string; objectives: string; procedure: string; recommendations: string };

const SYS = "أنت كاتب تقارير تربوية رسمية في المدارس السعودية. أجب بالعربية الفصحى وبصيغة JSON فقط. اعتمد حصرًا على البيانات المعطاة: لا تخترع أرقامًا أو نتائج أو أسماء أو نسبًا أو أحداثًا غير مذكورة. لا تكتب نتائج التنفيذ أبدًا.";

/** صياغة تربوية لتقرير تنفيذ من البيانات المدخلة فقط (محفوظة لتقليل التكلفة) */
export const draftExecution = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    type: z.string().max(150), title: z.string().max(300), executor: z.string().max(300), date: z.string().max(40),
    place: z.string().max(200), audience: z.string().max(300), beneficiaries: z.string().max(20),
    objectives: z.string().max(4000), procedure: z.string().max(6000), results: z.string().max(6000), recommendations: z.string().max(4000),
  }).parse(d))
  .handler(async ({ data }): Promise<ExecDraft> => {
    const { cachedAi } = await import("./ai/cache.server");
    const lines = [
      `نوع التقرير: ${data.type}`, `اسم التنفيذ: ${data.title}`, `المنفذ: ${data.executor || "غير محدد"}`,
      `التاريخ: ${data.date || "غير محدد"}`, `المكان: ${data.place || "غير محدد"}`, `الفئة المستهدفة: ${data.audience || "غير محددة"}`,
      `عدد المستفيدين: ${data.beneficiaries || "غير مسجل"}`,
      `الأهداف المدخلة: ${data.objectives || "—"}`, `آلية التنفيذ المدخلة: ${data.procedure || "—"}`,
      `النتائج المسجلة: ${data.results || "—"}`, `التوصيات المدخلة: ${data.recommendations || "—"}`,
    ].join("\n");
    const prompt = `${lines}\n\nأعد JSON: {"intro":"مقدمة تربوية من ٢-٣ جمل","objectives":"أهداف إجرائية كل هدف في سطر","procedure":"خطوات آلية التنفيذ كل خطوة في سطر","recommendations":"توصيات عملية كل توصية في سطر"}. إن كانت الأهداف أو الآلية أو التوصيات مدخلة فأعد صياغتها تربويًا دون إضافة معلومات جديدة، وإن كانت فارغة فاقترح بنودًا عامة مناسبة لنوع التنفيذ دون أرقام أو تفاصيل غير مذكورة.`;
    return cachedAi(["exec-draft-v1", data], async () => {
      const o = extractJson(await callModel(SYS, [{ type: "text", text: prompt }]));
      const s = (v: unknown) => (Array.isArray(v) ? v.join("\n") : String(v ?? "")).trim().slice(0, 5000);
      return { intro: s(o.intro), objectives: s(o.objectives), procedure: s(o.procedure), recommendations: s(o.recommendations) };
    }, (v) => !!(v.intro || v.objectives));
  });
