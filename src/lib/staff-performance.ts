export type StaffGoal = {
  id: string; title: string; family: string; source: string; reference: string; source_url: string;
  weight: number; target: string; criterion: string; due_date: string; actual: string;
  score: number | null; evidence: string;
};
export type StaffCompetency = { id: string; title: string; behavior: string; weight: number; score: number | null; evidence: string };
export type StaffGrowth = { id: string; goal_id: string; title: string; training: string; application: string; supporter: string; due_date: string; effect: string; done: boolean };
export type StaffReview = {
  id?: string; staff_id: string; academic_year: string; period: string; job_title: string;
  goals: StaffGoal[]; competencies: StaffCompetency[]; growth: StaffGrowth[];
  objectives_share: number | null; strengths: string; improvements: string; feedback: string;
  status: string; updated_at?: string; approved_at?: string | null; acknowledged_at?: string | null; employee_comment?: string;
};
export const STAFF_PERIODS = { midterm: 'مراجعة منتصف الدورة', final: 'التقييم الختامي' };
export const STAFF_FAMILIES = ['المساعد الإداري والسكرتير', 'مسجل المعلومات', 'حارس المدرسة'];
const orgUrl = 'https://wikigulf.com/wp-content/uploads/2023/08/الدليل-التنظيمي-لمدارس-التعليم-العام-الاصدار-الرابع-pdf.pdf';
const procUrl = 'https://honasaudi.net/wp-content/uploads/2023/12/الدليل-الإجرائي-لمدارس-التعليم-العام-الإصدار-الرابع.pdf';
// These are measurable-objective headings derived from verified duties, not official evaluation wording or weights.
const duties: [string, string, number, string][] = [
  ['المساعد الإداري والسكرتير', 'تنفيذ الأعمال المكتبية وتنسيق الملفات والوثائق', 64, '٢'],
  ['المساعد الإداري والسكرتير', 'معالجة النصوص وإدخال البيانات واسترجاعها بدقة', 64, '٢'],
  ['المساعد الإداري والسكرتير', 'استلام وفرز وتوجيه الرسائل والطرود', 64, '٣'],
  ['المساعد الإداري والسكرتير', 'تبليغ تعليمات المدير للموظفين المعنيين', 64, '٤'],
  ['المساعد الإداري والسكرتير', 'تقديم الدعم للأعمال التنظيمية والإدارية اليومية', 64, '٥'],
  ['المساعد الإداري والسكرتير', 'تنظيم الاجتماعات وتوثيق محاضرها', 64, '٦'],
  ['المساعد الإداري والسكرتير', 'إعداد جداول أعمال الاجتماعات ونشرها', 64, '٧'],
  ['المساعد الإداري والسكرتير', 'جمع وتنظيم المعلومات اللازمة للتقارير', 64, '٨'],
  ['المساعد الإداري والسكرتير', 'إعداد التقارير الإلكترونية والورقية المطلوبة', 64, '٩'],
  ['المساعد الإداري والسكرتير', 'تجهيز ملفات الطلاب المستجدين والمنقولين واستكمال وثائقها', 64, '١٠'],
  ['المساعد الإداري والسكرتير', 'تسجيل وتسليم العهد واستلامها بنهاية العام', 64, '١١'],
  ['المساعد الإداري والسكرتير', 'تنظيم ملفات الموظفين وتحديث مستجداتها', 64, '١١'],
  ['المساعد الإداري والسكرتير', 'حصر حضور وتأخر وغياب الطلاب', 64, '١٢'],
  ['المساعد الإداري والسكرتير', 'تنظيم المستودع وحفظ المواد والتجهيزات والكتب', 64, '١٣'],
  ['المساعد الإداري والسكرتير', 'التواصل مع أولياء الأمور بشأن تأخر الطلاب وغيابهم', 64, '١٤'],
  ['المساعد الإداري والسكرتير', 'تنفيذ المناوبة والإشراف وفق الجدول المعتمد', 64, '١٥'],
  ['مسجل المعلومات', 'تسجيل وحفظ بيانات المدرسة في الأنظمة المعتمدة', 66, '٢'],
  ['مسجل المعلومات', 'مساندة تسجيل طلاب الصف الأول عند تعذر تسجيل ولي الأمر', 66, '٣'],
  ['مسجل المعلومات', 'رصد تأخر وغياب الموظفين في البرنامج المعتمد', 66, '٤'],
  ['مسجل المعلومات', 'رصد تأخر وغياب الطلاب اليومي في البرنامج المعتمد', 66, '٥'],
  ['مسجل المعلومات', 'تجهيز البيانات الإلكترونية للطلاب الخريجين', 66, '٦'],
  ['مسجل المعلومات', 'تحديث معلومات وبيانات المدرسة إلكترونياً', 66, '٧'],
  ['مسجل المعلومات', 'طباعة بيانات تسجيل المستجدين ومعالجة مشكلات التسجيل', 66, '٨'],
  ['مسجل المعلومات', 'استخراج النتائج والإحصاءات والبيانات المطلوبة', 66, '٩'],
  ['مسجل المعلومات', 'متابعة احتياجات الحاسب والتنسيق للدعم الفني', 66, '١٠'],
  ['مسجل المعلومات', 'تعبئة بيانات التجهيزات المدرسية إلكترونياً', 66, '١١'],
  ['مسجل المعلومات', 'تنفيذ المناوبة والإشراف المسند وفق الجدول المعتمد', 66, '١٢'],
  ['حارس المدرسة', 'فتح وإغلاق المدرسة والتحقق من خلوها بعد الانصراف', 68, '١'],
  ['حارس المدرسة', 'حراسة المبنى والمحافظة على محتوياته', 68, '٢ و٧'],
  ['حارس المدرسة', 'ضبط الدخول والخروج وفق الأذونات الرسمية', 68, '٣'],
  ['حارس المدرسة', 'الإبلاغ عن الطوارئ وفق الآلية المعتمدة', 68, '٤'],
  ['حارس المدرسة', 'متابعة عمال النظافة والصيانة أثناء عملهم', 68, '٥'],
  ['حارس المدرسة', 'التحقق من إغلاق النوافذ والمياه وإطفاء الأجهزة بعد الدوام', 68, '٦'],
  ['حارس المدرسة', 'فتح المبنى خارج الدوام بعد موافقة الإدارة', 68, '٨'],
];
const procedures: [string, string, number, string][] = [
  ['المساعد الإداري والسكرتير', 'قيد المراسلات الواردة وعرضها للتوجيه وحفظها', 29, 'البريد الوارد ١/٥'],
  ['المساعد الإداري والسكرتير', 'متابعة المراسلات التي تتطلب ردوداً', 29, 'البريد الوارد ٩/١/٥'],
  ['المساعد الإداري والسكرتير', 'قيد الصادر وتوثيق رقمه وتاريخه ومرفقاته', 29, 'البريد الصادر ١–٣/٢/٥'],
  ['المساعد الإداري والسكرتير', 'حفظ نسخ الصادر وتوثيق تسليمه وتوقيع المستلم', 30, 'البريد الصادر ٧–٨/٢/٥'],
  ['المساعد الإداري والسكرتير', 'استلام ملف الطالب والتحقق من استكمال بياناته', 15, 'القبول والتسجيل ١٢/١/٥'],
  ['مسجل المعلومات', 'رصد تأخر الموظفين في النظام الحاسوبي', 31, 'متابعة العمل الرسمي ٤/٢/٥'],
  ['مسجل المعلومات', 'استخراج قوائم الغياب الشهرية والسنوية بعد رصد القرارات', 32, 'متابعة العمل الرسمي ١٣/٣/٥'],
  ['مسجل المعلومات', 'تثبيت وقت الاستئذان والعودة في النظام المعتمد', 33, 'متابعة العمل الرسمي ٢/٤/٥'],
  ['المساعد الإداري والسكرتير', 'حصر الطلاب المتأخرين والتواصل مع أولياء أمورهم', 34, 'متابعة تأخر الطلاب ١–٢/١/٥'],
  ['المساعد الإداري والسكرتير', 'حصر الطلاب الغائبين وإشعار أولياء أمورهم', 35, 'متابعة غياب الطلاب ١–٢/٣/٥'],
];
export const STAFF_GOAL_BANK: StaffGoal[] = [
  ...duties.map(([family, title, page, task], i) => ({ id: `org-${i + 1}`, family, title, source: 'الدليل التنظيمي ١٤٤٢هـ — نسخة منشورة خارج موقع الوزارة', reference: `ص ${page}، المهمة ${task}`, source_url: orgUrl })),
  ...procedures.map(([family, title, page, task], i) => ({ id: `proc-${i + 1}`, family, title, source: 'الدليل الإجرائي — الإصدار الرابع ١٤٤٠–١٤٤١هـ — نسخة منشورة خارج موقع الوزارة', reference: `ص ${page}، ${task}`, source_url: procUrl })),
].map(g => ({ ...g, weight: 0, target: '', criterion: '', due_date: '', actual: '', score: null, evidence: '' }));
export function defaultStaffCompetencies(): StaffCompetency[] {
  return [
    ['responsibility', 'المسؤولية والموثوقية', 'إتمام العمل ومتابعته والإبلاغ عن العوائق', 25],
    ['communication', 'التواصل وخدمة المستفيد', 'وضوح الرد وحسن التعامل والتوجيه الصحيح', 20],
    ['teamwork', 'العمل الجماعي', 'التعاون وتسليم المعلومات اللازمة للزملاء', 20],
    ['confidentiality', 'السرية والالتزام بالإجراءات', 'حماية الوثائق والتقيد بالصلاحيات', 20],
    ['learning', 'المبادرة والتعلم', 'اقتراح تحسين مفيد وتطبيق مهارة جديدة', 15],
  ].map(([id, title, behavior, weight]) => ({ id: String(id), title: String(title), behavior: String(behavior), weight: Number(weight), score: null, evidence: '' }));
}
export function supportingStaff(position: string): boolean {
  return !/(مدير|وكيل|موجه|موجّه|رائد|معلم|محضر|مصادر)/.test(position) && /(إداري|اداري|سكرتير|كاتب|ناسخ|مسجل|حارس|خدمات)/.test(position);
}
export function weightTotal(rows: { weight: number }[]) { return Math.round(rows.reduce((sum, r) => sum + r.weight, 0) * 100) / 100; }
export function staffWeightedScore(rows: { weight: number; score: number | null }[]): number | null {
  if (!rows.length || Math.abs(weightTotal(rows) - 100) > .001 || rows.some(r => r.weight <= 0 || r.score == null || ![1, 2, 3, 4, 5].includes(r.score))) return null;
  return Math.round(rows.reduce((sum, r) => sum + r.weight * (r.score ?? 0), 0)) / 100;
}
export function combinedStaffScore(r: StaffReview): number | null {
  const goals = staffWeightedScore(r.goals), competencies = staffWeightedScore(r.competencies);
  if (r.objectives_share == null || r.objectives_share < 0 || r.objectives_share > 100 || goals == null || competencies == null) return null;
  return Math.round((goals * r.objectives_share + competencies * (100 - r.objectives_share))) / 100;
}
export function staffApprovalErrors(r: StaffReview): string[] {
  const errors: string[] = [];
  if (!r.goals.length) errors.push('اختر أهداف الموظف');
  if (!r.competencies.length) errors.push('أكمل الجدارات');
  if (weightTotal(r.goals) !== 100) errors.push('مجموع أوزان الأهداف يجب أن يكون ١٠٠٪');
  if (weightTotal(r.competencies) !== 100) errors.push('مجموع أوزان الجدارات يجب أن يكون ١٠٠٪');
  if (r.goals.some(g => !g.target.trim() || !g.criterion.trim() || !g.due_date || !g.evidence.trim())) errors.push('أكمل المستهدف ومعيار القياس والموعد والشاهد لكل هدف');
  if (staffWeightedScore(r.goals) == null || staffWeightedScore(r.competencies) == null) errors.push('أكمل الدرجات والأوزان للأهداف والجدارات');
  if (r.competencies.some(c => !c.evidence.trim())) errors.push('أكمل شواهد الجدارات');
  return errors;
}
export function staffDevelopmentNeeds(r: StaffReview) {
  return [...r.goals, ...r.competencies].filter(row => row.score != null && row.score <= 3);
}
export function newStaffReview(staff_id: string, job_title: string, academic_year = '1448', period = 'midterm'): StaffReview {
  return { staff_id, job_title, academic_year, period, goals: [], competencies: defaultStaffCompetencies(), growth: [], objectives_share: null, strengths: '', improvements: '', feedback: '', status: 'draft' };
}