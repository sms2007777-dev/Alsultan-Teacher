import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin, callModel, extractJson } from "./madrasati-ai.functions";

export type PerfItem = { no: string; text: string; hint: string };

/** يحوّل ملف الشواهد المرجعي (PDF كصور) إلى بنود مرقمة حرفيًا مع شرح مختصر لكل بند. */
export const extractPerfItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ images: z.array(z.string().startsWith("data:image/").max(5_000_000)).min(1).max(12) }).parse(d))
  .handler(async ({ data, context }): Promise<PerfItem[]> => {
    await assertAdmin(context.supabase, context.userId);
    const system = [
      "أنت تحوّل ملف «شواهد الأداء الوظيفي» لمدرسة سعودية إلى قائمة بنود.",
      "انسخ نص كل بند حرفيًا كما ورد دون أي تعديل، وبنفس الترتيب والترقيم الوارد في الملف (no). إن لم يوجد ترقيم فرقّم 1، 2، 3...",
      "hint: شرح مختصر وسهل (سطر واحد) لما يمكن رفعه كشاهد لهذا البند.",
      'أجب بـ JSON فقط: {"items":[{"no":"1","text":"","hint":""}]}',
    ].join("\n");
    const content: any[] = data.images.map((url) => {
      const [head, b64 = ""] = url.split(",");
      return { type: "file", data: b64, mediaType: head?.match(/data:(.*?);/)?.[1] ?? "image/jpeg" };
    });
    content.push({ type: "text", text: "استخرج البنود الآن." });
    const out = await callModel(system, content);
    let p: any;
    try { p = extractJson(out); } catch { throw new Error("تعذّر فهم الملف، أعد المحاولة"); }
    const items: PerfItem[] = (Array.isArray(p.items) ? p.items : [])
      .map((i: any, k: number) => ({ no: String(i?.no ?? k + 1).trim() || String(k + 1), text: String(i?.text ?? "").trim(), hint: String(i?.hint ?? "").trim() }))
      .filter((i: PerfItem) => i.text);
    if (!items.length) throw new Error("لم أجد بنودًا في الملف");
    return items;
  });

/** يولّد رؤية مهنية قصيرة من بيانات السيرة الذاتية. */
export const generateVision = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ role: z.string().max(60), qualification: z.string().max(40), specialization: z.string().max(120), rank: z.string().max(40), years: z.string().max(20), experience: z.string().max(3000) }).parse(d))
  .handler(async ({ data }) => {
    const out = await callModel(
      "اكتب رؤية مهنية عربية فصيحة لمنسوب تعليمي سعودي، جملتان إلى ثلاث جمل، بصيغة المتكلم، بلا مقدمات ولا علامات تنصيص.",
      [{ type: "text", text: `الوظيفة: ${data.role}\nالمؤهل: ${data.qualification}\nالتخصص: ${data.specialization}\nالرتبة: ${data.rank}\nسنوات الخدمة: ${data.years}\nالخبرات: ${data.experience}` }],
    );
    return { vision: out.trim().replace(/^["«]|["»]$/g, "") };
  });
