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

/** يحوّل تسميات الموافقة الشائعة إلى الدرجة الخماسية المعتمدة. */
export function likertScore(value: unknown): number | undefined {
  const label = String(value ?? "").trim().replace(/\\s+/g, " ");
  if (!label) return undefined;
  const direct = LIKERT_SCORE[label];
  if (direct !== undefined) return direct;
  const aliases: Record<string, number> = {
    "أوافق بشدة": 5, "أوافق جدا": 5, "أوافق جدًا": 5, "موافق جدا": 5, "موافق جدًا": 5,
    "أوافق": 4, "لا أوافق": 2, "غير موافق إطلاقا": 1, "غير موافق إطلاقًا": 1, "لا أوافق بشدة": 1,
  };
  return aliases[label];
}

/** متوسطات المحاور ونسب الموافقة من كل إجابة تحمل قيمة خماسية، بصرف النظر عن نوع عنصر السؤال. */
export function axisStats(questions: QQuestion[], rows: { answers: unknown }[]) {
  const map = new Map<string, number[]>();
  for (const q of questions) {
    if (q.type === "text") continue;
    const axis = q.axis?.trim() || "عام";
    const arr = map.get(axis) ?? [];
    for (const r of rows) {
      const answer = (r.answers as Record<string, unknown> | null)?.[q.id];
      const values = Array.isArray(answer) ? answer : [answer];
      for (const value of values) {
        const score = likertScore(value);
        if (score !== undefined) arr.push(score);
      }
    }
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

/** مكتبة أفكار إجرائية جاهزة لخطة التحسين حسب المحاور المعتمدة؛ تُدرج يدويًا ثم تُعدَّل بحسب نتائج كل استبانة. */
export const IDEA_LIBRARY: Record<string, { action: string; owner: string; indicator: string }[]> = {
  "القيادة المدرسية": [
    { action: "عقد اجتماع قيادي شهري لمراجعة مؤشرات الاستبانات واعتماد إجراءات التحسين وتوثيق القرارات", owner: "مدير المدرسة", indicator: "٤ اجتماعات موثقة خلال الفصل وإنجاز ٨٠٪ من قراراتها" },
    { action: "تفعيل نموذج مقترحات إلكتروني للمعلمين والإداريين مع الرد عليها خلال أسبوع", owner: "مدير المدرسة", indicator: "الرد على ١٠٠٪ من المقترحات خلال ٧ أيام" },
    { action: "توزيع المهام القيادية بمصفوفة صلاحيات واضحة ومتابعة تنفيذها شهريًا", owner: "مدير المدرسة", indicator: "مصفوفة معتمدة وتقرير متابعة شهري" },
  ],
  "البيئة التعليمية": [
    { action: "جولة أسبوعية لفحص نظافة الفصول والمرافق وسلامتها مع سجل ملاحظات ومعالجة فورية", owner: "وكيل الشؤون المدرسية", indicator: "معالجة ٩٠٪ من الملاحظات خلال ٤٨ ساعة" },
    { action: "توحيد معايير البيئة الصفية المحفزة (الزوايا التعليمية، اللوحات، العروض) وتطبيقها على الفصول", owner: "وكيل الشؤون التعليمية", indicator: "تطبيق المعايير على ٨٠٪ من الفصول بنهاية الفصل" },
    { action: "جدولة صيانة دورية للمرافق والوسائل التعليمية مع متابعة اكتمال الطلبات", owner: "وكيل الشؤون المدرسية", indicator: "إغلاق ٨٥٪ من طلبات الصيانة خلال أسبوع" },
  ],
  "الممارسات التعليمية": [
    { action: "زيارات صفية تبادلية بين المعلمين مع استمارة تغذية راجعة موحدة وجلسة تبادل خبرات شهرية", owner: "وكيل الشؤون التعليمية", indicator: "زيارتان لكل معلم مع توثيق التغذية الراجعة" },
    { action: "ورشة تطبيقية شهرية عن استراتيجيات التعلم النشط وتوظيفها في الدروس الأضعف أداءً", owner: "قائد المادة", indicator: "٤ ورش موثقة وتطبيق ملحوظ في الزيارات الصفية" },
    { action: "إعداد حزم تعليمية جاهزة (خطط وملفات وأوراق عمل) للمعايير الأضعف أداءً", owner: "قائد المادة", indicator: "حزمة لكل معيار ضعيف وتحسن ملحوظ في نتائجه" },
  ],
  "نواتج التعلم": [
    { action: "تحليل نتائج كل اختبار خلال أسبوع من اعتماده مع خطط معالجة فورية للمعايير الأضعف", owner: "وكيل الشؤون التعليمية", indicator: "خطة معالجة لكل معيار دون ٥٠٪ تحقق خلال أسبوع" },
    { action: "تفعيل مجموعات الدعم والإثراء حسب مستويات الطلاب في القراءة والكتابة والحساب", owner: "معلمو المواد", indicator: "ارتفاع متوسط نتائج الطلاب المستهدفين ١٠٪ على الأقل" },
    { action: "متابعة أسبوعية لنمو مهارات القراءة والكتابة بمؤشرات قياسية موحدة", owner: "وكيل الشؤون التعليمية", indicator: "سجل متابعة أسبوعي موثق لكل فصل" },
  ],
  "التقويم والمتابعة": [
    { action: "تفعيل تقويم تكويني قصير في نهاية كل حصة وتوثيق نتائجه في سجل المعلم", owner: "المعلمون", indicator: "توثيق ٨٠٪ من الحصص أسبوعيًا" },
    { action: "لوحة متابعة أسبوعية لمؤشرات التحصيل تُعرض على القيادة المدرسية", owner: "وكيل الشؤون التعليمية", indicator: "تحديث أسبوعي وقرار معالجة لكل مؤشر منخفض" },
    { action: "مراجعة الاختبارات وأوراق العمل قبل اعتمادها وفق مصفوفة مواصفات", owner: "قائد المادة", indicator: "اعتماد ١٠٠٪ من الأدوات بعد المراجعة" },
  ],
  "الشراكة المجتمعية": [
    { action: "تفعيل برنامج «أب داعم» بحضور أسبوعي لأولياء الأمور داخل المدرسة", owner: "وكيل شؤون الطلاب", indicator: "حضور ٢٠ ولي أمر أسبوعيًا على الأقل" },
    { action: "عقد شراكات مع جهات مجتمعية لتنفيذ برنامج شهري للطلاب", owner: "رائد النشاط", indicator: "برنامج شهري موثق باتفاقية ونشاط" },
    { action: "لقاء فصلي لأولياء الأمور لعرض نتائج الأبناء وخطط المعالجة", owner: "الموجه الطلابي", indicator: "نسبة حضور ٧٠٪ من أولياء الأمور" },
  ],
  "التحفيز والدافعية": [
    { action: "نظام نقاط وتكريم أسبوعي للمعلمين والطلاب مرتبط بمؤشرات الاستبانات", owner: "وكيل شؤون الطلاب", indicator: "تكريم أسبوعي موثق وارتفاع مؤشر الدافعية" },
    { action: "لوحة شرف شهرية للأقسام والمعلمين المتميزين", owner: "مدير المدرسة", indicator: "تحديث شهري ومشاركة مع المجتمع المدرسي" },
    { action: "رسائل تقدير شخصية للمعلمين عند كل إنجاز موثق", owner: "مدير المدرسة", indicator: "رسالتان على الأقل لكل معلم خلال الفصل" },
  ],
};
