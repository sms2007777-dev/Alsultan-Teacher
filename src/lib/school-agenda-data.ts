import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { weekDays } from './school-agenda';
export const agendaQuery = (start: string) => queryOptions({queryKey:['school-agenda',start],queryFn:async()=>{
 const opened=await supabase.rpc('agenda_open_week',{_start:start}); if(opened.error) throw opened.error;
 const end=weekDays(start)[6] ?? start;
 const [tasks,notes,templates,people]=await Promise.all([
  supabase.from('agenda_tasks').select('*').eq('cancelled',false).gte('due_date',start).lte('due_date',end).order('due_date'),
  supabase.from('agenda_notes').select('*').gte('day',start).lte('day',end),
  supabase.from('agenda_templates').select('*').order('starts_on'),
  supabase.rpc('platform_people_directory',{_category:'improvement'})
 ]);
 for(const r of [tasks,notes,templates,people]) if(r.error) throw r.error;
 return {tasks:tasks.data??[],notes:notes.data??[],templates:templates.data??[],people:people.data??[]};
}});