import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useServerFn } from '@tanstack/react-start';
import { BarChart3, Loader2, Printer } from 'lucide-react';
import { loadHadouriDay } from '@/lib/hadouri.functions';
import { dashboardAttendance } from '@/lib/dashboard-attendance';
import { useSchoolDayOff } from '@/hooks/use-school-day-off';
import { Logo } from '@/components/school-logo';
import { Button } from '@/components/ui/button';
import { printPage } from '@/lib/print';

export function DashboardAttendance({ date }: { date: string }) {
  const load = useServerFn(loadHadouriDay);
  const off = useSchoolDayOff(date);
  const [summary, setSummary] = useState<ReturnType<typeof dashboardAttendance> | null>(null);
  const [error, setError] = useState(false);
  const [printing, setPrinting] = useState(false);
  useEffect(() => { const done = () => setPrinting(false); window.addEventListener('afterprint', done); return () => window.removeEventListener('afterprint', done); }, []);
  useEffect(() => {
    let alive = true;
    setSummary(null); setError(false);
    void load({ data: { date } }).then(day => { if (alive) setSummary(dashboardAttendance(day.people, day.state)); }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [date]);
  const bands = summary ? [{ label: 'حضور مرصود', n: summary.present, tone: 'bg-success' }, { label: 'غياب', n: summary.absent, tone: 'bg-destructive' }, { label: 'دورة تدريبية', n: summary.training, tone: 'bg-info' }, { label: 'غير مرصود / يحتاج مراجعة', n: summary.pending, tone: 'bg-muted-foreground' }] : [];
  const document = <section className="attendance-chart-band mt-6 border-y border-border py-6" aria-label="رسم حضور جميع المنسوبين">
    <div className="attendance-print-heading hidden"><Logo print onBrand className="max-w-40" /></div>
    <div className="mb-5 flex items-center gap-3"><BarChart3 className="text-tech" /><h3 className="flex-1 text-lg font-bold">حضور المنسوبين</h3><Button variant="outline" size="icon" aria-label="طباعة حضور المنسوبين" title="طباعة حضور المنسوبين" className="print:hidden" onClick={() => { setPrinting(true); setTimeout(() => printPage(), 100); }}><Printer /></Button></div>
    <p className="mb-4 text-xs text-muted-foreground">{new Date(date + 'T12:00:00').toLocaleDateString('ar-SA-u-ca-islamic-umalqura')} · {date}</p>
    {off ? <p className="font-bold text-info">{off}</p> : error ? <p role="alert" className="text-destructive">تعذّر تحميل رصد الحضور</p> : !summary ? <Loader2 className="animate-spin text-primary" /> : <>
      <div className="mb-5 flex h-5 overflow-hidden rounded-full bg-muted" role="img" aria-label={bands.map(b => `${b.label}: ${b.n}`).join('، ')}>{bands.filter(b => b.n).map(b => <span key={b.label} className={b.tone} style={{ width: `${summary.total ? b.n / summary.total * 100 : 0}%` }} />)}</div>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">{bands.map(b => <div key={b.label}><dt className="flex items-center gap-2 text-xs text-muted-foreground"><span className={`size-2 rounded-full ${b.tone}`} />{b.label}</dt><dd className="mt-2 text-2xl font-bold">{b.n.toLocaleString('ar-SA')}</dd></div>)}</dl>
    </>}
  </section>;
  return <>{document}{printing && typeof window !== 'undefined' && createPortal(<div className="attendance-chart-printing">{document}</div>, window.document.body)}</>;
}