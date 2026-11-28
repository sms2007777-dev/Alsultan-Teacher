import { useEffect, useState } from 'react';
import { Plus, Trash2, CheckCircle, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { SignaturePad } from '@/components/signature-pad';
import { appreciation } from '@/lib/appreciation';
import { supabase } from '@/integrations/supabase/client';
import type { Plan } from '@/components/results-plans';
import { canApproveSteps, officialOf, planApprovalSnapshot, sameSnapshot, subjectGoalReview, type RemedialOfficial } from '@/lib/remedial-official';

export type PlanApproval = { teacher_name: string; approved_at: string; signature?: string | null };
export function usePlanApproval(analysisId: string | undefined, plan: Plan) {
  const [approval, setApproval] = useState<PlanApproval | null>(null);
  useEffect(() => {
    let active = true;
    if (!analysisId) { setApproval(null); return; }
    void supabase.from('remedial_plan_approvals').select('teacher_name,approved_at,snapshot,signature').eq('analysis_id', analysisId).eq('plan_id', plan.id).maybeSingle().then(({ data }) => {
      if (active) setApproval(data && sameSnapshot(data.snapshot, planApprovalSnapshot(plan)) ? data : null);
    });
    return () => { active = false; };
  }, [analysisId, plan]);
  return approval;
}
export function PlanApprovalLabel({ analysisId, plan }: { analysisId?: string | undefined; plan: Plan }) {
  const a = usePlanApproval(analysisId, plan);
  return <p className="mt-2 text-xs font-bold text-primary">{a ? `✓ معتمدة من ${a.teacher_name} · ${new Date(a.approved_at).toLocaleDateString('ar-SA')}` : 'بانتظار إعداد واعتماد المعلم'}</p>;
}

const field = 'w-full rounded-lg border border-input bg-background p-2 text-sm text-foreground';
export function RemedialOfficialEditor({ analysisId, plan, onClose, onSaved }: { analysisId?: string | undefined; plan: Plan; onClose: () => void; onSaved: (p: Plan) => void }) {
  const [o, setO] = useState<RemedialOfficial>(() => officialOf(plan));
  const [busy, setBusy] = useState(false);
  const [canApprove, setCanApprove] = useState(false);
  const [myName, setMyName] = useState('');
  const [picked, setPicked] = useState(false);
  const [sig, setSig] = useState<string | null>(null);
  const [subject,setSubject]=useState('');
  useEffect(()=>{if(!analysisId)return;void supabase.from('result_analyses').select('subject').eq('id',analysisId).single().then(({data})=>setSubject(data?.subject??''));},[analysisId]);
  const review=subjectGoalReview(o,subject);
  useEffect(() => { void supabase.auth.getUser().then(async ({ data }) => {
    if (!data.user || !analysisId) return;
    const [{ data: teacher }, { data: a }, { data: role }] = await Promise.all([
      supabase.from('teachers').select('id,full_name').eq('user_id', data.user.id).maybeSingle(),
      supabase.from('result_analyses').select('teacher_ids').eq('id', analysisId).single(),
      supabase.rpc('has_role', { _user_id: data.user.id, _role: 'teacher' }),
    ]);
    const ok = Boolean(role && teacher && a?.teacher_ids.includes(teacher.id)); setCanApprove(ok); if (ok) setMyName(teacher?.full_name ?? '');
  }); }, [analysisId]);
  const save = async (approve: boolean) => {
    if (!analysisId) { toast.error('احفظ التحليل والخطة أولًا'); return; }
    if (approve && !canApproveSteps(o)) { toast.error('أضف خطوة علاجية واحدة على الأقل'); return; }
    if (approve && (!review.reviewed || !review.goals || review.incomplete)) { toast.error('أكمل المهارات ومستوياتها الحالية والمستهدفة، وراجع ارتباطها بالمادة قبل الاعتماد'); return; }
    if (approve && (!picked || !sig)) { toast.error('اختر اسمك ووقّع يدويًا قبل الاعتماد'); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc('save_remedial_steps', { _analysis_id: analysisId, _plan_id: plan.id, _official: JSON.parse(JSON.stringify(o)), _approve: approve, _signature: approve ? sig! : '' });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    onSaved(data as unknown as Plan); toast.success(approve ? `اعتمدت الخطة وأصبحت متاحة للمشرف، ${appreciation("plan_approval")}` : 'حُفظت خطوات الخطة'); onClose();
  };
  const text = (key: 'diagnosis' | 'causes' | 'baseline' | 'recommendations' | 'counselor' | 'evaluationDate', title: string) => <label className="grid gap-1 text-xs font-bold text-muted-foreground">{title}<textarea className={field} rows={2} value={o[key]} onChange={e => setO({ ...o, [key]: e.target.value })} /></label>;
  function rows<K extends 'goals' | 'steps' | 'weekly' | 'evaluations'>(key: K, title: string, columns: [string, string][], empty: RemedialOfficial[K][number]) {
    return <section className="space-y-2 border-t border-border pt-3"><h3 className="font-bold text-primary">{title}</h3>{o[key].map((row, i) => <div key={i} className="grid gap-2 border-b border-border pb-3 sm:grid-cols-3">{columns.map(([k, label]) => <label key={k} className="grid gap-1 text-xs font-bold text-muted-foreground">{label}<textarea rows={2} className={field} value={String((row as unknown as Record<string, string>)[k] ?? '')} onChange={e => setO({ ...o, [key]: o[key].map((v, j) => j === i ? { ...v, [k]: e.target.value } : v) })} /></label>)}<Button variant="ghost" size="icon" aria-label="حذف الصف" onClick={() => setO({ ...o, [key]: o[key].filter((_, j) => j !== i) })}><Trash2 className="size-4" /></Button></div>)}<Button size="sm" variant="outline" onClick={() => setO({ ...o, [key]: [...o[key], empty] })}><Plus className="size-4" />إضافة صف</Button></section>;
  }
  return <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-3" dir="rtl"><div role="dialog" aria-modal="true" aria-label="إعداد واعتماد الخطة العلاجية" className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-lg bg-card p-4 sm:p-6">
    <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-extrabold text-primary">إعداد واعتماد الخطة العلاجية</h2><p className="text-sm">{plan.title}</p></div><Button variant="ghost" size="icon" aria-label="إغلاق" onClick={onClose}><X className="size-5" /></Button></div>
    <PlanApprovalLabel analysisId={analysisId} plan={plan} />
    <div className="mt-4 space-y-4">
      <h3 className="font-bold text-primary">أولًا: البيانات الأولية</h3><p className="text-sm">{plan.students.join('، ')}</p>
      <h3 className="font-bold text-primary">ثانيًا: تشخيص مستوى التحصيل وأسباب الضعف</h3>
      <div className="flex flex-wrap gap-4">{['اختبار تشخيصي', 'أعمال فصلية', 'ملاحظة المعلم', 'أخرى'].map(s => <label key={s} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={o.sources.includes(s)} onChange={e => setO({ ...o, sources: e.target.checked ? [...o.sources, s] : o.sources.filter(v => v !== s) })} />{s}</label>)}</div>
      {text('diagnosis', 'الملاحظات التشخيصية والمهارات غير المتقنة')}{text('causes', 'أسباب الضعف بعد التحقق')}{text('baseline', 'نتيجة التقويم القبلي')}
      {rows('goals', 'ثالثًا: الأهداف العلاجية القابلة للقياس', [['skill','المهارة المستهدفة'],['current','المستوى الحالي'],['target','المستوى المستهدف']], { skill: '', current: '', target: '' })}
      <div className="border-s-4 border-gold ps-3"><h3 className="font-bold text-primary">مراجعة المهارات والأهداف · {subject||'لم تُحدد المادة'}</h3><p className="mt-2 text-sm">المهارات المحددة: {review.goals} · أهداف تحتاج تحديد المستوى الحالي أو المستهدف: {review.incomplete}</p><p className="mt-1 text-xs text-muted-foreground">الدرجة الإجمالية لا تشخّص مهارة بعينها؛ يعتمد التشخيص على أسئلة الاختبار أو ملاحظات المعلم الموثقة.</p><label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" checked={review.reviewed} disabled={!subject} onChange={e=>setO({...o,subjectReviewed:e.target.checked?subject:''})}/>راجعت ارتباط المهارات والأهداف بمادة {subject} وبالأدلة الفعلية</label></div>
      {rows('steps', 'رابعًا: الخطوات العلاجية والمسؤوليات', [['action','الخطوة / الإجراء'],['owner','المسؤول'],['duration','المدة']], { action: '', owner: '', duration: '' })}
      {rows('weekly', 'خامسًا: سجل المتابعة الأسبوعية', [['week','الأسبوع'],['date','التاريخ'],['work','ما نُفّذ من إجراءات'],['notes','مؤشر التقدم / الملاحظات']], { week: '', work: '', notes: '', date:'', status:'' })}
      {o.weekly.map((r,i)=><label key={i} className="flex flex-wrap items-center gap-2 text-sm">حالة التنفيذ · {r.week||`الأسبوع ${i+1}`}<select className={field} value={r.status??''} onChange={e=>setO({...o,weekly:o.weekly.map((v,j)=>j===i?{...v,status:e.target.value}:v)})}><option value="">لم يُحدد</option><option>نُفذ</option><option>لم يُنفذ</option><option>يحتاج متابعة</option></select></label>)}
      {rows('evaluations', 'سادسًا: التقييم البعدي والقرار', [['indicator','المؤشر'],['before','قبل الخطة'],['after','بعد الخطة']], { indicator: '', before: '', after: '' })}
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-bold">القرار<select className={field} value={o.decision} onChange={e => setO({ ...o, decision: e.target.value })}><option value="">لم يُحدد</option>{['تحققت الأهداف','تحققت جزئيًا','لم تتحقق'].map(v => <option key={v}>{v}</option>)}</select></label><label className="text-xs font-bold">الإجراء التالي<select className={field} value={o.next} onChange={e => setO({ ...o, next: e.target.value })}><option value="">لم يُحدد</option>{['إنهاء مع متابعة','تمديد الخطة','إحالة للدعم المناسب'].map(v => <option key={v}>{v}</option>)}</select></label></div>
      {text('recommendations','التوصيات')}<h3 className="font-bold text-primary">سابعًا: التوثيق والاعتماد</h3>{text('counselor','الموجه الطلابي')}{text('evaluationDate','تاريخ التقييم')}
      {canApprove && <div className="space-y-3 rounded-lg border-2 border-gold p-3"><h3 className="font-bold text-primary">اعتماد معلم المادة</h3><label className="grid gap-1 text-xs font-bold text-muted-foreground">اسم المعلم المعِد للخطة<select className={field} value={picked ? 'me' : ''} onChange={e => setPicked(e.target.value === 'me')}><option value="">اختر اسمك</option><option value="me">{myName}</option></select></label>{picked && <div><p className="mb-1 text-xs font-bold text-muted-foreground">التوقيع اليدوي</p><SignaturePad onChange={setSig} /></div>}</div>}
    </div><div className="sticky bottom-0 mt-4 flex flex-wrap justify-end gap-2 border-t border-border bg-card py-3"><Button variant="outline" disabled={busy} onClick={() => void save(false)}><Save className="size-4" />حفظ الخطوات</Button>{canApprove && <Button disabled={busy || !canApproveSteps(o) || !picked || !sig} onClick={() => void save(true)}><CheckCircle className="size-4" />اعتماد وإظهار للمشرف</Button>}</div>
  </div></div>;
}