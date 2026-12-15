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
      classHint: z.object({ grade: z.string().max(40), section: z.string().max(10) }).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }): Promise<ExtractedSlot[]> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("غير مصرح");

    const system = [
      "أنت مستخرج دقيق لجداول الحصص المدرسية السعودية من صور ملفات PDF.",
      "الأيام: الأحد=0، الإثنين=1، الثلاثاء=2، الأربعاء=3، الخميس=4. الحصص من 1 إلى 7.",
      "لكل خانة فيها حصة أعد عنصرًا: اسم المعلم كما هو مكتوب، اليوم، رقم الحصة، المادة، الصف بدون كلمة «ابتدائي» (مثل: الرابع)، رقم الفصل فقط (مثل 1).",
      "إذا كان الجدول لفصل، فاسم المعلم مكتوب داخل الخانة. تجاهل الخانات الفارغة. لا تخترع بيانات.",
      'أجب بـ JSON فقط: {"slots":[{"teacher":"","day":0,"period":1,"subject":"","grade":"","section":""}]}',
    ].join("\n");
    const hint = data.classHint ? `هذا جدول فصل ${data.classHint.grade} ${data.classHint.section}. استخرج اسم المعلم والمادة من كل خانة، والصف والفصل من عنوان الجدول. لا تستخدم اسم الفصل كاسم معلم.` : data.teacherHint ? `هذا الملف لجدول المعلم: ${data.teacherHint}. ضع اسمه في كل عنصر.` : "قد يحتوي الملف جداول عدة معلمين أو فصول؛ استخرج اسم معلم كل حصة.";

    const { cachedAi } = await import("./ai/cache.server.ts");
    const text: string = await cachedAi(["schedule", system, hint, data.images], async () => {
    const { generateChatCompletion } = await import("@lovable.dev/ai-gateway");
    const json = await generateChatCompletion({
        model: "google/gemini-3.1-pro-preview",
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: [{ type: "text", text: hint }, ...data.images.map((url) => ({ type: "image_url" as const, image_url: { url } }))] },
        ],
    });
    const content = json.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) throw new Error("لم تُرجع خدمة القراءة حصصًا قابلة للمراجعة");
    return content;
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
