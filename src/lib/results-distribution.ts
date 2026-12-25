import { supabase } from '@/integrations/supabase/client';
export type DistributionCandidate = { id: string; name: string; grade: string; parts?: number };
export type DistributionMatch = { source_name: string; student_id: string | null; class_key: string | null; method: string; candidates: DistributionCandidate[] };
export type DistributionPreview = { id: string; title: string; grade: string; subject: string; expected: string; matches: DistributionMatch[] };
export type DistributionOverride = { analysisId: string; sourceName: string; studentId: string };
export type DistributionResult = { changed: number; unresolved: number; backup: string; scoresPreserved: boolean; directoryPreserved: boolean };
export async function loadDistributionPreview(offset = 0): Promise<{rows:DistributionPreview[];total:number}> {
 const result = await supabase.rpc('result_distribution_page', {_offset:offset,_limit:8});
 if(result.error) throw new Error(result.error.message || 'تعذر تحميل مراجعة المطابقة.');
 return result.data as unknown as {rows:DistributionPreview[];total:number};
}
export async function applyDistribution(overrides: DistributionOverride[]): Promise<DistributionResult> {
 const result=await supabase.rpc('result_distribution_apply',{_overrides: overrides});
 if(result.error) throw new Error(result.error.message || 'تعذر توزيع النتائج؛ لم يُحفظ أي تعديل.');
 return result.data as unknown as DistributionResult;
}
