export const COMMUNICATION_TYPES = {
  general: 'رسالة عامة', substitution: 'حصص الانتظار', duty: 'المناوبة اليومية', supervision: 'الإشراف', absence: 'الغياب', lateness: 'التأخر', permission: 'الاستئذان والانصراف المبكر', conduct: 'السلوك والمخالفات', recognition: 'الإنجازات وشهادات الشكر', circular: 'التعاميم والإعلانات', parent: 'استدعاء ولي الأمر', student_report: 'تقرير طالب', daily_report: 'التقرير اليومي', weekly_report: 'التقرير الأسبوعي', plan: 'الخطط والتحضير', growth: 'النمو المهني', evidence: 'الشواهد والملفات',
} as const;
export type CommunicationKind = keyof typeof COMMUNICATION_TYPES;
export type CommunicationRecipient = { person_key: string; full_name: string; phone: string; category: string; student_name: string; grade: string };
export const MESSAGE_STATES = { queued: 'بانتظار الفتح', opened: 'فُتح واتساب — الإرسال غير مؤكد', confirmed: 'أكّد المستخدم الإرسال', skipped: 'تم التخطي' } as const;
export type MessageState = keyof typeof MESSAGE_STATES;
export const TEMPLATE_FIELDS = ['اسم_المدرسة', 'اسم_الطالب', 'الصف', 'اسم_المعلم', 'التاريخ', 'اليوم', 'الحصة', 'المكان', 'التفاصيل'] as const;
export function normalizeWhatsAppPhone(raw: string, country = '966'): string | null {
  let digits = raw.replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[۰-۹]/g, c => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[^0-9]/g, '');
  const international = /^\s*(?:\+|00)/.test(raw);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (!international && /^05\d{8}$/.test(digits)) digits = '966' + digits.slice(1);
  else if (!international && /^5\d{8}$/.test(digits) && country === '966') digits = country + digits;
  else if (!international && digits.startsWith('0') && country !== '966') digits = country + digits.slice(1);
  if (digits.startsWith('966')) return /^9665\d{8}$/.test(digits) ? digits : null;
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}
export function displayPhone(phone: string | null | undefined): string {
  const digits = (phone ?? '').replace(/[^0-9]/g, '');
  if (/^(?:00)?9665\d{8}$/.test(digits)) return '0' + digits.slice(-9);
  if (/^5\d{8}$/.test(digits)) return '0' + digits;
  return phone ?? '';
}
export function preferWhatsAppWeb(): boolean {
  return typeof navigator !== 'undefined' && !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}
export function whatsAppLink(phone: string, message: string, country = '966', web = false) {
  const normalized = normalizeWhatsAppPhone(phone, country);
  if (!normalized) throw new Error('رقم الواتساب ناقص أو غير صحيح.');
  if (!message.trim()) throw new Error('أدخل نص الرسالة قبل فتح واتساب.');
  if (web) return `https://web.whatsapp.com/send?phone=${normalized}&text=${encodeURIComponent(message)}`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
const details: Record<CommunicationKind, string> = {
  general: '{التفاصيل}', substitution: 'نفيدكم بتكليفكم بحصة انتظار يوم {اليوم} {التاريخ}، الحصة {الحصة}، الفصل {الصف}.\n{التفاصيل}', duty: 'نفيدكم بتكليفكم بالمناوبة يوم {اليوم} {التاريخ} في {المكان}.\n{التفاصيل}', supervision: 'نفيدكم بتكليفكم بالإشراف يوم {اليوم} {التاريخ} في {المكان}.\n{التفاصيل}', absence: 'نفيدكم ببيان الغياب بتاريخ {التاريخ}:\n{التفاصيل}', lateness: 'نفيدكم ببيان التأخر بتاريخ {التاريخ}:\n{التفاصيل}', permission: 'بشأن الاستئذان والانصراف المبكر يوم {اليوم} {التاريخ}:\n{التفاصيل}', conduct: 'بشأن متابعة السلوك والمخالفات بتاريخ {التاريخ}:\n{التفاصيل}', recognition: 'يسرنا تقدير إنجازكم وجهودكم.\n{التفاصيل}', circular: 'نأمل الاطلاع على التعميم التالي:\n{التفاصيل}', parent: 'ولي أمر الطالب {اسم_الطالب}، الصف {الصف}، نأمل حضوركم يوم {اليوم} {التاريخ} إلى {المكان}.\n{التفاصيل}', student_report: 'ولي أمر الطالب {اسم_الطالب}، الصف {الصف}، نرفق لكم تقرير المتابعة بتاريخ {التاريخ}:\n{التفاصيل}', daily_report: 'تقرير المتابعة اليومية ليوم {اليوم} {التاريخ}:\n{التفاصيل}', weekly_report: 'تقرير المتابعة الأسبوعية بتاريخ {التاريخ}:\n{التفاصيل}', plan: 'بشأن الخطة الأسبوعية والتحضير بتاريخ {التاريخ}:\n{التفاصيل}', growth: 'بشأن النمو المهني بتاريخ {التاريخ}:\n{التفاصيل}', evidence: 'نشارككم الشواهد والملفات التالية:\n{التفاصيل}',
};
export function defaultTemplate(kind: CommunicationKind) { return `السلام عليكم ورحمة الله وبركاته\n${['parent', 'student_report'].includes(kind) ? '' : 'الأستاذ/ {اسم_المعلم}\n'}${details[kind]}\nشاكرين تعاونكم\n{اسم_المدرسة}`; }
export function renderCommunicationTemplate(template: string, values: Record<string, string>) { return template.replace(/\{([^{}]+)\}/g, (token: string, key: string) => values[key] ?? token); }
export function missingTemplateFields(message: string) { return [...new Set(Array.from(message.matchAll(/\{([^{}]+)\}/g), match => match[1] ?? '').filter(Boolean))]; }
export function nextQueuedMessage<T extends { status: string; sequence: number }>(messages: T[]) { return messages.filter(m => m.status === 'queued').sort((a,b) => a.sequence-b.sequence)[0] ?? null; }
export function mayTransitionMessage(from: MessageState, to: MessageState) { return (from === 'queued' && (to === 'opened' || to === 'skipped')) || (from === 'opened' && to === 'confirmed'); }
