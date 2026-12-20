import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { EVAL_ACTIONS, heatCoverage, heatTone, type ActionHeatmap } from '@/lib/eval-action-heatmap';
const tones = { none: 'bg-muted text-muted-foreground', zero: 'bg-destructive/10 text-destructive', low: 'bg-[var(--accent-tech)]/15 text-foreground', medium: 'bg-[var(--accent-tech)]/40 text-foreground', full: 'bg-[var(--accent-tech)] text-background' };
export function EvalActionHeatmap({ isAdmin, onList }: { isAdmin: boolean; onList: (ids: string[], title: string) => void }) {
  const [data,setData]=useState<ActionHeatmap|null>(null);
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState(true);
  const load=useCallback(async()=>{if(!isAdmin)return;setBusy(true);setError(false);const r=await supabase.rpc('eval_action_heatmap');if(r.error)setError(true);else setData(r.data as unknown as ActionHeatmap);setBusy(false);},[isAdmin]);
  useEffect(()=>{void load();},[load]);
  if(!isAdmin)return null;
  return <section aria-label="إجراءات المدير وخريطة التغطية" className="mb-5 space-y-4" dir="rtl">
    <div className="rounded-2xl border border-border bg-card p-4"><div className="mb-3 flex items-center justify-between gap-3"><h3 className="flex items-center gap-2 font-display text-lg font-bold"><AlertCircle className="size-5 text-primary" />يحتاج إجراءك</h3><Button variant="outline" disabled={busy} onClick={()=>void load()} aria-label="تحديث الإجراءات والخريطة"><RefreshCw className="size-4" /></Button></div>
      {busy?<p role="status" className="text-sm">جارٍ تحميل الإجراءات والخريطة…</p>:error?<p role="alert" className="text-sm text-destructive">تعذر تحميل الإجراءات والخريطة. أعد التحديث.</p>:data&&<div className="grid grid-cols-2 gap-2 lg:grid-cols-5">{EVAL_ACTIONS.map(([key,label])=><button key={key} aria-label={label} onClick={()=>onList(data.actions[key],label)} className="rounded-xl border border-border bg-background p-3 text-start transition-colors hover:border-primary"><b data-testid={`action-${key}`} className="block text-2xl text-primary tabular-nums">{data.actions[key].length.toLocaleString('ar-SA')}</b><span className="text-xs font-bold">{label}</span></button>)}</div>}
      <p className="mt-3 text-xs leading-5 text-muted-foreground">التوقف: متطلب غير معتمد لم يُسجَّل عليه تغيير أو رفع أو إجراء في السجل الزمني لأكثر من ٧ أيام. قد يظهر المتطلب في أكثر من مجموعة.</p>
    </div>
    {data&&!error&&!busy&&<div className="rounded-2xl border border-border bg-card p-4"><h3 className="mb-2 font-display text-lg font-bold">خريطة التغطية بالشواهد</h3><p className="mb-3 text-xs text-muted-foreground">نسبة المتطلبات التي لها شاهد حالي واحد على الأقل من المسند للموظف داخل المجال، وليست نسبة الاعتماد.</p><div className="mb-3 flex flex-wrap gap-2 text-xs">{[['zero','٠٪'],['low','١–٤٩٪'],['medium','٥٠–٩٩٪'],['full','١٠٠٪'],['none','لا إسناد']].map(([key,label])=><span key={key} className={`rounded-lg border border-border px-2 py-1 ${tones[key as keyof typeof tones]}`}>{label}</span>)}</div>
      <div className="overflow-x-auto"><table aria-label="خريطة المجالات والموظفين" className="w-full border-separate border-spacing-1 text-sm"><thead><tr><th scope="col" className="min-w-40 text-start">المجال</th>{data.employees.map(e=><th key={e.id} scope="col" className="min-w-28 px-2 py-2 text-center text-xs">{e.name}</th>)}</tr></thead><tbody>{data.domains.map(d=><tr key={d.id}><th scope="row" className="min-w-40 px-2 py-3 text-start text-xs">{d.title}</th>{data.employees.map(e=>{const c=data.cells.find(c=>c.domain_id===d.id&&c.user_id===e.id);const total=c?.total??0,covered=c?.covered??0;return <td key={e.id} className="text-center"><button disabled={!total} aria-label={`${d.title} — ${e.name}`} onClick={()=>onList(c?.req_ids??[],`${d.title} — ${e.name}`)} className={`w-full rounded-lg border border-border p-3 ${tones[heatTone(covered,total)]}`}><b className="block tabular-nums">{total?`${heatCoverage(covered,total).toLocaleString('ar-SA')}٪`:'—'}</b><span className="text-[11px]">{total?`${covered.toLocaleString('ar-SA')} من ${total.toLocaleString('ar-SA')}`:'لا إسناد'}</span></button></td>;})}</tr>)}</tbody></table></div>
      {!data.employees.length&&<p className="py-3 text-sm text-muted-foreground">لا توجد إسنادات للموظفين بعد.</p>}
    </div>}
  </section>;
}
