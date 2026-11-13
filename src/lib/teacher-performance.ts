/** عناصر تقويم الأداء الوظيفي الرسمية للمعلم (وزارة التعليم) وأوزانها — مجموعها ١٠٠. */
export const PERF_ELEMENTS = [
  { id: "duties", name: "أداء الواجبات الوظيفية", weight: 10, evidence: "الانضباط بالدوام، تنفيذ المهام والتكليفات، الالتزام بالأنظمة" },
  { id: "community", name: "التفاعل مع المجتمع المهني", weight: 10, evidence: "مجتمعات التعلم، تبادل الزيارات، الدورات وورش العمل" },
  { id: "parents", name: "التفاعل مع أولياء الأمور", weight: 10, evidence: "التواصل الدوري، تقارير المستوى، حضور الاجتماعات" },
  { id: "strategies", name: "التنويع في استراتيجيات التدريس", weight: 10, evidence: "تحضير الدروس، استراتيجيات التعلم النشط، الزيارات الصفية" },
  { id: "results", name: "تحسين نتائج المتعلمين", weight: 10, evidence: "مقارنة النتائج، الخطط العلاجية والإثرائية، نتائج نافس" },
  { id: "plan", name: "إعداد وتنفيذ خطة التعلم", weight: 10, evidence: "توزيع المنهج، متابعة التنفيذ، التحضير على منصة مدرستي" },
  { id: "tech", name: "توظيف تقنيات ووسائل التعلم المناسبة", weight: 10, evidence: "منصة مدرستي، الوسائل التعليمية، المحتوى الرقمي" },
  { id: "environment", name: "تهيئة البيئة التعليمية", weight: 5, evidence: "تنظيم الصف، مراعاة الفروق الفردية، التحفيز" },
  { id: "classroom", name: "الإدارة الصفية", weight: 5, evidence: "ضبط الصف، إدارة الوقت، قواعد السلوك" },
  { id: "analysis", name: "تحليل نتائج المتعلمين وتشخيص مستوياتهم", weight: 10, evidence: "الاختبارات التشخيصية، تحليل النتائج، تصنيف المستويات" },
  { id: "assessment", name: "تنوع أساليب التقويم", weight: 10, evidence: "أدوات تقويم متنوعة، الاختبارات، المشاريع والملفات" },
] as const;
export type PerfElementId = (typeof PERF_ELEMENTS)[number]["id"];
export type PerfScores = Partial<Record<string, number>>;

export const SCALE = [
  { value: 5, label: "يتجاوز التوقعات بدرجة كبيرة" },
  { value: 4, label: "يتجاوز التوقعات" },
  { value: 3, label: "يحقق التوقعات" },
  { value: 2, label: "يحقق بعض التوقعات" },
  { value: 1, label: "لا يحقق التوقعات" },
] as const;

/** المتوسط الموزون من ٥؛ null إذا لم يكتمل رصد كل العناصر. */
export function weightedAverage(scores: PerfScores): number | null {
  let sum = 0;
  for (const e of PERF_ELEMENTS) {
    const v = scores[e.id];
    if (typeof v !== "number" || v < 1 || v > 5) return null;
    sum += v * e.weight;
  }
  return Math.round((sum / 100) * 100) / 100;
}
export const completedCount = (scores: PerfScores) => PERF_ELEMENTS.filter((e) => typeof scores[e.id] === "number").length;

/** التقدير العام بحسب المتوسط الموزون من ٥ (نسبة من ١٠٠). */
export function overallRating(avg: number | null): string {
  if (avg == null) return "غير مكتمل";
  const pct = (avg / 5) * 100;
  return pct >= 90 ? "ممتاز" : pct >= 80 ? "جيد جدًا" : pct >= 70 ? "جيد" : pct >= 60 ? "مرضي" : "غير مرضي";
}

export type Tier = "model" | "advanced" | "guided" | "urgent";
export const TIERS: Record<Tier, { label: string; hint: string }> = {
  model: { label: "متميز — نموذج يُحتذى", hint: "يُستفاد منه في نقل الخبرة والدروس التطبيقية" },
  advanced: { label: "متقدم — يتخطى التوقعات", hint: "تعزيز وتطوير ذاتي في العناصر الأقل" },
  guided: { label: "بحاجة إلى دعم موجّه", hint: "خطة تطوير فردية في عنصرين على الأكثر" },
  urgent: { label: "بحاجة إلى دعم عاجل", hint: "خطة تطوير عاجلة مع زيارة متابعة خلال أسبوعين" },
};
export function tierOf(avg: number): Tier {
  return avg >= 4.5 ? "model" : avg >= 3.75 ? "advanced" : avg >= 3 ? "guided" : "urgent";
}

/** أولويات الدعم: العناصر التي درجتها ٣ فأقل، الأدنى أولًا ثم الأعلى وزنًا. */
export function supportPriorities(scores: PerfScores, limit = 3) {
  return PERF_ELEMENTS.filter((e) => typeof scores[e.id] === "number" && (scores[e.id] as number) <= 3)
    .sort((a, b) => (scores[a.id] as number) - (scores[b.id] as number) || b.weight - a.weight)
    .slice(0, limit);
}

/** متوسط كل عنصر على مستوى المدرسة من التقييمات المكتملة، من الأعلى للأدنى. */
export function schoolElementAverages(list: PerfScores[]) {
  return PERF_ELEMENTS.map((e) => {
    const vals = list.map((s) => s[e.id]).filter((v): v is number => typeof v === "number");
    return { ...e, avg: vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : null };
  }).sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));
}

export const PERIODS = { midterm: "المراجعة النصفية", final: "التقييم النهائي" } as const;
export type Period = keyof typeof PERIODS;
