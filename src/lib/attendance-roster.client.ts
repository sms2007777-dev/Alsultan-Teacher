import { supabase } from '@/integrations/supabase/client';
import { filterAttendanceRoster } from './attendance-roster';

export async function readAttendanceExclusions() {
  const result = await supabase.from('attendance_roster_exclusions').select('*').order('person_id').order('scope').limit(1000);
  if (result.error) throw new Error('تعذر تحميل استبعادات الدوام');
  return result.data ?? [];
}
export async function includedAttendancePeople<T extends { id: string; staff?: boolean; national_id?: string }>(people: T[]) {
  return filterAttendanceRoster(people, await readAttendanceExclusions());
}