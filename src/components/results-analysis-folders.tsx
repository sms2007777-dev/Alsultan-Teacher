import { useMemo, type ReactNode } from "react";
import { ArrowRight, CalendarRange, ClipboardList, FolderOpen, Plus } from "lucide-react";
import { FunctionCard, FunctionGrid } from "@/components/function-navigation";
import { Button } from "@/components/ui/button";
import { RESULTS_DEFAULT_YEAR, matchesResultsFolder, resultsFolderRows, type ResultsFolderScope, type ResultsFolderSearch } from "@/lib/results-folders";
import type { AnalysisLike, PeriodKey } from "@/lib/results-progress";
import { resultsSubjectFollowup } from "@/lib/results-subject-followup";
import { compareGradeLabels } from "@/lib/grade-order";

const GRADES = ["", "الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"];
const gradeLabel = (grade: number) => GRADES[grade] ? `تحليلات الصف ${GRADES[grade]}` : "تحليلات صفوف أخرى";
const periodLabel = (period: string, term: string) => period === "p1" ? "تحليل الفترة الأولى" : period === "p2" ? "تحليل الفترة الثانية" : period === "final" ? `تحليل الاختبار النهائي للفصل ${term}` : "تحليلات أخرى";

export function ResultsAnalysisFolders<T extends AnalysisLike>({ list, search, onChange, onNew, render, matches }: {
  list: T[]; search: ResultsFolderSearch; onChange: (next: ResultsFolderSearch) => void;
  onNew: (scope: ResultsFolderScope) => void; render: (list: T[]) => ReactNode; matches: (a: T) => boolean;
}) {
  const rows = useMemo(() => resultsFolderRows(list), [list]);
  const year = search.resultYear ?? RESULTS_DEFAULT_YEAR;
  const years = [...new Set([RESULTS_DEFAULT_YEAR, ...rows.map((r) => r.scope.year)])].sort((a, b) => b.localeCompare(a, "ar"));
  const inYear = rows.filter((r) => r.scope.year === year);
  const grades = [...new Set([1, 2, 3, 4, 5, 6, ...inYear.map((r) => r.scope.grade)])].sort((a, b) => a - b);
  const inGrade = inYear.filter((r) => r.scope.grade === search.resultGrade);
  const terms = [...new Set(["الأول", "الثاني", ...inGrade.map((r) => r.scope.term)])];
  const inTerm = inGrade.filter((r) => r.scope.term === search.resultTerm);
  const periods: PeriodKey[] = ["p1", "p2", "final", ...(inTerm.some((r) => r.scope.period === "other") ? ["other" as const] : [])];
  const scoped = rows.filter((r) => matchesResultsFolder(r.scope, search) && matches(r.analysis)).map((r) => r.analysis);
  const classes = [...new Set(scoped.map(a => a.grade))].sort(compareGradeLabels);
  const subjects = [...new Set(scoped.map(a => a.subject))].sort((a,b)=>a.localeCompare(b,'ar'));
  const selected = scoped.filter(a => (!search.resultClass || a.grade === search.resultClass) && (!search.resultSubject || a.subject === search.resultSubject));
  const count = (n: number) => `${n.toLocaleString("ar-SA")} تحليل`;
  const change = (next: ResultsFolderSearch) => onChange({ ...next, resultYear: year });
  const canCreate = search.resultGrade !== undefined && !!year && !!search.resultTerm && ["p1", "p2", "final"].includes(search.resultPeriod ?? "");
  return <section className="mt-4 space-y-4" aria-label="سجل تحليلات الفصول">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <label className="grid gap-1 text-sm font-bold text-primary">عام التحليلات
        <select className="h-10 rounded-xl border border-input bg-background px-3" value={year} onChange={(e) => onChange({ resultYear: e.target.value })}>
          {years.map((y) => <option key={y} value={y}>{y || "عام غير محدد — سجلات سابقة"}</option>)}
        </select>
      </label>
      {search.resultGrade !== undefined && <Button variant="outline" onClick={() => change({})}><ArrowRight className="h-4 w-4" />كل الصفوف</Button>}
    </div>
    {search.resultGrade !== undefined && <section aria-label="لوحة متابعة المواد غير المحللة" className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
      <div><h2 className="text-lg font-extrabold text-primary">متابعة المواد غير المحللة</h2><p className="text-sm text-muted-foreground">{gradeLabel(search.resultGrade)} · {year} — {search.resultGrade <= 2 ? "الرياضيات والعلوم فقط" : "مواد الفترة الأولى للفصل الأول، إضافة إلى التربية البدنية والتربية الفنية"}</p><p className="text-xs text-muted-foreground mt-1">تُعد المادة محللة عند وجود تحليل محفوظ لها في الفترة المحددة؛ العدد للمواد وليس للفصول أو الطلاب.</p></div>
      {(search.resultTerm !== undefined ? [search.resultTerm] : terms.filter(Boolean)).map((term) => <div key={term} className="space-y-2">
        <h3 className="font-bold">الفصل الدراسي {term || "غير محدد"}</h3>
        <div className="grid gap-3 lg:grid-cols-3">{(search.resultPeriod !== undefined ? periods.filter((p) => p === search.resultPeriod) : periods.filter((p) => p !== "other")).map((period) => {
          const progress = resultsSubjectFollowup(list, { grade: search.resultGrade!, year, term, period });
          return <div key={period} role="group" aria-label={`${periodLabel(period, term)} — الفصل ${term}`} className="min-w-0 rounded-xl border border-border bg-background p-4 space-y-3">
            <h4 className="font-bold text-primary">{periodLabel(period, term)}</h4>
            <div className="flex flex-wrap gap-2 text-sm"><span className="rounded-lg bg-success/10 text-success px-2 py-1">محللة: {progress.completed.length.toLocaleString("ar-SA")}</span><span className="rounded-lg bg-warning/10 text-warning px-2 py-1">متبقية: {progress.remaining.length.toLocaleString("ar-SA")}</span><span className="rounded-lg bg-muted px-2 py-1">الإجمالي: {progress.total.toLocaleString("ar-SA")}</span></div>
            {progress.referenceMissing && <p className="text-sm text-warning">لم تُحفظ مواد الفترة الأولى لهذا الصف والعام؛ تظهر البدنية والفنية فقط حتى تتوفر القائمة المرجعية.</p>}
            {progress.remaining.length ? <div><p className="text-sm font-bold mb-2">المواد المتبقية</p><ul className="flex flex-wrap gap-2">{progress.remaining.map((subject) => <li key={subject} className="rounded-lg border border-warning/30 bg-warning/10 text-warning px-2 py-1 text-sm">{subject}</li>)}</ul></div> : !progress.referenceMissing && <p className="text-sm font-bold text-success">اكتمل تحليل جميع المواد المطلوبة.</p>}
            {progress.completed.length > 0 && <p className="text-xs text-muted-foreground">المواد المحللة: {progress.completed.join("، ")}</p>}
          </div>;
        })}</div>
      </div>)}
    </section>}
    {search.q?.trim() ? <>{selected.length ? render(selected) : <p className="rounded-xl border border-border bg-card p-5 text-center text-muted-foreground">لا توجد نتائج مطابقة للبحث في النطاق المحدد.</p>}</>
      : search.resultGrade === undefined ? <FunctionGrid label="تحليلات الصفوف">
        {grades.map((g) => <FunctionCard key={g} axis="التعليم" icon={FolderOpen} onClick={() => change({ resultGrade: g })}>{gradeLabel(g)}<span className="block text-xs text-muted-foreground">{count(inYear.filter((r) => r.scope.grade === g).length)}</span></FunctionCard>)}
      </FunctionGrid>
      : search.resultTerm === undefined ? <>
        <h2 className="text-xl font-extrabold text-primary">{gradeLabel(search.resultGrade)}</h2>
        <FunctionGrid label="الفصول الدراسية للتحليل">{terms.map((term) => <FunctionCard key={term} axis="التعليم" icon={CalendarRange} onClick={() => change({ resultGrade: search.resultGrade, resultTerm: term })}> {term ? `الفصل الدراسي ${term}` : "الفصل الدراسي غير محدد — سجلات سابقة"}<span className="block text-xs text-muted-foreground">{count(inGrade.filter((r) => r.scope.term === term).length)}</span></FunctionCard>)}</FunctionGrid>
      </>
      : search.resultPeriod === undefined ? <>
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-extrabold text-primary">{gradeLabel(search.resultGrade)} · {search.resultTerm ? `الفصل الدراسي ${search.resultTerm}` : "فصل غير محدد"}</h2><Button variant="outline" onClick={() => change({ resultGrade: search.resultGrade })}><ArrowRight className="h-4 w-4" />الفصول الدراسية</Button></div>
        <FunctionGrid label="فترات التحليل">{periods.map((p) => <FunctionCard key={p} axis="التعليم" icon={ClipboardList} onClick={() => change({ resultGrade: search.resultGrade, resultTerm: search.resultTerm, resultPeriod: p })}>{periodLabel(p, search.resultTerm ?? "")}<span className="block text-xs text-muted-foreground">{count(inTerm.filter((r) => r.scope.period === p).length)}</span></FunctionCard>)}</FunctionGrid>
      </>
      : <>
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-extrabold text-primary">{periodLabel(search.resultPeriod, search.resultTerm ?? "")}</h2><p className="text-sm text-muted-foreground">{gradeLabel(search.resultGrade)} · {year} · {search.resultTerm || "فصل غير محدد"}</p></div><Button variant="outline" onClick={() => change({ resultGrade: search.resultGrade, resultTerm: search.resultTerm })}><ArrowRight className="h-4 w-4" />فترات التحليل</Button></div>
        {canCreate && <Button onClick={() => onNew({ grade: search.resultGrade!, year, term: search.resultTerm!, period: search.resultPeriod as PeriodKey })}><Plus className="h-4 w-4" />تحليل جديد لهذه الفترة</Button>}
        <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-sm font-bold">فصل التحليل<select className="h-11 rounded-xl border border-input bg-background px-3" value={search.resultClass??''} onChange={e=>onChange({...search,resultClass:e.target.value||undefined})}><option value="">كل الفصول — تحليلات مستقلة</option>{classes.map(c=><option key={c}>{c}</option>)}</select></label><label className="grid gap-1 text-sm font-bold">مادة التحليل<select className="h-11 rounded-xl border border-input bg-background px-3" value={search.resultSubject??''} onChange={e=>onChange({...search,resultSubject:e.target.value||undefined})}><option value="">كل المواد</option>{subjects.map(s=><option key={s}>{s}</option>)}</select></label></div>
        {selected.length ? render(selected) : <p className="rounded-xl border border-border bg-card p-5 text-center text-muted-foreground">لا توجد تحليلات محفوظة لهذه الفترة بعد.</p>}
      </>}
  </section>;
}