import { useState } from 'react';
import { flushSync } from 'react-dom';
import { useServerFn } from '@tanstack/react-start';
import { queryOptions, useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Copy, Download, Inbox, MessageCircle, Pencil, Plus, Printer, RefreshCw, Save, Trash2, FileText, X } from 'lucide-react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PrintHeader } from '@/components/print-header';
import { printPage } from '@/lib/print';
import { supabase } from '@/integrations/supabase/client';
import { AUDIENCES, KINDS, STATES, TEMPLATES, boxSchema, receptionState, processedCount, participationReportRows, type Box, type BoxInput, type Participation } from '@/lib/school-participation';
import { listParticipationBoxes, saveParticipationBox, updateParticipation, deleteParticipationBox } from '@/lib/school-participation.functions';

export const participationOptions = queryOptions({ queryKey: ['school-participation-manager'], queryFn: () => listParticipationBoxes() });
const inp = 'w-full min-w-0 rounded-lg border border-input bg-background p-3 text-sm';
const localDate = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const newBox = (): BoxInput => ({ title: '', description: '', audience: 'الجميع', kind: 'فكرة', custom_kind: '', starts_at: new Date().toISOString(), ends_at: new Date(Date.now() + 30 * 86400000).toISOString(), name_mode: 'optional', is_open: true, school_name: '', school_logo: '' });
export function ParticipationManager() {
  const { data } = useSuspenseQuery(participationOptions), qc = useQueryClient();
  const save = useServerFn(saveParticipationBox), update = useServerFn(updateParticipation), remove = useServerFn(deleteParticipationBox);
  const [deleting, setDeleting] = useState<Box | null>(null), [reportAll, setReportAll] = useState(false);
  const [selected, setSelected] = useState(''), [draft, setDraft] = useState<BoxInput | null>(null), [editing, setEditing] = useState<Box | null>(null), [busy, setBusy] = useState(false), [search, setSearch] = useState(''), [status, setStatus] = useState('all'), [category, setCategory] = useState('all'), [sort, setSort] = useState('new'), [qr, setQr] = useState('');
  const current = data.boxes.find(b => b.id === selected);
  const rows = data.rows.filter(r => r.box_id === selected);
  const shown = rows.filter(r => (!search || [r.name, r.body, r.internal_note, r.category].some(s => s.includes(search.trim()))) && (status === 'all' || r.status === status) && (category === 'all' || r.category === category)).sort((a, b) => sort === 'old' ? a.created_at.localeCompare(b.created_at) : sort === 'name' ? a.name.localeCompare(b.name, 'ar') : b.created_at.localeCompare(a.created_at));
  const allReportRows = participationReportRows(data.rows, selected);
  const reportRows = reportAll ? allReportRows : shown;
  const refresh = () => qc.invalidateQueries({ queryKey: participationOptions.queryKey });
  const url = current ? new URL(`/participate/${current.token}`, typeof window === 'undefined' ? 'https://sultan-vision-platform.lovable.app' : window.location.origin).href : '';
  async function create() {
    setEditing(null); const b = newBox(); const r = await supabase.from('school_profile').select('school_name').eq('id', 1).maybeSingle(); b.school_name = r.data?.school_name || ''; setDraft(b);
  }
  async function store() {
    const parsed = boxSchema.safeParse(draft); if (!parsed.success) { toast.error(parsed.error.issues[0]?.message || 'راجع البيانات'); return; }
    setBusy(true); try { const r = await save({ data: { id: editing?.id, expected: editing?.updated_at, box: parsed.data } }); await refresh(); setSelected(r.id); setDraft(null); setQr(''); toast.success('تم حفظ الصندوق'); } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر الحفظ'); } finally { setBusy(false); }
  }
  async function deleteBox() {
    if (!deleting) return;
    setBusy(true);
    try {
      await remove({ data: { id: deleting.id, expected: deleting.updated_at } });
      setSelected(''); setQr(''); setSearch(''); setStatus('all'); setCategory('all'); setDeleting(null);
      await refresh(); toast.success('تم حذف الصندوق ومشاركاته');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر الحذف'); }
    finally { setBusy(false); }
  }
  async function excel(full = false) {
    const XLSX = await import('xlsx'); const sheet = XLSX.utils.json_to_sheet((full ? allReportRows : shown).map(r => ({ 'الاسم': r.name || 'مجهول', 'المشاركة': r.body, 'الحالة': r.status, 'التصنيف': r.category, 'الملاحظة الداخلية': r.internal_note, 'وقت الإرسال': new Date(r.created_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh' }) })));
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'المشاركات'); book.Workbook = { Views: [{ RTL: true }] }; XLSX.writeFile(book, full ? 'تقرير-جميع-الردود.xlsx' : 'مشاركات-الصندوق.xlsx');
  }
  async function pdf(full = false) {
    flushSync(() => setReportAll(full));
    const report = document.querySelector<HTMLElement>('.participation-report');
    if (!report) return;
    const previousStyle = report.getAttribute('style');
    report.classList.add('participation-exporting');
    report.setAttribute('style', 'display:block;position:absolute;inset-inline-start:-10000px;top:0;width:760px;');
    setBusy(true); try {
      await document.fonts.ready;
      const { jsPDF } = await import('jspdf'), { toCanvas } = await import('html-to-image'); const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
      const pages = Array.from(document.querySelectorAll<HTMLElement>('.participation-pdf-page'));
      for (const [index, page] of pages.entries()) {
        if (index) pdf.addPage(); const canvas = await toCanvas(page, { pixelRatio: 2, width: 760, style: { width: '760px', display: 'block' } });
        const height = canvas.height * 190 / canvas.width;
        // Long participations continue on another page without cutting content off.
        for (let offset = 0; offset < height; offset += 277) {
          if (offset) pdf.addPage(); const slice = document.createElement('canvas'); slice.width = canvas.width; slice.height = Math.min(canvas.height - offset * canvas.width / 190, 277 * canvas.width / 190);
          slice.getContext('2d')?.drawImage(canvas, 0, offset * canvas.width / 190, canvas.width, slice.height, 0, 0, slice.width, slice.height);
          pdf.addImage(slice.toDataURL('image/png'), 'PNG', 10, 10, 190, slice.height * 190 / slice.width);
        }
      }
      pdf.save(full ? 'تقرير-جميع-الردود.pdf' : 'مشاركات-الصندوق.pdf');
    } catch { toast.error('تعذر تصدير PDF؛ يمكنك الطباعة وحفظها PDF'); } finally { report.classList.remove('participation-exporting'); if (previousStyle === null) report.removeAttribute('style'); else report.setAttribute('style', previousStyle); setBusy(false); }
  }
  return <div dir="rtl" className="participation-shell min-h-screen bg-background text-foreground">
    <style>{`.participation-exporting .ph-hint{display:none!important}.participation-exporting .ph-in{background:transparent!important;border:none!important}@media print{body:has(.participation-shell) #sultan-print-footer{display:none!important}.participation-no-print{display:none!important}.participation-report{display:block!important}.participation-pdf-page{break-after:page;width:auto!important}.participation-pdf-page:last-child{break-after:auto}@page{size:A4 portrait;margin:12mm}}`}</style>
    <div className="participation-no-print">
      <header className="border-b border-border"><div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-4"><Button variant="outline" size="icon" asChild><Link to="/dashboard" aria-label="العودة إلى الرئيسية"><ArrowRight /></Link></Button><span className="text-sm text-muted-foreground">صندوق المشاركة المدرسية</span><Button className="ms-auto" variant="outline" size="icon" aria-label="تحديث المشاركات" onClick={() => void refresh()}><RefreshCw className="size-4" /></Button></div></header>
      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4"><div className="flex items-center gap-3"><Inbox className="size-9 text-gold" /><h1 className="font-display text-2xl font-bold sm:text-3xl">صندوق المشاركة المدرسية</h1></div><Button onClick={() => void create()}><Plus className="size-4" />إنشاء صندوق</Button></div>
        <dl className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">{[['الصناديق', data.boxes.length], ['مفتوحة الآن', data.boxes.filter(b => receptionState(b) === 'مفتوح').length], ['المشاركات', data.rows.length], ['تمت معالجتها', processedCount(data.rows)]].map(([label, n]) => <div key={label} className="rounded-lg border border-border bg-card p-4"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-2 text-3xl font-bold text-primary">{Number(n).toLocaleString('ar-SA')}</dd></div>)}</dl>
        {!current ? <><div className="grid gap-4 md:grid-cols-2">{data.boxes.map(b => <article key={b.id} className="rounded-lg border border-border bg-card p-5"><div className="flex items-start justify-between gap-3"><h2 className="break-words text-xl font-bold leading-8">{b.title}</h2><span className="shrink-0 text-xs font-bold text-primary">{receptionState(b)}</span></div><p className="mt-3 text-sm text-muted-foreground">{b.audience} · {b.kind === 'نوع مخصص' ? b.custom_kind : b.kind}</p><p className="mt-2 text-sm text-muted-foreground">{data.rows.filter(r => r.box_id === b.id).length.toLocaleString('ar-SA')} مشاركة</p><Button className="mt-5" variant="outline" onClick={() => { setSelected(b.id); setQr(''); }}>فتح الصندوق</Button><Button className="ms-2 mt-5" variant="ghost" size="icon" aria-label={`حذف الصندوق ${b.title}`} onClick={() => setDeleting(b)}><Trash2 className="size-4 text-destructive" /></Button></article>)}</div>{!data.boxes.length && <div className="border-y border-border py-16 text-center"><Inbox className="mx-auto mb-4 size-12 text-muted-foreground" /><h2 className="text-xl font-bold">لا توجد صناديق بعد</h2></div>}</> : <>
          <Button variant="ghost" onClick={() => { setSelected(''); setSearch(''); setStatus('all'); setCategory('all'); }}><ArrowRight className="size-4" />جميع الصناديق</Button>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4"><h2 className="break-words text-2xl font-bold">{current.title}</h2><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => { setEditing(current); setDraft({ ...current }); }}><Pencil className="size-4" />إعدادات الصندوق</Button><Button variant="destructive" onClick={() => setDeleting(current)}><Trash2 className="size-4" />حذف الصندوق</Button></div></div>
          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-muted-foreground">{current.description}</p>
          <p className="mt-3 text-sm font-bold text-primary">{receptionState(current)} · {rows.length.toLocaleString('ar-SA')} مشاركة · {processedCount(rows).toLocaleString('ar-SA')} تمت معالجتها</p>
          <section className="my-6 border-y border-border py-5"><Input readOnly dir="ltr" aria-label="رابط الصندوق" value={url} /><div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" onClick={() => void navigator.clipboard.writeText(url).then(() => toast.success('نُسخ الرابط'), () => toast.error('انسخ الرابط من الحقل'))}><Copy className="size-4" />نسخ الرابط</Button><Button asChild variant="outline"><a target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${current.title}\n${current.description}\n${url}`)}`}><MessageCircle className="size-4" />واتساب</a></Button><Button variant="outline" onClick={() => void QRCode.toDataURL(url, { width: 240, margin: 2 }).then(setQr)}>رمز QR</Button><Button asChild variant="outline"><Link to="/participate/$token" params={{ token: current.token }} target="_blank">فتح الرابط</Link></Button></div>{qr && <img src={qr} alt="رمز صندوق المشاركة" className="mt-4 size-44" />}</section>
          <section className="mb-6 border-b border-border pb-5"><h3 className="mb-3 flex items-center gap-2 font-bold"><FileText className="size-5 text-primary" />تقرير جميع الردود ({allReportRows.length.toLocaleString('ar-SA')})</h3><div className="flex flex-wrap gap-2"><Button disabled={!allReportRows.length || busy} onClick={() => void pdf(true)}><Download className="size-4" />حفظ التقرير PDF</Button><Button variant="outline" disabled={!allReportRows.length || busy} onClick={() => void excel(true)}><Download className="size-4" />حفظ التقرير Excel</Button></div></section>
          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Input aria-label="بحث المشاركات" placeholder="بحث في المشاركات" value={search} onChange={e => setSearch(e.target.value)} /><select className={inp} aria-label="تصفية الحالة" value={status} onChange={e => setStatus(e.target.value)}><option value="all">جميع الحالات</option>{STATES.map(s => <option key={s}>{s}</option>)}</select><select className={inp} aria-label="تصفية التصنيف" value={category} onChange={e => setCategory(e.target.value)}><option value="all">جميع التصنيفات</option>{[...new Set(rows.map(r => r.category).filter(Boolean))].map(s => <option key={s}>{s}</option>)}</select><select className={inp} aria-label="ترتيب المشاركات" value={sort} onChange={e => setSort(e.target.value)}><option value="new">الأحدث أولاً</option><option value="old">الأقدم أولاً</option><option value="name">حسب الاسم</option></select></div>
          <div className="mb-6 flex flex-wrap gap-2"><Button variant="outline" disabled={!shown.length} onClick={() => { flushSync(() => setReportAll(false)); printPage(); }}><Printer className="size-4" />طباعة</Button><Button variant="outline" disabled={!shown.length || busy} onClick={() => void pdf()}><Download className="size-4" />PDF</Button><Button variant="outline" disabled={!shown.length} onClick={() => void excel()}><Download className="size-4" />Excel</Button><span className="self-center text-xs text-muted-foreground">{shown.length.toLocaleString('ar-SA')} مشاركة معروضة</span></div>
          <div className="grid items-start gap-4 md:grid-cols-2">{shown.map(r => <ResponseEditor key={`${r.id}-${r.updated_at}`} row={r} save={async patch => { await update({ data: { ...patch, id: r.id, expected: r.updated_at } }); await refresh(); }} />)}</div>{!shown.length && <p className="py-12 text-center text-muted-foreground">لا توجد مشاركات مطابقة.</p>}
        </>}
      </main>
    </div>
    {current && <div className="participation-report hidden">{reportRows.map((r, i) => <section key={r.id} className="participation-pdf-page bg-card p-6 text-foreground"><PrintHeader title={current.title} sub={`${reportAll ? "تقرير جميع الردود · " : ""}${i + 1} / ${reportRows.length}`} /><h2 className="mt-4 text-xl font-bold">{r.name || 'مجهول'}</h2><p className="my-3 text-sm">{new Date(r.created_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh' })} · {r.status}{r.category ? ` · ${r.category}` : ''}</p><p className="whitespace-pre-wrap break-words text-base leading-8">{r.body}</p>{r.internal_note && <p className="mt-6 whitespace-pre-wrap break-words border-t border-border pt-4 text-sm leading-7"><b>ملاحظة إدارية داخلية: </b>{r.internal_note}</p>}</section>)}</div>}
    {deleting && <div className="participation-no-print fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4" role="dialog" aria-modal="true" aria-label="تأكيد حذف الصندوق"><div className="w-full max-w-md rounded-lg border border-border bg-card p-6"><h2 className="text-xl font-bold">حذف الصندوق؟</h2><p className="my-4 break-words text-sm leading-7">سيُحذف صندوق «{deleting.title}» وجميع ردوده نهائيًا، ولن يعمل رابط المشاركة بعد الحذف. يمكنك حفظ تقرير الردود قبل المتابعة.</p><div className="flex flex-wrap gap-3"><Button variant="destructive" disabled={busy} onClick={() => void deleteBox()}><Trash2 className="size-4" />{busy ? 'جارٍ الحذف…' : 'تأكيد الحذف'}</Button><Button variant="outline" disabled={busy} onClick={() => setDeleting(null)}>إلغاء</Button></div></div></div>}
    {draft && <div className="participation-no-print fixed inset-0 z-50 overflow-y-auto bg-overlay p-4" role="dialog" aria-modal="true" aria-label="إعدادات الصندوق"><div className="mx-auto my-6 max-w-2xl rounded-lg border border-border bg-card p-5 sm:p-7"><div className="mb-6 flex items-center justify-between"><h2 className="text-xl font-bold">{editing ? 'إعدادات الصندوق' : 'إنشاء صندوق'}</h2><Button variant="ghost" size="icon" aria-label="إغلاق" onClick={() => setDraft(null)}><X /></Button></div><form className="space-y-5" onSubmit={e => { e.preventDefault(); void store(); }}>
      {!editing && <label className="block text-sm font-bold">قالب مقترح<select className={`${inp} mt-2`} defaultValue="" onChange={e => { const t = TEMPLATES[Number(e.target.value)]; if (t) setDraft({ ...draft, title: t[0], kind: t[1], description: t[2], audience: t[3] }); }}><option value="" disabled>اختيار قالب (اختياري)</option>{TEMPLATES.map((t, i) => <option key={t[0]} value={i}>{t[0]}</option>)}</select></label>}
      <label className="block text-sm font-bold">عنوان الصندوق<Input className="mt-2" aria-label="عنوان الصندوق" required minLength={2} maxLength={200} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
      <label className="block text-sm font-bold">وصف المطلوب<textarea aria-label="وصف المطلوب" className={`${inp} mt-2`} rows={3} maxLength={2000} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} /></label>
      <div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-bold">الفئة المستهدفة<select className={`${inp} mt-2`} value={draft.audience} onChange={e => { const p = AUDIENCES.find(x => x === e.target.value); if (p) setDraft({ ...draft, audience: p }); }}>{AUDIENCES.map(x => <option key={x}>{x}</option>)}</select></label><label className="text-sm font-bold">نوع المشاركة<select className={`${inp} mt-2`} value={draft.kind} onChange={e => { const p = KINDS.find(x => x === e.target.value); if (p) setDraft({ ...draft, kind: p }); }}>{KINDS.map(x => <option key={x}>{x}</option>)}</select></label></div>
      {draft.kind === 'نوع مخصص' && <label className="block text-sm font-bold">النوع المخصص<Input className="mt-2" required maxLength={100} value={draft.custom_kind} onChange={e => setDraft({ ...draft, custom_kind: e.target.value })} /></label>}
      <div className="grid gap-4 sm:grid-cols-2">{(['starts_at', 'ends_at'] as const).map(k => <label key={k} className="text-sm font-bold">{k === 'starts_at' ? 'بداية الاستقبال' : 'نهاية الاستقبال'}<Input aria-label={k === 'starts_at' ? 'بداية الاستقبال' : 'نهاية الاستقبال'} className="mt-2" type="datetime-local" required value={localDate(draft[k])} onChange={e => { if (e.target.value) setDraft({ ...draft, [k]: new Date(e.target.value).toISOString() }); }} /></label>)}</div>
      <label className="block text-sm font-bold">هوية المشارك<select className={`${inp} mt-2`} value={draft.name_mode} onChange={e => { const v = e.target.value; if (v === 'required' || v === 'optional' || v === 'anonymous') setDraft({ ...draft, name_mode: v }); }}><option value="optional">الاسم اختياري — يسمح بالمشاركة المجهولة</option><option value="required">الاسم إلزامي</option><option value="anonymous">مجهولة فقط — دون حقل اسم</option></select></label>
      <label className="block text-sm font-bold">اسم المدرسة<Input aria-label="اسم المدرسة بالصندوق" className="mt-2" required maxLength={200} value={draft.school_name} onChange={e => setDraft({ ...draft, school_name: e.target.value })} /></label>
      <label className="block text-sm font-bold">شعار المدرسة (اختياري)<input className={`${inp} mt-2`} type="file" accept="image/png,image/jpeg,image/webp" onChange={async e => {
        const f = e.target.files?.[0]; if (!f) return; if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type) || f.size > 5 * 1024 * 1024) { toast.error('اختر صورة لا تتجاوز ٥ ميجابايت'); return; }
        const image = await createImageBitmap(f); const canvas = document.createElement('canvas'); const factor = Math.min(1, 400 / Math.max(image.width, image.height)); canvas.width = image.width * factor; canvas.height = image.height * factor; canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height); image.close(); setDraft({ ...draft, school_logo: canvas.toDataURL('image/webp', .85) });
      }} /></label>{draft.school_logo && <div className="flex items-center gap-3"><img src={draft.school_logo} alt="شعار المدرسة المختار" className="h-20 w-24 object-contain" /><Button type="button" variant="ghost" onClick={() => setDraft({ ...draft, school_logo: '' })}>إزالة الشعار</Button></div>}
      <label className="flex items-center gap-3 text-sm font-bold"><input type="checkbox" checked={draft.is_open} onChange={e => setDraft({ ...draft, is_open: e.target.checked })} />تفعيل استقبال المشاركات</label><div className="flex gap-3"><Button type="submit" disabled={busy}><Save className="size-4" />{busy ? 'جارٍ الحفظ…' : 'حفظ الصندوق'}</Button><Button type="button" variant="outline" onClick={() => setDraft(null)}>إلغاء</Button></div>
    </form></div></div>}
  </div>;
}
function ResponseEditor({ row, save }: { row: Participation; save: (patch: Pick<Participation, 'status' | 'category' | 'internal_note'>) => Promise<void> }) {
  const [status, setStatus] = useState(row.status), [category, setCategory] = useState(row.category), [note, setNote] = useState(row.internal_note), [busy, setBusy] = useState(false);
  return <article className="min-w-0 space-y-4 rounded-lg border border-border bg-card p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="break-words font-bold">{row.name || 'مجهول'}</h3><span className="text-xs text-primary">{row.status}</span></div><p className="text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh' })}</p><p className="whitespace-pre-wrap break-words text-sm leading-8">{row.body}</p><div className="border-t border-border pt-4"><label className="block text-xs font-bold">حالة المعالجة<select aria-label="حالة المعالجة" className={`${inp} mt-2`} value={status} onChange={e => { const s = STATES.find(x => x === e.target.value); if (s) setStatus(s); }}>{STATES.map(s => <option key={s}>{s}</option>)}</select></label><label className="mt-3 block text-xs font-bold">التصنيف<Input aria-label="تصنيف المشاركة" className="mt-2" maxLength={100} value={category} onChange={e => setCategory(e.target.value)} /></label><label className="mt-3 block text-xs font-bold">ملاحظة إدارية داخلية<textarea aria-label="ملاحظة إدارية داخلية" className={`${inp} mt-2`} rows={3} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /></label><Button className="mt-4" size="sm" disabled={busy} onClick={async () => { setBusy(true); try { await save({ status, category, internal_note: note }); toast.success('تم حفظ معالجة المشاركة'); } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر الحفظ'); } finally { setBusy(false); } }}><Save className="size-4" />حفظ المعالجة</Button></div></article>;
}