import { useEffect, useState } from 'react';
import { CalendarDays, Loader2, Printer, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { printPage } from '@/lib/print';
import { completedWeek, weekEnd, weeklyDetail, weeklySections, type WeeklyData } from '@/lib/principal-weekly';
import './principal-weekly.css';
type Report = { id: string; week_start: string; week_end: string; created_at: string; data: WeeklyData };
const dateLabel = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('ar-SA-u-ca-islamic-umalqura', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
export function PrincipalWeekly() {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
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
  return <div className="weekly-root mt-5 border-t border-border pt-4">
    <div className="weekly-screen"><Button variant="outline" onClick={() => setOpen(!open)} aria-expanded={open}><CalendarDays />التقرير الأسبوعي للمدير</Button>
    {open && <div className="mt-4 space-y-4"><div className="flex flex-wrap items-end gap-3"><label className="text-sm">بداية الأسبوع (الأحد)<input aria-label="بداية أسبوع التقرير" type="date" value={start} onChange={e => setStart(e.target.value)} className="mt-1 block rounded-md border border-input bg-background px-3 py-2" /></label><Button disabled={busy || !start} onClick={() => void create()}>{busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}إعداد نسخة محفوظة</Button>{current && <Button variant="outline" onClick={() => printPage()}><Printer />طباعة التقرير الأسبوعي</Button>}</div>
    <div className="flex flex-wrap gap-2">{reports.map(r => <Button key={r.id} variant={r.id === current?.id ? 'default' : 'outline'} className="h-auto whitespace-normal text-xs" onClick={() => setCurrent(r)}>{dateLabel(r.week_start)} — {dateLabel(r.week_end)}</Button>)}</div>
    {current ? <><div className="border-b border-border pb-3"><h3 className="font-bold text-primary">التقرير الأسبوعي للمدير</h3><p className="mt-1 text-xs text-muted-foreground">{dateLabel(current.week_start)} — {dateLabel(current.week_end)} · حُفظ {new Date(current.created_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh' })}</p></div><WeeklyReport data={current.data} /></> : <p className="text-sm text-muted-foreground">لا توجد تقارير محفوظة بعد.</p>}
    </div>}</div>
    {open && current && <div className="weekly-document"><PrintHeader title="التقرير الأسبوعي للمدير" sub={`${dateLabel(current.week_start)} — ${dateLabel(current.week_end)}`} /><WeeklyReport data={current.data} /><p className="mt-8 text-sm">مدير المدرسة: ................................... التوقيع: ...................................</p></div>}
  </div>;
}
function WeeklyReport({ data }: { data: WeeklyData }) {
  return <div className="weekly-report space-y-5"><p className="text-xs text-muted-foreground">{data.note}</p>{weeklySections(data).map(section => <section key={section.title} className="border-b border-border pb-4"><h3 className="mb-3 font-bold text-primary">{section.title}</h3><div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{section.metrics.map(([label, value]) => <div key={label}><span className="text-xs text-muted-foreground">{label}</span><b className="block text-lg text-primary">{Number(value).toLocaleString('ar-SA')}</b></div>)}</div><p className="mb-3 text-sm">{section.metrics.map(([label, value]) => `${label}: ${Number(value).toLocaleString('ar-SA')}`).join('؛ ')}.</p>{section.rows.length ? <table className="text-xs"><thead><tr><th className="w-1/5">التاريخ</th><th className="w-1/4">الاسم / السجل</th><th>التفاصيل</th></tr></thead><tbody>{section.rows.map((r, i) => <tr key={i}><td>{r.date ? dateLabel(r.date) : 'رصيد قائم'}</td><td>{r.name}</td><td>{weeklyDetail(r)}</td></tr>)}</tbody></table> : <p className="text-xs text-muted-foreground">لا توجد سجلات مطابقة لهذا القسم.</p>}</section>)}</div>;
}