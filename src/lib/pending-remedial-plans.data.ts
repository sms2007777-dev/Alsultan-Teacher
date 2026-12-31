import { supabase } from '@/integrations/supabase/client';

/** Read every approval page, including when the server caps a response below the requested page size. */
export async function loadPlanApprovalKeys(ids: string[]): Promise<Set<string>> {
  const keys = new Set<string>();
  const unique = [...new Set(ids)];
  for (let start = 0; start < unique.length; start += 100) {
    let offset = 0;
    for (;;) {
      const { data, error } = await supabase.from('remedial_plan_approvals').select('analysis_id,plan_id').in('analysis_id', unique.slice(start, start + 100)).order('analysis_id').order('plan_id').range(offset, offset + 299);
      if (error) throw error;
      if (!data?.length) break;
      data.forEach(r => keys.add(`${r.analysis_id}:${r.plan_id}`));
      offset += data.length;
    }
  }
  return keys;
}
