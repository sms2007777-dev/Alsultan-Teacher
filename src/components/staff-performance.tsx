import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowRight, BookOpen, CheckCircle2, ClipboardCheck, Plus, Printer, Save, Search, Target, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PrintHeader } from '@/components/print-header';
import { printPage } from '@/lib/print';
import { supabase } from '@/integrations/supabase/client';
import type { Database, Json } from '@/integrations/supabase/types';
import { staffPerformanceQuery } from '@/lib/staff-performance-data';
import {
  STAFF_GOAL_BANK, STAFF_FAMILIES, STAFF_PERIODS, newStaffReview, weightTotal, staffWeightedScore,
  combinedStaffScore, staffApprovalErrors, staffDevelopmentNeeds,
  type StaffReview, type StaffGoal, type StaffCompetency, type StaffGrowth,
} from '@/lib/staff-performance';
import './staff-performance.css';

const number = (n: number | null | undefined) => n == null ? '—' : n.toLocaleString('ar-SA', { maximumFractionDigits: 2, useGrouping: false });
const selectClass = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';
const periodName = (key: string) => key === 'final' ? STAFF_PERIODS.final : STAFF_PERIODS.midterm;
type Person = { id: string; full_name: string; position: string; user_id: string | null };
type Tab = 'overview' | 'evaluate' | 'growth';

export function StaffPerformance({ userId }: { userId: string }) {
  const { data } = useSuspenseQuery(staffPerformanceQuery(userId));
  const queryClient = useQueryClient();
  const reviews = data.reviews as unknown as StaffReview[];
  const [tab, setTab] = useState<Tab>('overview');
  const [year, setYear] = useState('1448');
  const [period, setPeriod] = useState('midterm');
  const [selected, setSelected] = useState(data.isAdmin ? '' : data.people[0]?.id ?? '');
  const [dirty, setDirty] = useState(false);
  const [print, setPrint] = useState<{ review: StaffReview; name: string } | null>(null);
  const current = reviews.filter(r => r.academic_year === year && r.period === period);
  const selectedPerson = data.people.find(p => p.id === selected);
  const selectedReview = current.find(r => r.staff_id === selected);
  const mayLeave = () => !dirty || window.confirm('توجد تعديلات غير محفوظة. هل تريد تركها؟');
  const open = (id: string) => { if (!mayLeave()) return; setDirty(false); setSelected(id); setTab('evaluate'); };
  const refresh = async () => { await queryClient.invalidateQueries({ queryKey: staffPerformanceQuery(userId).queryKey }); };
  const years = [...new Set(['1448', '1447', '1446', ...reviews.map(r => r.academic_year)])].sort().reverse();
  return <div className="min-h-screen bg-background text-foreground" dir="rtl">
    <header className="border-b border-border"><div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4 sm:px-8">
      <Button asChild variant="outline" size="icon"><Link to="/visits" aria-label="العودة إلى إدارة الأداء الوظيفي"><ArrowRight /></Link></Button>
      <div><h1 className="font-display text-2xl">أداء الهيئة الإدارية</h1><p className="mt-1 text-xs text-muted-foreground">الأهداف والجدارات والنمو المهني</p></div>
    </div></header>
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8">
      <div className="flex flex-wrap items-center gap-3">
        <label className="min-w-40 flex-1 space-y-1 text-xs">العام الدراسي<select aria-label="العام الدراسي" className={selectClass} value={year} onChange={e => { if (mayLeave()) { setDirty(false); setYear(e.target.value); } }}>{years.map(y => <option key={y} value={y}>{number(Number(y))}هـ</option>)}</select></label>
        <label className="min-w-48 flex-1 space-y-1 text-xs">الفترة<select aria-label="الفترة" className={selectClass} value={period} onChange={e => { if (mayLeave()) { setDirty(false); setPeriod(e.target.value); } }}>{Object.entries(STAFF_PERIODS).map(([k, title]) => <option key={k} value={k}>{title}</option>)}</select></label>
        <Button asChild variant="outline" className="mt-5"><Link to="/growth"><BookOpen />سجل النمو المهني</Link></Button>
      </div>
      <nav className="flex flex-wrap gap-2 border-b border-border pb-3" aria-label="أقسام أداء الهيئة الإدارية">{([
        ['overview', 'لوحة المتابعة', ClipboardCheck], ['evaluate', data.isAdmin ? 'بطاقة الموظف' : 'بطاقتي المعتمدة', Target], ['growth', data.isAdmin ? 'خطة النمو للهيئة الإدارية' : 'خطتي المهنية', BookOpen],
      ] as const).map(([key, title, Icon]) => <Button key={key} variant={tab === key ? 'default' : 'outline'} onClick={() => { if (key === tab || mayLeave()) { setDirty(false); setTab(key); } }}><Icon />{title}</Button>)}</nav>
      {tab === 'overview' && <>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[
          [data.people.length, data.isAdmin ? 'موظفو الهيئة المساندة' : 'ملفي الوظيفي'],
          [current.length, 'بطاقات مسجلة'], [current.filter(r => r.status === 'approved').length, 'بطاقات معتمدة'],
          [current.filter(r => r.acknowledged_at).length, 'تم الاطلاع'],
        ].map(([value, title]) => <div key={String(title)} className="rounded-lg border border-border bg-card p-4"><p className="font-display text-3xl text-primary">{number(Number(value))}</p><p className="mt-2 text-xs text-muted-foreground">{title}</p></div>)}</div>
        <section className="space-y-3"><h2 className="font-display text-xl">{data.isAdmin ? 'بطاقات الموظفين' : 'بطاقتي'}</h2>
          {!data.people.length && <p className="py-8 text-center text-muted-foreground">لا يوجد موظف مرتبط من الهيئة الإدارية المساندة.</p>}
          <div className="grid gap-3 md:grid-cols-2">{data.people.map(person => {
            const r = current.find(row => row.staff_id === person.id);
            return <article key={person.id} className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-bold">{person.full_name}</h3><p className="mt-1 text-xs text-muted-foreground">{person.position}</p></div><span className="shrink-0 text-xs text-primary">{r ? r.status === 'approved' ? 'معتمدة' : 'مسودة' : 'لم تسجل'}</span></div>
              <dl className="my-4 grid grid-cols-3 gap-2 text-center text-xs"><div><dt className="text-muted-foreground">الأهداف</dt><dd className="mt-1 font-bold">{number(r?.goals.length ?? 0)}</dd></div><div><dt className="text-muted-foreground">تقدير الأهداف</dt><dd className="mt-1 font-bold">{number(r ? staffWeightedScore(r.goals) : null)}</dd></div><div><dt className="text-muted-foreground">تقدير الجدارات</dt><dd className="mt-1 font-bold">{number(r ? staffWeightedScore(r.competencies) : null)}</dd></div></dl>
              <Button variant="outline" onClick={() => open(person.id)} disabled={!data.isAdmin && !r}><Target />{r ? 'فتح البطاقة' : 'إعداد الأهداف'}</Button>
            </article>;
          })}</div>
        </section>
      </>}
      {tab === 'evaluate' && <section className="space-y-5">
        <label className="block space-y-2 text-sm font-bold">الموظف<select aria-label="الموظف" className={selectClass} value={selected} onChange={e => open(e.target.value)}><option value="">اختر الموظف</option>{data.people.map(p => <option key={p.id} value={p.id}>{p.full_name} — {p.position}</option>)}</select></label>
        {selectedPerson ? data.isAdmin || selectedReview ? <StaffCardEditor key={`${selected}-${year}-${period}`} person={selectedPerson} initial={selectedReview ?? newStaffReview(selected, selectedPerson.position, year, period)} isAdmin={data.isAdmin} onDirty={setDirty} onSaved={refresh} onPrint={r => setPrint({ review: r, name: selectedPerson.full_name })} /> : <p className="py-8 text-center text-muted-foreground">لا توجد بطاقة معتمدة لهذه الفترة.</p> : <p className="py-8 text-center text-muted-foreground">اختر موظفاً لإعداد بطاقة أهدافه وجداراته.</p>}
      </section>}
      {tab === 'growth' && <section className="space-y-5">
        <h2 className="font-display text-xl">الاحتياجات والخطط المهنية — {periodName(period)}</h2>
        {current.length === 0 && <p className="py-8 text-center text-muted-foreground">لا توجد بطاقات مسجلة في هذه الفترة.</p>}
        {current.map(r => <article key={r.id} className="border-b border-border pb-5"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-bold">{data.people.find(p => p.id === r.staff_id)?.full_name ?? 'موظف'}</h3><Button variant="outline" onClick={() => open(r.staff_id)}><Target />فتح خطته</Button></div>
          <div className="mt-3 flex flex-wrap gap-2">{staffDevelopmentNeeds(r).map(row => <span key={row.id} className="rounded-md bg-muted px-3 py-2 text-xs">{row.title} · {number(row.score)} من ٥</span>)}</div>
          {!r.growth.length ? <p className="mt-3 text-sm text-muted-foreground">لم تسجل خطة تطوير بعد.</p> : <ul className="mt-3 space-y-2">{r.growth.map(g => <li key={g.id} className="text-sm"><b>{g.title}</b> · {g.done ? 'مكتمل' : 'قيد المتابعة'}{g.due_date ? ` · ${g.due_date}` : ''}<p className="mt-1 text-xs text-muted-foreground">{g.training} {g.application}</p></li>)}</ul>}
        </article>)}
      </section>}
    </main>
    {print && <StaffPrint review={print.review} name={print.name} onClose={() => setPrint(null)} />}
  </div>;
}

function StaffCardEditor({ person, initial, isAdmin, onDirty, onSaved, onPrint }: { person: Person; initial: StaffReview; isAdmin: boolean; onDirty: (dirty: boolean) => void; onSaved: () => Promise<void>; onPrint: (r: StaffReview) => void }) {
  const [r, setR] = useState<StaffReview>(() => structuredClone(initial));
  const [baseline, setBaseline] = useState(JSON.stringify(initial));
  const [busy, setBusy] = useState(false);
  const [bank, setBank] = useState(false);
  const [q, setQ] = useState('');
  const [family, setFamily] = useState('');
  const [comment, setComment] = useState(initial.employee_comment ?? '');
  const dirty = JSON.stringify(r) !== baseline;
  const change = (next: StaffReview) => { setR(next); onDirty(JSON.stringify(next) !== baseline); };
  const goalChange = (id: string, patch: Partial<StaffGoal>) => change({ ...r, goals: r.goals.map(g => g.id === id ? { ...g, ...patch } : g) });
  const competencyChange = (id: string, patch: Partial<StaffCompetency>) => change({ ...r, competencies: r.competencies.map(c => c.id === id ? { ...c, ...patch } : c) });
  const growthChange = (id: string, patch: Partial<StaffGrowth>) => change({ ...r, growth: r.growth.map(g => g.id === id ? { ...g, ...patch } : g) });
  async function save(approve: boolean) {
    if (approve) { const errors = staffApprovalErrors(r); if (errors.length) { toast.error(errors.join(' · ')); return; } }
    if (!approve && r.status === 'approved' && !window.confirm('حفظ التعديل كمسودة يخفي البطاقة عن الموظف حتى إعادة اعتمادها. متابعة؟')) return;
    setBusy(true);
    try {
      // PostgreSQL permits NULL for the new-card UUID and expected version; generated RPC types do not reflect that nullability.
      const args = { _id: r.id ?? null, _expected: r.updated_at ?? null, _data: JSON.parse(JSON.stringify(r)) as Json, _approve: approve } as unknown as Database['public']['Functions']['save_staff_performance']['Args'];
      const result = await supabase.rpc('save_staff_performance', args);
      if (result.error) throw result.error;
      const saved = result.data as unknown as StaffReview;
      setR(saved); setBaseline(JSON.stringify(saved)); onDirty(false); toast.success(approve ? 'اعتمدت البطاقة وأصبحت متاحة للموظف' : 'حفظت البطاقة');
      await onSaved();
    } catch (e) { toast.error(e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String(e.message) : 'تعذر حفظ البطاقة'); }
    finally { setBusy(false); }
  }
  async function acknowledge() {
    if (!r.id) return; setBusy(true);
    const result = await supabase.rpc('acknowledge_staff_performance', { _id: r.id, _comment: comment });
    setBusy(false);
    if (result.error) { toast.error(result.error.message); return; }
    setR({ ...r, acknowledged_at: result.data, employee_comment: comment }); toast.success('تم تسجيل اطلاعك'); await onSaved();
  }
  const bankRows = STAFF_GOAL_BANK.filter(g => (!family || g.family === family) && `${g.title} ${g.reference} ${g.source}`.includes(q.trim()));
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-xl">{person.full_name}</h2><p className="mt-1 text-xs text-muted-foreground">{periodName(r.period)} · {r.status === 'approved' ? 'معتمدة' : 'مسودة'}{dirty ? ' · تعديلات غير محفوظة' : ''}</p></div>
      <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={dirty || !r.id} onClick={() => onPrint(r)}><Printer />طباعة / PDF</Button>{isAdmin && <><Button variant="outline" disabled={busy} onClick={() => void save(false)}><Save />حفظ المسودة</Button><Button disabled={busy} onClick={() => void save(true)}><CheckCircle2 />اعتماد التقييم</Button></>}</div>
    </div>
    <p className="border-s-2 border-gold ps-3 text-xs leading-6 text-muted-foreground">بطاقة متابعة داخلية؛ الأهداف مشتقة من مهام الأدلة المذكورة، والمستهدفات والأوزان والجدارات يحددها المدير وفق النموذج المعتمد، وليست أوزاناً رسمية مفترضة.</p>
    {!person.user_id && <p className="text-xs text-muted-foreground">الموظف غير مرتبط بحساب؛ تُحفظ بطاقته للمدير ولا تظهر له حتى ربط حسابه من إدارة المستخدمين.</p>}
    <fieldset disabled={!isAdmin || busy} className="min-w-0 space-y-6">
      <label className="block space-y-2 text-sm">العمل المكلف به<Input value={r.job_title} onChange={e => change({ ...r, job_title: e.target.value })} /></label>
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="flex items-center gap-2 font-display text-xl"><Target className="h-5 w-5 text-gold" />الأهداف المختارة <span className="text-sm text-muted-foreground">({number(r.goals.length)})</span></h3><div className="flex flex-wrap gap-2">{isAdmin && <><Button type="button" variant="outline" onClick={() => setBank(!bank)}><BookOpen />{bank ? 'إغلاق بنك الأهداف' : 'اختيار من بنك الأهداف'}</Button><Button type="button" variant="outline" onClick={() => change({ ...r, goals: [...r.goals, { id: crypto.randomUUID(), title: 'هدف جديد', family: '', source: 'هدف يدوي', reference: '', source_url: '', weight: 0, target: '', criterion: '', due_date: '', actual: '', score: null, evidence: '' }] })}><Plus />هدف يدوي</Button></>}</div></div>
        {bank && <div className="space-y-3 border-y border-border py-4"><div className="flex flex-wrap gap-2"><label className="relative min-w-44 flex-1"><Search className="absolute start-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label="البحث في بنك الأهداف" placeholder="بحث عن هدف أو إجراء" className="ps-9" value={q} onChange={e => setQ(e.target.value)} /></label><select aria-label="تصنيف الأهداف" className={`${selectClass} md:w-64`} value={family} onChange={e => setFamily(e.target.value)}><option value="">جميع الأعمال</option>{STAFF_FAMILIES.map(f => <option key={f}>{f}</option>)}</select></div>
          <div className="max-h-96 overflow-y-auto">{bankRows.map(g => <label key={g.id} className="flex cursor-pointer items-start gap-3 border-b border-border py-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-primary" checked={r.goals.some(row => row.id === g.id)} onChange={e => change({ ...r, goals: e.target.checked ? [...r.goals, { ...g }] : r.goals.filter(row => row.id !== g.id) })} /><span className="min-w-0"><b>{g.title}</b><span className="mt-1 block text-xs text-muted-foreground">{g.family} · {g.source} · {g.reference}</span></span></label>)}{!bankRows.length && <p className="py-4 text-muted-foreground">لا توجد أهداف مطابقة.</p>}</div>
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className={weightTotal(r.goals) === 100 ? 'text-primary' : 'text-destructive'}>أوزان الأهداف: {number(weightTotal(r.goals))}٪ / ١٠٠٪</span><span>تقدير الأهداف: <b>{number(staffWeightedScore(r.goals))}</b> من ٥</span></div>
        {r.goals.map((g, i) => <article key={g.id} className="rounded-lg border border-border bg-card p-4">
          <div className="flex items-start gap-2"><span className="mt-2 text-sm font-bold text-gold">{number(i + 1)}</span><Input aria-label={`عنوان الهدف ${i + 1}`} className="font-bold" value={g.title} onChange={e => goalChange(g.id, { title: e.target.value })} />{isAdmin && <Button type="button" variant="ghost" size="icon" title="إزالة الهدف من هذه البطاقة" aria-label={`إزالة الهدف ${i + 1}`} onClick={() => change({ ...r, goals: r.goals.filter(row => row.id !== g.id) })}><Trash2 /></Button>}</div>
          <p className="my-3 text-xs leading-5 text-muted-foreground">{g.source} · {g.reference}{g.source_url.startsWith('https://') && <a href={g.source_url} target="_blank" rel="noopener noreferrer" className="ms-2 text-primary underline">المرجع</a>}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field title="المستهدف"><Input aria-label={`المستهدف ${i + 1}`} value={g.target} onChange={e => goalChange(g.id, { target: e.target.value })} /></Field>
            <Field title="معيار القياس"><Input aria-label={`معيار القياس ${i + 1}`} value={g.criterion} onChange={e => goalChange(g.id, { criterion: e.target.value })} /></Field>
            <Field title="موعد الإنجاز"><Input aria-label={`موعد الهدف ${i + 1}`} type="date" value={g.due_date} onChange={e => goalChange(g.id, { due_date: e.target.value })} /></Field>
            <Field title="الوزن النسبي ٪"><Input aria-label={`وزن الهدف ${i + 1}`} type="number" min={0} max={100} step="0.01" value={g.weight} onChange={e => goalChange(g.id, { weight: Number(e.target.value) })} /></Field>
            <Field title="الناتج الفعلي"><Input aria-label={`الناتج الفعلي ${i + 1}`} value={g.actual} onChange={e => goalChange(g.id, { actual: e.target.value })} /></Field>
            <Field title="الدرجة من ٥"><Score value={g.score} label={`درجة الهدف ${i + 1}`} onChange={score => goalChange(g.id, { score })} /></Field>
            <div className="sm:col-span-2 lg:col-span-3"><Field title="الشاهد / ملاحظة التحقق / رابط المستند"><Textarea aria-label={`شاهد الهدف ${i + 1}`} value={g.evidence} onChange={e => goalChange(g.id, { evidence: e.target.value })} /></Field></div>
          </div>
        </article>)}
        {!r.goals.length && <p className="py-6 text-center text-sm text-muted-foreground">لم تختر أهدافاً لهذا الموظف.</p>}
      </section>
      <section className="space-y-4"><h3 className="font-display text-xl">الجدارات</h3><div className="flex flex-wrap justify-between gap-2 text-sm"><span className={weightTotal(r.competencies) === 100 ? 'text-primary' : 'text-destructive'}>أوزان الجدارات: {number(weightTotal(r.competencies))}٪ / ١٠٠٪</span><span>تقدير الجدارات: <b>{number(staffWeightedScore(r.competencies))}</b> من ٥</span></div>
        {r.competencies.map((c, i) => <article key={c.id} className="rounded-lg border border-border bg-card p-4"><div className="grid gap-3 sm:grid-cols-2"><Field title="الجدارة"><Input value={c.title} onChange={e => competencyChange(c.id, { title: e.target.value })} /></Field><Field title="السلوك الملاحظ"><Input value={c.behavior} onChange={e => competencyChange(c.id, { behavior: e.target.value })} /></Field><Field title="الوزن النسبي ٪"><Input aria-label={`وزن الجدارة ${i + 1}`} type="number" min={0} max={100} step="0.01" value={c.weight} onChange={e => competencyChange(c.id, { weight: Number(e.target.value) })} /></Field><Field title="الدرجة من ٥"><Score label={`درجة الجدارة ${i + 1}`} value={c.score} onChange={score => competencyChange(c.id, { score })} /></Field><div className="sm:col-span-2"><Field title="شاهد السلوك"><Textarea aria-label={`شاهد الجدارة ${i + 1}`} value={c.evidence} onChange={e => competencyChange(c.id, { evidence: e.target.value })} /></Field></div></div></article>)}
      </section>
      <section className="space-y-3 border-y border-border py-5"><h3 className="font-display text-xl">التقدير والتغذية الراجعة</h3><div className="grid gap-3 sm:grid-cols-2"><Field title="نسبة الأهداف من التقدير العام ٪ — حسب النموذج المعتمد"><Input aria-label="نسبة الأهداف من التقدير العام" type="number" min={0} max={100} value={r.objectives_share ?? ''} onChange={e => change({ ...r, objectives_share: e.target.value === '' ? null : Number(e.target.value) })} /></Field><div className="flex items-center gap-3 text-sm">التقدير العام: <b className="text-xl text-primary">{number(combinedStaffScore(r))}</b> من ٥</div>{(['strengths', 'improvements', 'feedback'] as const).map((key, i) => <Field key={key} title={['مواطن القوة', 'فرص التحسين', 'التغذية الراجعة'][i] ?? ''}><Textarea value={r[key]} onChange={e => change({ ...r, [key]: e.target.value })} /></Field>)}</div></section>
      <section className="space-y-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-display text-xl">خطة النمو الفردية</h3>{isAdmin && <Button type="button" variant="outline" onClick={() => change({ ...r, growth: [...r.growth, { id: crypto.randomUUID(), goal_id: '', title: 'هدف تطوير', training: '', application: '', supporter: '', due_date: '', effect: '', done: false }] })}><Plus />إجراء تطوير</Button>}</div>
        <div className="flex flex-wrap gap-2">{staffDevelopmentNeeds(r).map(row => <span key={row.id} className="rounded-md bg-muted px-3 py-2 text-xs">{row.title} · {number(row.score)} من ٥</span>)}</div>
        {r.growth.map(g => <article key={g.id} className="rounded-lg border border-border bg-card p-4"><div className="mb-3 flex gap-2"><Input aria-label="عنوان إجراء التطوير" value={g.title} onChange={e => growthChange(g.id, { title: e.target.value })} />{isAdmin && <Button type="button" variant="ghost" size="icon" aria-label="حذف إجراء التطوير" onClick={() => change({ ...r, growth: r.growth.filter(row => row.id !== g.id) })}><Trash2 /></Button>}</div><div className="grid gap-3 sm:grid-cols-2"><Field title="الهدف أو الجدارة المرتبطة"><select className={selectClass} value={g.goal_id} onChange={e => growthChange(g.id, { goal_id: e.target.value })}><option value="">اختر البند</option>{[...r.goals, ...r.competencies].map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select></Field><Field title="مسؤول الدعم"><Input value={g.supporter} onChange={e => growthChange(g.id, { supporter: e.target.value })} /></Field><Field title="التدريب أو الدعم المهني"><Textarea value={g.training} onChange={e => growthChange(g.id, { training: e.target.value })} /></Field><Field title="التطبيق العملي"><Textarea value={g.application} onChange={e => growthChange(g.id, { application: e.target.value })} /></Field><Field title="موعد قياس الأثر"><Input type="date" value={g.due_date} onChange={e => growthChange(g.id, { due_date: e.target.value })} /></Field><Field title="نتيجة قياس الأثر"><Textarea value={g.effect} onChange={e => growthChange(g.id, { effect: e.target.value })} /></Field></div><label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={g.done} onChange={e => growthChange(g.id, { done: e.target.checked })} />اكتمل إجراء التطوير</label></article>)}
      </section>
    </fieldset>
    {isAdmin ? <div className="flex flex-wrap gap-2 border-t border-border pt-4"><Button disabled={busy} onClick={() => void save(false)}><Save />حفظ المسودة</Button><Button variant="outline" disabled={busy} onClick={() => void save(true)}><CheckCircle2 />اعتماد التقييم</Button>{r.acknowledged_at && <span className="text-sm">تم اطلاع الموظف · {r.employee_comment}</span>}</div> : <section className="space-y-3 border-t border-border pt-4"><h3 className="font-bold">الاطلاع على البطاقة</h3><Textarea aria-label="تعليق الموظف" placeholder="تعليقك" value={comment} onChange={e => setComment(e.target.value)} /><Button disabled={busy} onClick={() => void acknowledge()}><CheckCircle2 />{r.acknowledged_at ? 'تحديث تعليق الاطلاع' : 'تم الاطلاع'}</Button></section>}
  </div>;
}
function Field({ title, children }: { title: string; children: React.ReactNode }) { return <label className="block min-w-0 space-y-2 text-xs text-muted-foreground"><span>{title}</span>{children}</label>; }
function Score({ value, onChange, label }: { value: number | null; onChange: (n: number | null) => void; label: string }) { return <select aria-label={label} className={selectClass} value={value ?? ''} onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}><option value="">لم يقيّم</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{number(n)}</option>)}</select>; }

function StaffPrint({ review: r, name, onClose }: { review: StaffReview; name: string; onClose: () => void }) {
  return createPortal(<div id="staff-performance-print-root" className="fixed inset-0 z-50 overflow-auto bg-background" dir="rtl"><div className="staff-performance-print-controls sticky top-0 flex gap-2 border-b border-border bg-background p-3"><Button variant="outline" onClick={onClose}><X />إغلاق</Button><Button onClick={() => printPage()}><Printer />طباعة / PDF</Button></div><div className="staff-performance-print">
    <PrintHeader title="بطاقة أداء الهيئة الإدارية" sub={`العام الدراسي ${r.academic_year}هـ — ${periodName(r.period)}`} />
    <p><b>الموظف:</b> {name} · <b>العمل المكلف به:</b> {r.job_title} · <b>الحالة:</b> {r.status === 'approved' ? 'معتمدة' : 'مسودة'}</p>
    <h2>الأهداف الوظيفية</h2><table><thead><tr><th>الهدف ومرجعه</th><th>المستهدف والمعيار</th><th>الوزن والدرجة</th><th>الناتج والشاهد</th></tr></thead><tbody>{r.goals.map(g => <tr key={g.id}><td><b>{g.title}</b><p>{g.source} · {g.reference}</p></td><td>{g.target}<p>{g.criterion}</p><p>{g.due_date}</p></td><td>{number(g.weight)}٪<p>{number(g.score)} من ٥</p></td><td>{g.actual}<p>{g.evidence}</p></td></tr>)}</tbody></table>
    <h2>الجدارات</h2><table><thead><tr><th>الجدارة والسلوك</th><th>الوزن</th><th>الدرجة</th><th>الشاهد</th></tr></thead><tbody>{r.competencies.map(c => <tr key={c.id}><td><b>{c.title}</b><p>{c.behavior}</p></td><td>{number(c.weight)}٪</td><td>{number(c.score)} من ٥</td><td>{c.evidence}</td></tr>)}</tbody></table>
    <p>تقدير الأهداف: {number(staffWeightedScore(r.goals))} · تقدير الجدارات: {number(staffWeightedScore(r.competencies))} · نسبة الأهداف من العام: {number(r.objectives_share)}٪ · التقدير العام: {number(combinedStaffScore(r))} من ٥</p>
    {[['مواطن القوة', r.strengths], ['فرص التحسين', r.improvements], ['التغذية الراجعة', r.feedback]].map(([title, text]) => text ? <div key={title}><h2>{title}</h2><p>{text}</p></div> : null)}
    {!!r.growth.length && <><h2>خطة النمو المهني الفردية</h2><table><thead><tr><th>الإجراء والدعم</th><th>التطبيق</th><th>المسؤول والموعد</th><th>الأثر</th></tr></thead><tbody>{r.growth.map(g => <tr key={g.id}><td>{g.title}<p>{g.training}</p></td><td>{g.application}</td><td>{g.supporter}<p>{g.due_date}</p></td><td>{g.effect}<p>{g.done ? 'مكتمل' : 'قيد المتابعة'}</p></td></tr>)}</tbody></table></>}
    <p className="mt-6">الموظف: {name} · الاطلاع: {r.acknowledged_at ? 'تم الاطلاع إلكترونياً' : '........................'}<br />مدير المدرسة: ........................ · التوقيع: ........................</p>
    <p className="mt-4 text-xs">بطاقة متابعة داخلية؛ الأوزان والمستهدفات والجدارات وفق اختيار المدير وليست نموذجاً وزارياً مفترضاً.</p>
  </div></div>, document.body);
}