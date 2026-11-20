import { addDays, format, startOfWeek } from 'date-fns';
import type { Database } from '@/integrations/supabase/types';
export type AgendaTask = Database['public']['Tables']['agenda_tasks']['Row'];
export type AgendaTemplate = Database['public']['Tables']['agenda_templates']['Row'];
export type AgendaFile = { path: string; name: string };
export const DAYS = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
export const STATES = { not_started:'لم يبدأ', in_progress:'جارٍ التنفيذ', done:'تم التنفيذ', late:'متأخر' } as const;
export const PRIORITIES = { low:'منخفضة', normal:'عادية', high:'عالية', urgent:'عاجلة' } as const;
export const KINDS = { task:'مهمة', program:'برنامج', activity:'نشاط', circular:'تعميم', visit:'زيارة', assignment:'تكليف', update:'مستجد', emergency:'عمل طارئ' } as const;
export const iso = (date: Date) => format(date,'yyyy-MM-dd');
export const weekStart = (date: Date) => iso(startOfWeek(date,{weekStartsOn:0}));
export const weekDays = (start: string) => Array.from({length:7},(_,i)=>iso(addDays(new Date(start+'T12:00:00'),i)));
export const riyadhToday = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function taskState(task: Pick<AgendaTask,'status'|'due_date'>, today: string) { return task.status !== 'done' && task.due_date < today ? 'late' : task.status as keyof typeof STATES; }
export function agendaStats(tasks: Pick<AgendaTask,'status'|'due_date'>[],today: string) { const done=tasks.filter(t=>t.status==='done').length; return { total:tasks.length, done, late:tasks.filter(t=>taskState(t,today)==='late').length, pending:tasks.length-done, rate:tasks.length?Math.round(done/tasks.length*100):0 }; }
export function recurringDates(template: Pick<AgendaTemplate,'weekday'|'starts_on'|'ends_on'>, start: string) { return weekDays(start).filter(d=>new Date(d+'T12:00:00').getDay()===template.weekday && d>=template.starts_on && (!template.ends_on || d<=template.ends_on)); }
export function agendaFiles(value: unknown): AgendaFile[] { return Array.isArray(value)?value.filter((f): f is AgendaFile=>!!f && typeof f==='object' && typeof f.path==='string' && typeof f.name==='string'):[]; }