import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, CalendarDays, ClipboardList, RefreshCw, Search, Users } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { teacherFollowupRows, normalizeFollowupYear, type FollowupAnalysis, type FollowupAbsence, type TeacherFollowupRow } from '@/lib/teacher-followup';
import { schoolRateRange } from '@/lib/attendance-rate';
import { isoDate, type SchoolCalendar } from '@/lib/school-weeks';
import { isTrainingAbsence } from '@/lib/absence-accountability';

const number = (n: number) => n.toLocaleString('ar-SA', { maximumFractionDigits: 1, useGrouping: false });
type DetailKind = 'remedial' | 'support' | 'enrichment' | 'results' | 'absences';
const labels: Record<DetailKind, string> = { remedial: 'الخطط العلاجية', support: 'خطط الدعم', enrichment: 'الخطط الإثرائية المعتمدة', results: 'المواد المحللة', absences: 'غياب المعلم' };
const KINDS = ['remedial', 'support', 'enrichment', 'results', 'absences'] as const;
async function loadFollowup(ownOnly: boolean) {
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) throw new Error('يلزم تسجيل الدخول لعرض المتابعة.');
  const { data: admin, error: roleError } = await supabase.rpc('has_role', { _user_id: auth.user.id, _role: 'admin' });
  if (roleError) throw roleError;
  const onlyMe = ownOnly || !admin;
  const { data: ids, error: idsError } = await supabase.rpc('my_teacher_ids');
  if (idsError) throw idsError;
  const ownIds = ids ?? [];
  let rosterQuery = supabase.from('teachers').select('id,full_name,specialization').order('full_name');
  if (onlyMe) rosterQuery = rosterQuery.in('id', ownIds);
  const [roster, cal] = await Promise.all([rosterQuery, supabase.from('school_calendar').select('first_week_start,total_weeks,holidays,second_semester_start,week_overrides').eq('id', 1).maybeSingle()]);
  if (roster.error) throw roster.error;
  if (cal.error || !cal.data) throw new Error('التقويم المدرسي غير متاح لعرض الغياب.');
  const calendar = cal.data as unknown as SchoolCalendar;
  const range = schoolRateRange(calendar);
  const analyses: FollowupAnalysis[] = [], absences: FollowupAbsence[] = [];
  await Promise.all([
    (async () => { for (let offset = 0; ; offset += 1000) {
      let query = supabase.from('result_analyses').select('id,title,subject,grade,section,exam_type,max_score,thresholds,students,wizard,teacher_ids,created_at').order('id').range(offset, offset + 999);
      if (onlyMe) query = query.overlaps('teacher_ids', ownIds);
      const { data, error } = await query; if (error) throw error;
      analyses.push(...(data ?? []) as unknown as FollowupAnalysis[]);
      if ((data?.length ?? 0) < 1000) break;
    } })(),
    (async () => { for (let offset = 0; ; offset += 1000) {
      let query = supabase.from('teacher_absences').select('teacher_id,absence_date,excused,excuse_note,leave_uploaded').gte('absence_date', range.from).lte('absence_date', range.to).order('id').range(offset, offset + 999);
      if (onlyMe) query = query.in('teacher_id', ownIds);
      const { data, error } = await query; if (error) throw error;
      absences.push(...(data ?? [])); if ((data?.length ?? 0) < 1000) break;
    } })(),
  ]);
  const approvals = await supabase.from('remedial_plan_approvals').select('analysis_id,plan_id');
  const approved = new Set((approvals.data ?? []).map(r => `${r.analysis_id}:${r.plan_id}`));
  return { teachers: roster.data ?? [], analyses, absences, calendar, range, approved };
}

export function TeacherFollowup({ ownOnly = false }: { ownOnly?: boolean }) {
  const query = useQuery({ queryKey: ['teacher-followup', ownOnly], queryFn: () => loadFollowup(ownOnly), staleTime: 30_000 });
  const [search, setSearch] = useState('');
  const [year, setYear] = useState('1448');
  const [detail, setDetail] = useState<{ row: TeacherFollowupRow; kind: DetailKind } | null>(null);
  const data = query.data;
  const asOf = isoDate(new Date());
  const rows = data ? teacherFollowupRows(data.teachers, data.analyses, data.absences, data.calendar, year, data.range.from, data.range.to, asOf, data.approved).filter(t => t.full_name.includes(search.trim())) : [];
  const years = [...new Set(['1448', ...(data?.analyses ?? []).map(a => normalizeFollowupYear(a.wizard?.info?.year)).filter(Boolean)])].sort().reverse();
  return <section dir="rtl" aria-label="لوحة المتابعة حسب المعلم" className="my-6 min-w-0 space-y-4 border-y border-border py-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 font-display text-xl text-primary"><Users className="size-5 text-gold" />{ownOnly ? 'لوحة متابعتي' : 'لوحة المتابعة حسب المعلم'}</h2>
      <div className="flex flex-wrap items-center gap-2"><label className="text-xs text-muted-foreground">عام الخطط والنتائج<select aria-label="عام متابعة المعلم" value={year} onChange={e => setYear(e.target.value)} className="ms-2 h-9 rounded-md border border-border bg-background px-2 text-foreground">{years.map(y => <option key={y} value={y}>{number(Number(y))}هـ</option>)}<option value="all">جميع الأعوام</option></select></label><Button variant="outline" size="icon" aria-label="تحديث متابعة المعلم" title="تحديث متابعة المعلم" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className={query.isFetching ? 'animate-spin motion-reduce:animate-none' : ''} /></Button></div>
    </div>
    {!ownOnly && <label className="relative block max-w-sm"><Search className="absolute right-3 top-3 size-4 text-muted-foreground" /><input aria-label="بحث المعلم في لوحة المتابعة" placeholder="اسم المعلم" value={search} onChange={e => setSearch(e.target.value)} className="h-10 w-full rounded-md border border-border bg-background pr-9 pl-3 text-sm" /></label>}
    {data && <p className="text-xs text-muted-foreground">الغياب الفعلي حسب التقويم الحالي: {data.range.from} — {data.range.to} · الإجازات المرفوعة والدورات التدريبية مستبعدة</p>}
    {query.isPending ? <p role="status" className="py-6 text-center text-muted-foreground">جارٍ تحميل المتابعة…</p> : query.isError ? <p role="alert" className="text-sm text-destructive">تعذر تحميل المتابعة. أعد المحاولة.</p> : <div className="max-w-full overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[760px] text-right text-sm"><thead className="bg-primary text-primary-foreground"><tr><th className="p-3">المعلم</th>{KINDS.map(k => <th key={k} className="p-3">{labels[k]}</th>)}</tr></thead><tbody>
        {rows.map(row => <tr key={row.id} className="border-t border-border bg-card transition-colors hover:bg-muted/40"><td className="p-3"><b className="text-primary">{row.full_name}</b><span className="mt-1 block text-xs text-muted-foreground">{row.specialization}</span></td>{KINDS.map(k => {
          const Icon = k === 'results' ? BarChart3 : k === 'absences' ? CalendarDays : ClipboardList;
          const count = k === 'absences' ? row.attendance.absent : k === 'results' ? row.subjects.length : row[k].length;
          const appr = k === 'remedial' || k === 'support' ? row[k].filter(p => p.approved).length : null;
          return <td key={k} className="p-3"><Button variant="outline" size="sm" className="min-w-16 border-border" aria-label={`${labels[k]} — ${row.full_name}`} onClick={() => setDetail({ row, kind: k })}><Icon className="size-4 text-gold" />{number(count)}</Button>{appr !== null && <span className="mt-1 block text-[11px] text-status">المعتمد {number(appr)}</span>}{k === 'results' && row.subjects.length > 0 && <span className="mt-1 block text-[11px] text-muted-foreground">{row.subjects.join('، ')}</span>}{k === 'absences' && <span className="mt-1 block text-[11px] text-muted-foreground">بعذر {number(row.attendance.excused)} · دون عذر {number(row.attendance.unexcused)}</span>}</td>;
        })}</tr>)}
        {!rows.length && <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">{ownOnly ? 'لا يوجد سجل معلم مرتبط بحسابك.' : 'لا توجد أسماء مطابقة.'}</td></tr>}
      </tbody></table>
    </div>}
    <Dialog open={!!detail} onOpenChange={open => { if (!open) setDetail(null); }}><DialogContent dir="rtl" className="max-h-[85vh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto">
      <DialogTitle className="pt-4 text-right text-primary">{detail ? labels[detail.kind] : ''}</DialogTitle><DialogDescription className="text-right">{detail?.row.full_name}</DialogDescription>
      {detail && <div className="divide-y divide-border">
        {(detail.kind === 'remedial' || detail.kind === 'support' || detail.kind === 'enrichment') && (detail.row[detail.kind].length ? detail.row[detail.kind].map(p => <div key={`${p.aid}-${p.id}`} className="py-3"><b className="text-sm">{p.title}</b>{p.approved && <span className="ms-2 text-xs text-status">معتمدة</span>}<p className="mt-1 text-xs text-muted-foreground">{p.subject} · {p.grade} · {p.students.join('، ')}</p><p className="mt-1 text-xs text-primary">الجلسات المنفذة: {number(p.done)} / {number(p.planned)}</p></div>) : <p className="py-5 text-sm text-muted-foreground">لا توجد خطط من هذا النوع.</p>)}
        {detail.kind === 'results' && (detail.row.results.length ? detail.row.results.map(r => <div key={r.id} className="py-3"><b className="text-sm">{r.title}</b><p className="mt-1 text-xs text-muted-foreground">{r.subject} · {r.grade} · {r.section}{r.shared ? ' · نتيجة مشتركة' : ''}</p><p className="mt-1 text-xs text-primary">الدرجات المرصودة: {number(r.count)} · المتوسط: {r.average === null ? '—' : `${number(r.average)}٪`}</p></div>) : <p className="py-5 text-sm text-muted-foreground">لا توجد نتائج مرتبطة بهذا المعلم في العام المحدد.</p>)}
        {detail.kind === 'absences' && (detail.row.absences.length ? detail.row.absences.map(a => <div key={a.absence_date} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><b>{a.absence_date}</b><span className="text-muted-foreground">{isTrainingAbsence(a) ? 'دورة تدريبية — مستبعدة' : a.leave_uploaded ? `إجازة مرفوعة — ${a.excuse_note || 'مستبعدة'}` : a.excused ? `بعذر${a.excuse_note ? ` — ${a.excuse_note}` : ''}` : 'دون عذر'}</span></div>) : <p className="py-5 text-sm text-muted-foreground">لا يوجد غياب مسجل في نطاق التقويم.</p>)}
      </div>}
    </DialogContent></Dialog>
  </section>;
}