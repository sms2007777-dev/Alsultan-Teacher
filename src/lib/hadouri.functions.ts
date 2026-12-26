import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { mergeHadouriPeople, validHadouriDate, type HadouriPerson, type HadouriState } from './hadouri';
import type { Json } from '@/integrations/supabase/types';
import { isAttendanceIncluded, filterAttendanceRoster } from './attendance-roster';

export function riyadhToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
const dateSchema = z.string().refine(d => validHadouriDate(d, riyadhToday()), 'اختر يومًا سابقًا أو اليوم الحالي');
export const loadHadouriDay = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ date: dateSchema })).handler(async ({ data, context }) => {
  const role = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (role.error || role.data !== true) throw new Error('استيراد حضوري متاح للمدير فقط');
  const [t, s, day, notes, exclusions] = await Promise.all([
    context.supabase.from('teachers').select('id,full_name,national_id,specialization').order('full_name'),
    context.supabase.from('staff').select('id,full_name,national_id,position').eq('is_active', true).order('full_name'),
    context.supabase.rpc('hadouri_day_state', { _date: data.date }),
    context.supabase.from('attendance_daily_notes').select('person_id,is_staff,note').eq('attendance_date', data.date).order('person_id').limit(1000),
    context.supabase.from('attendance_roster_exclusions').select('*').order('person_id').order('scope').limit(1000),
  ]);
  if (t.error || s.error || day.error || notes.error || exclusions.error || !day.data) throw new Error('تعذر تحميل سجل اليوم؛ أعد المحاولة قبل الاستيراد');
  const people: HadouriPerson[] = [
    ...(t.data ?? []).map(p => ({ id: p.id, full_name: p.full_name, national_id: p.national_id, role: p.specialization || 'معلم', staff: false })),
    ...(s.data ?? []).map(p => ({ id: p.id, full_name: p.full_name, national_id: p.national_id, role: p.position, staff: true })),
  ];
  const allPeople = mergeHadouriPeople(people.filter(isAttendanceIncluded));
  const included = filterAttendanceRoster(allPeople, exclusions.data ?? [], data.date);
  return { date: data.date, people: included, excludedPeople: allPeople.filter(p => !included.includes(p)), exclusions: exclusions.data ?? [], state: day.data as unknown as HadouriState, notes: notes.data ?? [] };
});
export const saveAttendanceExclusion = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({
  personId: z.string().uuid(), isStaff: z.boolean(), scope: z.string().refine(s => s === 'all' || validHadouriDate(s, riyadhToday())), excluded: z.boolean(), expected: z.string(),
})).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('save_attendance_exclusion', { _person: data.personId, _staff: data.isStaff, _scope: data.scope, _excluded: data.excluded, _expected: data.expected });
  if (result.error) throw new Error(result.error.message);
  return result.data;
});
export const saveHadouriNote = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({
  date: dateSchema, personId: z.string().uuid(), isStaff: z.boolean(), note: z.string().trim().max(2000), expected: z.string().max(2000),
})).handler(async ({ data, context }) => {
  if (!isAttendanceIncluded({ id: data.personId, staff: data.isStaff })) throw new Error('هذا المنسوب مستبعد من سجل الدوام');
  const result = await context.supabase.rpc('save_attendance_daily_note', { _date: data.date, _person_id: data.personId, _is_staff: data.isStaff, _note: data.note, _expected: data.expected });
  if (result.error) throw new Error(result.error.message);
  return result.data;
});
export const correctHadouriRecord = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({
  date: dateSchema, personId: z.string().uuid(), isStaff: z.boolean(), status: z.enum(['keep', 'present', 'absent']), arrival: z.string(), excused: z.boolean(), note: z.string().trim().max(2000), expected: z.unknown(), expectedNote: z.string().max(2000),
})).handler(async ({ data, context }) => {
  if (!isAttendanceIncluded({ id: data.personId, staff: data.isStaff })) throw new Error('هذا المنسوب مستبعد من سجل الدوام');
  const result = await context.supabase.rpc('correct_hadouri_record', { _date: data.date, _person_id: data.personId, _is_staff: data.isStaff, _status: data.status, _arrival: data.arrival, _excused: data.excused, _note: data.note, _expected: data.expected as Json, _expected_note: data.expectedNote });
  if (result.error) throw new Error(result.error.message);
  return result.data as unknown as HadouriState;
});
export const correctHadouriDeparture = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({
  date: dateSchema, personId: z.string().uuid(), isStaff: z.boolean(), mode: z.enum(['next', 'missing']), expected: z.unknown(),
})).handler(async ({ data, context }) => {
  if (!isAttendanceIncluded({ id: data.personId, staff: data.isStaff })) throw new Error('هذا المنسوب مستبعد من سجل الدوام');
  const result = await context.supabase.rpc('correct_hadouri_departure', { _date: data.date, _person_id: data.personId, _is_staff: data.isStaff, _mode: data.mode, _expected: data.expected as Json });
  if (result.error) throw new Error(result.error.message);
  return result.data as unknown as HadouriState;
});
export const saveHadouriDay = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({
  date: dateSchema,
  rows: z.array(z.object({ person_id: z.string().uuid(), is_staff: z.boolean(), status: z.enum(['present', 'absent']), arrival_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(), departure_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(), departure_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() })).min(1).max(1000),
  expected: z.unknown(), sourceName: z.string().min(1).max(250), sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
})).handler(async ({ data, context }) => {
  if (data.rows.some(row => !isAttendanceIncluded({ id: row.person_id, staff: row.is_staff }))) throw new Error('استبعد المنسوب غير المشمول بسجل الدوام قبل الحفظ');
  const result = await context.supabase.rpc('import_hadouri_day', { _date: data.date, _rows: data.rows as Json, _expected: data.expected as Json, _source_name: data.sourceName, _source_hash: data.sourceHash });
  if (result.error) throw new Error(result.error.message);
  return result.data as { absences: number; lates: number; entries: number };
});