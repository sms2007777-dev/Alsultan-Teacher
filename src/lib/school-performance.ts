import { PERF_ELEMENTS } from './teacher-performance';

export const SCHOOL_PERFORMANCE_SOURCE = 'https://moe.gov.sa/media/uploads/19/193f6dcdea50d6dcfb28aef8a14434f64df8b2c4f628c7f8c0303345bdcc4b49.pdf';
export const SCHOOL_PERFORMANCE_SOURCE_LABEL = 'الدليل الإرشادي لإدارة الأداء الوظيفي لشاغلي الوظائف التعليمية — الإصدار الثاني';
export type SchoolElement = { id: string; name: string; weight: number };
const items = (rows: [string, number][]): SchoolElement[] => rows.map(([name, weight], index) => ({ id: `e${index + 1}`, name, weight }));
const common = ['أداء الواجبات الوظيفية', 'التفاعل مع المجتمع المهني', 'التفاعل مع أولياء الأمور'];
const leadership = (principal: boolean): SchoolElement[] => items([
  ...common.map(name => [name, 5] as [string, number]),
  ['مرن وقادر على تنفيذ أعماله في ظل ظروف العمل المختلفة', 5],
  ['يدعم ويشارك في المبادرات النوعية', principal ? 5 : 10],
  ['يتخذ إجراءات تربوية تحقق الانضباط المدرسي', 5],
  ['يدير الموارد في المدرسة بكفاءة', 5],
  [principal ? 'يعد خطة للتطوير المهني' : 'يشارك في إعداد خطة للتطوير المهني', 5],
  ['يقدم التغذية الراجعة ويتابع تحقق مؤشرات الأداء الوظيفي', 5],
  ['يدعم تنفيذ برامج التطوير المهني', 5], ['يقيم أداء منسوبي المدرسة', 5],
  ['ينفذ إجراءات علمية لتحسين نتائج التعلم', 5],
  ['يسهم في تحسين مستوى أداء المدرسة', principal ? 10 : 5],
  [principal ? 'يعد الخطط المدرسية اللازمة' : 'يشارك في إعداد الخطط المدرسية اللازمة', 5],
  ['يتابع تنفيذ الخطط المدرسية بمختلف أنواعها', 5],
  ['يهيئ الفرص والإمكانات الداعمة لمشاركة الطلاب في الأنشطة الصفية وغير الصفية', 5],
  ['يوظف المنصات الرقمية وتطبيقاتها المعتمدة في دعم عمليات التعليم والتعلم', 5],
  ['يتابع تعزيز السلوك الإيجابي للطلاب', 5], ['يهيئ بيئة مدرسية آمنة ومحفزة على التعلم', 5],
]);
const assignedTeacher = PERF_ELEMENTS.map((e, i) => ({ id: e.id, name: e.name, weight: i < 3 ? 10 : 5 }));
export const SCHOOL_MODELS = {
  deputy: { title: 'وكيل المدرسة', page: 49, elements: leadership(false) },
  principal: { title: 'مدير المدرسة', page: 50, elements: leadership(true) },
  counselor: { title: 'الموجه الطلابي', page: 42, elements: items([
    [common[0] ?? '', 20], [common[1] ?? '', 5], [common[2] ?? '', 5],
    ['يقدم التدخلات المناسبة لتعزيز الانضباط', 5], ['تقديم برامج تربوية لتعزيز دافعية الطلبة للتعلم', 5],
    ['إعداد خطة لبرامج التوجيه الطلابي', 10], ['يصنف الحالات ويقدم برامج الدعم المناسبة', 10],
    ['يعزز القيم والسلوكيات للمتعلمين', 10], ['يقدم التدخلات النفسية والاجتماعية', 10],
    ['يساعد المتعلمين على التخطيط المهني والتعليمي', 5], ['يعزز التفوق الدراسي', 5],
    ['يقدم تدخلات تربوية للمتأخرين دراسيًا والمعيدين', 5], ['توعية المتعلمين وأولياء أمورهم بقواعد السلوك والمواظبة', 5],
  ]) },
  teacher_activity: { title: 'معلم مسند له نشاط طلابي', page: 26, elements: [...assignedTeacher, ...items([
    ['إعداد خطة مزمنة ومعتمدة لبرامج وفعاليات النشاط الطلابي', 10], ['تهيئة البيئة المدرسية للبرامج والأنشطة الطلابية', 5],
    ['يدعم المتعلمين وفق احتياجاتهم وميولهم للأنشطة', 5], ['يحفز المتعلمين على المشاركة في الأنشطة المدرسية', 10],
  ]).map(e => ({ ...e, id: `activity_${e.id}` }))] },
  teacher_health: { title: 'معلم مسند له توجيه صحي', page: 29, elements: [...assignedTeacher, ...items([
    ['تنفيذ الخطة المشتركة للبرامج الصحية المدرسية', 15], ['حصر الحالات الصحية للمتعلمين', 5], ['تهيئة البيئة الصحية المدرسية', 10],
  ]).map(e => ({ ...e, id: `health_${e.id}` }))] },
  lab: { title: 'محضر المختبر', page: 38, elements: items([
    ...common.map(name => [name, 10] as [string, number]), ['التنويع في استراتيجيات التدريس', 10], ['تحسين نتائج المتعلمين', 10],
    ['يعد خطة يومية لأنشطة المختبر', 5], ['المعرفة بالأسس والمفاهيم الفنية', 5], ['يوفر المستلزمات اللازمة لأداء التجارب العلمية', 5],
    ['يلتزم بسياسات وإجراءات السلامة المهنية', 5], ['يحضر ويجهز المختبر', 5],
    ['تهيئة وتسليم الأجهزة المطلوبة للمعلمين وتخزينها بطريقة سليمة', 5],
    ['يعد تقرير أنشطة ومهام المختبر الأسبوعية', 10], ['يعد تقارير دورية عن حالة الأجهزة والمعدات', 10],
  ]) },
  kindergarten: { title: 'معلمة رياض الأطفال', page: 32, elements: items([
    [common[0] ?? '', 10], [common[1] ?? '', 5], [common[2] ?? '', 5],
    ['التنويع في استراتيجيات التدريس', 5], ['تحسين نتائج المتعلمين', 5], ['إعداد خطة شاملة وتفصيلية للأنشطة', 5],
    ['تصميم خبرات تعلم مرنة ومبتكرة', 5], ['توظيف تقنيات ووسائل التعلم المناسبة', 5], ['التمكن من المادة العلمية', 5],
    ['استخدام استراتيجيات تدريس فاعلة ومتنوعة', 5], ['إشراك الأسرة في خطط النمو والتعلم', 5],
    ['تهيئة بيئة تعلمية آمنة ومعززة للتطور النمائي والتعلم', 5], ['توفير فرص متنوعة لدعم التفاعلات في بيئة التعلم', 5],
    ['تقوّم تعلم المتعلمين وتتابع تقدمهم بانتظام', 5], ['تستثمر نتائج التقويم في تعزيز النمو والتعلم', 5],
    ['تشرك الأسرة في نتائج التقويم', 5], ['تدعم تحقيق مستويات الأداء المستهدفة لكل متعلم', 5],
    ['تدعم مهارات المستقبل لدى المتعلمين', 5], ['تدعم اكتساب المتعلمين القيم والمبادئ والاتجاهات', 5],
  ]) },
} satisfies Record<string, { title: string; page: number; elements: SchoolElement[] }>;
export type SchoolModelId = keyof typeof SCHOOL_MODELS;
export type SchoolPerson = { person_key: string; user_id: string | null; full_name: string; job_title: string; is_teacher: boolean };
export function eligibleSchoolModel(person: SchoolPerson, model: SchoolModelId) {
  const title = person.job_title;
  switch (model) {
    case 'deputy': return /وكيل/.test(title);
    case 'counselor': return /موجه طلابي|الموجه الطلابي|مرشد طلابي/.test(title);
    case 'lab': return /محضر.*مختبر/.test(title);
    case 'kindergarten': return /رياض الأطفال|رياض اطفال/.test(title);
    case 'teacher_activity': return person.is_teacher && /رائد.*نشاط|نشاط طلابي|النشاط الطلابي/.test(title);
    case 'teacher_health': return person.is_teacher && /توجيه صحي|موجه صحي|الموجه الصحي/.test(title);
    case 'principal': return /مدير المدرسة/.test(title) && !/وكيل/.test(title);
  }
}
export function schoolWeightedScore(elements: SchoolElement[], scores: Record<string, number>): number | null {
  if (!elements.length || elements.reduce((s, e) => s + e.weight, 0) !== 100) return null;
  let total = 0;
  for (const e of elements) {
    const score = scores[e.id];
    if (score === undefined || !Number.isInteger(score) || score < 1 || score > 5) return null;
    total += score * e.weight;
  }
  return Math.round(total) / 100;
}
export type SchoolReview = { id: string; person_key: string; model: SchoolModelId; academic_year: string; period: string; elements: SchoolElement[]; scores: Record<string, number>; notes: Record<string, string>; strengths: string; improvements: string; feedback: string; status: 'draft' | 'approved'; updated_at: string };