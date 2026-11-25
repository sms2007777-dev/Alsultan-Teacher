/** تبادل الزيارات الصفية: بنود النموذج الرسمي وقواعد الفصل الدراسي والمتابعة. */

export const VISIT_ITEMS = [
  "الأهداف واضحة ومحددة ومعلنة للطلاب.",
  "المحتوى مناسب للمرحلة ومرتبط بخرائط الطلاب",
  "تنوع الاستراتيجيات المستخدمة",
  "إشراك جميع الطلاب وتوزيع الفرص",
  "الانضباط الصفي والتحفيز الإيجابي",
  "استخدام الوسائل التعليمية بفعالية",
  "وجود تقييم قبلي / بنائي / ختامي",
  "توظيف نتائج التقييم الفوري خلال الدرس",
  "تفاعل الطلاب ووضوح أثر التعلم",
] as const;

export const VISIT_RATINGS = ["ممتاز", "جيد جدًا", "جيد", "لم ينفذ"] as const;
export type VisitRating = (typeof VISIT_RATINGS)[number];

export type VisitItem = { rating: VisitRating | null; note: string };
export const emptyVisitItems = (): VisitItem[] => VISIT_ITEMS.map(() => ({ rating: null, note: "" }));

export type VisitExchange = {
  id: string;
  visitor_teacher_id: string;
  visited_teacher_id: string;
  visit_date: string;
  subject: string;
  grade: string;
  section: string;
  period: number | null;
  lesson_topic: string;
  goal: string;
  items: VisitItem[];
  positives: string;
  recommendations: string;
  semester: number;
  academic_year: string;
  created_by: string | null;
  created_at: string;
};

/** بداية الفصل الثاني حسب التقويم المدرسي المعتمد في المنصة. */
export const SEMESTER2_START = "2027-01-17";

/** الفصل الدراسي من تاريخ الزيارة: قبل ١٧ يناير ٢٠٢٧ فصل أول، ومنه فصل ثانٍ. */
export function semesterFromDate(date: string): 1 | 2 {
  return date >= SEMESTER2_START ? 2 : 1;
}

/** الحد الأدنى المعتمد لزيارات كل معلم في الفصل الواحد. */
export const VISIT_TARGET_PER_SEMESTER = 2;

export type VisitFollowupRow = { teacher_id: string; full_name: string; count: number; done: boolean };

/** متابعة الفصل: عدد زيارات كل معلم كزائر وحالة تحقيق الحد الأدنى. */
export function visitFollowup(
  teachers: { id: string; full_name: string }[],
  visits: Pick<VisitExchange, "visitor_teacher_id" | "semester" | "academic_year">[],
  semester: number,
  year: string,
): VisitFollowupRow[] {
  const inScope = visits.filter((v) => v.semester === semester && v.academic_year === year);
  return teachers
    .map((t) => {
      const count = inScope.filter((v) => v.visitor_teacher_id === t.id).length;
      return { teacher_id: t.id, full_name: t.full_name, count, done: count >= VISIT_TARGET_PER_SEMESTER };
    })
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "ar"));
}
