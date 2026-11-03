import type { SchoolCalendar } from './school-weeks';
/** التواريخ الميلادية قُرئت وراجعت بصريًا من ملف المستخدم؛ لا نعتمد OCR الهجري المشوه. */
export const REFERENCE_CALENDAR: SchoolCalendar = {
  first_week_start: '2026-08-23', total_weeks: 38, second_semester_start: '2027-01-17',
  holidays: [
    { start: '2026-09-23', end: '2026-09-24', label: 'اليوم الوطني' },
    { start: '2026-10-25', end: '2026-10-25', label: 'إجازة إضافية مطولة' },
    { start: '2026-11-20', end: '2026-11-29', label: 'إجازة الخريف والإجازة الإضافية' },
    { start: '2027-01-07', end: '2027-01-16', label: 'إجازة إضافية ومنتصف العام' },
    { start: '2027-02-21', end: '2027-02-22', label: 'يوم التأسيس' },
    { start: '2027-02-26', end: '2027-03-13', label: 'عيد الفطر' },
    { start: '2027-04-11', end: '2027-04-11', label: 'إجازة إضافية مطولة' },
    { start: '2027-05-07', end: '2027-05-22', label: 'عيد الأضحى' },
  ], week_overrides: {},
};