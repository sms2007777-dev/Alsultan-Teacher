import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Percent, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { attendanceRate, schoolRateRange, type RateAbsence, type RatePerson } from '@/lib/attendance-rate';
import { isoDate, type SchoolCalendar } from '@/lib/school-weeks';
const number = (n: number) => n.toLocaleString('ar-SA', { maximumFractionDigits: 2 });
const input = 'h-10 w-full rounded-md border border-border bg-background px-3 text-sm';
async function readAbsences(table: 'teacher_absences' | 'staff_absences', from: string, to: string, ownId?: string) {
  const result: RateAbsence[] = [];
  for (let offset = 0; ; offset += 1000) {
    let query = supabase.from(table).select('teacher_id,absence_date,leave_uploaded,excused').gte('absence_date', from).lte('absence_date', to).order('id').range(offset, offset + 999);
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
        for (const p of [...(teachers.data ?? []).map(t => ({ ...t, staff: false })), ...(staff.data ?? []).map(s => ({ ...s, specialization: s.position, staff: true }))]) {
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
  const rows = useMemo(() => calendar ? people.map(person => ({ ...person, ...attendanceRate(calendar, from, to, asOf, records.filter(r => (person.sourceIds ?? [person.id]).includes(r.teacher_id))) })).sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || a.full_name.localeCompare(b.full_name, 'ar')) : [], [calendar, people, records, from, to, asOf]);
  const visible = rows.filter(r => r.full_name.includes(search.trim()) && (kind === 'all' || (kind === 'staff' ? r.staff : !r.staff)));
  const eligible = rows.reduce((sum, r) => sum + r.eligible, 0); const absent = rows.reduce((sum, r) => sum + r.absent, 0); const unexcused = rows.reduce((sum, r) => sum + r.unexcused, 0);
  const stats = calendar ? attendanceRate(calendar, from, to, asOf, []) : null;
  return <section className="space-y-5" aria-label="نسب غياب الموظفين">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 font-display text-xl"><Percent className="size-5 text-gold" />مؤشر الغياب</h2><p className="mt-1 text-xs text-muted-foreground">غياب فعلي من أيام العمل المستحقة · الإجازة المرفوعة مستبعدة، والعذر وحده لا يُعد إجازة.</p></div><Button variant="outline" size="icon" disabled={loading} onClick={() => setRevision(v => v + 1)} title="تحديث نسب الغياب" aria-label="تحديث نسب الغياب"><RefreshCw className={loading ? 'animate-spin motion-reduce:animate-none' : ''} /></Button></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-xs text-muted-foreground">من<input aria-label="بداية حساب نسبة الغياب" type="date" min={calendar?.first_week_start} max={asOf} value={from} onChange={e => setFrom(e.target.value)} className={`${input} mt-1`} /></label>
      <label className="text-xs text-muted-foreground">إلى<input aria-label="نهاية حساب نسبة الغياب" type="date" min={from} max={asOf} value={to} onChange={e => setTo(e.target.value)} className={`${input} mt-1`} /></label>
      {!ownPerson && <><label className="text-xs text-muted-foreground">بحث المنسوب<div className="relative mt-1"><Search className="absolute right-3 top-3 size-4" /><input aria-label="بحث نسب الغياب باسم الموظف" value={search} onChange={e => setSearch(e.target.value)} className={`${input} pr-9`} /></div></label><label className="text-xs text-muted-foreground">الفئة<select aria-label="فئة الموظفين" value={kind} onChange={e => setKind(e.target.value)} className={`${input} mt-1`}><option value="all">جميع المنسوبين</option><option value="teacher">المعلمون</option><option value="staff">الإداريون</option></select></label></>}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}{from > to && <p role="alert" className="text-sm text-destructive">تاريخ البداية يجب أن يسبق تاريخ النهاية.</p>}
    {loading ? <p role="status" className="py-8 text-center text-muted-foreground">جارٍ حساب النسب من السجلات…</p> : !error && from <= to && <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[{ title: ownPerson ? 'نسبة غيابي الإجمالية' : 'نسبة الغياب الإجمالية', value: eligible ? `${number(absent / eligible * 100)}٪` : '—', icon: Percent }, { title: ownPerson ? 'نسبة غيابي دون عذر' : 'نسبة الغياب دون عذر', value: eligible ? `${number(unexcused / eligible * 100)}٪` : '—', icon: Percent }, { title: 'أيام العمل في الفترة', value: number(stats?.eligible ?? 0), icon: CalendarDays }, { title: 'أيام إجازات الموظفين المستبعدة', value: number(rows.reduce((sum, r) => sum + r.leave, 0)), icon: ShieldCheck }].map(item => <div key={item.title} className="rounded-lg border border-border bg-card p-5"><item.icon className="mb-3 size-5 text-gold" /><div className="font-display text-3xl text-primary">{item.value}</div><div className="mt-1 text-xs text-muted-foreground">{item.title}</div></div>)}</div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 border-y border-border py-3 text-xs text-muted-foreground"><span>الجمعة والسبت المستبعدة: {number(stats?.weekends ?? 0)}</span><span>إجازات التقويم المستبعدة: {number(stats?.holidays ?? 0)}</span><span>النسبة = الغياب ÷ أيام العمل بعد استبعاد الإجازات × ١٠٠</span></div>
      <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[760px] text-right text-sm"><thead className="bg-muted"><tr>{['الموظف', 'أيام العمل المستحقة', 'الإجازة المستبعدة', 'غياب بعذر', 'غياب دون عذر', 'نسبة الغياب الإجمالية', 'نسبة الغياب دون عذر'].map(label => <th key={label} className="px-4 py-3 font-medium">{label}</th>)}</tr></thead><tbody>{visible.map(r => <tr key={r.id} className="border-t border-border bg-card transition-colors hover:bg-muted/40"><td className="px-4 py-4 font-medium">{r.full_name}<div className="mt-1 text-xs font-normal text-muted-foreground">{r.specialization}{r.staff ? ' · إداري' : ''}</div></td><td className="px-4 py-4">{number(r.eligible)}</td><td className="px-4 py-4">{number(r.leave)}</td><td className="px-4 py-4">{number(r.excused)}</td><td className="px-4 py-4">{number(r.unexcused)}</td><td className="px-4 py-4"><div className={`font-semibold ${r.absent ? 'text-destructive' : 'text-primary'}`}>{r.rate === null ? '—' : `${number(r.rate)}٪`}</div><div className="mt-1 text-xs text-muted-foreground">{r.eligible ? `${number(r.absent)} من ${number(r.eligible)} يوم` : 'لا توجد أيام عمل مستحقة'}</div><progress aria-label={`نسبة الغياب الإجمالية لـ${r.full_name}`} value={r.rate ?? 0} max={100} className="mt-2 h-1.5 w-28 accent-[var(--destructive)]" /></td><td className="px-4 py-4"><div className={`font-semibold ${r.unexcused ? 'text-destructive' : 'text-primary'}`}>{r.unexcusedRate === null ? '—' : `${number(r.unexcusedRate)}٪`}</div><div className="mt-1 text-xs text-muted-foreground">{r.eligible ? `${number(r.unexcused)} من ${number(r.eligible)} يوم` : 'لا توجد أيام عمل مستحقة'}</div><progress aria-label={`نسبة الغياب دون عذر لـ${r.full_name}`} value={r.unexcusedRate ?? 0} max={100} className="mt-2 h-1.5 w-28 accent-[var(--destructive)]" /></td></tr>)}{!visible.length && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">لا توجد أسماء مطابقة</td></tr>}</tbody></table></div>
    </>}
  </section>;
}
