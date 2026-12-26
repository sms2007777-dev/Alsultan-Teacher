import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileWarning, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { printPage } from '@/lib/print';
import { supabase } from '@/integrations/supabase/client';
import { departureReport, INVALID_DEPARTURE_GAP, type DepartureEntry, type DeparturePerson, type DepartureState } from '@/lib/missing-departure';

type Entry = DepartureEntry & { departure_date: string | null; season: string | null };
type Filter = 'all' | DepartureState | 'early';
type Ends = { active_season: string; summer_end: string; winter_end: string };
const ar = (n: number) => n.toLocaleString('ar-SA', { useGrouping: false });
const at = (d: string) => new Date(`${d}T12:00:00`);
const weekday = (d: string) => new Intl.DateTimeFormat('ar-SA', { weekday: 'long' }).format(at(d));
const hijri = (d: string) => new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(at(d));
const iso = (d: Date) => d.toISOString().slice(0, 10);
const field = 'h-10 rounded-lg border border-border bg-background px-2 text-sm';
const B: React.CSSProperties = { border: '1px solid var(--print-ink)', padding: '4px 6px', textAlign: 'center' };
const FILTERS: { value: Filter; label: string; title: string }[] = [
  { value: 'all', label: 'الكل', title: 'تقرير الانصراف' },
  { value: 'same', label: 'سجّل الانصراف', title: 'تقرير من سجّل الانصراف' },
  { value: 'missing', label: 'لم يسجّل الانصراف', title: 'تقرير عدم تسجيل الانصراف' },
  { value: 'invalid', label: 'انصراف غير صحيح', title: 'تقرير الانصراف غير الصحيح' },
  { value: 'next', label: 'انصراف في اليوم التالي', title: 'تقرير تسجيل الانصراف في اليوم التالي' },
  { value: 'early', label: 'خروج مبكر', title: 'تقرير الخروج المبكر قبل نهاية الدوام' },
];
const STATE: Record<DepartureState, string> = { same: 'تم تسجيل الانصراف', next: 'انصراف في اليوم التالي', missing: 'لم يتم تسجيل الانصراف', invalid: 'انصراف غير صحيح' };
const count = (p: DeparturePerson, f: Filter) => f === 'all' ? p.days.length : p[f];
const matches = (d: DeparturePerson['days'][number], f: Filter) => f === 'all' || (f === 'early' ? d.earlyMinutes > 0 : d.state === f);
const unrecorded = (p: DeparturePerson) => p.missing + p.invalid;

export function MissingDepartureReport() {
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 30 * 864e5)));
  const [to, setTo] = useState(() => iso(new Date()));
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false), [error, setError] = useState('');
  const [person, setPerson] = useState('all'), [filter, setFilter] = useState<Filter>('all');
  const [ends, setEnds] = useState<Ends | null>(null), [endOverride, setEndOverride] = useState('');
  const [limit, setLimit] = useState(3), [letter, setLetter] = useState<DeparturePerson | null>(null);
  useEffect(() => { void supabase.from('attendance_settings').select('active_season, summer_end, winter_end').eq('id', 1).maybeSingle().then(({ data }) => { if (data) setEnds(data); }); }, []);
  useEffect(() => {
    if (!from || !to || from > to) return;
    let live = true; setLoading(true); setError('');
    (async () => {
      const all: Entry[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.from('attendance_import_entries').select('attendance_date, person_id, is_staff, person_name, status, arrival_time, departure_time, departure_date, departure_corrected_at, season').gte('attendance_date', from).lte('attendance_date', to).order('attendance_date').order('id').range(offset, offset + 999);
        if (error) throw error;
        all.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return all;
    })().then(d => { if (live) setEntries(d); }).catch(() => { if (live) setError('تعذر تحميل سجلات الانصراف؛ أعد المحاولة.'); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [from, to]);
  const people = useMemo(() => departureReport(entries, e => endOverride || (ends ? ((e.season ?? ends.active_season) === 'summer' ? ends.summer_end : ends.winter_end) : null)), [entries, ends, endOverride]);
  const single = person !== 'all' ? people.find(p => p.key === person) : undefined;
  const shown = people.filter(p => count(p, filter) > 0).sort((a, b) => filter === 'all' ? 0 : count(b, filter) - count(a, filter));
  const days = single ? single.days.filter(d => matches(d, filter)) : [];
  const title = FILTERS.find(f => f.value === filter)?.title ?? 'تقرير الانصراف';
  const period = `الفترة: ${from} — ${to}`;
  const total = (k: 'same' | 'next' | 'missing' | 'invalid' | 'early' | 'earlyMinutes') => shown.reduce((s, p) => s + p[k], 0);
  const openLetter = (p: DeparturePerson) => { setLetter(p); setTimeout(() => { void printPage().finally(() => setLetter(null)); }, 200); };
  const letterButton = (p: DeparturePerson) => unrecorded(p) >= limit ? <Button variant="outline" size="sm" onClick={() => openLetter(p)} aria-label={`طباعة خطاب تنبيه ${p.name}`}><FileWarning className="h-4 w-4" />خطاب تنبيه</Button> : null;
  return <section className="space-y-4">
    <style>{`.nodep-doc{display:none}@media print{@page{size:A4 portrait;margin:12mm}body> :not(.nodep-doc){display:none!important}.nodep-doc{display:block;color:var(--print-ink);background:var(--print-paper)}.nodep-doc thead{display:table-header-group}.nodep-doc tr{break-inside:avoid}}`}</style>
    <div className="flex flex-wrap items-center gap-3"><h2 className="font-display text-xl">تقرير الانصراف</h2>
      <Button variant="outline" size="sm" className="ms-auto" disabled={loading || !!error} onClick={() => { setLetter(null); setTimeout(() => { void printPage(); }, 50); }}><Printer className="h-4 w-4" />{person === 'all' ? 'طباعة تقرير الجميع' : 'طباعة التقرير الفردي'}</Button></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="grid gap-1 text-sm">من تاريخ<input aria-label="من تاريخ" type="date" className={field} value={from} onChange={e => setFrom(e.target.value)} /></label>
      <label className="grid gap-1 text-sm">إلى تاريخ<input aria-label="إلى تاريخ" type="date" className={field} value={to} onChange={e => setTo(e.target.value)} /></label>
      <label className="grid gap-1 text-sm">المنسوب<select aria-label="المنسوب في تقرير الانصراف" className={field} value={person} onChange={e => setPerson(e.target.value)}><option value="all">جميع المنسوبين</option>{people.map(p => <option key={p.key} value={p.key}>{p.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm">نوع التقرير<select aria-label="نوع تقرير الانصراف" className={field} value={filter} onChange={e => setFilter(e.target.value as Filter)}>{FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}</select></label>
      <label className="grid gap-1 text-sm">نهاية الدوام لحساب الخروج المبكر<input aria-label="نهاية الدوام لحساب الخروج المبكر" type="time" className={field} value={endOverride} onChange={e => setEndOverride(e.target.value)} /></label>
      <label className="grid gap-1 text-sm">خطاب التنبيه بعد عدد مرات<input aria-label="خطاب التنبيه بعد عدد مرات" type="number" min={1} className={field} value={limit} onChange={e => setLimit(Math.max(1, Math.floor(Number(e.target.value)) || 1))} /></label>
    </div>
    <p className="text-xs text-muted-foreground">يُحصر من كشوف حضوري المعتمدة لأيام الحضور فقط. لا تُحسب أيام الغياب، ولا الأيام التي لم يُقرأ فيها الانصراف من الكشف لأي منسوب. الانصراف غير الصحيح: المطابق لوقت الحضور أو بعده بأقل من {ar(INVALID_DEPARTURE_GAP)} دقيقة. الخروج المبكر يُحسب {endOverride ? <>قبل <span dir="ltr">{endOverride}</span> لكل أيام الفترة</> : ends ? <>قبل نهاية الدوام في إعدادات الدوام (الشتوي <span dir="ltr">{ends.winter_end}</span> · الصيفي <span dir="ltr">{ends.summer_end}</span>)؛ اكتب وقتًا آخر إن اختلفت نهاية الدوام في هذه الفترة</> : 'بعد تحديد نهاية الدوام'}، وهو للعرض فقط ولا يُضاف إلى سجلات التأخر أو الحسم. خطاب التنبيه يظهر لمن بلغ مجموع «لم يسجّل» و«غير صحيح» العدد المحدد.</p>
    {from > to ? <p className="text-sm text-destructive">تاريخ البداية بعد تاريخ النهاية.</p> : error ? <p role="alert" className="text-sm text-destructive">{error}</p> : loading ? <p className="py-6 text-center text-sm text-muted-foreground">جارٍ تحميل التقرير…</p> : <Body printed={false} />}
    {!loading && !error && createPortal(letter ? <Letter p={letter} /> : <section className="nodep-doc" dir="rtl" style={{ fontSize: '10pt' }}><PrintHeader title={title} sub={[single ? single.name : 'جميع المنسوبين', period].join(' · ')} /><Body printed /><div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 24, fontWeight: 600 }}>{single && <span>توقيع المنسوب: ....................</span>}<span>مدير المدرسة: ....................</span></div></section>, document.body)}
  </section>;

  function Letter({ p }: { p: DeparturePerson }) {
    const rows = p.days.filter(d => d.state === 'missing' || d.state === 'invalid');
    return <section className="nodep-doc" dir="rtl" style={{ fontSize: '10.5pt' }}>
      <PrintHeader title="خطاب تنبيه عدم تسجيل الانصراف" sub={p.name} />
      <p style={{ marginTop: 4, fontWeight: 700 }}>المكرم/ {p.name}</p>
      <p>السلام عليكم ورحمة الله وبركاته، وبعد:</p>
      <p style={{ lineHeight: 1.9, textAlign: 'justify' }}>نحيطكم علمًا بأنه تكرر منكم عدم تسجيل الانصراف في نظام حضوري ({ar(rows.length)}) {rows.length > 2 && rows.length < 11 ? 'مرات' : 'مرة'} خلال الفترة من {hijri(from)} إلى {hijri(to)}، وفق البيان المرفق أدناه.</p>
      <p style={{ lineHeight: 1.9, textAlign: 'justify' }}>ونأمل منكم الالتزام بتسجيل الانصراف يوميًا عند نهاية الدوام الرسمي.</p>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
        <thead><tr>{['م', 'اليوم', 'التاريخ', 'وقت الحضور', 'وقت الانصراف', 'الحالة'].map(h => <th key={h} style={B}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((d, i) => <tr key={d.date}><td style={{ ...B, width: '7%' }}>{ar(i + 1)}</td><td style={B}>{weekday(d.date)}</td><td style={B}>{hijri(d.date)}</td><td style={B}><span dir="ltr">{d.arrival?.slice(0, 5) ?? '—'}</span></td><td style={B}><span dir="ltr">{d.departure?.slice(0, 5) ?? '—'}</span></td><td style={B}>{STATE[d.state]}</td></tr>)}</tbody>
      </table>
      <p style={{ marginTop: 8, fontSize: '9pt' }}>يُحفظ هذا الخطاب في ملف المنسوب مع توقيعه بالاطلاع.</p>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 28, fontWeight: 700 }}><span>توقيع المنسوب بالاطلاع: ....................</span><span>مدير المدرسة: ....................</span></div>
    </section>;
  }

  function Body({ printed }: { printed: boolean }) {
    const cell = printed ? B : undefined, cls = printed ? '' : 'border-b border-border px-3 py-2 text-right';
    const right = cell ? { ...cell, textAlign: 'right' as const } : undefined;
    const table = printed ? { width: '100%', borderCollapse: 'collapse' as const } : undefined;
    const dated = filter !== 'all' && filter !== 'same';
    if (!single) {
      if (!shown.length) return <p className="py-4 text-center text-sm">لا توجد سجلات انصراف مطابقة في الفترة المحددة.</p>;
      return <div className={printed ? '' : 'overflow-x-auto'}><table className={printed ? '' : 'w-full min-w-[980px] text-sm'} style={table}>
        <thead className="bg-muted/50"><tr>{['م', 'الاسم', 'أيام الحضور', 'سجّل الانصراف', 'لم يسجّل', 'غير صحيح', 'اليوم التالي', 'خروج مبكر', 'دقائق الخروج المبكر', ...(dated ? ['التواريخ'] : []), ...(printed ? [] : ['خطاب التنبيه'])].map(h => <th key={h} className={cls} style={cell}>{h}</th>)}</tr></thead>
        <tbody>{shown.map((p, i) => <tr key={p.key}><td className={cls} style={cell}>{ar(i + 1)}</td><td className={cls} style={right}>{p.name}</td><td className={cls} style={cell}>{ar(p.days.length)}</td><td className={cls} style={cell}>{ar(p.same)}</td><td className={cls} style={cell}>{ar(p.missing)}</td><td className={cls} style={cell}>{ar(p.invalid)}</td><td className={cls} style={cell}>{ar(p.next)}</td><td className={cls} style={cell}>{ar(p.early)}</td><td className={cls} style={cell}>{ar(p.earlyMinutes)}</td>{dated && <td className={cls} style={right}><span dir="ltr">{p.days.filter(d => matches(d, filter)).map(d => d.date).join('، ')}</span></td>}{!printed && <td className={cls}>{letterButton(p) ?? '—'}</td>}</tr>)}</tbody></table>
        <p className="mt-2 text-sm">عدد المنسوبين: {ar(shown.length)} · سجّل الانصراف: {ar(total('same'))} · لم يسجّل: {ar(total('missing'))} · غير صحيح: {ar(total('invalid'))} · اليوم التالي: {ar(total('next'))} · خروج مبكر: {ar(total('early'))} ({ar(total('earlyMinutes'))} دقيقة)</p></div>;
    }
    return <div className={printed ? '' : 'overflow-x-auto'}>
      <p className="mb-2 text-sm font-semibold">{single.name} — أيام الحضور: {ar(single.days.length)} · سجّل الانصراف: {ar(single.same)} · انصرافات غير مسجلة: {ar(single.missing)} · انصرافات غير صحيحة: {ar(single.invalid)} · انصرافات في اليوم التالي: {ar(single.next)} · خروج مبكر: {ar(single.early)} ({ar(single.earlyMinutes)} دقيقة)</p>
      {!printed && letterButton(single) && <div className="mb-3">{letterButton(single)}</div>}
      {!days.length ? <p className="py-4 text-center text-sm">لا توجد أيام مطابقة لنوع التقرير المحدد.</p> : <table className={printed ? '' : 'w-full min-w-[760px] text-sm'} style={table}>
        <thead className="bg-muted/50"><tr>{['م', 'اليوم', 'التاريخ', 'التاريخ الهجري', 'وقت الحضور', 'وقت الانصراف', 'الحالة', 'خروج مبكر (دقيقة)'].map(h => <th key={h} className={cls} style={cell}>{h}</th>)}</tr></thead>
        <tbody>{days.map((d, i) => <tr key={d.date}><td className={cls} style={cell}>{ar(i + 1)}</td><td className={cls} style={cell}>{weekday(d.date)}</td><td className={cls} style={cell}><span dir="ltr">{d.date}</span></td><td className={cls} style={cell}>{hijri(d.date)}</td><td className={cls} style={cell}><span dir="ltr">{d.arrival?.slice(0, 5) ?? '—'}</span></td><td className={cls} style={cell}><span dir="ltr">{d.departure?.slice(0, 5) ?? '—'}</span></td><td className={cls} style={cell}>{d.state === 'next' && d.departureDate ? <>{STATE.next} <span dir="ltr">{d.departureDate}</span></> : STATE[d.state]}</td><td className={cls} style={cell}>{d.earlyMinutes ? ar(d.earlyMinutes) : '—'}</td></tr>)}</tbody></table>}
    </div>;
  }
}
