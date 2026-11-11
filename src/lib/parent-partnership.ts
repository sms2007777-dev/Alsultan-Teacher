import { z } from 'zod';

export const PARTNERSHIP_FIELDS = ['التدريب ونقل الخبرات', 'التطوع وتنظيم الفعاليات', 'الصحة والسلامة', 'التقنية والابتكار', 'القراءة والثقافة', 'الرياضة والفنون', 'الخدمات والتجهيزات', 'الدعم العيني ورعاية البرامج', 'ربط المدرسة بجهات ومؤسسات', 'مجال آخر'] as const;
export const READINESS = { ready: 'مستعد للمشاركة وأرحب بالتواصل', explore: 'مهتم وأحتاج معرفة الفرص أولًا', later: 'أرغب بالمشاركة مستقبلًا', unavailable: 'لا أستطيع المشاركة حاليًا' } as const;
export const AVAILABILITY = ['ساعة أو ساعتان عند الحاجة', 'مشاركة في فعالية واحدة', 'مشاركة دورية حسب التنسيق', 'أحدد الوقت بعد معرفة الفرصة'] as const;
export const FORMATS = ['حضوريًا في المدرسة', 'عن بُعد', 'بالتنسيق مع جهة عملي أو مؤسستي', 'أي طريقة مناسبة بعد التنسيق'] as const;
export const BARRIERS = ['وضوح الفرصة والدور المطلوب', 'مرونة الوقت', 'التنسيق المسبق', 'المشاركة مع فريق', 'لا توجد عوائق حاليًا'] as const;
export const normalizeParentPhone = (value: string) => value.replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[۰-۹]/g, c => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[\s()-]/g, '').replace(/^\+?966/, '0').replace(/^00966/, '0');
export const parentPartnershipSchema = z.object({
  name: z.string().trim().min(2, 'اكتب اسم ولي الأمر').max(100),
  phone: z.string().transform(normalizeParentPhone).pipe(z.string().regex(/^05\d{8}$/, 'اكتب رقم جوال صحيحًا يبدأ بـ ٠٥')),
  experience: z.string().trim().min(2, 'اذكر خبرتك أو مهارتك، ولو كانت بسيطة').max(1000),
  fields: z.array(z.enum(PARTNERSHIP_FIELDS)).min(1, 'اختر مجالًا واحدًا على الأقل').max(PARTNERSHIP_FIELDS.length).refine(x => new Set(x).size === x.length),
  contribution: z.string().trim().min(2, 'اذكر المساهمة التي تناسبك').max(1000),
  readiness: z.enum(['ready', 'explore', 'later', 'unavailable']),
  availability: z.enum(AVAILABILITY),
  format: z.enum(FORMATS),
  enablers: z.array(z.enum(BARRIERS)).min(1, 'اختر ما يساعدك على المشاركة').max(BARRIERS.length).refine(x => new Set(x).size === x.length),
  idea: z.string().trim().max(1500),
  consent: z.literal(true, { errorMap: () => ({ message: 'يلزم الموافقة على استخدام بياناتك للتنسيق بشأن الشراكة' }) }),
});
export type ParentPartnership = z.output<typeof parentPartnershipSchema>;
export type ParentResponse = ParentPartnership & { id: string; created_at: string };
export function parentPartnershipAnalysis(rows: ParentResponse[]) {
  return {
    total: rows.length,
    ready: rows.filter(x => x.readiness === 'ready').length,
    interested: rows.filter(x => x.readiness === 'explore').length,
    later: rows.filter(x => x.readiness === 'later').length,
    fields: PARTNERSHIP_FIELDS.map(field => ({ field, count: rows.filter(x => x.fields.includes(field) && (x.readiness === 'ready' || x.readiness === 'explore')).length })),
  };
}
export function parentNextStep(row: ParentPartnership) {
  switch (row.readiness) {
    case 'ready': return `التواصل لتحديد فرصة في ${row.fields.join('، ')}؛ الوقت المناسب: ${row.availability}.`;
    case 'explore': return `إرسال فرصة واضحة في ${row.fields.join('، ')} ومناقشة الدور قبل تأكيد المشاركة.`;
    case 'later': return 'الاحتفاظ بالرغبة المستقبلية دون اعتباره شريكًا مستعدًا الآن.';
    case 'unavailable': return 'احترام عدم الاستعداد الحالي؛ لا يُدرج ضمن قائمة الراغبين الآن.';
  }
}