export type DepartureEntry = { attendance_date: string; person_id: string; is_staff: boolean; person_name: string; status: string; arrival_time: string | null; departure_time: string | null; departure_corrected_at?: string | null };
export type MissingDepartureDay = { date: string; arrival: string | null };
export type MissingDeparturePerson = { key: string; person_id: string; is_staff: boolean; name: string; days: MissingDepartureDay[] };

/** حصر الأيام التي حضر فيها المنسوب دون تسجيل انصراف. يُحتسب اليوم فقط إذا تضمّن كشف ذلك اليوم أوقات انصراف لأحد على الأقل، حتى لا تُحسب الكشوف القديمة التي لم يُقرأ منها الانصراف. */
export function missingDepartures(entries: DepartureEntry[]): MissingDeparturePerson[] {
  const daysWithDeparture = new Set(entries.filter(e => e.departure_time || e.departure_corrected_at).map(e => e.attendance_date));
  const byDay = new Map<string, DepartureEntry[]>();
  for (const e of entries) {
    if (!daysWithDeparture.has(e.attendance_date)) continue;
    const k = `${e.is_staff ? 's' : 't'}:${e.person_id}|${e.attendance_date}`;
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  }
  const people = new Map<string, MissingDeparturePerson>();
  for (const [k, list] of byDay) {
    if (!list.some(e => e.status === 'present') || list.some(e => e.departure_time)) continue;
    const first = list[0]!, key = k.split('|')[0]!;
    const p = people.get(key) ?? { key, person_id: first.person_id, is_staff: first.is_staff, name: first.person_name, days: [] };
    p.days.push({ date: first.attendance_date, arrival: list.find(e => e.status === 'present' && e.arrival_time)?.arrival_time ?? null });
    people.set(key, p);
  }
  return [...people.values()].map(p => ({ ...p, days: p.days.sort((a, b) => a.date.localeCompare(b.date)) })).sort((a, b) => b.days.length - a.days.length || a.name.localeCompare(b.name, 'ar'));
}

export type DepartureState = 'same' | 'next' | 'missing' | 'invalid';
export type DepartureDay = { date: string; arrival: string | null; departure: string | null; departureDate: string | null; state: DepartureState; earlyMinutes: number };
export type DeparturePerson = { key: string; person_id: string; is_staff: boolean; name: string; days: DepartureDay[]; same: number; next: number; missing: number; invalid: number; early: number; earlyMinutes: number };
type DatedEntry = DepartureEntry & { departure_date?: string | null; season?: string | null };
/** انصراف اليوم نفسه المطابق لوقت الحضور أو بعده بأقل من هذه الدقائق لا يُعد انصرافًا صحيحًا. القاعدة نفسها في دالة departure_followup بقاعدة البيانات. */
export const INVALID_DEPARTURE_GAP = 30;
const mins = (t: string | null | undefined) => { const m = /^(\d{1,2}):(\d{2})/.exec(t ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

/** تقرير الانصراف لأيام الحضور: صحيح في اليوم نفسه، في يوم لاحق، غير مسجل، أو غير صحيح (قريب من وقت الحضور). الخروج المبكر يُحسب للانصراف الصحيح في اليوم نفسه قبل نهاية الدوام. يستبعد الغياب والأيام التي لم يُقرأ فيها الانصراف لأي منسوب. */
export function departureReport(entries: DatedEntry[], endOf?: (entry: DatedEntry) => string | null | undefined): DeparturePerson[] {
  const readDays = new Set(entries.filter(e => e.departure_time || e.departure_corrected_at).map(e => e.attendance_date));
  const byDay = new Map<string, DatedEntry[]>();
  for (const e of entries) {
    if (!readDays.has(e.attendance_date)) continue;
    const k = `${e.is_staff ? 's' : 't'}:${e.person_id}|${e.attendance_date}`;
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  }
  const people = new Map<string, DeparturePerson>();
  for (const [k, list] of byDay) {
    if (!list.some(e => e.status === 'present')) continue;
    const first = list[0]!, key = k.split('|')[0]!, left = list.find(e => e.departure_time);
    const arrival = list.find(e => e.status === 'present' && e.arrival_time)?.arrival_time ?? null;
    const a = mins(arrival), d = mins(left?.departure_time), end = left && endOf ? mins(endOf(left)) : null;
    const later = !!left?.departure_date && left.departure_date > first.attendance_date;
    const state: DepartureState = !left ? 'missing' : later ? 'next' : a !== null && d !== null && d - a < INVALID_DEPARTURE_GAP ? 'invalid' : 'same';
    const earlyMinutes = state === 'same' && d !== null && end !== null && d < end ? end - d : 0;
    const p = people.get(key) ?? { key, person_id: first.person_id, is_staff: first.is_staff, name: first.person_name, days: [], same: 0, next: 0, missing: 0, invalid: 0, early: 0, earlyMinutes: 0 };
    p.days.push({ date: first.attendance_date, arrival, departure: left?.departure_time ?? null, departureDate: left?.departure_date ?? null, state, earlyMinutes });
    p[state] += 1;
    if (earlyMinutes) { p.early += 1; p.earlyMinutes += earlyMinutes; }
    people.set(key, p);
  }
  return [...people.values()].map(p => ({ ...p, days: p.days.sort((a, b) => a.date.localeCompare(b.date)) })).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}
