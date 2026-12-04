import { PersonIdentity } from "@/components/record-presentation";
import { includedAttendancePeople } from '@/lib/attendance-roster-browser';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, Percent, Printer, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { AttendanceRateDetails } from '@/components/attendance-rate-details';
import { supabase } from '@/integrations/supabase/client';
import { attendanceRate, filterRatePeople, schoolRateRange, type RateAbsence, type RatePerson } from '@/lib/attendance-rate';
import { isoDate, type SchoolCalendar } from '@/lib/school-weeks';
import { printPage } from '@/lib/print';
const number = (n: number) => n.toLocaleString('ar-SA', { maximumFractionDigits: 2 });
const input = 'h-10 w-full rounded-md border border-border bg-background px-3 text-sm';
async function readAbsences(table: 'teacher_absences' | 'staff_absences', from: string, to: string, ownId?: string) {
  const result: RateAbsence[] = [];
  for (let offset = 0; ; offset += 1000) {
    let query = supabase.from(table).select('teacher_id,absence_date,leave_uploaded,excused,excuse_note').gte('absence_date', from).lte('absence_date', to).order('id').range(offset, offset + 999);
    if (ownId) query = query.eq('teacher_id', ownId);
    const { data, error } = await query;
    if (error) throw error;
    result.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) return result;
  }
}
export function AttendanceRates({ ownPerson }: { ownPerson?: RatePerson }) {
  const [calendar, setCalendar] = useState<SchoolCalendar | null>(null);
  const [people, setPeople] = useState<RatePerson[]>([]);
  const [records, setRecords] = useState<RateAbsence[]>([]);
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [search, setSearch] = useState(''); const [kind, setKind] = useState('all');
  const [personId, setPersonId] = useState('all');
  const [printing, setPrinting] = useState(false);
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [revision, setRevision] = useState(0);
  const asOf = isoDate(new Date());
  useEffect(() => {
    let live = true; setLoading(true); setError('');
    async function load() {
      const { data, error: calendarError } = await supabase.from('school_calendar').select('first_week_start,total_weeks,holidays,second_semester_start,week_overrides').eq('id', 1).maybeSingle();
      if (calendarError || !data) throw new Error('يلزم تسجيل التقويم المدرسي وإجازاته أولًا لاحتساب نسبة صحيحة.');
      const cal = data as unknown as SchoolCalendar; const range = schoolRateRange(cal);
      let roster: RatePerson[];
      if (ownPerson) roster = [ownPerson];
      else {
        const [teachers, staff] = await Promise.all([supabase.from('teachers').select('id,full_name,specialization,national_id').order('full_name'), supabase.from('staff').select('id,full_name,position,national_id').eq('is_active', true).order('full_name')]);
        if (teachers.error || staff.error) throw new Error('تعذر تحميل جميع المنسوبين.');
        const grouped = new Map<string, RatePerson>();
        for (const p of await includedAttendancePeople([...(teachers.data ?? []).map(t => ({ ...t, staff: false })), ...(staff.data ?? []).map(s => ({ ...s, specialization: s.position, staff: true }))])) {
          const key = p.national_id?.trim() || p.id; const previous = grouped.get(key);
          if (previous) { previous.sourceIds?.push(p.id); previous.specialization = [previous.specialization, p.specialization].filter(Boolean).join(' · '); }
          else grouped.set(key, { id: p.id, full_name: p.full_name, specialization: p.specialization, staff: p.staff, sourceIds: [p.id] });
        }
        roster = [...grouped.values()];
      }
      const end = [asOf, range.to].sort()[0] ?? asOf;
      const rows = ownPerson ? await readAbsences(ownPerson.staff ? 'staff_absences' : 'teacher_absences', range.from, end, ownPerson.id) : (await Promise.all([readAbsences('teacher_absences', range.from, end), readAbsences('staff_absences', range.from, end)])).flat();
      if (!live) return;
      setCalendar(cal); setPeople(roster); setRecords(rows); setFrom(previous => previous || range.from); setTo(previous => previous || end);
    }
    load().catch(e => { if (live) setError(e instanceof Error ? e.message : 'تعذر تحميل سجلات الغياب، أعد المحاولة.'); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [ownPerson?.id, revision]);
  const rows = useMemo(() => calendar ? people.map(person => ({ ...person, ...attendanceRate(calendar, from, to, asOf, records.filter(r => (person.sourceIds ?? [person.id]).includes(r.teacher_id)), true) })) : [], [calendar, people, records, from, to, asOf]);
  const options = filterRatePeople(rows, 'all', search, kind);
  const visible = filterRatePeople(rows, personId, search, kind);
  const selected = ownPerson ? visible[0] : personId !== 'all' ? visible[0] : undefined;
  const selectedRecords = selected ? records.filter(r => (selected.sourceIds ?? [selected.id]).includes(r.teacher_id)) : [];
  const eligible = visible.reduce((sum, r) => sum + r.eligible, 0); const absent = visible.reduce((sum, r) => sum + r.absent, 0); const unexcused = visible.reduce((sum, r) => sum + r.unexcused, 0);
  const stats = calendar ? attendanceRate(calendar, from, to, asOf, []) : null;
  const printReport = async () => {
    setPrinting(true);
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await document.fonts.ready;
    window.addEventListener('afterprint', () => setPrinting(false), { once: true });
    await printPage();
    setPrinting(false);
  };
  return <section className="space-y-5" aria-label="نسب غياب الموظفين">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 font-display text-xl"><Percent className="size-5 text-gold" />مؤشر الغياب</h2><p className="mt-1 text-xs text-muted-foreground">النسبة الإجمالية تشمل الغياب بعذر والإجازات المرفوعة والغياب دون عذر.</p></div><Button variant="outline" size="icon" disabled={loading} onClick={() => setRevision(v => v + 1)} title="تحديث نسب الغياب" aria-label="تحديث نسب الغياب"><RefreshCw className={loading ? 'animate-spin motion-reduce:animate-none' : ''} /></Button></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="text-xs text-muted-foreground">من<input aria-label="بداية حساب نسبة الغياب" type="date" min={calendar?.first_week_start} max={asOf} value={from} onChange={e => setFrom(e.target.value)} className={`${input} mt-1`} /></label>
      <label className="text-xs text-muted-foreground">إلى<input aria-label="نهاية حساب نسبة الغياب" type="date" min={from} max={asOf} value={to} onChange={e => setTo(e.target.value)} className={`${input} mt-1`} /></label>
      {!ownPerson && <><label className="text-xs text-muted-foreground">بحث المنسوب<div className="relative mt-1"><Search className="absolute right-3 top-3 size-4" /><input aria-label="بحث نسب الغياب باسم الموظف" value={search} onChange={e => { setSearch(e.target.value); setPersonId('all'); }} className={`${input} pr-9`} /></div></label><label className="text-xs text-muted-foreground">الفئة<select aria-label="فئة الموظفين" value={kind} onChange={e => { setKind(e.target.value); setPersonId('all'); }} className={`${input} mt-1`}><option value="all">جميع المنسوبين</option><option value="teacher">المعلمون</option><option value="staff">الإداريون</option></select></label><label className="text-xs text-muted-foreground">تقرير منسوب محدد<select aria-label="اختيار المنسوب لتقرير نسبة الغياب" value={personId} onChange={e => setPersonId(e.target.value)} className={`${input} mt-1`}><option value="all">جميع الأسماء المطابقة</option>{options.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label></>}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}{from > to && <p role="alert" className="text-sm text-destructive">تاريخ البداية يجب أن يسبق تاريخ النهاية.</p>}
    {loading ? <p role="status" className="py-8 text-center text-muted-foreground">جارٍ حساب النسب من السجلات…</p> : !error && from <= to && <>
      {selected && <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-display text-lg">تقرير نسبة الغياب — {selected.full_name}</h3><Button variant="outline" onClick={() => void printReport()}><Printer className="size-4" />طباعة التقرير / PDF</Button></div>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[{ title: ownPerson ? 'نسبة غيابي الإجمالية' : 'نسبة الغياب الإجمالية', value: eligible ? `${number(absent / eligible * 100)}٪` : '—', icon: Percent }, { title: ownPerson ? 'نسبة غيابي دون عذر' : 'نسبة الغياب دون عذر', value: eligible ? `${number(unexcused / eligible * 100)}٪` : '—', icon: Percent }, { title: 'أيام العمل في الفترة', value: number(stats?.eligible ?? 0), icon: CalendarDays }, { title: 'إجازات مرفوعة ضمن الغياب بعذر', value: number(visible.reduce((sum, r) => sum + r.leave, 0)), icon: ShieldCheck }].map(item => <div key={item.title} className="rounded-lg border border-border bg-card p-5"><item.icon className="mb-3 size-5 text-gold" /><div className="font-display text-3xl text-primary">{item.value}</div><div className="mt-1 text-xs text-muted-foreground">{item.title}</div></div>)}</div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 border-y border-border py-3 text-xs text-muted-foreground"><span>الجمعة والسبت المستبعدة: {number(stats?.weekends ?? 0)}</span><span>إجازات التقويم المستبعدة: {number(stats?.holidays ?? 0)}</span><span>النسبة = الغياب ÷ أيام العمل بعد استبعاد إجازات التقويم والجمعة والسبت × ١٠٠</span></div>
      <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[760px] text-right text-sm"><thead className="bg-muted"><tr>{['الموظف', 'أيام العمل المستحقة', 'إجازات مرفوعة (ضمن العذر)', 'غياب بعذر', 'غياب دون عذر', 'نسبة الغياب الإجمالية', 'نسبة الغياب دون عذر'].map(label => <th key={label} className="px-4 py-3 font-medium">{label}</th>)}</tr></thead><tbody>{visible.map(r => <tr key={r.id} className="border-t border-border bg-card transition-colors hover:bg-muted/40"><td className="px-4 py-4 font-medium"><span className="print:hidden"><PersonIdentity name={r.full_name} role={<>{r.specialization}{r.staff ? ' · إداري' : ''}</>} tone={r.staff ? 'gold' : 'royal'} /></span><span className="hidden print:inline">{r.full_name}<span className="block">{r.specialization}{r.staff ? ' · إداري' : ''}</span></span></td><td className="px-4 py-4">{number(r.eligible)}</td><td className="px-4 py-4">{number(r.leave)}</td><td className="px-4 py-4">{number(r.excused)}</td><td className="px-4 py-4">{number(r.unexcused)}</td><td className="px-4 py-4"><div className={`font-semibold ${r.absent ? 'text-destructive' : 'text-primary'}`}>{r.rate === null ? '—' : `${number(r.rate)}٪`}</div><div className="mt-1 text-xs text-muted-foreground">{r.eligible ? `${number(r.absent)} من ${number(r.eligible)} يوم` : 'لا توجد أيام عمل مستحقة'}</div><progress aria-label={`نسبة الغياب الإجمالية لـ${r.full_name}`} value={r.rate ?? 0} max={100} className="mt-2 h-1.5 w-28 accent-[var(--destructive)]" /></td><td className="px-4 py-4"><div className={`font-semibold ${r.unexcused ? 'text-destructive' : 'text-primary'}`}>{r.unexcusedRate === null ? '—' : `${number(r.unexcusedRate)}٪`}</div><div className="mt-1 text-xs text-muted-foreground">{r.eligible ? `${number(r.unexcused)} من ${number(r.eligible)} يوم` : 'لا توجد أيام عمل مستحقة'}</div><progress aria-label={`نسبة الغياب دون عذر لـ${r.full_name}`} value={r.unexcusedRate ?? 0} max={100} className="mt-2 h-1.5 w-28 accent-[var(--destructive)]" /></td></tr>)}{!visible.length && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">لا توجد أسماء مطابقة</td></tr>}</tbody></table></div>
      {selected && calendar && <><AttendanceRateDetails calendar={calendar} from={from} to={to} asOf={asOf} records={selectedRecords} />{printing && createPortal(<section className="attendance-rate-print space-y-4" dir="rtl"><PrintHeader title="تقرير مؤشر الغياب الفردي" sub={`${selected.full_name} · الفترة: ${from} — ${to}`} /><table className="w-full text-right text-sm"><tbody>{[['أيام العمل المستحقة', number(selected.eligible)], ['إجازات مرفوعة (ضمن الغياب بعذر)', number(selected.leave)], ['غياب بعذر', number(selected.excused)], ['غياب دون عذر', number(selected.unexcused)], ['نسبة الغياب الإجمالية', selected.rate === null ? '—' : `${number(selected.rate)}٪`], ['نسبة الغياب دون عذر', selected.unexcusedRate === null ? '—' : `${number(selected.unexcusedRate)}٪`]].map(([label, value]) => <tr key={label}><th className="border border-border p-2">{label}</th><td className="border border-border p-2">{value}</td></tr>)}</tbody></table><p className="text-sm">النسبة = الغياب ÷ أيام العمل بعد استبعاد إجازات التقويم والجمعة والسبت × ١٠٠. الإجازات المرفوعة ضمن الغياب بعذر في النسبة الإجمالية فقط.</p><AttendanceRateDetails calendar={calendar} from={from} to={to} asOf={asOf} records={selectedRecords} /><style>{`.attendance-rate-print{display:none}@media print{@page{size:A4 portrait;margin:12mm}body:has(>.attendance-rate-print)>*:not(.attendance-rate-print){display:none!important}.attendance-rate-print{display:block!important;background:var(--print-paper);color:var(--print-ink)}.attendance-rate-print tr{break-inside:avoid}.attendance-rate-print thead{display:table-header-group}}`}</style></section>, document.body)}</>}
    </>}
  </section>;
}
