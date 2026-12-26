import { countedAbsences, isTrainingAbsence } from './absence-accountability';

export type HadouriPerson = { id: string; full_name: string; staff: boolean; role: string; national_id: string; aliases?: { id: string; staff: boolean; full_name: string }[] };
export type HadouriShift = { active_season: string; summer_start: string; winter_start: string; summer_from: string | null; winter_from: string | null };
export type HadouriDraft = { key: string; source: string; page: number; personKey: string; status: 'present' | 'absent' | ''; arrival: string; departure?: string; departureDate?: string; departureIssue?: string; excluded: boolean; reviewed: boolean };
export type HadouriSaved = { person_id: string; is_staff: boolean; status: string; arrival_time: string | null; departure_time?: string | null; departure_date?: string | null; minutes: number };
export type HadouriAbsence = { teacher_id: string; excused: boolean; excuse_note: string; leave_uploaded: boolean };
export type HadouriLate = { teacher_id: string; minutes: number; event_time: string | null; excused: boolean; note?: string };
export type HadouriState = { teacher_absences: HadouriAbsence[]; staff_absences: HadouriAbsence[]; teacher_lateness: HadouriLate[]; staff_lateness: HadouriLate[]; entries: HadouriSaved[]; shift: HadouriShift | null };
export const personKey = (p: Pick<HadouriPerson, 'id' | 'staff'>) => `${p.staff ? 'staff' : 'teacher'}:${p.id}`;
export function mergeHadouriPeople(people: HadouriPerson[]) {
  const out: HadouriPerson[] = [];
  for (const p of [...people].sort((a, b) => Number(a.staff) - Number(b.staff))) {
    const primary = p.staff && p.national_id.trim() ? out.find(t => !t.staff && t.national_id.trim() === p.national_id.trim()) : undefined;
    if (primary) { primary.aliases = [...(primary.aliases ?? []), { id: p.id, staff: p.staff, full_name: p.full_name }]; primary.role = [...new Set([primary.role, p.role])].join(' · '); }
    else out.push({ ...p });
  }
  return out.sort((a, b) => a.full_name.localeCompare(b.full_name, 'ar'));
}
function recordsFor(person: HadouriPerson, state: HadouriState) {
  const identities = [person, ...(person.aliases ?? [])];
  return {
    abs: identities.flatMap(p => (p.staff ? state.staff_absences : state.teacher_absences).filter(a => a.teacher_id === p.id)),
    late: identities.flatMap(p => (p.staff ? state.staff_lateness : state.teacher_lateness).filter(a => a.teacher_id === p.id)),
    entries: state.entries.filter(e => identities.some(p => e.person_id === p.id && e.is_staff === p.staff)),
  };
}
export function latinDigits(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c) >= 0 ? '٠١٢٣٤٥٦٧٨٩'.indexOf(c) : '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));
}
export function normalizeHadouriName(value: string) {
  return value.normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640\u200e\u200f]/g, '').replace(/[أإآ]/g, 'ا').replace(/[یى]/g, 'ي').replace(/ک/g, 'ك').replace(/ھ/g, 'ه').replace(/\s+/g, ' ').trim();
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
export function nextHadouriDate(date: string) {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}
export function correctedDeparture(entry: HadouriSaved, date: string, mode: 'next' | 'missing') {
  if (mode === 'missing') return { departure_time: null, departure_date: null };
  if (!entry.departure_time || !parseArrival(entry.departure_time)) throw new Error('لا يوجد وقت انصراف محفوظ لتحويله لليوم التالي');
  return { departure_time: entry.departure_time, departure_date: nextHadouriDate(date) };
}
export function parseDeparture(value: string | undefined, date: string) {
  const text = latinDigits(value ?? '').trim();
  if (!text || /^(?:—|-|لم يتم تسجيل الانصراف)$/.test(text)) return { departure: '', departureDate: '', departureIssue: '' };
  const clocks = text.match(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:ص|م|AM|PM)?/gi) ?? [];
  const departure = clocks.length === 1 ? parseArrival(clocks[0] ?? '') ?? '' : '';
  const iso = text.match(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);
  const local = text.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/);
  const departureDate = iso ? `${iso[1]}-${iso[2]?.padStart(2, '0')}-${iso[3]?.padStart(2, '0')}` : local ? `${local[3]}-${local[2]?.padStart(2, '0')}-${local[1]?.padStart(2, '0')}` : /اليوم التالي|يوم تالي|\+\s*1/.test(text) ? nextHadouriDate(date) : date;
  return { departure, departureDate: departure ? departureDate : '', departureIssue: departure ? '' : 'تعذر قراءة وقت الانصراف؛ راجع عمود الانصراف في الأصل' };
}
export function departureProblem(row: Pick<HadouriDraft, 'departure' | 'departureDate' | 'departureIssue' | 'arrival'>, date: string) {
  if (row.departureIssue) return row.departureIssue;
  if (!row.departure) return row.departureDate ? 'تاريخ انصراف دون وقت' : '';
  if (!parseArrival(row.departure)) return 'حدد وقت انصراف صحيحًا';
  if (row.departureDate !== date && row.departureDate !== nextHadouriDate(date)) return 'تاريخ الانصراف يجب أن يكون يوم الحضور أو اليوم التالي';
  if (row.departureDate === date && parseArrival(row.arrival) && row.departure < row.arrival) return 'الانصراف قبل الحضور؛ راجع التاريخ وحدد اليوم التالي إذا ورد في التقرير';
  return '';
}
export function departureLabel(entry: HadouriSaved | undefined, date?: string) {
  if (!entry?.departure_time) return 'لم يتم تسجيل الانصراف';
  return `${entry.departure_time}${entry.departure_date ? ` — ${date && entry.departure_date === nextHadouriDate(date) ? 'اليوم التالي ' : ''}${entry.departure_date}` : ''}`;
}
export function draftFromLine(source: string, page: number, index: number, people: HadouriPerson[], columnArrival?: string, columnAbsent = false): HadouriDraft {
  const normalized = normalizeHadouriName(source);
  const matches = people.filter(p => [p.full_name, ...(p.aliases ?? []).map(a => a.full_name)].some(n => (` ${normalized} `).includes(` ${normalizeHadouriName(n)} `)) || (!!p.national_id && latinDigits(source).split(/\D+/).includes(latinDigits(p.national_id))));
  const times = latinDigits(source).match(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:ص|م|AM|PM)?/gi) ?? [];
  const arrival = columnArrival !== undefined ? parseArrival(columnArrival) ?? '' : times.length === 1 ? parseArrival(times[0] ?? '') ?? '' : '';
  const absent = columnAbsent || /(?:^|\s)(?:غياب|غائب|لم يحضر|عدم البصمة|لا توجد بصمة)(?:\s|$)/.test(normalized);
  return { key: `${page}:${index}`, source, page, personKey: matches.length === 1 && matches[0] ? personKey(matches[0]) : '', status: absent && !times.length ? 'absent' : arrival && !absent ? 'present' : '', arrival, excluded: matches.length !== 1, reviewed: false };
}
export function rowProblem(row: HadouriDraft, person: HadouriPerson | undefined, state: HadouriState, date: string): string {
  if (!person) return 'الاسم غير مرتبط؛ اختر المنسوب أو استبعد السطر';
  if (!row.status) return 'حدد الحالة بعد مراجعة الكشف';
  if (row.status === 'present' && !parseArrival(row.arrival)) return 'حدد وقت حضور صحيحًا';
  if (row.status === 'absent' && row.arrival) return 'يوجد وقت حضور مع الغياب؛ راجع الحالة';
  const departureError = departureProblem(row, date);
  if (departureError) return departureError;
  if (!state.shift) return 'إعدادات الدوام غير موجودة';
  const minutes = row.status === 'present' ? morningMinutes(row.arrival, shiftForDate(state.shift, date).start) : 0;
  const { abs, late, entries } = recordsFor(person, state);
  if (row.departure && entries.some(e => e.departure_time && (e.departure_time !== row.departure || e.departure_date !== row.departureDate))) return 'تعارض مع انصراف محفوظ؛ السابق لن يتغير';
  if (entries.some(entry => entry.status !== row.status || entry.arrival_time !== (parseArrival(row.arrival) || null) || entry.minutes !== minutes)) return 'تعارض مع كشف محفوظ سابقًا؛ السابق لن يتغير';
  if (row.status === 'present' && abs.length) return 'تعارض: يوجد غياب مسجل في هذا اليوم';
  if (row.status === 'absent' && late.length) return 'تعارض: يوجد تأخر صباحي مسجل في هذا اليوم';
  if (row.status === 'present' && (late.length > 1 || late.some(l => l.minutes !== minutes || (!!l.event_time && l.event_time.slice(0, 5) !== parseArrival(row.arrival))))) return 'تعارض مع توقيت أو دقائق التأخر المحفوظة';
  return '';
}
export function dailyHadouriRows(people: HadouriPerson[], state: HadouriState, date?: string) {
  return people.map(p => {
    const linked = recordsFor(p, state);
    const training = linked.abs.some(isTrainingAbsence);
    const abs = countedAbsences(linked.abs);
    const { late, entries } = linked;
    const entry = entries[0];
    const minutes = late.reduce((s, l) => s + l.minutes, 0);
    const conflict = (abs.length > 0 && (late.length > 0 || entry?.status === 'present')) || (entry?.status === 'absent' && late.length > 0) || (entry?.status === 'present' && late.some(l => l.minutes !== entry.minutes || (!!l.event_time && l.event_time.slice(0, 5) !== entry.arrival_time)));
    const excusedMinutes = late.filter(l => l.excused).reduce((s, l) => s + l.minutes, 0);
    const excused = training ? true : abs.length ? abs.every(a => a.excused || a.leave_uploaded) : late.length ? late.every(l => l.excused) : false;
    const excuseNotes = [...new Set([...abs.map(a => `غياب ${a.excused || a.leave_uploaded ? 'بعذر' : 'بدون عذر'}`), ...late.map(l => `تأخر ${l.excused ? 'بعذر' : 'بدون عذر'}`)])];
    if (training) excuseNotes.unshift('دورة تدريبية');
    if (!training && !abs.length && entry?.status === 'absent') excuseNotes.unshift('غياب بدون عذر');
    return { ...p, training, excused, departure: departureLabel(entries.find(e => e.departure_time) ?? entry, date), status: conflict ? 'تعارض يحتاج مراجعة' : abs.length ? 'غياب' : training ? 'حاضر' : late.length ? 'متأخر' : entry?.status === 'present' ? 'حاضر' : entry?.status === 'absent' ? 'غياب' : 'لم يُرصد وقت الحضور', arrival: entry?.status === 'present' ? entry.arrival_time ?? '—' : late[0]?.event_time ?? '—', minutes, excusedMinutes, netMinutes: minutes - excusedMinutes, note: excuseNotes.join('، ') };
  });
}