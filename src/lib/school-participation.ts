import { z } from 'zod';

export const AUDIENCES = ['المعلمون', 'أولياء الأمور', 'الطلاب', 'الإداريون', 'الجميع'] as const;
export const KINDS = ['اقتراح', 'فكرة', 'ملاحظة', 'بند اجتماع', 'توصية', 'رأي', 'مبادرة', 'احتياج', 'مشاركة في خطة', 'نوع مخصص'] as const;
export const STATES = ['جديدة', 'قيد الدراسة', 'تم اعتمادها', 'تم التنفيذ', 'غير مناسبة'] as const;
export const TEMPLATES = [
  ['المشاركة في إعداد الخطة التشغيلية', 'مشاركة في خطة', 'شارك الأولويات والأعمال التي تقترح تضمينها في الخطة التشغيلية.', 'الجميع'],
  ['اقتراح المبادرات والبرامج المدرسية', 'مبادرة', 'اكتب فكرة المبادرة وأهدافها والفئة المستفيدة منها.', 'الجميع'],
  ['جمع بنود الاجتماعات من المعلمين', 'بند اجتماع', 'اكتب البند الذي ترغب في مناقشته وأهميته.', 'المعلمون'],
  ['جمع توصيات الاجتماعات ومخرجاتها', 'توصية', 'شارك توصية واضحة وخطوة عملية مقترحة لتنفيذها.', 'المعلمون'],
  ['الملاحظات والاقتراحات التطويرية', 'اقتراح', 'شارك ملاحظتك ومقترحك للتطوير.', 'الجميع'],
  ['احتياجات المعلمين والصعوبات التي تواجههم', 'احتياج', 'اكتب احتياجك أو الصعوبة وما قد يساعد في معالجتها.', 'المعلمون'],
  ['استطلاع آراء أولياء الأمور', 'رأي', 'يسعدنا الاستماع لرأيك ومقترحاتك لتحسين تجربة أبنائنا.', 'أولياء الأمور'],
  ['مقترحات تحسين البيئة المدرسية', 'اقتراح', 'شارك مقترحًا لتحسين البيئة المدرسية وتجربة الطلاب.', 'الجميع'],
  ['أفكار التطوير المهني والتدريب', 'فكرة', 'اقترح موضوعًا أو تجربة للتطوير المهني والتدريب.', 'المعلمون'],
  ['مقترحات تحسين التحصيل الدراسي ونتائج الطلاب', 'اقتراح', 'شارك إجراءً مقترحًا لتحسين تعلم الطلاب ونتائجهم.', 'المعلمون'],
  ['المشاركة في إعداد خطط التحسين', 'مشاركة في خطة', 'شارك فرصة تحسين وخطوة مقترحة لمعالجتها.', 'الجميع'],
  ['تقييم البرامج والفعاليات بعد تنفيذها', 'رأي', 'اكتب ما نجح في البرنامج وما تقترح تحسينه.', 'الجميع'],
  ['استقبال المبادرات التطوعية', 'مبادرة', 'شارك فكرة عمل تطوعي وطريقة المساهمة فيه.', 'الجميع'],
  ['مقترحات تعزيز الانضباط والسلوك الإيجابي', 'اقتراح', 'اكتب مقترحًا لدعم الانضباط والسلوك الإيجابي.', 'الجميع'],
  ['استقبال ملاحظات المستفيدين والشكاوى', 'ملاحظة', 'صف ملاحظتك بوضوح دون تضمين معلومات حساسة غير لازمة.', 'الجميع'],
  ['صندوق مفتوح', 'فكرة', '', 'الجميع'],
] as const;
export const boxSchema = z.object({
  title: z.string().trim().min(2, 'اكتب عنوان الصندوق').max(200),
  description: z.string().trim().max(2000),
  audience: z.enum(AUDIENCES), kind: z.enum(KINDS), custom_kind: z.string().trim().max(100),
  starts_at: z.string().datetime({ offset: true }), ends_at: z.string().datetime({ offset: true }), is_open: z.boolean(),
  name_mode: z.enum(['optional', 'required', 'anonymous']),
  school_name: z.string().trim().min(2, 'اكتب اسم المدرسة').max(200),
  school_logo: z.string().max(450000).refine(v => !v || /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(v), 'اختر صورة شعار صالحة'),
}).refine(v => Date.parse(v.ends_at) > Date.parse(v.starts_at), { message: 'نهاية الاستقبال يجب أن تكون بعد بدايته', path: ['ends_at'] })
  .refine(v => v.kind !== 'نوع مخصص' || Boolean(v.custom_kind), { message: 'اكتب نوع المشاركة المخصص', path: ['custom_kind'] });
export const submissionSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), submissionId: z.string().uuid(), name: z.string().trim().max(100), body: z.string().trim().min(2, 'اكتب مشاركتك').max(5000), website: z.string().max(100).default('') });
export type BoxInput = z.infer<typeof boxSchema>;
export type Box = BoxInput & { id: string; token: string; updated_at: string; created_at: string };
export type Participation = { id: string; box_id: string; name: string; body: string; category: string; internal_note: string; status: typeof STATES[number]; created_at: string; updated_at: string };
export function receptionState(box: Pick<BoxInput, 'is_open' | 'starts_at' | 'ends_at'>, now = Date.now()) {
  if (!box.is_open) return 'مغلق';
  if (now < Date.parse(box.starts_at)) return 'لم يبدأ';
  if (now >= Date.parse(box.ends_at)) return 'منتهي';
  return 'مفتوح';
}
export function processedCount(rows: Pick<Participation, 'status'>[]) { return rows.filter(r => ['تم اعتمادها', 'تم التنفيذ', 'غير مناسبة'].includes(r.status)).length; }
export function participationReportRows(rows: Participation[], boxId: string) {
  return rows.filter(row => row.box_id === boxId).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}