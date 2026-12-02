/** مركز التقارير المدرسية الذكي — تعريفات وتحليل بحت (بلا اتصال بقاعدة البيانات). */

export type Category = "students" | "teachers" | "programs" | "admin";
export const CATEGORIES: { id: Category; label: string }[] = [
  { id: "students", label: "تقارير الطلاب" },
  { id: "teachers", label: "تقارير المعلمين" },
  { id: "programs", label: "تقارير البرامج والأنشطة" },
  { id: "admin", label: "التقارير الإدارية" },
];

export type SourceKey =
  | "results" | "attendance" | "visits" | "pd" | "curriculum" | "recognition"
  | "remedial" | "meetings" | "circulars" | "delivery" | "assignments" | "grading";

export const SOURCES: { key: SourceKey; label: string; from: string }[] = [
  { key: "results", label: "نتائج الاختبارات والتحصيل", from: "تحليل النتائج" },
  { key: "remedial", label: "الخطط العلاجية والدعم", from: "تحليل النتائج" },
  { key: "attendance", label: "الغياب والتأخر", from: "الانضباط المدرسي" },
  { key: "visits", label: "الزيارات الصفية", from: "الزيارات الصفية" },
  { key: "grading", label: "تصحيح الكتب والواجبات", from: "أعمال المعلم" },
  { key: "curriculum", label: "تنفيذ المنهج", from: "أعمال المعلم" },
  { key: "pd", label: "النمو المهني والورش", from: "النمو المهني" },
  { key: "recognition", label: "التحفيز والتكريم", from: "التحفيز والتكريم" },
  { key: "meetings", label: "الاجتماعات واللقاءات", from: "اللجان ومجتمعات التعلم" },
  { key: "assignments", label: "التكليفات واللجان", from: "التكليفات واللجان" },
  { key: "delivery", label: "متابعة الإنجاز والتسليم", from: "الخطط والمتابعة والتقارير" },
  { key: "circulars", label: "التعاميم", from: "التعاميم" },
];

type T = { name: string; sources: SourceKey[] };
export const REPORT_TYPES: Record<Category, T[]> = {
  students: [
    { name: "تقرير المستوى التحصيلي للطلاب", sources: ["results"] },
    { name: "تقرير تحليل نتائج الاختبارات", sources: ["results"] },
    { name: "تقرير الطلاب المتفوقين", sources: ["results", "recognition"] },
    { name: "تقرير الطلاب المتعثرين دراسيًا", sources: ["results", "remedial"] },
    { name: "تقرير الغياب والتأخر الصباحي", sources: ["attendance"] },
    { name: "تقرير السلوك الإيجابي والمخالفات", sources: ["recognition"] },
    { name: "تقرير الخطط العلاجية والدعم", sources: ["remedial", "results"] },
    { name: "تقرير متابعة الحالات الفردية والجماعية", sources: ["remedial"] },
    { name: "تقرير المشاركات والمسابقات والإنجازات", sources: ["recognition"] },
    { name: "تقرير تطور مستوى الطالب خلال الفصل", sources: ["results"] },
  ],
  teachers: [
    { name: "تقرير متابعة تصحيح الكتب والواجبات", sources: ["grading"] },
    { name: "تقرير الأداء والإنجاز", sources: ["visits", "curriculum", "pd", "attendance", "grading"] },
    { name: "تقرير تنفيذ المنهج", sources: ["curriculum"] },
    { name: "تقرير الزيارات الصفية", sources: ["visits"] },
    { name: "تقرير النمو المهني والورش والدورات", sources: ["pd"] },
    { name: "تقرير أعمال المعلم والشواهد", sources: ["curriculum", "results", "remedial"] },
    { name: "تقرير المبادرات والممارسات التعليمية", sources: ["visits", "pd"] },
    { name: "تقرير نتائج الطلاب لكل معلم", sources: ["results"] },
    { name: "تقرير متابعة المعلمين للطلاب المتعثرين", sources: ["results", "remedial"] },
    { name: "تقرير الالتزام والانضباط", sources: ["attendance"] },
    { name: "تقرير اللجان والتكاليف المدرسية", sources: ["assignments", "meetings"] },
  ],
  programs: [
    { name: "تقرير تنفيذ البرامج والمبادرات", sources: ["pd", "delivery"] },
    { name: "تقرير المناسبات الوطنية والمدرسية", sources: [] },
    { name: "تقرير المسابقات والتحفيز والتكريم", sources: ["recognition"] },
    { name: "تقرير الشراكة المجتمعية", sources: [] },
    { name: "تقرير التوعية والإرشاد الطلابي", sources: [] },
    { name: "تقرير الاجتماعات واللقاءات", sources: ["meetings"] },
    { name: "تقرير الإنجاز ونسب التنفيذ", sources: ["delivery", "curriculum"] },
    { name: "تقرير الأثر والنتائج المحققة", sources: ["results", "delivery"] },
  ],
  admin: [
    { name: "التقرير الأسبوعي", sources: ["attendance", "visits", "curriculum"] },
    { name: "التقرير الشهري", sources: ["attendance", "visits", "curriculum", "pd"] },
    { name: "التقرير الفصلي", sources: ["results", "attendance", "visits", "curriculum", "pd", "recognition"] },
    { name: "تقرير إنجازات المدرسة", sources: ["delivery", "pd", "recognition", "results"] },
    { name: "تقرير متابعة التوصيات والتكليفات", sources: ["assignments", "delivery"] },
    { name: "تقرير مؤشرات الأداء المدرسي", sources: ["results", "attendance", "visits", "curriculum"] },
    { name: "تقرير الانضباط المدرسي", sources: ["attendance"] },
    { name: "التقرير الختامي للفصل الدراسي", sources: ["results", "attendance", "visits", "curriculum", "pd", "recognition", "meetings"] },
    { name: "التقرير السنوي الشامل", sources: SOURCES.map((s) => s.key) },
  ],
};

export const TEMPLATES = [
  { id: "royal", label: "ملكي (أزرق وذهبي)" },
  { id: "classic", label: "رسمي كلاسيكي" },
  { id: "green", label: "وزاري أخضر" },
  { id: "minimal", label: "بسيط أبيض" },
] as const;

export type Metric = { label: string; value: number; unit?: string };
/** نسبة يُحكم بها على القوة/التحسين. goodHigh=true تعني أن الارتفاع جيد. */
export type Rate = { label: string; pct: number; goodHigh: boolean };
export type Block = {
  key: SourceKey;
  title: string;
  count: number; // عدد السجلات المعتمد عليها
  metrics: Metric[];
  rates: Rate[];
  chart: { label: string; value: number }[];
  table?: { head: string[]; rows: (string | number)[][] };
  prevCount?: number | null;
};

export type Analysis = {
  strengths: string[];
  improvements: string[];
  warnings: string[];
  recommendations: string[];
  comparisons: string[];
};

const RECS: Record<SourceKey, string> = {
  grading: "إعادة متابعة المعلمين غير الملتزمين والملتزمين جزئيًا وتصحيح الملاحظات والتغذية الراجعة للطلاب.",
  results: "تفعيل خطط علاجية موجهة للطلاب دون الحد المستهدف ومتابعة أثرها في الاختبار التالي.",
  remedial: "متابعة تنفيذ الخطط العلاجية أسبوعيًا وتوثيق تقدم كل حالة.",
  attendance: "تعزيز الانضباط بمتابعة الحالات المتكررة والتواصل المبكر مع أصحابها.",
  visits: "تكثيف الزيارات التطويرية وتبادل الزيارات لنقل الممارسات المتميزة.",
  curriculum: "معالجة الدروس المتأخرة بخطة تعويضية زمنية محددة لكل معلم.",
  pd: "توجيه الاحتياج التدريبي لاستكمال الساعات والدورات المطلوبة.",
  recognition: "استمرار برامج التحفيز وربطها بمؤشرات قابلة للقياس.",
  meetings: "متابعة تنفيذ قرارات الاجتماعات وتوثيق نسب إنجازها.",
  assignments: "مراجعة التكليفات النشطة ومتابعة مخرجاتها دوريًا.",
  delivery: "متابعة البنود غير المنجزة مع المسؤولين وتحديد مواعيد نهائية.",
  circulars: "متابعة التوقيع والاطلاع على التعاميم من جميع المستهدفين.",
};

const pctTxt = (n: number) => `${Math.round(n)}٪`;

/** يحلل الكتل المحسوبة فقط — لا يختلق أرقامًا، ويُنبه عند غياب البيانات. */
export function analyze(blocks: Block[]): Analysis {
  const a: Analysis = { strengths: [], improvements: [], warnings: [], recommendations: [], comparisons: [] };
  for (const b of blocks) {
    if (b.count === 0) { a.warnings.push(`لا توجد بيانات مسجلة في «${b.title}» خلال الفترة المحددة.`); continue; }
    let weak = false;
    for (const r of b.rates) {
      if (!Number.isFinite(r.pct)) continue;
      const good = r.goodHigh ? r.pct >= 80 : r.pct <= 10;
      const bad = r.goodHigh ? r.pct < 60 : r.pct > 25;
      if (good) a.strengths.push(`${b.title}: ${r.label} ${pctTxt(r.pct)}.`);
      else if (bad) { a.improvements.push(`${b.title}: ${r.label} ${pctTxt(r.pct)}.`); weak = true; }
    }
    if (weak) a.recommendations.push(RECS[b.key]);
    if (b.prevCount != null) {
      const d = b.count - b.prevCount;
      a.comparisons.push(b.prevCount === 0
        ? `${b.title}: ${b.count} سجلًا في الفترة الحالية، ولا توجد سجلات في الفترة السابقة المماثلة.`
        : `${b.title}: ${b.count} مقابل ${b.prevCount} في الفترة السابقة (${d >= 0 ? "+" : ""}${d}).`);
    }
  }
  return a;
}

/** الفترة السابقة المماثلة في الطول. */
export function previousRange(from: string, to: string): { from: string; to: string } {
  const f = new Date(from + "T00:00:00Z"), t = new Date(to + "T00:00:00Z");
  const days = Math.round((t.getTime() - f.getTime()) / 86400000) + 1;
  const pt = new Date(f.getTime() - 86400000), pf = new Date(pt.getTime() - (days - 1) * 86400000);
  return { from: pf.toISOString().slice(0, 10), to: pt.toISOString().slice(0, 10) };
}

export const pct = (part: number, total: number) => (total > 0 ? (part / total) * 100 : NaN);
