import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
export const committeeManagementQuery = queryOptions({queryKey:['committee-management'],refetchInterval:15000,refetchIntervalInBackground:false,refetchOnWindowFocus:true,queryFn:async()=>{
 const [cycles,members,meetings,actions,reports]=await Promise.all([
  supabase.from('committee_cycles').select('*').order('name'),supabase.from('committee_cycle_members').select('*').order('created_at'),
  supabase.from('committee_sessions').select('*').order('starts_at'),supabase.from('committee_actions').select('*').order('due_date'),supabase.from('committee_closing_reports').select('*').order('created_at',{ascending:false})
 ]);for(const r of [cycles,members,meetings,actions,reports])if(r.error)throw r.error;
 return {cycles:cycles.data??[],members:members.data??[],meetings:meetings.data??[],actions:actions.data??[],reports:reports.data??[]};
}});