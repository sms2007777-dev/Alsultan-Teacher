import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { testContext, visibleOutcomes } from "./diagnostic-tests";

const image = z.string().regex(/^data:image\/(jpeg|png);base64,/).max(8_000_000);

export const extractTestQuestions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ images: z.array(image).min(1).max(4) }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = testContext.safeParse((await context.supabase.rpc("diagnostic_test_context")).data);
    if (!ctx.success || !(ctx.data.manage_all || ctx.data.scopes.length)) throw new Error("إنشاء الاختبار لمعلم المادة والوكيل ولجنة التحصيل الدراسي");
    const { readQuestionPaper } = await import("./ai/diagnostic-tests.server");
    return readQuestionPaper(data.images);
  });

export const suggestQuestionOutcomes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({
    listId: z.string().uuid(), grade: z.number().int().min(1).max(6), kind: z.enum(["diagnostic", "judgment", "remeasure"]), includePrior: z.boolean(),
    lessonIds: z.array(z.string().uuid()).min(1).max(300), questions: z.array(z.object({ text: z.string().min(1).max(4000), marks: z.string().max(10) })).min(1).max(60),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const ctx = testContext.safeParse((await db.rpc("diagnostic_test_context")).data);
    if (!ctx.success || !(ctx.data.manage_all || ctx.data.scopes.some((s) => s.list_id === data.listId && s.grade === data.grade))) throw new Error("تنشئ الاختبار لمادتك وفصولك فقط");
    // المرشحون يُحسبون هنا من كتاب المادة والصف نفسيهما، فلا يصل للاقتراح ناتج من درس آخر أو صف آخر.
    const book = await db.from("textbook_books").select("grade,textbook_lessons(id,unit,title,sort,active)").eq("list_id", data.listId).eq("grade", data.grade).maybeSingle();
    if (book.error) return { items: [], error: "تعذر تحميل دروس الاختبار" };
    const lessons = (book.data?.textbook_lessons ?? []).filter((l) => data.lessonIds.includes(l.id)).map((l) => ({ ...l, grade: data.grade }));
    if (!lessons.length) return { items: [], error: "اختر دروس الاختبار أولًا" };
    const links = await db.from("learning_outcome_lessons").select("lesson_id,outcome_id").in("lesson_id", lessons.map((l) => l.id)).limit(5000);
    if (links.error) return { items: [], error: "تعذر تحميل نواتج الدروس" };
    const ids = [...new Set((links.data ?? []).map((l) => l.outcome_id))];
    const outs = ids.length ? await db.from("learning_outcomes").select("id,number,text,learning_outcome_grades(grade,depth)").eq("list_id", data.listId).eq("active", true).in("id", ids).order("sort").order("id") : { data: [], error: null };
    if (outs.error) return { items: [], error: "تعذر تحميل نواتج الدروس" };
    const candidates = visibleOutcomes({ grade: data.grade, kind: data.kind, includePrior: data.includePrior, lessonIds: lessons.map((l) => l.id), lessons, links: links.data ?? [],
      outcomes: (outs.data ?? []).map((o) => ({ id: o.id, number: o.number, text: o.text, grades: o.learning_outcome_grades })) });
    if (!candidates.length) return { items: [], error: "لا توجد نواتج مرتبطة بدروس الاختبار" };
    const { suggestOutcomes } = await import("./ai/diagnostic-tests.server");
    return suggestOutcomes(candidates, data.questions);
  });
