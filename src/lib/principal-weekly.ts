export type WeeklyRow = { date?: string | null; name: string; kind: string; detail: string; subkind?: string; minutes?: number; substitute?: string | null; period?: number; teacher_id?: string; total?: number; signed?: number; due?: string };
export type WeeklyData = { attendance: WeeklyRow[]; performance: WeeklyRow[]; plans: WeeklyRow[]; students: WeeklyRow[]; note: string };
export const LATE_NAMES: Record<string, string> = { morning: 'تأخر صباحي', early_leave: 'خروج قبل نهاية الدوام', late_entry: 'تأخر دخول الحصة', early_exit: 'خروج قبل نهاية الحصة', missed_standby: 'عدم حضور الانتظار', missed_duty: 'عدم تفعيل المناوبة' };
export function completedWeek(today: string) {
  const d = new Date(`${today}T12:00:00Z`), dow = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - dow - (dow < 4 ? 7 : 0));
  return d.toISOString().slice(0, 10);
}
export function weekEnd(start: string) { const d = new Date(`${start}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 4); return d.toISOString().slice(0, 10); }
export function weeklySections(d: WeeklyData) {
  const count = (rows: WeeklyRow[], kind: string) => rows.filter(r => r.kind === kind).length;
  const subs = d.attendance.filter(r => r.kind === 'substitution');
  return [
    { title: 'الغياب والتأخر والانتظار', rows: d.attendance, metrics: [['وقائع غياب دون إجازة أو دورة', count(d.attendance, 'absence')], ['إجازات مسجلة', count(d.attendance, 'leave')], ['دورات تدريبية', count(d.attendance, 'training')], ['وقائع التأخر والخروج', count(d.attendance, 'lateness')], ['مجموع الدقائق المسجلة', d.attendance.reduce((n, r) => n + (r.minutes ?? 0), 0)], ['حصص الانتظار المطلوبة', subs.length], ['حصص بلا بديل مسجل', subs.filter(r => !r.substitute).length]] },
    { title: 'الزيارات وأداء المعلمين', rows: d.performance, metrics: [['زيارات صفية منفذة', count(d.performance, 'visit')], ['معلمون تمت زيارتهم', new Set(d.performance.filter(r => r.kind === 'visit').map(r => r.teacher_id)).size], ['تقييمات اعتمدت خلال الأسبوع', count(d.performance, 'review')], ['إجراءات تطوير مفتوحة عند الحفظ', count(d.performance, 'action')]] },
    { title: 'الخطط والمهام والتعاميم', rows: d.plans, metrics: [['بنود أنجزت خلال الأسبوع', count(d.plans, 'plan_done')], ['بنود متأخرة عند الحفظ', count(d.plans, 'plan_overdue')], ['تعاميم وخطابات الأسبوع', count(d.plans, 'circular')], ['توقيعات ناقصة لتعاميم الأسبوع', d.plans.reduce((n, r) => n + Math.max(0, (r.total ?? 0) - (r.signed ?? 0)), 0)]] },
    { title: 'النتائج وخطط الطلاب', rows: d.students, metrics: [['تحليلات نتائج الأسبوع', count(d.students, 'result')], ['خطط مرتبطة بالنتائج عند الحفظ', count(d.students, 'student_plan')], ['خطط فردية مستقلة جديدة', count(d.students, 'individual_plan')], ['حصر احتياج حصص جديد', count(d.students, 'session_need')]] },
  ];
}
export function weeklyDetail(r: WeeklyRow) {
  if (r.kind === 'lateness') return `${LATE_NAMES[r.subkind ?? ''] ?? 'تأخر'} — ${r.minutes ?? 0} دقيقة — ${r.detail}`;
  if (r.kind === 'substitution') return `انتظار الحصة ${r.period} — ${r.detail} — ${r.substitute ?? 'بلا بديل مسجل'}`;
  if (r.kind === 'circular') return `التوقيعات: ${r.signed ?? 0} / ${r.total ?? 0}`;
  const detail = r.detail.replace(/\brem\b/g, 'علاجية').replace(/\bsup\b/g, 'دعم').replace(/\benr\b/g, 'إثرائية').replace(/\bactive\b/g, 'نشطة').replace(/\bcompleted\b/g, 'مكتملة').replace(/\bdraft\b/g, 'مسودة').replace(/\bmidterm\b/g, 'المراجعة النصفية').replace(/\bfinal\b/g, 'التقييم النهائي');
  return `${r.kind === 'plan_done' ? 'منجز — ' : r.kind === 'plan_overdue' ? 'متأخر — ' : ''}${detail}`;
}