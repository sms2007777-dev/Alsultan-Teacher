import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin, callModel, extractJson } from "./madrasati-ai.functions";

export type ScaleOpt = { label: string; value: number };
export type VisitItem = { text: string; max: number };
export type VisitSection = { title: string; items: VisitItem[] };
export type VisitTemplate = { title: string; scale: ScaleOpt[]; sections: VisitSection[]; info_fields: string[] };

const toNum = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

/** يحوّل استمارة الزيارة الصفية (PDF كصور أو Excel كنص) إلى بنية نموذج إلكتروني مطابق حرفيًا. */
export const extractVisitTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({
      text: z.string().max(200_000).optional(),
      images: z.array(z.string().startsWith("data:image/").max(5_000_000)).max(10).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }): Promise<VisitTemplate> => {
    await assertAdmin(context.supabase, context.userId);
    if (!data.text?.trim() && !data.images?.length) throw new Error("الملف فارغ");
    const system = [
      "أنت تحوّل استمارة «زيارة صفية» لمدرسة سعودية إلى نموذج إلكتروني.",
      "قواعد صارمة: انسخ نص كل بند حرفيًا كما ورد في الملف دون أي تعديل أو اختصار أو إعادة صياغة أو تصحيح، وبنفس الترتيب.",
      "احتفظ بعناوين المجالات/المحاور كما هي. لا تضف بنودًا ولا تحذف بنودًا.",
      "scale: خيارات التقييم ودرجاتها كما في الملف تمامًا (مثل 5 ممتاز، 4 جيد جدًا ...). إن كانت الدرجات أرقامًا فقط فاجعل label هو الرقم نفسه.",
      "max لكل بند: الدرجة العظمى للبند كما في الملف (غالبًا أعلى قيمة في scale).",
      "info_fields: أسماء خانات البيانات الأساسية الواردة في رأس الاستمارة (مثل: المادة، الموضوع، عدد الطلاب، الحصة...) عدا اسم المعلم والصف والفصل والتاريخ.",
      'أجب بـ JSON فقط: {"title":"","scale":[{"label":"","value":5}],"sections":[{"title":"","items":[{"text":"","max":5}]}],"info_fields":[""]}',
    ].join("\n");
    const content: any[] = [];
    if (data.text?.trim()) content.push({ type: "text", text: `محتوى الاستمارة:\n${data.text.slice(0, 180_000)}` });
    for (const url of data.images ?? []) {
      const [head, b64 = ""] = url.split(",");
      content.push({ type: "file", data: b64, mediaType: head?.match(/data:(.*?);/)?.[1] ?? "image/jpeg" });
    }
    content.push({ type: "text", text: "حوّل الاستمارة الآن." });
    const out = await callModel(system, content);
    let p: any;
    try { p = extractJson(out); } catch { throw new Error("تعذّر فهم الاستمارة، أعد المحاولة"); }
    const scale: ScaleOpt[] = (Array.isArray(p.scale) ? p.scale : [])
      .map((s: any) => ({ label: String(s?.label ?? "").trim() || String(toNum(s?.value)), value: toNum(s?.value) }))
      .sort((a: ScaleOpt, b: ScaleOpt) => b.value - a.value);
    const top = scale[0]?.value || 5;
    const sections: VisitSection[] = (Array.isArray(p.sections) ? p.sections : [])
      .map((s: any) => ({
        title: String(s?.title ?? "").trim(),
        items: (Array.isArray(s?.items) ? s.items : [])
          .map((i: any) => ({ text: String(i?.text ?? i ?? "").trim(), max: toNum(i?.max) || top }))
          .filter((i: VisitItem) => i.text),
      }))
      .filter((s: VisitSection) => s.items.length);
    if (!sections.length) throw new Error("لم أجد بنودًا في الملف. تأكد أنه استمارة زيارة صفية واضحة.");
    return {
      title: String(p.title ?? "").trim() || "استمارة الزيارة الصفية",
      scale: scale.length ? scale : [5, 4, 3, 2, 1].map((v) => ({ label: String(v), value: v })),
      sections,
      info_fields: (Array.isArray(p.info_fields) ? p.info_fields : []).map((x: any) => String(x).trim()).filter(Boolean),
    };
  });
