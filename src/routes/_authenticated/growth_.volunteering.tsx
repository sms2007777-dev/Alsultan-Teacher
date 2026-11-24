import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ArrowRight, HeartHandshake, Clock, Users, Trophy, Plus, Pencil, Trash2, Printer, Download, Search, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PrintHeader } from '@/components/print-header';
import { printPage } from '@/lib/print';
import { validVolunteerDates, validVolunteerHours, volunteerSummary, type VolunteerEntry } from '@/lib/volunteering';

const options = queryOptions({ queryKey: ['teacher-volunteering'], queryFn: async () => {
  const [teachers, entries, staff, staffEntries] = await Promise.all([
    supabase.from('teachers').select('id, full_name').order('full_name'),
    supabase.from('teacher_volunteering').select('*').order('created_at', { ascending: false }),
    supabase.from('staff').select('id, full_name, is_active').order('full_name'),
    supabase.from('staff_volunteering').select('*').order('created_at', { ascending: false }),
  ]);
  if (teachers.error || entries.error || staff.error || staffEntries.error) throw new Error('تعذر تحميل سجل العمل التطوعي');
  const people = [
    ...(teachers.data ?? []).map(t => ({ id: `t:${t.id}`, full_name: t.full_name, kind: 'معلم' })),
    ...(staff.data ?? []).filter(s => s.is_active).map(s => ({ id: `s:${s.id}`, full_name: s.full_name, kind: 'إداري' })),
  ];
  const all = [
    ...(entries.data ?? []).map(e => ({ ...e, teacher_id: `t:${e.teacher_id}` })),
    ...(staffEntries.data ?? []).map(e => ({ ...e, teacher_id: `s:${e.teacher_id}` })),
  ] as VolunteerEntry[];
  return { teachers: people, entries: all };
} });
export const Route = createFileRoute('/_authenticated/growth_/volunteering')({
  beforeLoad: ({ context }) => { if (!context.isAdmin) throw redirect({ to: '/growth' }); },
  loader: ({ context }) => context.queryClient.ensureQueryData(options),
  head: () => ({ meta: [
    { title: 'العمل التطوعي | منصة السلطان المدرسية' },
    { name: 'description', content: 'سجل ساعات العمل التطوعي للمعلمين والإداريين ومتابعة المشاركة وتقاريرها السنوية.' },
    { property: 'og:title', content: 'العمل التطوعي | منصة السلطان المدرسية' },
    { property: 'og:description', content: 'جهود المعلمين التطوعية وساعات العطاء المسجلة.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
  ] }), component: VolunteerPage,
});
type Form = { id?: string; teacher_id: string; academic_year: string; activity_name: string; organization: string; activity_date: string; end_date: string; hours: string; notes: string };
const number = (n: number) => n.toLocaleString('ar-SA', { maximumFractionDigits: 2 });
function VolunteerPage() {
  const { data } = useSuspenseQuery(options);
  const qc = useQueryClient();
  const [year, setYear] = useState('1448هـ');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [form, setForm] = useState<Form | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(false);
  const rows = volunteerSummary(data.teachers, data.entries, year);
  const shown = rows.filter(r => r.full_name.includes(search.trim()) && (filter === 'all' || (filter === 'participated' ? r.hours > 0 : r.hours === 0)));
  const participants = rows.filter(r => r.hours > 0).length;
  const total = Math.round(rows.reduce((n, r) => n + r.hours, 0) * 100) / 100;
  const years = [...new Set(['1448هـ', ...data.entries.map(r => r.academic_year), year])];
  function add(teacher_id = '') { setForm({ teacher_id, academic_year: year, activity_name: '', organization: '', activity_date: '', end_date: '', hours: '', notes: '' }); }
  async function save() {
    if (!form || busy) return;
    if (!form.teacher_id || !form.academic_year.trim() || !validVolunteerHours(Number(form.hours))) { toast.error('اختر المنسوب والعام واكتب ساعات صحيحة أكبر من صفر، حتى منزلتين عشريتين'); return; }
    if (!validVolunteerDates(form.activity_date, form.end_date)) { toast.error('حدد تاريخ البداية، ويجب ألا تكون النهاية قبله'); return; }
    setBusy(true);
    const row = { ...form, academic_year: form.academic_year.trim(), hours: Number(form.hours), activity_date: form.activity_date || null, end_date: form.end_date || null };
    const { id, ...values } = row;
    const table = values.teacher_id.startsWith('s:') ? 'staff_volunteering' : 'teacher_volunteering';
    const payload = { ...values, teacher_id: values.teacher_id.slice(2) };
    const result = id ? await supabase.from(table).update(payload).eq('id', id).select('id').single() : await supabase.from(table).insert(payload).select('id').single();
    if (result.error) toast.error('تعذر حفظ الساعات');
    else { await qc.invalidateQueries({ queryKey: options.queryKey }); setForm(null); toast.success('حُفظت ساعات العمل التطوعي'); }
    setBusy(false);
  }
  async function remove(entry: VolunteerEntry) {
    if (!confirm('حذف هذا السجل من ساعات المنسوب؟')) return;
    const { error } = await supabase.from(entry.teacher_id.startsWith('s:') ? 'staff_volunteering' : 'teacher_volunteering').delete().eq('id', entry.id);
    if (error) toast.error('تعذر الحذف'); else { await qc.invalidateQueries({ queryKey: options.queryKey }); toast.success('حُذف السجل'); }
  }
  async function excel() {
    const XLSX = await import('xlsx');
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(shown.map((r, i) => ({ 'م': i + 1, 'المنسوب': r.full_name, 'الصفة': (r as {kind?: string}).kind ?? '', 'العام الدراسي': year, 'الساعات': r.hours, 'عدد السجلات': r.records.length }))), 'ساعات التطوع');
    XLSX.writeFile(book, `العمل التطوعي ${year}.xlsx`);
  }
  const active = rows.find(r => r.id === details);
  if (printing) return <div dir="rtl" className="vol-print mx-auto max-w-[190mm] p-4">
    <style>{`@media print{@page{size:A4 portrait;margin:10mm}.vol-print{padding:0;color:var(--print-ink);background:var(--print-paper)}.vol-print tr{break-inside:avoid}.vol-print thead{display:table-header-group}.vol-controls{display:none!important}}`}</style>
    <div className="vol-controls mb-4 flex gap-2"><Button onClick={printPage}><Printer />طباعة / PDF</Button><Button variant="outline" onClick={() => setPrinting(false)}><X />إغلاق</Button></div>
    <PrintHeader title="تقرير ساعات العمل التطوعي" sub={`العام الدراسي ${year}`} />
    <p className="my-4 text-center">المنسوبون في التقرير: {number(shown.length)} · مجموع الساعات: {number(shown.reduce((n, r) => n + r.hours, 0))}</p>
    <table className="w-full border-collapse text-sm"><thead><tr>{['م', 'اسم المنسوب', 'الساعات', 'عدد السجلات'].map(s => <th className="border border-border p-2" key={s}>{s}</th>)}</tr></thead><tbody>{shown.map((r, i) => <tr key={r.id}><td className="border border-border p-2">{number(i + 1)}</td><td className="border border-border p-2">{r.full_name}</td><td className="border border-border p-2">{number(r.hours)}</td><td className="border border-border p-2">{number(r.records.length)}</td></tr>)}</tbody></table>
  </div>;
  return <div dir="rtl" className="min-h-screen bg-background">
    <header className="border-b border-border"><div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-4"><Button variant="outline" size="icon" asChild><Link to="/growth" aria-label="العودة للنمو المهني"><ArrowRight /></Link></Button><span className="text-sm text-muted-foreground">النمو المهني / العمل التطوعي</span></div></header>
    <main className="mx-auto max-w-6xl space-y-6 px-5 py-8">
      <div className="flex flex-wrap items-center gap-4"><div className="ds-glyph"><HeartHandshake /></div><h1 className="font-display text-3xl">العمل التطوعي</h1><Button className="ms-auto" onClick={() => add()}><Plus />تسجيل ساعات</Button></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[
        [Clock, 'ساعات العطاء', number(total)], [Users, 'المنسوبون المشاركون', `${number(participants)} / ${number(rows.length)}`],
        [HeartHandshake, 'نسبة المشاركة', `${number(rows.length ? participants / rows.length * 100 : 0)}٪`], [Trophy, 'أعلى رصيد ساعات', number(rows[0]?.hours ?? 0)],
      ].map(([Icon, label, value]) => { const Glyph = Icon as typeof Clock; return <div key={String(label)} className="ds-card !block cursor-default p-4"><Glyph className="mb-3 h-5 w-5 text-gold" /><div className="text-xs text-muted-foreground">{String(label)}</div><div className="mt-1 text-2xl font-bold">{String(value)}</div></div>; })}</div>
      {participants > 0 && <div className="flex flex-wrap items-center gap-3 border-y border-border py-4"><Trophy className="text-gold" /><b>روّاد العطاء</b>{rows.filter(r => r.hours > 0).slice(0, 3).map(r => <span key={r.id} className="text-sm">{r.full_name} · <b className="text-primary">{number(r.hours)} ساعة</b></span>)}</div>}
      <div className="flex flex-wrap gap-3"><div className="relative min-w-48 flex-1"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pr-9" aria-label="بحث عن معلم" placeholder="بحث باسم المعلم" value={search} onChange={e => setSearch(e.target.value)} /></div><select className="rounded-md border border-input bg-background px-3 text-sm" aria-label="العام الدراسي" value={year} onChange={e => setYear(e.target.value)}>{years.map(y => <option key={y}>{y}</option>)}</select><select className="rounded-md border border-input bg-background px-3 text-sm" aria-label="حالة المشاركة" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">جميع المعلمين</option><option value="participated">لديهم ساعات</option><option value="none">لم ترصد لهم ساعات</option></select><Button variant="outline" onClick={() => setPrinting(true)}><Printer />طباعة / PDF</Button><Button variant="outline" onClick={() => void excel()}><Download />Excel</Button></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{shown.map(r => <article key={r.id} className="ds-card !block cursor-default p-5"><div className="flex items-start justify-between gap-3"><h2 className="font-bold">{r.full_name}</h2><HeartHandshake className={r.hours ? 'h-5 w-5 shrink-0 text-success' : 'h-5 w-5 shrink-0 text-muted-foreground'} /></div><div className="my-4"><strong className="text-3xl text-primary">{number(r.hours)}</strong><span className="ms-2 text-sm text-muted-foreground">ساعة تطوعية</span></div><div className="mb-4 text-xs text-muted-foreground">{r.records.length ? `${number(r.records.length)} سجل تطوعي` : 'لم ترصد ساعات بعد'}</div><div className="flex gap-2"><Button size="sm" onClick={() => add(r.id)} aria-label={`إضافة ساعات ${r.full_name}`}><Plus />إضافة ساعات</Button><Button size="sm" variant="outline" onClick={() => setDetails(r.id)}>السجل</Button></div></article>)}</div>
      {!shown.length && <p className="py-8 text-center text-muted-foreground">لا يوجد منسوبون مطابقون للبحث.</p>}
    </main>
    <Dialog open={!!form} onOpenChange={open => { if (!open && !busy) setForm(null); }}><DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{form?.id ? 'تعديل الساعات' : 'تسجيل ساعات العمل التطوعي'}</DialogTitle></DialogHeader>{form && <form className="space-y-4" onSubmit={e => { e.preventDefault(); void save(); }}>
      <label className="block space-y-1 text-sm"><span>المنسوب (معلم أو إداري)</span><select className="h-10 w-full rounded-md border border-input bg-background px-3" required value={form.teacher_id} onChange={e => setForm({ ...form, teacher_id: e.target.value })}><option value="">اختر المنسوب</option><optgroup label="المعلمون">{data.teachers.filter(t => t.kind === 'معلم').map(t => <option key={t.id} value={t.id}>{t.full_name}</option>)}</optgroup><optgroup label="الإداريون">{data.teachers.filter(t => t.kind === 'إداري').map(t => <option key={t.id} value={t.id}>{t.full_name}</option>)}</optgroup></select></label>
      <div className="grid grid-cols-2 gap-3"><label className="space-y-1 text-sm"><span>عدد الساعات</span><Input type="number" min="0.01" step="0.01" required value={form.hours} onChange={e => setForm({ ...form, hours: e.target.value })} /></label><label className="space-y-1 text-sm"><span>العام الدراسي</span><Input required value={form.academic_year} onChange={e => setForm({ ...form, academic_year: e.target.value })} /></label></div>
      <label className="block space-y-1 text-sm"><span>عنوان الفرصة التطوعية</span><Input aria-label="عنوان الفرصة التطوعية" value={form.activity_name} onChange={e => setForm({ ...form, activity_name: e.target.value })} /></label><label className="block space-y-1 text-sm"><span>الجهة</span><Input aria-label="الجهة" value={form.organization} onChange={e => setForm({ ...form, organization: e.target.value })} /></label><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="min-w-0 space-y-1 text-sm"><span>التاريخ من</span><Input aria-label="التاريخ من" className="min-w-0" type="date" value={form.activity_date} onChange={e => setForm({ ...form, activity_date: e.target.value })} /></label><label className="min-w-0 space-y-1 text-sm"><span>التاريخ إلى</span><Input aria-label="التاريخ إلى" className="min-w-0" type="date" min={form.activity_date || undefined} value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })} /></label></div><label className="block space-y-1 text-sm"><span>ملاحظات</span><Textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></label><Button disabled={busy} type="submit"><Save />{busy ? 'جارٍ الحفظ' : 'حفظ الساعات'}</Button>
    </form>}</DialogContent></Dialog>
    <Dialog open={!!active} onOpenChange={open => { if (!open) setDetails(null); }}><DialogContent dir="rtl" className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>سجل {active?.full_name}</DialogTitle></DialogHeader><p className="text-primary">{number(active?.hours ?? 0)} ساعة · {year}</p>{active?.records.map(r => <div key={r.id} className="border-b border-border py-3"><b>{r.activity_name || 'ساعات عمل تطوعي'}</b><p className="my-2 text-sm text-muted-foreground">{number(Number(r.hours))} ساعة{r.organization && ` · ${r.organization}`}{r.activity_date && ` · من ${r.activity_date}`}{r.end_date && ` إلى ${r.end_date}`}</p>{r.notes && <p className="mb-2 whitespace-pre-wrap text-sm">{r.notes}</p>}<div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => { setDetails(null); setForm({ ...r, hours: String(r.hours), activity_date: r.activity_date ?? '', end_date: r.end_date ?? '' }); }}><Pencil />تعديل</Button><Button variant="outline" size="sm" className="text-destructive" onClick={() => void remove(r)}><Trash2 />حذف</Button></div></div>)}{!active?.records.length && <p className="text-muted-foreground">لا توجد ساعات مسجلة لهذا العام.</p>}</DialogContent></Dialog>
  </div>;
}