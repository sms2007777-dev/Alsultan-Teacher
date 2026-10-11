import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callModel, extractJson } from "./madrasati-ai.functions";

async function assertStaff(supabase: any, userId: string) {
  for (const r of ["admin", "teacher"]) {
    const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: r });
    if (data) return;
  }
  throw new Error("غير مصرح");
}
const S = (v: any) => String(v ?? "").trim();
const arr = (v: any) => (Array.isArray(v) ? v : []).map(S).filter(Boolean);

export type RemStudent = { name: string; grade: string; subject: string; score: number | null; max: number | null; weaknesses: string[] };

export const extractRemedialStudents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ images: z.array(z.string().startsWith("data:image/").max(5_000_000)).max(10).default([]), text: z.string().max(150_000).default("") }).parse(d))
  .handler(async ({ data, context }): Promise<{ students: RemStudent[] }> => {
    await assertStaff(context.supabase, context.userId);
    const content: any[] = data.images.map((url) => { const [h, b = ""] = url.split(","); return { type: "file", data: b, mediaType: h?.match(/data:(.*?);/)?.[1] ?? "image/jpeg" }; });
    content.push({ type: "text", text: (data.text ? `محتوى الملف:\n${data.text}\n\n` : "") + "استخرج الطلاب." });
    const sys = 'استخرج من ملف تحليل النتائج الطلاب ودرجاتهم ومواطن ضعفهم (المهارات أو الأسئلة أو المعايير التي أخفقوا فيها) كما وردت حرفيًا في الملف فقط. لا تخترع طلابًا ولا مواطن ضعف؛ إن لم ترد مواطن ضعف لطالب فاترك القائمة فارغة. أجب JSON فقط: {"students":[{"name":"","grade":"","subject":"","score":number|null,"max":number|null,"weaknesses":[""]}]}';
    const p = extractJson(await callModel(sys, content));
    const num = (v: any) => (v == null || v === "" || isNaN(Number(v)) ? null : Number(v));
    const students = (Array.isArray(p.students) ? p.students : []).map((s: any) => ({ name: S(s.name), grade: S(s.grade), subject: S(s.subject), score: num(s.score), max: num(s.max), weaknesses: arr(s.weaknesses) })).filter((s: RemStudent) => s.name);
    if (!students.length) throw new Error("لم أجد بيانات طلاب في الملف");
    return { students };
  });

export type RemSuggest = { causes: string[]; actions: { action: string; goal: string; duration: string; tool: string }[]; home: string[]; next: string };

export const suggestRemedial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ subject: z.string().max(200), grade: z.string().max(200), weaknesses: z.array(z.string().max(400)).min(1).max(30) }).parse(d))
  .handler(async ({ data, context }): Promise<RemSuggest> => {
    await assertStaff(context.supabase, context.userId);
    const prompt = `طالب في ${data.grade || "المرحلة الابتدائية"} مادة ${data.subject || "غير محددة"}، مظاهر الضعف المسجلة:\n- ${data.weaknesses.join("\n- ")}\nاقترح خطة علاجية فردية مرتبطة بهذه المظاهر فقط. أعد JSON: {"causes":["سبب محتمل"],"actions":[{"action":"إجراء علاجي","goal":"هدف قابل للقياس","duration":"المدة","tool":"أداة القياس"}],"home":["إجراء منزلي لولي الأمر"],"next":"التوصية التالية"} بحد أقصى ٥ أسباب و٦ إجراءات و٤ إجراءات منزلية.`;
    const o = extractJson(await callModel("أنت خبير علاج تربوي في المدارس السعودية. أجب بالعربية الفصحى وبصيغة JSON فقط.", [{ type: "text", text: prompt }]));
    return { causes: arr(o.causes), actions: (Array.isArray(o.actions) ? o.actions : []).map((a: any) => ({ action: S(a.action), goal: S(a.goal), duration: S(a.duration), tool: S(a.tool) })).filter((a: any) => a.action), home: arr(o.home), next: S(o.next) };
  });
