import { supabase } from '@/integrations/supabase/client';
import type { SummaryRow } from './diagnostic-diagnosis';

const PAGE = 1000;
/** مجاميع النواتج لعام كامل على صفحات بترتيب ثابت، حتى لا يُسقط حد الاستجابة أي ناتج؛ null عند فشل أي صفحة. */
export async function loadOutcomeSummary(year: number): Promise<SummaryRow[] | null> {
  const out: SummaryRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.rpc('diagnostic_outcome_summary', { _year: year }).order('test_id').order('section').order('outcome_id').order('prior').range(from, from + PAGE - 1);
    if (error || !data) return null;
    out.push(...data.map((x) => ({ ...x, earned: Number(x.earned), possible: Number(x.possible), students: Number(x.students) })));
    if (data.length < PAGE) return out;
  }
}
