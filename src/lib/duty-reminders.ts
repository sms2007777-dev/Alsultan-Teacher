export type ReminderKind = 'duty' | 'supervision' | 'substitution';
export type Person = { id: string; name: string; phone: string | null; isStaff: boolean };
export type Holiday = { start: string; end: string; label: string };
export type Reminder = { key: string; personId: string; name: string; phone: string | null; kind: ReminderKind; details: string };
export const REMINDER_TITLES: Record<ReminderKind, string> = { duty: 'المناوبة', supervision: 'الإشراف', substitution: 'حصة انتظار' };
const DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
export const dayName = (date: string) => DAY_NAMES[weekday(date)] ?? '';
/** Friday, Saturday and saved calendar holidays block reminders; returns the holiday name. */
export function holidayOn(date: string, holidays: Holiday[]): string | null {
  const d = weekday(date);
  if (d === 5) return 'الجمعة';
  if (d === 6) return 'السبت';
  return holidays.find(h => h.start <= date && date <= h.end)?.label ?? null;
}
export function buildReminders(input: {
  date: string; holidays: Holiday[]; absentIds: Set<string>; people: Map<string, Person>;
  duty: { person_id: string; person_name: string; status?: string | null }[];
  supervision: { day: number; person_id: string; person_name: string; location: string | null }[];
  substitutions: { period: number; substitute_teacher_id: string | null; substitute_staff_id: string | null; grade: string | null; section: string | null; subject: string | null }[];
}): Reminder[] {
  if (holidayOn(input.date, input.holidays)) return [];
  const out: Reminder[] = [];
  const push = (id: string, fallback: string, kind: ReminderKind, details: string) => {
    if (input.absentIds.has(id)) return;
    const p = input.people.get(id);
    out.push({ key: `${kind}:${id}:${out.length}`, personId: id, name: p?.name ?? fallback, phone: p?.phone ?? null, kind, details });
  };
  for (const r of input.duty) push(r.person_id, r.person_name, 'duty', 'مناوبة نهاية الدوام');
  const d = weekday(input.date);
  for (const r of input.supervision.filter(s => s.day === d)) push(r.person_id, r.person_name, 'supervision', `إشراف الفسحة${r.location ? ` في ${r.location}` : ''}`);
  for (const s of input.substitutions) {
    const id = s.substitute_teacher_id ?? s.substitute_staff_id;
    if (id) push(id, '', 'substitution', `الحصة ${s.period}${s.subject ? ` (${s.subject})` : ''}${s.grade ? ` — ${s.grade}${s.section ? `/${s.section}` : ''}` : ''}`);
  }
  return out;
}
export function reminderMessage(r: Reminder, date: string) {
  return `السلام عليكم ورحمة الله وبركاته\nالأستاذ/ ${r.name}\nتذكير بتكليفكم بـ${REMINDER_TITLES[r.kind]} يوم ${dayName(date)} ${date}:\n${r.details}\nشاكرين تعاونكم`;
}
