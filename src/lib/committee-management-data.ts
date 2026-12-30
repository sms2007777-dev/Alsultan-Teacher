import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { effectiveCycle } from './committee-management';
import { deductionAcademicRange } from './lateness-deduction';
import { DEFAULT_CALENDAR, type Holiday, type SchoolCalendar } from './school-weeks';
export type CommitteeReminder={id:string;cycle_id:string;kind:string;title:string;body:string;created_at:string;read_at:string|null};
type ReminderRead={select:(c:string)=>{order:(c:string,o:{ascending:boolean})=>{limit:(n:number)=>PromiseLike<{data:CommitteeReminder[]|null;error:{code?:string}|null}>}}};
/** جدول التنبيهات غير موجود في الأنواع المولّدة ما دامت الميزة غير مفعّلة. */
const remindersTable=()=>(supabase as unknown as {from:(t:string)=>ReminderRead}).from('committee_reminder_notifications');
export const committeeManagementQuery = queryOptions({queryKey:['committee-management'],refetchInterval:15000,refetchIntervalInBackground:false,refetchOnWindowFocus:true,queryFn:async()=>{
 const [cycles,members,meetings,actions,reports,cal,reminders]=await Promise.all([
  supabase.from('committee_cycles').select('*').order('name'),supabase.from('committee_cycle_members').select('*').order('created_at'),
  supabase.from('committee_sessions').select('*').order('starts_at'),supabase.from('committee_actions').select('*').order('due_date'),supabase.from('committee_closing_reports').select('*').order('created_at',{ascending:false}),
  supabase.from('school_calendar').select('first_week_start,total_weeks,holidays,second_semester_start,week_overrides').eq('id',1).maybeSingle(),
  remindersTable().select('*').order('created_at',{ascending:false}).limit(100)
 ]);for(const r of [cycles,members,meetings,actions,reports,cal])if(r.error)throw r.error;
 // التنبيهات إضافة جانبية: تعذّر قراءتها لا يمنع فتح متابعة اللجان.
 if(reminders.error)console.warn('committee reminders unavailable',reminders.error.code);
 const calendar:SchoolCalendar={first_week_start:cal.data?.first_week_start??DEFAULT_CALENDAR.first_week_start,total_weeks:cal.data?.total_weeks??DEFAULT_CALENDAR.total_weeks,holidays:(cal.data?.holidays as Holiday[]|null)??[],second_semester_start:cal.data?.second_semester_start??null,week_overrides:(cal.data?.week_overrides as SchoolCalendar['week_overrides'])??{}};
 const rawCycles=cycles.data??[];
 return {rawCycles,cycles:rawCycles.map(c=>effectiveCycle(c,deductionAcademicRange(calendar,c.academic_year))),members:members.data??[],meetings:meetings.data??[],actions:actions.data??[],reports:reports.data??[],reminders:reminders.data??[],secondSemesterStart:calendar.second_semester_start??null};
}});