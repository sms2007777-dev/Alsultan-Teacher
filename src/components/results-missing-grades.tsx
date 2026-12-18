import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { resultsMissingGrades, type MissingGradeRow } from '@/lib/results-missing-grades';
import { resultsFolderRows, type ResultsFolderSearch } from '@/lib/results-folders';
import { PERIODS, periodLabel, type AnalysisLike } from '@/lib/results-progress';
import { printPageWithOptions } from '@/lib/print';
import { toast } from 'sonner';
import { useHydrated } from '@tanstack/react-router';

export function ResultsMissingGrades({ list, search, onChange, onBack, loading, error, onRetry }: { list: AnalysisLike[]; search: ResultsFolderSearch; onChange: (s: ResultsFolderSearch) => void; onBack: () => void; loading: boolean; error: string; onRetry: () => void }) {
  const hydrated = useHydrated();
  const printRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState('');
  const all = useMemo(() => resultsMissingGrades(list), [list]);
  const scopes = useMemo(() => resultsFolderRows(list), [list]);
  const year = search.resultYear ?? '1448هـ', term = search.resultTerm ?? 'الأول';
  const rows = all.filter(r => r.year === year && r.term === term && (search.resultGrade === undefined || r.grade === search.resultGrade) && (!search.resultPeriod || r.period === search.resultPeriod) && (!query.trim() || `${r.name} ${r.subjects.join(' ')}`.includes(query.trim())));
  const people = new Set(rows.map(r => `${r.grade}|${r.cls}|${r.name}`)).size;
  const change = (s: ResultsFolderSearch) => onChange({ ...search, resultYear: year, resultTerm: term, ...s });
  const sub = `${year} · الفصل الدراسي ${term} · ${search.resultPeriod ? periodLabel(search.resultPeriod as MissingGradeRow['period']) : 'جميع الفترات والنهائي'}`;
  const table = <table className="w-full border-collapse text-sm [&_th]:border [&_th]:border-border [&_th]:p-2 [&_th]:text-start [&_td]:border [&_td]:border-border [&_td]:p-2"><thead className="bg-muted"><tr><th>الطالب</th><th>الصف والفصل</th><th>عدد المواد المفقودة</th><th>المواد المفقودة</th><th>الفترة أو النهائي</th></tr></thead><tbody>{rows.map(r => <tr key={r.key}><td>{r.name}</td><td>{r.cls}</td><td>{r.count.toLocaleString('ar-SA')}</td><td>{r.subjects.join('، ')}</td><td>{periodLabel(r.period)}</td></tr>)}</tbody></table>;
  return <section className="space-y-4" aria-label="تقرير الدرجات المفقودة" dir="rtl">
    <div className="no-print flex flex-wrap items-center justify-between gap-3"><Button variant="outline" onClick={onBack}><ArrowRight />رجوع للتحليلات</Button><Button disabled={loading || !!error || !rows.length} onClick={() => { if (printRef.current) void printPageWithOptions({ source: printRef.current }).catch(() => toast.error('تعذّرت طباعة التقرير؛ أعد المحاولة.')); }}><Printer />طباعة تقرير الدرجات المفقودة</Button></div>
    <div className="no-print space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h1 className="text-xl font-extrabold text-primary">تقرير الدرجات المفقودة</h1>
      <p className="text-sm text-muted-foreground">يعرض الدرجة غير المرصودة أو الطالب الغائب من كشف مادة محللة لفصله في الفترة نفسها. الصفر درجة مسجلة، والمواد التي لم تُحلل لا تدخل في هذا التقرير. يعتمد على التحليلات المتاحة لك دون تعديل الأسماء أو الدرجات.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select label="العام الدراسي" value={year} onChange={v => change({ resultYear: v })} options={[...new Set(['1448هـ', ...scopes.map(r => r.scope.year)])].sort().reverse().map(v => [v, v || 'عام غير محدد'])} />
        <Select label="الفصل الدراسي" value={term} onChange={v => change({ resultTerm: v })} options={[...new Set(['الأول', 'الثاني', ...scopes.filter(r => r.scope.year === year).map(r => r.scope.term)])].map(v => [v, v || 'فصل غير محدد'])} />
        <Select label="الصف" value={String(search.resultGrade ?? '')} onChange={v => change({ resultGrade: v ? Number(v) : undefined })} options={[["", "جميع الصفوف"], ...['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'].map((v, i): [string, string] => [String(i + 1), v])]} />
        <Select label="الفترة أو النهائي" value={search.resultPeriod ?? ''} onChange={v => change({ resultPeriod: v || undefined })} options={[["", "جميع الفترات والنهائي"], ...PERIODS.map((p): [string, string] => [p.key, p.label])]} />
      </div>
      <label className="grid gap-1 text-sm font-bold">بحث عن طالب أو مادة<input className="h-10 rounded-lg border border-input bg-background px-3" value={query} onChange={e => setQuery(e.target.value)} /></label>
      {loading ? <p role="status">جارٍ تحميل جميع التحليلات…</p> : error ? <div role="alert"><p>{error}</p><Button variant="outline" onClick={onRetry}>إعادة المحاولة</Button></div> : <><p className="font-bold text-primary">الطلاب: {people.toLocaleString('ar-SA')} · درجات المواد المفقودة: {rows.reduce((n, r) => n + r.count, 0).toLocaleString('ar-SA')}</p>{rows.length ? <div className="overflow-x-auto">{table}</div> : <p className="text-sm text-muted-foreground">لا توجد درجات مفقودة في التحليلات المحفوظة ضمن الاختيار الحالي.</p>}</>}
    </div>
    {hydrated && !loading && !error && createPortal(<section ref={printRef} data-school-stamp-target className="rmg-doc" dir="rtl"><PrintHeader title="تقرير الدرجات المفقودة" sub={sub} /><p>عدد الطلاب: {people.toLocaleString('ar-SA')} · عدد درجات المواد المفقودة: {rows.reduce((n, r) => n + r.count, 0).toLocaleString('ar-SA')}</p>{table}</section>, document.body)}
    <style>{`.rmg-doc{display:none}@media print{@page{size:A4 portrait;margin:12mm}body> :not(.rmg-doc){display:none!important}.rmg-doc{display:block!important;color:var(--print-ink);background:var(--print-paper)}.rmg-doc thead{display:table-header-group}.rmg-doc tr{break-inside:avoid}}`}</style>
  </section>;
}
function Select({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return <label className="grid gap-1 text-sm font-bold">{label}<select className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2" value={value} onChange={e => onChange(e.target.value)}>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select></label>;
}