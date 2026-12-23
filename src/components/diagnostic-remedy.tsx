import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { gradeName } from '@/lib/textbook-lessons';
import { ACADEMIC_YEAR } from '@/lib/diagnostic-tests';
import { newPlan, type Plan } from '@/components/results-plans';
import { RemedialOfficialEditor } from '@/components/remedial-official-editor';
import { officialOf, type RemedialOfficial } from '@/lib/remedial-official';
import { ACTION_KINDS, ACTION_STATUSES, PLAN_SOURCE, actionComparison, actionsFor, followup, followupAlerts, impactStudents, teacherBoard, type ActionKind, type ActionStatus, type Followup, type RemedyAction } from '@/lib/diagnostic-remedy';

const inp = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm';
const th = 'border-b border-border bg-muted/60 px-3 py-2 text-start font-bold';
const td = 'border-b border-border px-3 py-2 align-top leading-7';
const ar = (n: number) => n.toLocaleString('ar-SA');
const pct = (r: number | null) => (r === null ? '—' : `${ar(r)}٪`);
const arabicError = (message: string | undefined, fallback: string) => (message && /[\u0600-\u06FF]/.test(message) ? message : fallback);
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d: string, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const cls = (a: { grade: number; section: string }) => `${gradeName(a.grade)} / ${a.section}`;

/** متابعة العلاج لعام دراسي: النواتج التي فيها خلل والإجراءات ونتائج بعد العلاج، بحسب صلاحية المستخدم. */
export function useFollowup(year: number) {
  const [data, setData] = useState<Followup | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const { data: raw, error } = await supabase.rpc('diagnostic_followup', { _year: year });
    const p = followup.safeParse(raw);
    if (error || !p.success) { setFailed(true); return; }
    setFailed(false); setData(p.data);
  }, [year]);
  useEffect(() => { setData(null); void reload(); }, [reload]);
  return { data, failed, reload };
}

/** خطة الطالب الفردية بالنموذج الرسمي نفسه، معبأة من التشخيص. */
function diagnosticPlan(t: ActionTarget, s: { name: string; rate: number | null }, threshold: number, start: string, end: string): Plan {
  const p = newPlan('rem', [s.name], `خطة علاجية: الناتج ${t.number}`, t.subject);
  const rate = s.rate === null ? 'غير مرصودة' : `${s.rate}٪`;
  return { ...p, skills: `${t.number} — ${t.text}`, start, end, official: { ...officialOf(p), sources: [PLAN_SOURCE], diagnosis: `لم يتقن الطالب الناتج «${t.text}» في اختبار «${t.title}»، ونسبة إتقانه ${rate}.${t.prior ? ' الخلل متراكم من الصف السابق، ويبدأ العلاج من مستوى ذلك الصف.' : ''}`, baseline: rate, goals: [{ skill: `${t.number} — ${t.text}`, current: rate, target: `${threshold}٪ فأكثر` }], evaluationDate: end } };
}

export type ActionTarget = { test_id: string; title: string; subject: string; grade: number; section: string; outcome_id: string; prior: boolean; number: string; text: string; rate: number | null; kind: ActionKind; students: { id: string; name: string; rate: number | null; weak: boolean }[]; teachers: string[]; threshold: number };

/** إنشاء إجراء علاجي: الطلاب والناتج ونسبته معبأة تلقائيًا من التشخيص. */
export function ActionDialog({ target, onClose, onSaved }: { target: ActionTarget; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<ActionKind>(target.kind);
  const weak = useMemo(() => target.students.filter((s) => s.weak).map((s) => s.id), [target]);
  const [picked, setPicked] = useState<string[]>(target.kind === 'reteach' ? target.students.map((s) => s.id) : weak);
  const [responsible, setResponsible] = useState(target.teachers[0] ?? '');
  const [start, setStart] = useState(today());
  const [remeasure, setRemeasure] = useState(addDays(today(), 14));
  const [status, setStatus] = useState<ActionStatus>('pending');
  const [busy, setBusy] = useState(false);
  const changeKind = (k: ActionKind) => { setKind(k); setPicked(k === 'reteach' ? target.students.map((s) => s.id) : weak); };
  const save = async () => {
    if (!picked.length) { toast.error('اختر طلاب الإجراء'); return; }
    if (!responsible.trim()) { toast.error('اكتب اسم المسؤول'); return; }
    if (remeasure < start) { toast.error('تاريخ إعادة القياس بعد تاريخ البدء'); return; }
    setBusy(true);
    const plans = kind === 'individual' ? Object.fromEntries(target.students.filter((s) => picked.includes(s.id)).map((s) => [s.id, diagnosticPlan(target, s, target.threshold, start, remeasure)])) : {};
    const { error } = await supabase.rpc('save_diagnostic_action', { _id: null as unknown as string, _expected: 0, _data: JSON.parse(JSON.stringify({ test_id: target.test_id, section: target.section, outcome_id: target.outcome_id, prior: target.prior, kind, students: picked, responsible, start_date: start, remeasure_date: remeasure, status, plans })) });
    setBusy(false);
    if (error) { toast.error(arabicError(error.message, 'تعذر حفظ الإجراء العلاجي')); return; }
    toast.success(kind === 'individual' ? 'أُنشئ الإجراء، والخطة الفردية داخل «الخطط العلاجية» ← «من الاختبارات التشخيصية»' : 'أُنشئ الإجراء العلاجي');
    onSaved(); onClose();
  };
  return <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-3" dir="rtl"><div role="dialog" aria-modal="true" aria-label="إنشاء إجراء علاجي" className="max-h-[92vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-card p-5">
    <div><h2 className="font-display text-lg font-bold">إنشاء إجراء علاجي</h2><p className="mt-1 text-sm leading-7"><b>{target.number}</b> — {target.text}{target.prior && ' (كما دُرس في الصف السابق)'}</p><p className="text-xs text-muted-foreground">{target.subject} · {cls(target)} · نسبة إتقان الفصل للناتج: <b className="tabular-nums">{pct(target.rate)}</b> · مصدر التشخيص: {PLAN_SOURCE} «{target.title}»</p></div>
    <label className="block text-sm">نوع الإجراء<select aria-label="نوع الإجراء" value={kind} onChange={(e) => changeKind(e.target.value as ActionKind)} className={`${inp} mt-1`}>{(Object.keys(ACTION_KINDS) as ActionKind[]).map((k) => <option key={k} value={k}>{ACTION_KINDS[k]}</option>)}</select></label>
    {kind === 'individual' && <p className="rounded-lg bg-primary/5 p-3 text-xs leading-6">تُنشأ لكل طالب مختار خطة علاجية مستقلة داخل «الخطط العلاجية» تحت «من الاختبارات التشخيصية»، ولا تتغير الخطط الحالية.</p>}
    <fieldset className="rounded-xl border border-border p-3"><legend className="px-1 text-sm font-bold">الطلاب ({ar(picked.length)})</legend>
      <div className="grid max-h-52 gap-1 overflow-y-auto sm:grid-cols-2">{target.students.map((s) => <label key={s.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={picked.includes(s.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((x) => x !== s.id))} /><span className="min-w-0 truncate">{s.name}</span><span className={`ms-auto shrink-0 text-xs tabular-nums ${s.weak ? 'font-bold text-destructive' : 'text-muted-foreground'}`}>{pct(s.rate)}</span></label>)}</div></fieldset>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm">المسؤول<input aria-label="المسؤول" value={responsible} onChange={(e) => setResponsible(e.target.value)} className={`${inp} mt-1`} /></label>
      <label className="block text-sm">الحالة<select aria-label="حالة الإجراء" value={status} onChange={(e) => setStatus(e.target.value as ActionStatus)} className={`${inp} mt-1`}>{(Object.keys(ACTION_STATUSES) as ActionStatus[]).map((k) => <option key={k} value={k}>{ACTION_STATUSES[k]}</option>)}</select></label>
      <label className="block text-sm">تاريخ البدء<input type="date" aria-label="تاريخ البدء" value={start} onChange={(e) => setStart(e.target.value)} className={`${inp} mt-1`} /></label>
      <label className="block text-sm">تاريخ إعادة القياس<input type="date" aria-label="تاريخ إعادة القياس" value={remeasure} onChange={(e) => setRemeasure(e.target.value)} className={`${inp} mt-1`} /></label>
    </div>
    <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={busy} onClick={onClose}>إلغاء</Button><Button disabled={busy} onClick={() => void save()}>حفظ الإجراء</Button></div>
  </div></div>;
}

function ActionCard({ a, threshold, reload, onOpenTests }: { a: RemedyAction; threshold: number; reload: () => Promise<void>; onOpenTests?: (() => void) | undefined }) {
  const [edit, setEdit] = useState({ responsible: a.responsible, start: a.start_date, remeasure: a.remeasure_date, status: a.status });
  const [busy, setBusy] = useState(false);
  useEffect(() => setEdit({ responsible: a.responsible, start: a.start_date, remeasure: a.remeasure_date, status: a.status }), [a]);
  const c = actionComparison(a, threshold);
  const dirty = edit.responsible !== a.responsible || edit.start !== a.start_date || edit.remeasure !== a.remeasure_date || edit.status !== a.status;
  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string, fail: string) => { setBusy(true); const { error } = await fn(); setBusy(false); if (error) { toast.error(arabicError(error.message, fail)); if (/حدّث الصفحة/.test(error.message)) await reload(); return false; } if (ok) toast.success(ok); await reload(); return true; };
  const save = () => run(() => supabase.rpc('save_diagnostic_action', { _id: a.id, _expected: a.version, _data: { responsible: edit.responsible, start_date: edit.start, remeasure_date: edit.remeasure, status: edit.status } }), 'حُفظ الإجراء', 'تعذر حفظ الإجراء');
  const remove = () => { if (confirm('حذف هذا الإجراء العلاجي؟')) void run(() => supabase.rpc('delete_diagnostic_action', { _id: a.id, _expected: a.version }), 'حُذف الإجراء', 'تعذر حذف الإجراء'); };
  const remeasure = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('create_remeasure_test', { _action: a.id });
    setBusy(false);
    if (error) { toast.error(arabicError(error.message, 'تعذر إنشاء اختبار إعادة القياس')); return; }
    const n = Number((data as { questions?: number } | null)?.questions ?? 0);
    toast.success(n ? `أُنشئ اختبار إعادة القياس مسودةً فيها ${ar(n)} سؤالًا مقترحًا من بنك الأسئلة. راجعه واعتمده من «إنشاء اختبار».` : 'أُنشئ اختبار إعادة القياس مسودةً، ولا توجد في بنك الأسئلة أسئلة لهذا الناتج؛ أضف أسئلته من «إنشاء اختبار».');
    await reload();
  };
  return <article data-testid="remedy-action" className="space-y-3 rounded-2xl border border-border bg-card p-4">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"><div className="min-w-0"><h4 className="font-bold leading-7">{a.number} — {a.text}{a.prior && <span className="text-muted-foreground"> (الصف السابق)</span>}</h4><p className="text-xs text-muted-foreground">{a.subject} · {cls(a)} · {a.title} · قبل العلاج: <b className="tabular-nums">{pct(a.rate)}</b> · {ar(a.students.length)} طالبًا</p></div><span className="h-fit shrink-0 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">{ACTION_KINDS[a.kind]}</span></div>
    <div className="grid gap-3 sm:grid-cols-4">
      <label className="block text-xs">المسؤول<input aria-label="المسؤول عن الإجراء" value={edit.responsible} onChange={(e) => setEdit({ ...edit, responsible: e.target.value })} className={`${inp} mt-1`} /></label>
      <label className="block text-xs">تاريخ البدء<input type="date" aria-label="بدء الإجراء" value={edit.start} onChange={(e) => setEdit({ ...edit, start: e.target.value })} className={`${inp} mt-1`} /></label>
      <label className="block text-xs">إعادة القياس<input type="date" aria-label="إعادة قياس الإجراء" value={edit.remeasure} onChange={(e) => setEdit({ ...edit, remeasure: e.target.value })} className={`${inp} mt-1`} /></label>
      <label className="block text-xs">الحالة<select aria-label="حالة الإجراء الحالي" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as ActionStatus })} className={`${inp} mt-1`}>{(Object.keys(ACTION_STATUSES) as ActionStatus[]).map((k) => <option key={k} value={k}>{ACTION_STATUSES[k]}</option>)}</select></label>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {dirty && <Button size="sm" disabled={busy} onClick={() => void save()}>حفظ التعديل</Button>}
      {!a.remeasure ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void remeasure()}>اختبار إعادة قياس</Button>
        : <span className="text-xs leading-6">اختبار إعادة القياس: <b>{a.remeasure.title}</b> — {a.remeasure.applied ? (c.measured ? 'رُصدت نتائجه' : 'جُهّز ولم تُرصد نتائجه بعد') : a.remeasure.status === 'approved' ? 'معتمد؛ طبّقه وارصد نتائجه' : 'مسودة؛ راجعه واعتمده'}{onOpenTests && <button type="button" className="ms-2 font-bold text-primary underline" onClick={onOpenTests}>فتح «إنشاء اختبار»</button>}</span>}
      <Button size="sm" variant="ghost" className="ms-auto text-destructive" disabled={busy} onClick={remove}>حذف</Button>
    </div>
    {c.measured > 0 ? <div className="overflow-x-auto"><p className="mb-2 text-sm">الناتج قبل العلاج <b className="tabular-nums">{pct(c.before)}</b> وبعده <b className="tabular-nums">{pct(c.after)}</b>: <b data-testid="outcome-change" className={c.change === 'declined' ? 'text-destructive' : 'text-primary'}>{c.label}</b></p>
      <table aria-label="مقارنة قبل العلاج وبعده" className="w-full border-collapse text-sm"><thead><tr>{['الطالب', 'قبل العلاج', 'بعد العلاج', 'النتيجة'].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr></thead>
        <tbody>{c.rows.map((r) => <tr key={r.id} data-testid="compare-row"><td className={td}>{r.name}</td><td className={`${td} tabular-nums`}>{pct(r.before)}</td><td className={`${td} tabular-nums`}>{pct(r.after)}</td><td className={`${td} font-bold ${r.change === 'declined' ? 'text-destructive' : r.label === 'متقن بعد العلاج' ? 'text-primary' : ''}`}>{r.label}</td></tr>)}</tbody></table></div>
      : <p className="text-xs text-muted-foreground">تظهر مقارنة قبل العلاج وبعده لكل طالب بعد رصد اختبار إعادة القياس.</p>}
  </article>;
}

/** العلاج والمتابعة: التنبيهات، لوحة الوكيل، والإجراءات مع المقارنة. */
export function RemedyView({ data, reload, onOpenTests }: { data: Followup; reload: () => Promise<void>; onOpenTests?: (() => void) | undefined }) {
  const alerts = useMemo(() => followupAlerts(data, today()), [data]);
  const board = useMemo(() => teacherBoard(data), [data]);
  const untreated = data.gaps.filter((g) => !actionsFor(g, data.actions).length).length;
  return <div className="space-y-4">
    <div className="rounded-2xl border border-border bg-card p-4"><h3 className="font-bold">التنبيهات ({ar(alerts.length)})</h3>
      {!alerts.length ? <p className="mt-2 text-sm text-muted-foreground">لا توجد تنبيهات: لا ناتج فيه خلل تجاوز أسبوعًا دون إجراء، ولا إجراء تجاوز تاريخ إعادة القياس.</p>
        : <ul aria-label="تنبيهات العلاج" className="mt-2 space-y-2">{alerts.slice(0, 40).map((a) => <li key={a.key} data-testid="remedy-alert" data-type={a.type} className={`rounded-xl border p-3 text-sm leading-7 ${a.type === 'overdue' ? 'border-destructive/40 bg-destructive/5' : 'border-gold bg-gold/20'}`}>{a.text} <span className="text-xs text-muted-foreground">— {a.subject} · {cls(a)}</span></li>)}{alerts.length > 40 && <li className="text-xs text-muted-foreground">و{ar(alerts.length - 40)} تنبيهًا آخر.</li>}</ul>}</div>
    {data.manage && <div className="rounded-2xl border border-border bg-card p-4"><h3 className="font-bold">لوحة المتابعة: المعلمون والمواد</h3><p className="mt-1 text-xs text-muted-foreground">«عولج» = له إجراء حالته منتهٍ، و«أُتقن» = وصل طلاب الإجراء إلى حد الإتقان في إعادة القياس. بلا إجراء حتى الآن: {ar(untreated)} ناتجًا.</p>
      {!board.length ? <p className="mt-2 text-sm text-muted-foreground">لا يوجد ناتج فيه خلل.</p> : <div className="mt-2 overflow-x-auto"><table aria-label="لوحة متابعة المعلمين" className="w-full border-collapse text-sm"><thead><tr>{['المعلم', 'المادة', 'نواتج فيها خلل', 'عولج', 'أُتقن'].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr></thead>
        <tbody>{board.map((b) => <tr key={`${b.teacher}|${b.subject}`} data-testid="board-row"><td className={td}>{b.teacher}</td><td className={td}>{b.subject}</td><td className={`${td} font-bold tabular-nums`}>{ar(b.gaps)}</td><td className={`${td} tabular-nums`}>{ar(b.treated)}</td><td className={`${td} tabular-nums`}>{ar(b.mastered)}</td></tr>)}</tbody></table></div>}</div>}
    <div className="space-y-3"><h3 className="font-bold">الإجراءات العلاجية ({ar(data.actions.length)})</h3>
      {!data.actions.length ? <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لا توجد إجراءات بعد. افتح «الفصل» واختر الاختبار والفصل، ثم اضغط «إنشاء إجراء علاجي» بجانب الناتج الذي فيه خلل.</p>
        : data.actions.map((a) => <ActionCard key={a.id} a={a} threshold={data.threshold} reload={reload} onOpenTests={onOpenTests} />)}</div>
  </div>;
}

/** قسم «من الاختبارات التشخيصية» داخل شاشة الخطط العلاجية: خطط فردية مستقلة عن خطط التحليلات. */
export function DiagnosticPlans() {
  const { data, reload } = useFollowup(ACADEMIC_YEAR);
  const [open, setOpen] = useState<{ a: RemedyAction; sid: string; plan: Plan } | null>(null);
  const rows = (data?.actions ?? []).filter((a) => a.kind === 'individual').flatMap((a) => a.students.flatMap((s) => { const plan = a.plans[s.id] as Plan | undefined; return plan ? [{ a, s, plan }] : []; }));
  if (!rows.length) return null;
  const save = async (o: RemedialOfficial) => {
    if (!open) return false;
    const { error } = await supabase.rpc('save_diagnostic_plan', { _action: open.a.id, _student: open.sid, _expected: open.a.version, _plan: JSON.parse(JSON.stringify({ ...open.plan, official: o })) });
    if (error) { toast.error(arabicError(error.message, 'تعذر حفظ الخطة')); return false; }
    toast.success('حُفظت الخطة'); await reload(); return true;
  };
  return <section aria-label="خطط من الاختبارات التشخيصية" className="rounded-2xl border border-border bg-card p-4 sm:p-5">
    <b className="text-primary">من الاختبارات التشخيصية ({ar(rows.length)})</b><p className="text-xs text-muted-foreground">خطط فردية أُنشئت من صفحة «التشخيص»، مستقلة عن خطط تحليلات النتائج.</p>
    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{rows.map(({ a, s, plan }) => <div key={`${a.id}${s.id}`} data-testid="diagnostic-plan" className="rounded-xl border border-border p-3 text-sm leading-7">
      <p className="font-extrabold text-primary">👤 {s.name}</p><p className="text-xs text-muted-foreground">{a.subject} · {cls(a)} · مصدر التشخيص: {PLAN_SOURCE}</p>
      <p className="mt-1"><b>{a.number}</b> — {a.text}</p><p className="text-xs">نسبة الإتقان: <b className="tabular-nums">{pct(s.rate)}</b> · المسؤول: {a.responsible} · {ACTION_STATUSES[a.status]}</p>
      <Button size="sm" variant="outline" className="mt-2" onClick={() => setOpen({ a, sid: s.id, plan })}>إعداد الخطة</Button></div>)}</div>
    {open && <RemedialOfficialEditor plan={open.plan} currentScore={open.a.students.find((s) => s.id === open.sid)?.rate ?? null} currentMax={100} onClose={() => setOpen(null)} onSaved={() => undefined} onSaveOfficial={save} />}
  </section>;
}

export type ImpactImport = { title: string; owner: string; group: string; preDate: string; postDate: string; skill: string; subject: string; threshold: number; students: { name: string; pre: string; post: string }[] };
/** نتائج قبل العلاج وبعده من الاختبارات التشخيصية، تُفتح في أداة قياس الأثر القبلي والبعدي. */
export function DiagnosticImpact({ onUse }: { onUse: (x: ImpactImport) => void }) {
  const { data } = useFollowup(ACADEMIC_YEAR);
  const rows = (data?.actions ?? []).flatMap((a) => { const c = actionComparison(a, data?.threshold ?? 50); return c.measured ? [{ a, c }] : []; });
  if (!data || !rows.length) return null;
  return <section aria-label="نتائج الاختبارات التشخيصية قبل العلاج وبعده" className="rounded-xl border border-border bg-card p-4 print:hidden">
    <h2 className="font-bold">من الاختبارات التشخيصية: قبل العلاج وبعده</h2>
    <div className="mt-2 overflow-x-auto"><table className="w-full border-collapse text-sm"><thead><tr>{['الناتج', 'المادة والفصل', 'الطلاب', 'قبل', 'بعد', 'النتيجة', ''].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr></thead>
      <tbody>{rows.map(({ a, c }) => <tr key={a.id} data-testid="impact-diagnostic"><td className={`${td} min-w-48`}><b>{a.number}</b> — {a.text}</td><td className={td}>{a.subject} · {cls(a)}</td><td className={`${td} tabular-nums`}>{ar(c.measured)}</td><td className={`${td} tabular-nums`}>{pct(c.before)}</td><td className={`${td} tabular-nums`}>{pct(c.after)}</td><td className={`${td} font-bold`}>{c.label}</td>
        <td className={td}><Button size="sm" variant="outline" onClick={() => onUse({ title: `أثر علاج الناتج ${a.number}`, owner: a.responsible, group: cls(a), preDate: a.start_date, postDate: a.remeasure_date, skill: `${a.number} — ${a.text}`, subject: a.subject, threshold: data.threshold, students: impactStudents(a) })}>فتح في قياس الأثر</Button></td></tr>)}</tbody></table></div>
  </section>;
}
