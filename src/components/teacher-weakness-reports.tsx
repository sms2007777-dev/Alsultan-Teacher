import { useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { useHydrated } from '@tanstack/react-router';
import { AlertTriangle, ArrowRight, Printer, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { printPageWithOptions } from '@/lib/print';
import { unifiedClassName } from '@/lib/grade-order';
import { RESULTS_DEFAULT_YEAR, resultsFolderRows, type ResultsFolderSearch } from '@/lib/results-folders';
import { periodLabel } from '@/lib/results-progress';
import { teacherWeaknessReports, WEAKNESS_PERIODS, type TeacherWeaknessReport, type WeaknessAnalysis, type WeaknessPeriod, type WeaknessStudentRow } from '@/lib/teacher-weakness-reports';

const number = (value: number) => value.toLocaleString('ar-SA', { useGrouping: false });
const score = (value: number) => value.toLocaleString('ar-SA', { maximumFractionDigits: 2, useGrouping: false });

async function loadContext(isAdmin: boolean) {
  const profileRequest = supabase.from('school_profile').select('principal_name').eq('id', 1).maybeSingle();
  let teachers: { id: string; full_name: string }[] = [];
  if (isAdmin) {
    const result = await supabase.from('teachers').select('id,full_name').order('full_name');
    if (result.error) throw result.error;
    teachers = result.data ?? [];
  } else {
    const ids = await supabase.rpc('my_teacher_ids');
    if (ids.error) throw ids.error;
    const ownIds = ids.data ?? [];
    if (ownIds.length) {
      const result = await supabase.from('teachers').select('id,full_name').in('id', ownIds).order('full_name');
      if (result.error) throw result.error;
      teachers = result.data ?? [];
    }
  }
  const profile = await profileRequest;
  if (profile.error) throw profile.error;
  return { teachers, principal: profile.data?.principal_name ?? '' };
}

export function TeacherWeaknessReports({ list, isAdmin, search, onChange, onBack, loading, error, onRetry }: {
  list: WeaknessAnalysis[];
  isAdmin: boolean;
  search: ResultsFolderSearch;
  onChange: (search: ResultsFolderSearch) => void;
  onBack: () => void;
  loading: boolean;
  error: string;
  onRetry: () => void;
}) {
  const hydrated = useHydrated();
  const printRef = useRef<HTMLElement>(null);
  const context = useQuery({ queryKey: ['teacher-weakness-context', isAdmin], queryFn: () => loadContext(isAdmin), staleTime: 30_000 });
  const scopes = useMemo(() => resultsFolderRows(list), [list]);
  const year = search.resultYear ?? RESULTS_DEFAULT_YEAR;
  const term = search.resultTerm ?? 'الأول';
  const years = [...new Set([RESULTS_DEFAULT_YEAR, ...scopes.map(row => row.scope.year)])].sort((a, b) => b.localeCompare(a, 'ar'));
  const terms = [...new Set(['الأول', 'الثاني', ...scopes.filter(row => row.scope.year === year).map(row => row.scope.term)])];
  const reports = useMemo(() => teacherWeaknessReports(list, context.data?.teachers ?? [], year, term), [list, context.data?.teachers, year, term]);
  const selectedId = isAdmin ? search.weakTeacher ?? '' : reports[0]?.teacherId ?? '';
  const selected = reports.find(report => report.teacherId === selectedId) ?? null;
  const query = search.weakQ ?? '';
  const shown = reports.filter(report => !query.trim() || report.teacherName.includes(query.trim()));
  const change = (next: ResultsFolderSearch) => onChange({ ...search, resultYear: year, resultTerm: term, ...next });
  const savedPrincipal = selected ? list.find(analysis => analysis.teacher_ids?.includes(selected.teacherId) && analysis.wizard?.info?.year === year && analysis.wizard?.info?.term === term && analysis.wizard?.info?.principal)?.wizard?.info?.principal ?? '' : '';
  const principal = context.data?.principal || savedPrincipal;
  const busy = loading || context.isPending;
  const failure = error || context.isError;

  return <section dir="rtl" aria-label="تقارير الضعف لدى المعلمين" className="space-y-4">
    <div className="no-print flex flex-wrap items-center justify-between gap-3">
      <Button variant="outline" onClick={onBack}><ArrowRight />رجوع للتحليلات</Button>
      {selected && <Button disabled={busy || !!failure} onClick={() => { if (printRef.current) void printPageWithOptions({ source: printRef.current }).catch(() => toast.error('تعذّرت طباعة التقرير؛ أعد المحاولة.')); }}><Printer />طباعة تقرير المعلم</Button>}
    </div>
    <div className="no-print space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div>
        <h1 className="text-xl font-extrabold text-primary">تقارير الضعف لدى المعلمين</h1>
        <p className="mt-1 text-sm text-muted-foreground">الفترة الأولى والثانية والاختبار النهائي في تقرير واحد. الضعف: أقل من ٤٠ من ٦٠، وأقل من ٥٠ من ١٠٠، وأقل من ٢٠ من ٤٠ في النهائي.</p>
        <p className="mt-1 text-xs text-muted-foreground">هذا الحصر للمتابعة فقط، ولا يغيّر حدود الخطط العلاجية والدعم المعتمدة.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label="العام الدراسي" value={year} onChange={value => change({ resultYear: value, weakTeacher: undefined })} options={years.map(value => [value, value || 'عام غير محدد'])} />
        <Select label="الفصل الدراسي" value={term} onChange={value => change({ resultTerm: value, weakTeacher: undefined })} options={terms.map(value => [value, value ? `الفصل الدراسي ${value}` : 'فصل غير محدد'])} />
      </div>
      {busy ? <p role="status">جارٍ تحميل التحليلات وبيانات المعلمين…</p> : failure ? <div role="alert" className="space-y-3"><p>{error || 'تعذّر تحميل بيانات المعلمين للتقرير.'}</p><Button variant="outline" onClick={() => { onRetry(); void context.refetch(); }}>إعادة المحاولة</Button></div> : !reports.length ? <p className="text-sm text-muted-foreground">{isAdmin ? 'لا توجد سجلات معلمين في المنصة.' : 'لا يوجد سجل معلم مرتبط بحسابك؛ تواصل مع الإدارة لربط الحساب.'}</p> : isAdmin && !selected ? <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-bold text-primary">المعلمون لديهم طلاب ضعاف: {number(reports.filter(report => report.studentCount > 0).length)} من {number(reports.length)}</p>
          <label className="relative block w-full max-w-sm"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><input aria-label="بحث عن معلم في تقارير الضعف" placeholder="اسم المعلم" value={query} onChange={event => change({ weakQ: event.target.value || undefined })} className="h-10 w-full rounded-lg border border-input bg-background pr-9 pl-3 text-sm" /></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{shown.map(report => <button key={report.teacherId} type="button" onClick={() => change({ weakTeacher: report.teacherId })} className="rounded-xl border border-border bg-background p-4 text-start transition hover:border-gold" aria-label={`تقرير الضعف — ${report.teacherName}`}>
          <span className="flex items-start justify-between gap-3"><span><b className="block text-primary">{report.teacherName}</b><span className="mt-1 block text-xs text-muted-foreground">{report.subjects.map(subject => subject.subject).join('، ') || 'لا توجد مواد ضعف مرصودة'}</span></span><span className={`shrink-0 rounded-full px-2 py-1 text-xs font-bold ${report.studentCount ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success'}`}>{number(report.studentCount)} طالب</span></span>
          <span className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">{WEAKNESS_PERIODS.map(period => <span key={period}>{periodLabel(period)}: {number(report.periodCounts[period])}</span>)}</span>
        </button>)}</div>
        {!shown.length && <p className="py-5 text-center text-sm text-muted-foreground">لا توجد أسماء مطابقة للبحث.</p>}
      </> : null}
    </div>
    {selected && !busy && !failure && <div className="no-print space-y-4">
      {isAdmin && <Button className="no-print" variant="outline" onClick={() => change({ weakTeacher: undefined })}><Users />كل المعلمين</Button>}
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5" aria-label={`تقرير الضعف للمعلم ${selected.teacherName}`}>
        <WeaknessDetails report={selected} />
      </section>
    </div>}
    {hydrated && selected && !busy && !failure && createPortal(<section ref={printRef} data-school-stamp-target className="twr-doc" dir="rtl">
      <PrintHeader title="تقرير الطلاب ذوي الضعف في التحصيل" sub={`معلم المادة: ${selected.teacherName} · العام الدراسي ${year} · الفصل الدراسي ${term}`} />
      <WeaknessDetails report={selected} />
      <div className="twr-signatures"><div><b>معلم المادة</b><p>{selected.teacherName}</p><p>التوقيع بالاطلاع والاستلام: ....................</p></div><div><b>مدير المدرسة</b><p>{principal || '....................'}</p><p>التوقيع: ....................</p></div></div>
    </section>, document.body)}
    <style>{`.twr-doc{display:none}.twr-signatures{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px;margin-top:28px;text-align:center;break-inside:avoid}.twr-signatures p{margin:8px 0}@media print{@page{size:A4 portrait;margin:11mm}body>:not(.twr-doc):not(#sultan-print-root):not(#sultan-print-footer){display:none!important}.twr-doc{display:block!important;color:var(--print-ink);background:var(--print-paper)}.twr-doc thead{display:table-header-group}.twr-doc tr{break-inside:avoid}.twr-doc .overflow-x-auto{overflow:visible!important}.twr-doc table{min-width:0!important;font-size:9px}.twr-doc th,.twr-doc td{padding:4px!important}}@media(max-width:640px){.twr-signatures{gap:10px;font-size:11px}}`}</style>
  </section>;
}

function WeaknessDetails({ report }: { report: TeacherWeaknessReport }) {
  return <div className="space-y-4">
    <div className="text-center"><h2 className="text-lg font-extrabold text-primary">تقرير الضعف — {report.teacherName}</h2><p className="text-xs text-muted-foreground">الفترة الأولى والفترة الثانية والاختبار النهائي</p></div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      <Kpi label="الطلاب الضعاف" value={report.studentCount} danger={report.studentCount > 0} />
      <Kpi label="تكرر الضعف" value={report.repeatedCount} />
      {WEAKNESS_PERIODS.map(period => <Kpi key={period} label={periodLabel(period)} value={report.periodCounts[period]} />)}
    </div>
    <div className={`rounded-xl border p-3 text-sm leading-7 ${report.studentCount ? 'border-warning/40 bg-warning/5' : 'border-success/40 bg-success/5'}`}>
      <b className="mb-1 flex items-center gap-2 text-primary"><AlertTriangle className="h-4 w-4" />خلاصة التقرير</b>
      {report.studentCount ? <p>يوضح هذا التقرير وجود عدد من الطلاب، عددهم {number(report.studentCount)}، لديهم ضعف في التحصيل الدراسي في المواد الموضحة أدناه وفق الدرجات المرصودة. ويحتاجون إلى خطة علاجية أو دعم وتحسين ومتابعة مستمرة، مع إعادة قياس أثر التدخل وتوثيق تقدمهم.</p> : <p>لا توجد درجات ضعف مرصودة لدى هذا المعلم ضمن العام والفصل الدراسي المحددين وفق حدود هذا التقرير.</p>}
      {report.repeatedCount > 0 && <p className="mt-1 font-bold text-destructive">تكرر الضعف في أكثر من فترة لدى {number(report.repeatedCount)} من الطلاب، ويُوصى بإعطائهم أولوية في المتابعة.</p>}
    </div>
    {report.subjects.length > 0 && <div><h3 className="mb-2 font-bold text-primary">عدد الطلاب حسب المادة</h3><div className="flex flex-wrap gap-2">{report.subjects.map(subject => <span key={subject.subject} className="rounded-lg border border-border bg-background px-3 py-2 text-sm"><b>{subject.subject}</b> · {number(subject.students)} طالب</span>)}</div></div>}
    <h3 className="font-extrabold text-primary">تفاصيل الطلاب والدرجات والفترات</h3>
    {report.rows.length ? <div className="max-w-full overflow-x-auto"><table className="w-full min-w-[900px] border-collapse text-sm [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:p-2 [&_td]:border [&_td]:border-border [&_td]:p-2">
      <thead><tr><th>م</th><th>اسم الطالب</th><th>الصف والفصل</th><th>المادة</th><th>الفترة الأولى</th><th>الفترة الثانية</th><th>الاختبار النهائي</th><th>عدد فترات الضعف</th></tr></thead>
      <tbody>{report.rows.map((row, index) => <WeaknessRow key={row.key} row={row} index={index} />)}</tbody>
    </table></div> : <p className="py-5 text-center text-sm text-muted-foreground">لا توجد أسماء لعرضها في هذا النطاق.</p>}
    <p className="text-xs text-muted-foreground">الخلايا الفارغة تعني عدم وجود ضعف مرصود في الفترة، ولا تعني بالضرورة غياب التحليل أو الدرجة. الصفر درجة مسجلة ويُحسب ضمن الضعف.</p>
  </div>;
}

function WeaknessRow({ row, index }: { row: WeaknessStudentRow; index: number }) {
  const cell = (period: WeaknessPeriod) => {
    const result = row.results[period];
    return result ? `${score(result.score)} / ${score(result.max)}` : '—';
  };
  return <tr><td className="text-center">{number(index + 1)}</td><td className="font-bold">{row.name}</td><td>{unifiedClassName(row.grade, row.cls)}</td><td>{row.subject}</td>{WEAKNESS_PERIODS.map(period => <td key={period} className="text-center font-bold text-destructive">{cell(period)}</td>)}<td className="text-center"><b>{number(row.count)}</b>{row.count > 1 && <span className="mt-1 block text-xs font-bold text-destructive">متكرر</span>}</td></tr>;
}

function Kpi({ label, value, danger = false }: { label: string; value: number; danger?: boolean }) {
  return <div className="rounded-xl border border-border bg-background p-3 text-center"><p className="text-[11px] text-muted-foreground">{label}</p><p className={`text-xl font-extrabold ${danger ? 'text-destructive' : 'text-primary'}`}>{number(value)}</p></div>;
}

function Select({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (value: string) => void }) {
  return <label className="grid gap-1 text-sm font-bold">{label}<select className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2" value={value} onChange={event => onChange(event.target.value)}>{options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}</select></label>;
}
