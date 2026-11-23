export type HadouriPerson = { id: string; full_name: string; staff: boolean; role: string; national_id: string };
export type HadouriShift = { active_season: string; summer_start: string; winter_start: string; summer_from: string | null; winter_from: string | null };
export type HadouriDraft = { key: string; source: string; page: number; personKey: string; status: 'present' | 'absent' | ''; arrival: string; excluded: boolean; reviewed: boolean };
export type HadouriSaved = { person_id: string; is_staff: boolean; status: string; arrival_time: string | null; minutes: number };
export type HadouriAbsence = { teacher_id: string; excused: boolean; excuse_note: string; leave_uploaded: boolean };
export type HadouriLate = { teacher_id: string; minutes: number; event_time: string | null; excused: boolean };
export type HadouriState = { teacher_absences: HadouriAbsence[]; staff_absences: HadouriAbsence[]; teacher_lateness: HadouriLate[]; staff_lateness: HadouriLate[]; entries: HadouriSaved[]; shift: HadouriShift | null };
export const personKey = (p: Pick<HadouriPerson, 'id' | 'staff'>) => `${p.staff ? 'staff' : 'teacher'}:${p.id}`;
export function latinDigits(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c) >= 0 ? '٠١٢٣٤٥٦٧٨٩'.indexOf(c) : '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));
}
export function normalizeHadouriName(value: string) {
  return value.normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640\u200e\u200f]/g, '').replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').trim();
}
export function parseArrival(value: string): string | null {
  const text = latinDigits(value).trim();
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(ص|م|AM|PM)?$/i.exec(text);
  if (!m) return null;
  let hour = Number(m[1]); const minute = Number(m[2]); const seconds = Number(m[3] ?? 0); const meridiem = m[4]?.toUpperCase();
  if (minute > 59 || seconds > 59 || hour > 23) return null;
  if (meridiem) { if (hour < 1 || hour > 12) return null; hour %= 12; if (meridiem === 'م' || meridiem === 'PM') hour += 12; }
  // Attendance uses whole-minute clock values, exactly as the existing register.
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
export function shiftForDate(shift: HadouriShift, date: string) {
  let season = shift.active_season;
  if (shift.summer_from && shift.winter_from) {
    season = shift.summer_from < shift.winter_from
      ? (date >= shift.summer_from && date < shift.winter_from ? 'summer' : 'winter')
      : (date >= shift.winter_from && date < shift.summer_from ? 'winter' : 'summer');
  }
  const start = parseArrival(season === 'summer' ? shift.summer_start : shift.winter_start);
  if (!start) throw new Error('بداية الدوام غير صالحة؛ صحح إعدادات الدوام أولًا');
  return { season, start };
}
export function morningMinutes(arrival: string, start: string) {
  const a = parseArrival(arrival), s = parseArrival(start);
  if (!a || !s) throw new Error('وقت الحضور أو بداية الدوام غير صالح');
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return Math.max(0, minutes(a) - minutes(s));
}
export function validHadouriDate(value: string, today: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value && value <= today;
}
export function draftFromLine(source: string, page: number, index: number, people: HadouriPerson[]): HadouriDraft {
  const normalized = normalizeHadouriName(source);
  const matches = people.filter(p => (` ${normalized} `).includes(` ${normalizeHadouriName(p.full_name)} `) || (!!p.national_id && latinDigits(source).split(/\D+/).includes(latinDigits(p.national_id))));
  const times = latinDigits(source).match(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:ص|م|AM|PM)?/gi) ?? [];
  const arrival = times.length === 1 ? parseArrival(times[0] ?? '') ?? '' : '';
  const absent = /(?:^|\s)(?:غياب|غائب|لم يحضر|عدم البصمة|لا توجد بصمة)(?:\s|$)/.test(normalized);
  return { key: `${page}:${index}`, source, page, personKey: matches.length === 1 && matches[0] ? personKey(matches[0]) : '', status: absent && !times.length ? 'absent' : arrival && !absent ? 'present' : '', arrival, excluded: false, reviewed: false };
}
export function rowProblem(row: HadouriDraft, person: HadouriPerson | undefined, state: HadouriState, date: string): string {
  if (!person) return 'الاسم غير مرتبط؛ اختر المنسوب أو استبعد السطر';
  if (!row.status) return 'حدد الحالة بعد مراجعة الكشف';
  if (row.status === 'present' && !parseArrival(row.arrival)) return 'حدد وقت حضور صحيحًا';
  if (row.status === 'absent' && row.arrival) return 'يوجد وقت حضور مع الغياب؛ راجع الحالة';
  if (!state.shift) return 'إعدادات الدوام غير موجودة';
  const minutes = row.status === 'present' ? morningMinutes(row.arrival, shiftForDate(state.shift, date).start) : 0;
  const abs = (person.staff ? state.staff_absences : state.teacher_absences).filter(a => a.teacher_id === person.id);
  const late = (person.staff ? state.staff_lateness : state.teacher_lateness).filter(a => a.teacher_id === person.id);
  const entry = state.entries.find(e => e.person_id === person.id && e.is_staff === person.staff);
  if (entry && (entry.status !== row.status || entry.arrival_time !== (row.arrival || null))) return 'تعارض مع كشف محفوظ سابقًا؛ السابق لن يتغير';
  if (row.status === 'present' && abs.length) return 'تعارض: يوجد غياب مسجل في هذا اليوم';
  if (row.status === 'absent' && late.length) return 'تعارض: يوجد تأخر صباحي مسجل في هذا اليوم';
  if (row.status === 'present' && (late.length > 1 || late.some(l => l.minutes !== minutes || (!!l.event_time && l.event_time.slice(0, 5) !== parseArrival(row.arrival))))) return 'تعارض مع توقيت أو دقائق التأخر المحفوظة';
  return '';
}
export function dailyHadouriRows(people: HadouriPerson[], state: HadouriState) {
  return people.map(p => {
    const abs = (p.staff ? state.staff_absences : state.teacher_absences).filter(a => a.teacher_id === p.id);
    const late = (p.staff ? state.staff_lateness : state.teacher_lateness).filter(a => a.teacher_id === p.id);
    const entry = state.entries.find(e => e.person_id === p.id && e.is_staff === p.staff);
    const minutes = late.reduce((s, l) => s + l.minutes, 0);
    const conflict = abs.length > 0 && (late.length > 0 || entry?.status === 'present');
    return { ...p, status: conflict ? 'تعارض يحتاج مراجعة' : abs.length ? (abs.some(a => a.excused || a.leave_uploaded) ? 'غياب بعذر' : 'غياب') : late.length ? (late.every(l => l.excused) ? 'متأخر بعذر' : 'متأخر') : entry?.status === 'present' ? 'حاضر' : entry?.status === 'absent' ? 'غياب' : 'لم يُرصد وقت الحضور', arrival: entry?.status === 'present' ? entry.arrival_time ?? '—' : late[0]?.event_time ?? '—', minutes, note: abs.map(a => a.excuse_note).filter(Boolean).join('، ') };
  });
}