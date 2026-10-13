export type QQuestion = { id: string; text: string; type: "scale" | "choice" | "multi" | "text"; options?: string[] };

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

export type QIndividual = { summary: string; strengths: string[]; concerns: string[]; recommendations: string[] };
export type QOverall = { summary: string; satisfaction_pct: number | null; strengths: string[]; weaknesses: string[]; themes: string[]; recommendations: string[]; pre_post?: string };
