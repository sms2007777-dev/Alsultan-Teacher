import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { printPage } from '@/lib/print';
import { supabase } from '@/integrations/supabase/client';
import { missingDepartures, type DepartureEntry } from '@/lib/missing-departure';

const ar = (n: number) => n.toLocaleString('ar-SA', { useGrouping: false });
const at = (d: string) => new Date(`${d}T12:00:00`);
const weekday = (d: string) => new Intl.DateTimeFormat('ar-SA', { weekday: 'long' }).format(at(d));
const hijri = (d: string) => new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(at(d));
const iso = (d: Date) => d.toISOString().slice(0, 10);
const field = 'h-10 rounded-lg border border-border bg-background px-2 text-sm';
const B: React.CSSProperties = { border: '1px solid var(--print-ink)', padding: '4px 6px', textAlign: 'center' };

export function MissingDepartureReport() {
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 30 * 864e5)));
  const [to, setTo] = useState(() => iso(new Date()));
  const [entries, setEntries] = useState<DepartureEntry[]>([]);
  const [loading, setLoading] = useState(false), [error, setError] = useState('');
  const [person, setPerson] = useState('all');
  useEffect(() => {
    if (!from || !to || from > to) return;
    let live = true; setLoading(true); setError('');
    (async () => {
      const all: DepartureEntry[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.from('attendance_import_entries').select('attendance_date, person_id, is_staff, person_name, status, arrival_time, departure_time').gte('attendance_date', from).lte('attendance_date', to).order('attendance_date').order('id').range(offset, offset + 999);
        if (error) throw error;
        all.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return all;
    })().then(d => { if (live) setEntries(d); }).catch(() => { if (live) setError('تعذر تحميل سجلات الانصراف؛ أعد المحاولة.'); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [from, to]);
  const people = useMemo(() => missingDepartures(entries), [entries]);
  const shown = person === 'all' ? people : people.filter(p => p.key === person);
  const single = person !== 'all' ? shown[0] : undefined;
  const period = `الفترة: ${from} — ${to}`;
  return <section className="mt-10 space-y-4 border-t border-border pt-6">
    <style>{`.nodep-doc{display:none}@media print{@page{size:A4 portrait;margin:12mm}body> :not(.nodep-doc){display:none!important}.nodep-doc{display:block;color:var(--print-ink);background:var(--print-paper)}.nodep-doc thead{display:table-header-group}.nodep-doc tr{break-inside:avoid}}`}</style>
    <div className="flex flex-wrap items-center gap-3"><h2 className="font-display text-xl">تقرير عدم تسجيل الانصراف</h2>
      <Button variant="outline" size="sm" className="ms-auto" disabled={loading || !!error} onClick={() => printPage()}><Printer className="h-4 w-4" />{person === 'all' ? 'طباعة تقرير الجميع' : 'طباعة التقرير الفردي'}</Button></div>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="grid gap-1 text-sm">من تاريخ<input aria-label="من تاريخ" type="date" className={field} value={from} onChange={e => setFrom(e.target.value)} /></label>
      <label className="grid gap-1 text-sm">إلى تاريخ<input aria-label="إلى تاريخ" type="date" className={field} value={to} onChange={e => setTo(e.target.value)} /></label>
      <label className="grid gap-1 text-sm">المنسوب<select aria-label="المنسوب في تقرير الانصراف" className={field} value={person} onChange={e => setPerson(e.target.value)}><option value="all">جميع المنسوبين</option>{people.map(p => <option key={p.key} value={p.key}>{p.name}</option>)}</select></label>
    </div>
    <p className="text-xs text-muted-foreground">يُحصر من كشوف حضوري المعتمدة: كل يوم حضر فيه المنسوب دون وقت انصراف. لا تُحسب الأيام التي لم يُقرأ فيها الانصراف من الكشف لأي منسوب، ولا أيام الغياب.</p>
    {from > to ? <p className="text-sm text-destructive">تاريخ البداية بعد تاريخ النهاية.</p> : error ? <p role="alert" className="text-sm text-destructive">{error}</p> : loading ? <p className="py-6 text-center text-sm text-muted-foreground">جارٍ تحميل التقرير…</p> : <Body printed={false} />}
    {!loading && !error && createPortal(<section className="nodep-doc" dir="rtl" style={{ fontSize: '10.5pt' }}><PrintHeader title="تقرير عدم تسجيل الانصراف" sub={[single ? single.name : 'جميع المنسوبين', period].join(' · ')} /><Body printed /><div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 24, fontWeight: 600 }}>{single && <span>توقيع المنسوب: ....................</span>}<span>مدير المدرسة: ....................</span></div></section>, document.body)}
  </section>;

  function Body({ printed }: { printed: boolean }) {
    const cell = printed ? B : undefined, cls = printed ? '' : 'border-b border-border px-3 py-2 text-right';
    if (!shown.length) return <p className="py-4 text-center text-sm">لا يوجد منسوب بلا تسجيل انصراف في الفترة المحددة.</p>;
    if (!single) return <div className={printed ? '' : 'overflow-x-auto'}><table className={printed ? '' : 'w-full min-w-[640px] text-sm'} style={printed ? { width: '100%', borderCollapse: 'collapse' } : undefined}>
      <thead className="bg-muted/50"><tr>{['م', 'الاسم', 'عدد الأيام', 'التواريخ'].map(h => <th key={h} className={cls} style={cell}>{h}</th>)}</tr></thead>
      <tbody>{shown.map((p, i) => <tr key={p.key}><td className={cls} style={cell}>{ar(i + 1)}</td><td className={cls} style={cell ? { ...cell, textAlign: 'right' } : undefined}>{p.name}</td><td className={cls} style={cell}>{ar(p.days.length)}</td><td className={cls} style={cell ? { ...cell, textAlign: 'right' } : undefined}><span dir="ltr">{p.days.map(d => d.date).join('، ')}</span></td></tr>)}</tbody></table>
      <p className="mt-2 text-sm">عدد المنسوبين: {ar(shown.length)} · مجموع الأيام: {ar(shown.reduce((s, p) => s + p.days.length, 0))}</p></div>;
    return <div className={printed ? '' : 'overflow-x-auto'}><p className="mb-2 text-sm font-semibold">{single.name} — عدد الأيام بلا تسجيل انصراف: {ar(single.days.length)}</p><table className={printed ? '' : 'w-full min-w-[560px] text-sm'} style={printed ? { width: '100%', borderCollapse: 'collapse' } : undefined}>
      <thead className="bg-muted/50"><tr>{['م', 'اليوم', 'التاريخ', 'التاريخ الهجري', 'وقت الحضور', 'الانصراف'].map(h => <th key={h} className={cls} style={cell}>{h}</th>)}</tr></thead>
      <tbody>{single.days.map((d, i) => <tr key={d.date}><td className={cls} style={cell}>{ar(i + 1)}</td><td className={cls} style={cell}>{weekday(d.date)}</td><td className={cls} style={cell}><span dir="ltr">{d.date}</span></td><td className={cls} style={cell}>{hijri(d.date)}</td><td className={cls} style={cell}><span dir="ltr">{d.arrival?.slice(0, 5) ?? '—'}</span></td><td className={cls} style={cell}>لم يتم تسجيل الانصراف</td></tr>)}</tbody></table></div>;
  }
}
