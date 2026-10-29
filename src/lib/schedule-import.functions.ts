import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ExtractedSlot = { teacher: string; day: number; period: number; subject: string; grade: string; section: string };

const slotSchema = z.object({
  teacher: z.string().default(""),
  day: z.number().int().min(0).max(4),
  period: z.number().int().min(1).max(7),
  subject: z.string().default(""),
  grade: z.string().default(""),
  section: z.union([z.string(), z.number()]).transform(String).default(""),
});

export const extractSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({
      images: z.array(z.string().startsWith("data:image/").max(6_000_000)).min(1).max(12),
      teacherHint: z.string().max(120).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }): Promise<ExtractedSlot[]> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("غير مصرح");
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("خدمة الذكاء الاصطناعي غير مهيأة");

    const system = [
      "أنت مستخرج دقيق لجداول الحصص المدرسية السعودية من صور ملفات PDF.",
      "الأيام: الأحد=0، الإثنين=1، الثلاثاء=2، الأربعاء=3، الخميس=4. الحصص من 1 إلى 7.",
      "لكل خانة فيها حصة أعد عنصرًا: اسم المعلم كما هو مكتوب، اليوم، رقم الحصة، المادة، الصف بدون كلمة «ابتدائي» (مثل: الرابع)، رقم الفصل فقط (مثل 1).",
      "إذا كان الجدول لفصل، فاسم المعلم مكتوب داخل الخانة. تجاهل الخانات الفارغة. لا تخترع بيانات.",
      'أجب بـ JSON فقط: {"slots":[{"teacher":"","day":0,"period":1,"subject":"","grade":"","section":""}]}',
    ].join("\n");
    const hint = data.teacherHint ? `هذا الملف لجدول المعلم: ${data.teacherHint}. ضع اسمه في كل عنصر.` : "قد يحتوي الملف جداول عدة معلمين.";

    const { cachedAi } = await import("./ai/cache.server.ts");
    const text: string = await cachedAi(["schedule", system, hint, data.images], async () => {
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-pro",
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: [{ type: "text", text: hint }, ...data.images.map((url) => ({ type: "image_url", image_url: { url } }))] },
        ],
      }),
    });
    if (res.status === 429) throw new Error("ضغط كبير على خدمة الذكاء الاصطناعي، حاول بعد قليل");
    if (res.status === 402) throw new Error("نفد رصيد الذكاء الاصطناعي في مساحة العمل");
    if (!res.ok) throw new Error("تعذّر قراءة الملف");
    const json: any = await res.json();
    return (json.choices?.[0]?.message?.content ?? "") as string;
    }, (t) => t.includes("{"));
    const s = text.indexOf("{"), e = text.lastIndexOf("}");
    if (s < 0) throw new Error("لم يتم التعرف على جدول في الملف");
    const parsed = JSON.parse(text.slice(s, e + 1));
    const out: ExtractedSlot[] = [];
    for (const it of parsed.slots ?? []) {
      const r = slotSchema.safeParse(it);
      if (r.success) out.push({ ...r.data, teacher: r.data.teacher || data.teacherHint || "", grade: r.data.grade.replace(/الابتدائي|ابتدائي/g, "").replace(/\s+/g, " ").trim() });
    }
    if (!out.length) throw new Error("لم يتم التعرف على حصص في الملف");
    return out;
  });
