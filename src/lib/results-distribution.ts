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
 const start=await supabase.rpc('result_distribution_begin',{});
 if(start.error) throw new Error('تعذر حفظ النسخة الاحتياطية؛ لم يبدأ التوزيع.');
 const batch=start.data as unknown as {backup:string;ids:string[]};
 let changed=0,unresolved=0;
 for(const id of batch.ids){
  const step=await supabase.rpc('result_distribution_step',{_id:id,_backup:batch.backup,_overrides:overrides.filter(v=>v.analysisId===id)});
  if(step.error) throw new Error(`توقف التوزيع عند أحد التحليلات: ${step.error.message}. حُفظت النسخة الأصلية والخطوات المكتملة؛ أعد المحاولة دون حذف نتائج.`);
  const result=step.data as unknown as {changed:boolean;unresolved:number};
  changed+=Number(result.changed);unresolved+=result.unresolved;
 }
 const end=await supabase.rpc('result_distribution_finish',{_backup:batch.backup});
 if(end.error) throw new Error(`اكتملت خطوات الفصل ولم يكتمل التحقق النهائي: ${end.error.message}. النسخة الأصلية محفوظة.`);
 return {...end.data as unknown as DistributionResult,changed,unresolved};
}
