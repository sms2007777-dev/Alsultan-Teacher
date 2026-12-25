import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { applyDistribution, loadDistributionPreview, type DistributionOverride } from '@/lib/results-distribution';
export function ResultsDistribution({onBack,onApplied}:{onBack:()=>void;onApplied:()=>void}) {
 const qc=useQueryClient();
 const [offset,setOffset]=useState(0);
 const preview=useQuery({queryKey:['results-distribution',offset],queryFn:()=>loadDistributionPreview(offset)});
 const [choices,setChoices]=useState<Record<string,DistributionOverride>>({});
 const uncertain=useMemo(()=> (preview.data?.rows??[]).flatMap(a=>(a.matches??[]).filter(m=>!m.student_id).map(m=>({a,m}))),[preview.data]);
 const approximate=useMemo(()=> (preview.data?.rows??[]).flatMap(a=>(a.matches??[]).filter(m=>m.method==='three-parts').map(m=>({a,m}))),[preview.data]);
 const apply=useMutation({mutationFn:applyDistribution,onSuccess:r=>{toast.success(`تم تحديث ${r.changed.toLocaleString('ar-SA')} تحليل؛ الدرجات ودليل الطلاب محفوظان${r.unresolved?`، وتبقى ${r.unresolved.toLocaleString('ar-SA')} نتيجة تحتاج مطابقة`:''}`);void qc.invalidateQueries({queryKey:['results-distribution']});onApplied();},onError:e=>toast.error(e.message)});
 const submit=()=> {
  if(!confirm('سيتم حفظ نسخة احتياطية ثم توزيع النتائج على الفصول الحالية. تبقى الحالات غير المؤكدة في قسم «غير مطابق» دون تغيير درجاتها. هل تريد المتابعة؟')) return;
  const overrides=Object.values(choices).filter(v=>v.studentId);
  apply.mutate(overrides);
 };
 return <section className="space-y-5" aria-label="توزيع الطلاب ومراجعة المطابقة">
  <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-xl font-extrabold text-primary">توزيع الطلاب ومراجعة المطابقة</h1><Button variant="outline" onClick={onBack}><ArrowRight className="h-4 w-4"/>رجوع إلى التحليلات</Button></div>
  <div className="rounded-2xl border border-border bg-card p-5 space-y-3"><p>المرجع هو فصل الطالب الحالي في إدارة المستخدمين، لكل مادة وفترة. لا يتغير دليل الطلاب أو درجاتهم.</p><p className="text-sm text-muted-foreground">تُقبل المطابقة الفريدة الكاملة أو ثلاثة أجزاء مرتبة من الاسم فأكثر. الاسم المكرر أو غير المؤكد يبقى للمراجعة دون توزيع عشوائي. تبقى الخطط والشواهد والتوقيعات محفوظة.</p><p className="text-sm font-bold text-primary"><ShieldCheck className="inline h-4 w-4 ms-1"/>تُحفظ نسخة أصلية قبل أي تعديل، وتُلغى خطوة التحليل إذا تغيرت درجاته أو خططه، ثم تُراجع الدرجات والاعتمادات بعد انتهاء الدفعات.</p>
  <Button onClick={submit} disabled={preview.isPending||preview.isError||apply.isPending}>{apply.isPending?<Loader2 className="h-4 w-4 animate-spin"/>:null}تطبيق توزيع الفصول</Button></div>
  {preview.isPending?<p role="status">جارٍ فحص أسماء الطلاب وفصولهم…</p>:preview.isError?<div role="alert"><p>{preview.error.message}</p><Button onClick={()=>void preview.refetch()}>إعادة المحاولة</Button></div>:<>
   <div className="flex flex-wrap items-center gap-3"><Button variant="outline" disabled={offset===0||apply.isPending} onClick={()=>setOffset(v=>Math.max(0,v-8))}>الصفحة السابقة</Button><span>الصفحة {(offset/8+1).toLocaleString('ar-SA')} من {Math.max(1,Math.ceil((preview.data?.total??0)/8)).toLocaleString('ar-SA')}</span><Button variant="outline" disabled={offset+8>=(preview.data?.total??0)||apply.isPending} onClick={()=>setOffset(v=>v+8)}>الصفحة التالية</Button></div>
   <p className="font-bold">حالات هذه الصفحة التي تحتاج مراجعة: {uncertain.length.toLocaleString('ar-SA')} · مطابقات بثلاثة أجزاء أو أكثر: {approximate.length.toLocaleString('ar-SA')}</p>
   {uncertain.length===0?<p className="rounded-xl bg-success/10 p-4 text-success">لا توجد أسماء غير مؤكدة في هذه الصفحة.</p>:<div className="space-y-3">{uncertain.map(({a,m})=><div key={`${a.id}|${m.source_name}`} className="rounded-xl border border-warning/30 bg-card p-4 space-y-2"><p className="font-bold">{m.source_name}</p><p className="text-sm text-muted-foreground">{a.subject} · {a.grade} · {a.title}</p><label className="grid gap-1 text-sm">{`مطابقة ${m.source_name} في ${a.subject} ${a.id.slice(0,8)}`}<select className="h-11 w-full rounded-lg border border-input bg-background px-2" value={choices[`${a.id}|${m.source_name}`]?.studentId??''} onChange={e=>setChoices(v=>({...v,[`${a.id}|${m.source_name}`]:{analysisId:a.id,sourceName:m.source_name,studentId:e.target.value}}))}><option value="">إبقاء للمراجعة دون ربط</option>{m.candidates.map(c=><option key={c.id} value={c.id}>{c.name} — {c.grade}</option>)}</select></label>{m.candidates.length===0?<p className="text-sm text-warning">لا يوجد طالب مقابل؛ أضف بيانات الطالب الصحيحة من إدارة المستخدمين أو صحح الاسم قبل إعادة المطابقة.</p>:null}</div>)}</div>}
   {approximate.length>0?<details className="rounded-xl border border-border bg-card p-4"><summary className="cursor-pointer font-bold">عرض المطابقات غير الحرفية المعتمدة بالترتيب</summary><div className="mt-3 space-y-2">{approximate.map(({a,m})=><p key={`${a.id}|${m.source_name}`} className="text-sm">{m.source_name} ← {m.candidates[0]?.name} · {a.subject} · {m.candidates[0]?.grade}</p>)}</div></details>:null}
  </>}
 </section>;
}
