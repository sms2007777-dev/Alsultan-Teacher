import { useEffect, useState } from 'react';
import { ArrowUpLeft, CalendarDays, ChevronDown, ClipboardCheck, FileText, GraduationCap, Loader2, Printer, RefreshCw, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { printPage } from '@/lib/print';
import { completedWeek, weeklyDetail, weeklySections, type WeeklyData } from '@/lib/principal-weekly';
import './principal-weekly.css';
type Report = { id: string; week_start: string; week_end: string; created_at: string; data: WeeklyData };
const dateLabel = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('ar-SA-u-ca-islamic-umalqura', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
export function PrincipalWeekly({ standalone = false }: { standalone?: boolean }) {
  const [open, setOpen] = useState(standalone), [busy, setBusy] = useState(false);
  const [activeSection, setActiveSection] = useState(0);
  const [reports, setReports] = useState<Report[]>([]), [current, setCurrent] = useState<Report | null>(null);
  const [start, setStart] = useState(() => completedWeek(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' })));
  const load = async () => {
    const result = await supabase.from('principal_weekly_reports').select('*').order('week_start', { ascending: false });
    if (result.error) { toast.error('تعذّر تحميل التقارير الأسبوعية'); return; }
    const rows = (result.data ?? []).map(r => ({ ...r, data: r.data as unknown as WeeklyData }));
    setReports(rows); setCurrent(c => c ? rows.find(r => r.id === c.id) ?? c : rows[0] ?? null);
    return rows;
  };
  useEffect(() => { if (open) void load(); }, [open]);
  const create = async () => {
    if (new Date(`${start}T12:00:00Z`).getUTCDay() !== 0) { toast.error('اختر يوم الأحد لبداية الأسبوع'); return; }
    setBusy(true);
    try {
      const result = await supabase.rpc('create_principal_weekly_report', { _start: start });
      if (result.error) throw new Error(result.error.message);
      const rows = await load(); setCurrent(rows?.find(r => r.id === result.data) ?? null); toast.success('التقرير الأسبوعي جاهز ومحفوظ');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذّر إعداد التقرير'); } finally { setBusy(false); }
  };
  return <div className="weekly-root mt-7">
    <div className="weekly-screen">{!standalone && <Button variant="ghost" className="weekly-launch" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="weekly-content"><span className="weekly-launch-icon"><FileText /></span><span className="min-w-0 flex-1 text-start"><span className="block font-display text-base font-bold sm:text-lg">التقرير الأسبوعي للمدير</span><span className="mt-1 block text-xs font-normal text-muted-foreground">الأرشيف الأسبوعي · ملخصات المتابعة</span></span><ChevronDown className={`transition-transform ${open ? 'rotate-180' : ''}`} /></Button>}
    {open && <div id="weekly-content" className="weekly-content mt-5 space-y-5"><div className="weekly-toolbar"><label className="text-xs font-medium text-muted-foreground">بداية الأسبوع (الأحد)<input aria-label="بداية أسبوع التقرير" type="date" value={start} onChange={e => setStart(e.target.value)} className="mt-2 block w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground" /></label><label className="min-w-0 text-xs font-medium text-muted-foreground">التقارير المحفوظة<select aria-label="التقارير المحفوظة" value={current?.id ?? ''} onChange={e => setCurrent(reports.find(r => r.id === e.target.value) ?? null)} className="mt-2 block w-full min-w-0 rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground">{!reports.length && <option value="">لا توجد تقارير محفوظة</option>}{reports.map(r => <option key={r.id} value={r.id}>{dateLabel(r.week_start)} — {dateLabel(r.week_end)}</option>)}</select></label><div className="flex flex-wrap gap-2"><Button disabled={busy || !start} onClick={() => void create()}>{busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}إعداد نسخة محفوظة</Button>{current && <Button variant="outline" onClick={() => printPage()} title="طباعة التقرير الأسبوعي"><Printer />طباعة التقرير الأسبوعي</Button>}</div></div>
    {current ? <><div className="weekly-report-heading"><div className="flex items-center gap-3"><span className="text-gold"><CalendarDays /></span><div className="min-w-0"><h3 className="font-bold">{dateLabel(current.week_start)} — {dateLabel(current.week_end)}</h3><p className="mt-2 text-xs text-muted-foreground">حُفظ {new Date(current.created_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh' })}</p></div></div><span className="flex shrink-0 items-center gap-1.5 text-xs text-success"><ShieldCheck className="h-4 w-4" />نسخة محفوظة</span></div><div className="weekly-tabs" role="tablist" aria-label="أقسام التقرير الأسبوعي">{weeklySections(current.data).map((section, i) => { const Icon = sectionIcons[i] ?? FileText; return <Button key={section.title} role="tab" id={`weekly-tab-${i}`} aria-controls="weekly-panel" aria-selected={activeSection === i} variant="ghost" className="weekly-tab" onClick={() => setActiveSection(i)}><Icon /><span className="min-w-0 flex-1 text-start">{section.title}</span><ArrowUpLeft className="weekly-tab-arrow" /></Button>; })}</div><div role="tabpanel" id="weekly-panel" aria-labelledby={`weekly-tab-${activeSection}`}><WeeklyReport data={current.data} activeSection={activeSection} /></div></> : <div className="weekly-empty"><FileText className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="text-sm text-muted-foreground">لا توجد تقارير محفوظة بعد.</p></div>}
    </div>}</div>
    {open && current && <div className="weekly-document"><PrintHeader title="التقرير الأسبوعي للمدير" sub={`${dateLabel(current.week_start)} — ${dateLabel(current.week_end)}`} /><WeeklyReport data={current.data} /><p className="mt-8 text-sm">مدير المدرسة: ................................... التوقيع: ...................................</p></div>}
  </div>;
}
const sectionIcons = [CalendarDays, GraduationCap, ClipboardCheck, FileText];
function WeeklyReport({ data, activeSection }: { data: WeeklyData; activeSection?: number }) {
  return <div className="weekly-report space-y-5"><p className="weekly-note text-xs text-muted-foreground">{data.note}</p>{weeklySections(data).filter((_, i) => activeSection === undefined || i === activeSection).map(section => <section key={section.title}><h3 className="mb-4 font-bold text-primary">{section.title}</h3><div className="weekly-metrics mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{section.metrics.map(([label, value]) => <div className="weekly-metric" key={label}><b className="mb-2 block text-2xl font-extrabold text-foreground">{Number(value).toLocaleString('ar-SA')}</b><span className="text-xs leading-relaxed text-muted-foreground">{label}</span></div>)}</div><p className="weekly-print-summary mb-3 text-sm">{section.metrics.map(([label, value]) => `${label}: ${Number(value).toLocaleString('ar-SA')}`).join('؛ ')}.</p>{section.rows.length ? <div className="weekly-table-wrap"><table className="text-xs"><thead><tr><th className="w-1/5">التاريخ</th><th className="w-1/4">الاسم / السجل</th><th>التفاصيل</th></tr></thead><tbody>{section.rows.map((r, i) => <tr key={i}><td data-label="التاريخ">{r.date ? dateLabel(r.date) : 'رصيد قائم'}</td><td data-label="الاسم / السجل">{r.name}</td><td data-label="التفاصيل">{weeklyDetail(r)}</td></tr>)}</tbody></table></div> : <p className="weekly-empty text-xs text-muted-foreground">لا توجد سجلات مطابقة لهذا القسم.</p>}</section>)}</div>;
}