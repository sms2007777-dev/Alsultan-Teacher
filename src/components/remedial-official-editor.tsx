import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, CheckCircle, Save, X, LockKeyhole } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { SignaturePad } from '@/components/signature-pad';
import { RemedialPeriodProgress } from '@/components/remedial-period-progress';
import { appreciation } from '@/lib/appreciation';
import { supabase } from '@/integrations/supabase/client';
import type { Plan } from '@/components/results-plans';
import { emptyRemedialFollowup, type RemedialAction, type RemedialPeriodFollowup, type RemedialScope } from '@/lib/remedial-continuity';
import { canApproveSteps, officialGoalRows, officialOf, planApprovalSnapshot, sameSnapshot, subjectGoalReview, type RemedialOfficial } from '@/lib/remedial-official';

export type PlanApproval = { teacher_name: string; approved_at: string; signature?: string | null };
export function usePlanApproval(analysisId: string | undefined, plan: Plan) {
  const [approval, setApproval] = useState<PlanApproval | null>(null);
  const approvalAnalysisId = plan.originAnalysisId || analysisId;
  useEffect(() => {
    let active = true;
    if (!approvalAnalysisId) { setApproval(null); return; }
    void supabase.from('remedial_plan_approvals').select('teacher_name,approved_at,snapshot,signature').eq('analysis_id', approvalAnalysisId).eq('plan_id', plan.id).maybeSingle().then(({ data }) => {
      if (active) setApproval(data && sameSnapshot(data.snapshot, planApprovalSnapshot(plan)) ? data : null);
    });
    return () => { active = false; };
  }, [approvalAnalysisId, plan]);
  return approval;
}
export function PlanApprovalLabel({ analysisId, plan }: { analysisId?: string | undefined; plan: Plan }) {
  const a = usePlanApproval(analysisId, plan);
  return <p className="mt-2 text-xs font-bold text-primary">{a ? `✓ معتمدة من ${a.teacher_name} · ${new Date(a.approved_at).toLocaleDateString('ar-SA')}` : plan.continuedFromPeriod ? 'خطة مستمرة؛ الاعتماد الأصلي غير متاح أو تغيّر محتواها' : 'بانتظار إعداد واعتماد المعلم'}</p>;
}

const field = 'w-full rounded-lg border border-input bg-background p-2 text-sm text-foreground disabled:cursor-not-allowed disabled:bg-muted/60 read-only:bg-muted/60';
const validPeriod = (value: string | undefined): value is RemedialScope['period'] => value === 'p1' || value === 'p2' || value === 'final';
const blankAction = (): RemedialAction => ({ action: '', owner: '', duration: '', date: '', status: '', note: '' });

export function RemedialOfficialEditor({ analysisId, plan, currentScore = null, currentMax = 100, currentPeriod, onClose, onSaved, onSaveOfficial }: {
  analysisId?: string | undefined; plan: Plan; currentScore?: number | null; currentMax?: number; currentPeriod?: string | undefined;
  onClose: () => void; onSaved: (p: Plan) => void;
  /** خطة من خارج تحليلات النتائج: تُحفظ عند صاحبها بالنموذج نفسه، دون مسار اعتماد التحليل. */
  onSaveOfficial?: (o: RemedialOfficial) => Promise<boolean>;
}) {
  const [o, setO] = useState<RemedialOfficial>(() => officialOf(plan));
  const period = validPeriod(currentPeriod) ? currentPeriod : plan.periodFollowups?.at(-1)?.period;
  const initialFollowup = useMemo(() => period ? plan.periodFollowups?.find(f => f.period === period) ?? emptyRemedialFollowup(period, analysisId ?? '', currentScore, currentMax) : null, [analysisId, currentMax, currentScore, period, plan.periodFollowups]);
  const [followup, setFollowup] = useState<RemedialPeriodFollowup | null>(initialFollowup);
  const [busy, setBusy] = useState(false);
  const [canApprove, setCanApprove] = useState(false);
  const [myName, setMyName] = useState('');
  const [picked, setPicked] = useState(false);
  const [sig, setSig] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [counselors, setCounselors] = useState<string[]>([]);
  const approval = usePlanApproval(analysisId, plan);
  const [hasApproval, setHasApproval] = useState(false);
  const continued = Boolean(plan.continuedFromPeriod || (plan.originAnalysisId && plan.originAnalysisId !== analysisId));
  const locked = continued || hasApproval;
  const review = subjectGoalReview(o, subject);
  const goalRows = officialGoalRows(o);

  useEffect(() => {
    const approvalAnalysisId = plan.originAnalysisId || analysisId;
    if (!approvalAnalysisId) return;
    void supabase.from('remedial_plan_approvals').select('plan_id').eq('analysis_id', approvalAnalysisId).eq('plan_id', plan.id).maybeSingle().then(({ data }) => setHasApproval(Boolean(data)));
  }, [analysisId, plan.id, plan.originAnalysisId]);
  useEffect(() => {
    if (!analysisId) return;
    void supabase.from('result_analyses').select('subject').eq('id', analysisId).single().then(({ data }) => setSubject(data?.subject ?? ''));
    void supabase.rpc('platform_people_directory', { _category: 'improvement' }).then(({ data }) => {
      setCounselors([...new Set((data ?? []).filter(p => /موجه|مرشد/.test(p.job_title ?? '')).map(p => p.full_name))].sort((a, b) => a.localeCompare(b, 'ar')));
    });
  }, [analysisId]);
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
    if (onSaveOfficial) {
      if (approve) return;
      setBusy(true); const ok = await onSaveOfficial(o); setBusy(false);
      if (ok) { onSaved({ ...plan, official: o }); onClose(); }
      return;
    }
    if (!analysisId) { toast.error('احفظ التحليل والخطة أولًا'); return; }
    if (approve && locked) { toast.error('الخطة المستمرة أو المعتمدة مقفلة؛ احفظ متابعة الفترة فقط'); return; }
    if (approve && !canApproveSteps(o)) { toast.error('أضف إجراءً علاجيًا واحدًا على الأقل'); return; }
    if (approve && (!review.reviewed || !review.goals || review.incomplete)) { toast.error('أكمل المهارات ومستوياتها الحالية والمستهدفة، وراجع ارتباطها بالمادة قبل الاعتماد'); return; }
    if (approve && (!picked || !sig)) { toast.error('اختر اسمك ووقّع يدويًا قبل الاعتماد'); return; }
    setBusy(true);
    const payload = followup ? JSON.parse(JSON.stringify({ ...followup, score: currentScore, max: currentMax })) : null;
    const { data, error } = await supabase.rpc('save_remedial_steps', {
      _analysis_id: analysisId, _plan_id: plan.id, _official: JSON.parse(JSON.stringify(locked ? (plan.official ?? {}) : o)), _approve: approve,
      _signature: approve ? sig! : '', _period_followup: payload,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    onSaved(data as unknown as Plan); toast.success(approve ? `اعتمدت الخطة وأصبحت متاحة للمشرف، ${appreciation('plan_approval')}` : locked ? 'حُفظت متابعة الفترة دون تغيير الخطة المعتمدة' : 'حُفظت الخطة'); onClose();
  };

  const updateStep = (index: number, key: keyof RemedialAction, value: string) => setO({ ...o, steps: o.steps.map((row, i) => i === index ? { ...row, [key]: value } : row) });
  const updateEntry = (index: number, key: keyof RemedialAction, value: string) => setFollowup(f => f ? { ...f, entries: f.entries.map((row, i) => i === index ? { ...row, [key]: value } : row) } : f);
  const actionRows = [
    ...o.steps.map((row, index) => ({ row, source: 'step' as const, index, readOnly: locked })),
    ...o.weekly.map((row, index) => ({ row: { action: row.work, owner: '', duration: '', date: row.date ?? '', status: row.status ?? '', note: row.notes }, source: 'legacy' as const, index, readOnly: true })),
    ...(followup?.entries ?? []).map((row, index) => ({ row, source: 'period' as const, index, readOnly: false })),
  ];

  return <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-3" dir="rtl"><div role="dialog" aria-modal="true" aria-label="إعداد واعتماد الخطة العلاجية" className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-lg bg-card p-4 sm:p-6">
    <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-extrabold text-primary">إعداد واعتماد الخطة العلاجية</h2><p className="text-sm">{plan.title} · {plan.students.join('، ')}</p></div><Button variant="ghost" size="icon" aria-label="إغلاق" onClick={onClose}><X className="size-5" /></Button></div>
    <PlanApprovalLabel analysisId={analysisId} plan={plan} />
    {locked && <p className="mt-3 flex items-start gap-2 rounded-lg border border-gold/40 bg-gold/5 p-3 text-sm"><LockKeyhole className="mt-0.5 size-4 shrink-0 text-primary" />التشخيص والأهداف والاعتماد الأصلي مقفلة. يمكنك تسجيل إجراءات وملاحظات الفترة الحالية فقط؛ تبقى بيانات النموذج السابق ظاهرة للقراءة.</p>}
    <div className="mt-4 space-y-6">
      <section className="space-y-3"><h3 className="border-b border-gold pb-2 font-extrabold text-primary">أولًا: التشخيص</h3>
        <div className="flex flex-wrap gap-4">{['اختبار تشخيصي', 'أعمال فصلية', 'ملاحظة المعلم', 'أخرى'].map(s => <label key={s} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={locked} checked={o.sources.includes(s)} onChange={e => setO({ ...o, sources: e.target.checked ? [...o.sources, s] : o.sources.filter(v => v !== s) })} />{s}</label>)}</div>
        <p className="rounded-lg bg-primary/5 p-3 text-sm"><b>{onSaveOfficial ? 'نسبة إتقان الناتج في الاختبار التشخيصي: ' : 'الدرجة المسحوبة من التحليل: '}</b>{currentScore === null ? 'غير مرصودة' : `${currentScore} من ${currentMax}`}</p>
        <label className="grid gap-1 text-xs font-bold text-muted-foreground">أسباب الضعف<textarea className={field} readOnly={locked} rows={2} value={o.causes} onChange={e => setO({ ...o, causes: e.target.value })} /></label>
        {o.diagnosis && <p className="whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-3 text-sm"><b>ملاحظات تشخيصية محفوظة من النموذج السابق (للقراءة): </b>{o.diagnosis}</p>}
      </section>

      <section className="space-y-3"><h3 className="border-b border-gold pb-2 font-extrabold text-primary">ثانيًا: المهارات والأهداف</h3>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] border-collapse text-sm [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:p-2"><thead><tr><th>المهارة</th><th>المستوى الحالي</th><th>المستوى المستهدف</th><th>المستوى بعد الخطة</th>{!locked && <th />}</tr></thead><tbody>
          {goalRows.map((row, i) => <tr key={i}><td><textarea aria-label={`المهارة ${i + 1}`} className={field} readOnly={locked} value={row.skill} onChange={e => setO({ ...o, goals: o.goals.map((g, j) => j === i ? { ...g, skill: e.target.value } : g) })} /></td><td><textarea aria-label={`المستوى الحالي ${i + 1}`} className={field} readOnly={locked} value={row.current} onChange={e => setO({ ...o, goals: o.goals.map((g, j) => j === i ? { ...g, current: e.target.value } : g) })} />{!o.goals[i]?.current && row.current && <small className="text-muted-foreground">قيمة محفوظة من النموذج السابق</small>}</td><td><textarea aria-label={`المستوى المستهدف ${i + 1}`} className={field} readOnly={locked} value={row.target} onChange={e => setO({ ...o, goals: o.goals.map((g, j) => j === i ? { ...g, target: e.target.value } : g) })} /></td><td><textarea aria-label={`المستوى بعد الخطة ${i + 1}`} className={field} readOnly={locked} value={row.after ?? ''} onChange={e => setO({ ...o, goals: o.goals.map((g, j) => j === i ? { ...g, after: e.target.value } : g) })} /></td>{!locked && <td><Button variant="ghost" size="icon" aria-label={`حذف الهدف ${i + 1}`} onClick={() => setO({ ...o, goals: o.goals.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></Button></td>}</tr>)}
          {!goalRows.length && <tr><td colSpan={locked ? 4 : 5} className="text-center text-muted-foreground">لم تُضف مهارات بعد.</td></tr>}
        </tbody></table></div>
        {!locked && <Button size="sm" variant="outline" onClick={() => setO({ ...o, goals: [...o.goals, { skill: '', current: '', target: '', after: '' }] })}><Plus className="size-4" />إضافة مهارة</Button>}
        <div className="border-s-4 border-gold ps-3"><p className="text-sm">المهارات المحددة: {review.goals} · أهداف تحتاج استكمالًا: {review.incomplete}</p>{!locked && <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" checked={review.reviewed} disabled={!subject} onChange={e => setO({ ...o, subjectReviewed: e.target.checked ? subject : '' })} />راجعت ارتباط المهارات والأهداف بمادة {subject || 'غير المحددة'} وبالأدلة الفعلية</label>}</div>
      </section>

      <section className="space-y-3"><h3 className="border-b border-gold pb-2 font-extrabold text-primary">ثالثًا: الإجراءات والمتابعة</h3>
        <RemedialPeriodProgress plan={plan} {...(period ? { current: { period, analysisId: analysisId ?? '', score: currentScore, max: currentMax } } : {})} compact />
        {followup && <div className="grid gap-3 rounded-lg bg-primary/5 p-3 sm:grid-cols-2"><label className="grid gap-1 text-xs font-bold">الإجراءات المنفذة في {period ? (period === 'p1' ? 'الفترة الأولى' : period === 'p2' ? 'الفترة الثانية' : 'الاختبار النهائي') : 'الفترة'}<textarea className={field} rows={2} value={followup.actions} onChange={e => setFollowup({ ...followup, actions: e.target.value })} /></label><label className="grid gap-1 text-xs font-bold">ملاحظات الفترة<textarea className={field} rows={2} value={followup.notes} onChange={e => setFollowup({ ...followup, notes: e.target.value })} /></label></div>}
        <div className="overflow-x-auto"><table className="w-full min-w-[800px] border-collapse text-sm [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:p-2"><thead><tr><th>الإجراء</th><th>المسؤول</th><th>التاريخ</th><th>الحالة</th><th>ملاحظة</th><th /></tr></thead><tbody>
          {actionRows.map(({ row, source, index, readOnly }) => {
            const update = (key: keyof RemedialAction, value: string) => source === 'step' ? updateStep(index, key, value) : source === 'period' ? updateEntry(index, key, value) : undefined;
            const prefix = `${source}-${index}`;
            return <tr key={prefix}><td><textarea aria-label={`الإجراء ${prefix}`} className={field} readOnly={readOnly} value={row.action} onChange={e => update('action', e.target.value)} />{source === 'legacy' && <small className="text-muted-foreground">متابعة محفوظة من النموذج السابق</small>}</td><td><input aria-label={`المسؤول ${prefix}`} className={field} readOnly={readOnly} value={row.owner} onChange={e => update('owner', e.target.value)} /></td><td><input aria-label={`التاريخ ${prefix}`} type="date" className={field} readOnly={readOnly} value={row.date ?? ''} onChange={e => update('date', e.target.value)} /></td><td><select aria-label={`الحالة ${prefix}`} className={field} disabled={readOnly} value={row.status ?? ''} onChange={e => update('status', e.target.value)}><option value="">لم يُحدد</option><option>نُفذ</option><option>لم يُنفذ</option><option>يحتاج متابعة</option></select></td><td><textarea aria-label={`ملاحظة ${prefix}`} className={field} readOnly={readOnly} value={row.note ?? ''} onChange={e => update('note', e.target.value)} />{row.duration && <small className="text-muted-foreground">المدة المحفوظة: {row.duration}</small>}</td><td>{!readOnly && <Button variant="ghost" size="icon" aria-label={`حذف الإجراء ${prefix}`} onClick={() => source === 'step' ? setO({ ...o, steps: o.steps.filter((_, j) => j !== index) }) : setFollowup(f => f ? { ...f, entries: f.entries.filter((_, j) => j !== index) } : f)}><Trash2 className="size-4" /></Button>}</td></tr>;
          })}
          {!actionRows.length && <tr><td colSpan={6} className="text-center text-muted-foreground">لم تُسجل إجراءات بعد.</td></tr>}
        </tbody></table></div>
        <div className="flex flex-wrap gap-2">{!locked && <Button size="sm" variant="outline" onClick={() => setO({ ...o, steps: [...o.steps, blankAction()] })}><Plus className="size-4" />إضافة إجراء للخطة</Button>}{followup && <Button size="sm" variant="outline" onClick={() => setFollowup({ ...followup, entries: [...followup.entries, blankAction()] })}><Plus className="size-4" />إضافة متابعة للفترة</Button>}</div>
      </section>

      <section className="space-y-3"><h3 className="border-b border-gold pb-2 font-extrabold text-primary">رابعًا: القرار والاعتماد</h3>
        {(followup?.decision || plan.closureDecision) && <p className="rounded-lg border border-success/30 bg-success/5 p-3 font-bold text-success">قرار إغلاق الخطة: تحققت الأهداف — تبقى الدرجات والمتابعة محفوظة.</p>}
        <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-bold">القرار<select className={field} disabled={locked} value={o.decision} onChange={e => setO({ ...o, decision: e.target.value })}><option value="">لم يُحدد</option>{['تحققت الأهداف', 'تحققت جزئيًا', 'لم تتحقق'].map(v => <option key={v}>{v}</option>)}</select></label><label className="text-xs font-bold">الإجراء التالي<select className={field} disabled={locked} value={o.next} onChange={e => setO({ ...o, next: e.target.value })}><option value="">لم يُحدد</option>{['إنهاء مع متابعة', 'تمديد الخطة', 'إحالة للدعم المناسب'].map(v => <option key={v}>{v}</option>)}</select></label></div>
        <label className="grid gap-1 text-xs font-bold">التوصيات<textarea className={field} readOnly={locked} rows={2} value={o.recommendations} onChange={e => setO({ ...o, recommendations: e.target.value })} /></label>
        <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-xs font-bold">الموجه الطلابي<select className={field} disabled={locked} value={o.counselor} onChange={e => setO({ ...o, counselor: e.target.value })}><option value="">اختر الموجه الطلابي</option>{[...new Set([...counselors, o.counselor].filter(Boolean))].map(name => <option key={name}>{name}</option>)}</select></label><label className="grid gap-1 text-xs font-bold">تاريخ التقييم<input type="date" className={field} readOnly={locked} value={/^\d{4}-\d{2}-\d{2}$/.test(o.evaluationDate) ? o.evaluationDate : ''} onChange={e => setO({ ...o, evaluationDate: e.target.value })} />{o.evaluationDate && !/^\d{4}-\d{2}-\d{2}$/.test(o.evaluationDate) && <small>التاريخ المحفوظ: {o.evaluationDate}</small>}</label></div>
        {canApprove && !locked && <div className="space-y-3 rounded-lg border-2 border-gold p-3"><h3 className="font-bold text-primary">اعتماد معلم المادة</h3><label className="grid gap-1 text-xs font-bold text-muted-foreground">اسم المعلم المعِد للخطة<select className={field} value={picked ? 'me' : ''} onChange={e => setPicked(e.target.value === 'me')}><option value="">اختر اسمك</option><option value="me">{myName}</option></select></label>{picked && <div><p className="mb-1 text-xs font-bold text-muted-foreground">التوقيع اليدوي</p><SignaturePad onChange={setSig} /></div>}</div>}
        {approval?.signature && <div className="flex items-center gap-3 rounded-lg border border-border p-3"><b>توقيع معلم المادة ({approval.teacher_name}):</b><img src={approval.signature} alt="توقيع معلم المادة" className="h-14 w-40 object-contain" /></div>}
      </section>
    </div>
    <div className="sticky bottom-0 mt-4 flex flex-wrap justify-end gap-2 border-t border-border bg-card py-3"><Button variant="outline" disabled={busy} onClick={() => void save(false)}><Save className="size-4" />{locked ? 'حفظ متابعة الفترة' : 'حفظ الخطة'}</Button>{canApprove && !locked && <Button disabled={busy || !canApproveSteps(o) || !picked || !sig} onClick={() => void save(true)}><CheckCircle className="size-4" />اعتماد وإظهار للمشرف</Button>}</div>
  </div></div>;
}
