import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { mergeDual } from './people';
import { dutyEligibility, dutyPersonKey, dutyRowKey, secondSemesterDays, type DutyPerson, type SemesterDuty } from './duty-allocation';
import type { SchoolCalendar } from './school-weeks';
import type { Json } from '@/integrations/supabase/types';

const fetchDutyData = async (client: Parameters<typeof mergeDutyPeople>[0]['client']) => {
  const [teachers, staff, schedule, calendar, rows, settings] = await Promise.all([
    client.from('teachers').select('id,full_name'),
    client.from('staff').select('id,full_name,position').eq('is_active',true),
    client.from('teacher_schedule').select('teacher_id,day,period'),
    client.from('school_calendar').select('first_week_start,total_weeks,second_semester_start,holidays,week_overrides').eq('id',1).maybeSingle(),
    client.from('duty_roster').select('duty_date,person_id,person_name,is_staff,status,assignment_mode').order('duty_date'),
    client.from('duty_semester_settings').select('*').eq('academic_year','1448').eq('semester',2).maybeSingle(),
  ]);
  if (teachers.error || staff.error || schedule.error || calendar.error || rows.error || settings.error) throw new Error('تعذر تحميل المناوبة والجداول والتقويم؛ أعد المحاولة');
  const cal = calendar.data as unknown as SchoolCalendar | null;
  if (!cal?.second_semester_start) throw new Error('حدد بداية الفصل الثاني في التقويم المدرسي أولًا');
  return { people: mergeDutyPeople({ client, teachers: teachers.data ?? [], staff: staff.data ?? [] }), schedule: schedule.data ?? [], calendar: cal, days: secondSemesterDays(cal), rows: rows.data as SemesterDuty[], settings: settings.data };
};
function mergeDutyPeople({ teachers, staff }: { client: import('@supabase/supabase-js').SupabaseClient<import('@/integrations/supabase/types').Database>; teachers: { id:string;full_name:string }[]; staff:{ id:string;full_name:string;position:string }[] }): DutyPerson[] {
  return mergeDual<DutyPerson>([
    ...teachers.map(p=>({ ...p, staff:false,role:'معلم',teacherIds:[p.id] })),
    ...staff.map(p=>({ id:p.id,full_name:p.full_name,staff:true,role:p.position,teacherIds:[] as string[] })),
  ]).sort((a,b)=>a.full_name.localeCompare(b.full_name,'ar'));
}
export const loadDutySemester = createServerFn({ method:'POST' }).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(role.error||role.data!==true)throw new Error('توزيع المناوبة متاح للمدير فقط');
  return fetchDutyData(context.supabase);
});
const rowSchema=z.object({duty_date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),person_id:z.string().uuid(),person_name:z.string(),is_staff:z.boolean(),status:z.enum(['done','inactive','absent']),assignment_mode:z.enum(['manual','auto'])});
export const saveDutySemester=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({
  rows:z.array(rowSchema).max(300),targets:z.record(z.number().int().min(0).max(300)),expectedRows:z.array(rowSchema).max(300),expectedSettings:z.string().nullable(),
})).handler(async({data,context})=>{
  const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(role.error||role.data!==true)throw new Error('غير مصرح');
  const fresh=await fetchDutyData(context.supabase);
  const days=new Set(fresh.days);
  const personMap=new Map(fresh.people.map(p=>[dutyPersonKey(p),p]));
  if(new Set(data.rows.map(r=>r.duty_date)).size!==data.rows.length)throw new Error('يوجد إسنادان لنفس اليوم');
  if(Object.keys(data.targets).some(key=>!personMap.has(key)))throw new Error('تغيرت قائمة المنسوبين؛ أعد التحميل');
  const counts:Record<string,number>={};
  const rows=data.rows.map(row=>{
    const key=dutyRowKey(row),p=personMap.get(key);
    if(!p||!days.has(row.duty_date))throw new Error('منسوب أو تاريخ غير صالح');
    const eligibility=dutyEligibility(p,fresh.schedule);
    if(row.assignment_mode==='auto'&&!eligibility.anyDay&&!eligibility.sixthDays.has(new Date(row.duty_date+'T12:00:00').getDay()))throw new Error('تغير الجدول؛ إحدى المناوبات التلقائية لا توافق الحصة السادسة');
    counts[key]=(counts[key]??0)+1;
    return {...row,person_name:p.full_name};
  });
  for(const [key,count] of Object.entries(counts))if(count>(data.targets[key]??0))throw new Error('أحد المنسوبين تجاوز عدد المناوبات المحدد؛ عدّل العدد أو الإسنادات');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const result=await supabaseAdmin.rpc('save_duty_semester',{
    _actor:context.userId,_year:'1448',_days:fresh.days as Json,_rows:rows as Json,_targets:data.targets as Json,
    _expected_rows:[...data.expectedRows].sort((a,b)=>a.duty_date.localeCompare(b.duty_date)) as Json,
    ...(data.expectedSettings?{_expected_settings:data.expectedSettings}:{}),
  });
  if(result.error)throw new Error(result.error.message);
  return {saved:true};
});