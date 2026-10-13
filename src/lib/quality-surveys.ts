export type QQuestion = { id: string; text: string; type: "scale" | "choice" | "multi" | "text"; options?: string[]; axis?: string };

export const LIKERT = ["موافق بشدة", "موافق", "محايد", "غير موافق", "غير موافق بشدة"];
export const LIKERT_SCORE: Record<string, number> = { "موافق بشدة": 5, "موافق": 4, "محايد": 3, "غير موافق": 2, "غير موافق بشدة": 1 };

/** القوالب الأساسية لاستبانات الجودة؛ العنوان قابل للتعديل لكل نسخة. */
export const QUALITY_TEMPLATES: { key: string; title: string; audience: string }[] = [
  { key: "staff_satisfaction", title: "استبانة قياس رضا المعلمين والإداريين عن المدرسة", audience: "المعلمون والإداريون" },
  { key: "community_plan", title: "استبانة مشاركة المجتمع المدرسي وأولياء الأمور في الخطة التشغيلية", audience: "المجتمع المدرسي وأولياء الأمور" },
  { key: "parents_achievement", title: "قياس رضا أولياء الأمور عن التحصيل الدراسي ونتائجه", audience: "أولياء الأمور" },
  { key: "students_attitudes", title: "رصد اتجاهات الطلاب نحو المدرسة وقياس رضا المستفيدين", audience: "الطلاب" },
  { key: "initiative_pre", title: "قياس أثر مبادرة « عنوان المبادرة » — الاستبيان القبلي", audience: "المستفيدون من المبادرة" },
  { key: "initiative_post", title: "قياس أثر مبادرة « عنوان المبادرة » — الاستبيان البعدي", audience: "المستفيدون من المبادرة" },
  { key: "training_impact", title: "استبانة قياس أثر برنامج تدريبي أو ورشة أو مجتمع مهني", audience: "المتدربون" },
  { key: "positive_behavior", title: "استبيان برنامج تعزيز السلوك الإيجابي", audience: "الطلاب والمعلمون" },
  { key: "career_guidance", title: "استبيان برنامج التوجيه المهني", audience: "الطلاب" },
  { key: "teachers_proposals", title: "استبانة مقترحات المعلمين لإثراء الخطة التشغيلية للمدرسة", audience: "المعلمون" },
  { key: "learning_styles", title: "استبانة أنماط المتعلمين", audience: "الطلاب" },
  { key: "activity_impact", title: "استبيان قياس أثر برنامج في النشاط الطلابي", audience: "الطلاب المشاركون" },
];

/** المحاور المعتمدة في الاستبانات؛ تظهر كاختيار سريع في المحرر ويوجه التوليد الذكي. */
export const STANDARD_AXES = [
  "القيادة المدرسية",
  "البيئة التعليمية",
  "الممارسات التعليمية",
  "نواتج التعلم",
  "التقويم والمتابعة",
  "الشراكة المجتمعية",
  "التحفيز والدافعية",
];

export type QIndividual = { summary: string; strengths: string[]; concerns: string[]; recommendations: string[] };
export type QPlanItem = { weakness: string; action: string; owner: string; due: string; indicator: string };
export type QOverall = { summary: string; satisfaction_pct: number | null; strengths: string[]; weaknesses: string[]; themes: string[]; recommendations: string[]; pre_post?: string; plan?: QPlanItem[] };

/** سلّم تفسير المتوسط الخماسي (طول الفئة ٠٫٨). */
export function interpret(mean: number | null) {
  if (mean == null) return { label: "—", tone: "" };
  if (mean >= 4.2) return { label: "مرتفع جدًا", tone: "text-primary" };
  if (mean >= 3.4) return { label: "مرتفع", tone: "text-primary" };
  if (mean >= 2.6) return { label: "متوسط", tone: "text-gold" };
  if (mean >= 1.8) return { label: "منخفض", tone: "text-destructive" };
  return { label: "منخفض جدًا", tone: "text-destructive" };
}

/** حكم الأثر من نسبة التحسن بين القبلي والبعدي. */
export function impactLabel(pct: number) {
  if (pct >= 15) return "أثر مرتفع";
  if (pct >= 5) return "أثر متوسط";
  if (pct > 0) return "أثر ضعيف";
  return "لا يوجد أثر";
}

/** متوسطات كل محور من الاستجابات (البنود الخماسية فقط). */
export function axisStats(questions: QQuestion[], rows: { answers: unknown }[]) {
  const map = new Map<string, number[]>();
  for (const q of questions) {
    if (q.type !== "scale") continue;
    const axis = q.axis?.trim() || "عام";
    const arr = map.get(axis) ?? [];
    for (const r of rows) { const v = LIKERT_SCORE[String((r.answers as Record<string, unknown>)?.[q.id] ?? "")]; if (v) arr.push(v); }
    map.set(axis, arr);
  }
  return [...map.entries()].map(([axis, xs]) => {
    const mean = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    return { axis, mean, pct: mean == null ? null : Math.round((mean / 5) * 100), agree: xs.length ? Math.round((xs.filter((x) => x >= 4).length / xs.length) * 100) : null };
  });
}

/** يجلب كل الصفوف على دفعات (الخادم يعيد ١٠٠٠ صف كحد أقصى لكل طلب). */
export async function fetchAllRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>, max = 100000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
