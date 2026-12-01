import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Check, Loader2, Plus, Printer, Save, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { buildWeeks, DEFAULT_CALENDAR, isoDate, weekOrdinal, type SchoolCalendar } from "@/lib/school-weeks";
import { generateAcademicWeeklyWork, loadWeeklyPlanCounts } from "@/lib/academic-weekly.functions";
import { calendarForYear, linkedWeeklyMetric, type WeeklyCounts } from "@/lib/weekly-plan-counts";

type Mark = "done" | "not" | null;
type Task = { id: string; text: string; marks: Mark[]; counts?: string[] };
type Proposed = { text: string; status: Mark };
type Week = { tasks: Task[]; proposed: Proposed[][]; notes: string };
export type WeeklyData = { version: number; weeks: Record<string, Week> };
const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس"];
const TASKS = ["متابعة الطابور الصباحي", "التأكد من وجود المناوب", "تسديد حصص الانتظار", "جولة على الفصول", "الاطلاع على دفاتر التحضير والسجلات الخاصة بالمواد", "جولة على الفصول الدراسية للتأكد من انتظام المعلمين في فصولهم (قبل نهايتها)", "متابعة جدول الإشراف وتقيد المعلمين بالإشراف بالفسحة", "جولة على الفصول الدراسية للتأكد من انتظام المعلمين", "الإشراف على الصلاة", "حصص الانتظار", "عدد المعلمين المنتظرين", "عدد المواد"];
const SCHOOL_TASKS = ["متابعة سجل الدوام", "إعداد خطة الأمن والسلامة", "تفقد بيئة المدرسة", "إعداد السجلات", "متابعة المقصف المدرسي", "الاطلاع على البريد", "متابعة الغياب والتأخر", "متابعة شؤون المعلمين", "متابعة وتفقد الصيانة", "عدد المعلمين المتأخرين", "عدد المعلمين الغائبين"];
const RETIRED_SCHOOL_TASK = "تأخر وغياب المعلمين";
const STUDENT_TASKS = [
  ["متابعة حضور الطلاب والطابور الصباحي", "حصر الغياب والتأخر واستقبال الزوار ومتابعة انتظام الحصص", "استلام الأعذار واستكمال الإجراءات وتسجيل الغياب في نظام نور", "متابعة برامج التوجيه والنشاط وأعمال الموجه الصحي", "الإشراف على الصلاة والمناوبة وانصراف الطلاب", "زيارة الموجه الطلابي ومتابعة الأسبوع"],
  ["متابعة الحضور والانضباط الصباحي", "مراجعة الغياب والتأخر والتواصل مع أولياء الأمور", "متابعة الحالات الطبية والبرامج الإرشادية", "مراجعة ملفات الطلاب والسجلات وتحديث البيانات", "متابعة خروج الطلاب وانصراف المعلمين", "زيارة رائد النشاط ومراجعة التنفيذ"],
  ["متابعة الحضور والطابور والسلوك", "مراجعة التعاميم والخطابات وتنظيم الأعمال الطلابية", "متابعة الأنشطة وخطط الدعم والبرامج الصحية", "تحليل بيانات الحضور والسلوك والتحصيل", "متابعة المناوبة وانصراف الطلاب", "زيارة صفية أو متابعة برنامج طلابي"],
  ["متابعة حضور الطلاب والانضباط", "استقبال أولياء الأمور ومتابعة الملاحظات والحالات", "تحديث بيانات نظام نور والسجلات ومراجعة الأعذار", "متابعة التوجيه والنشاط وتنفيذ المبادرات", "متابعة خروج الطلاب وانصرافهم", "مراجعة تقرير الزيارة والتوصيات"],
  ["متابعة الحضور والانضباط الصباحي", "حصر مؤشرات الأسبوع ومعالجة الحالات المفتوحة", "مراجعة السجلات وإقفال الأعمال الأسبوعية", "متابعة السلوك الإيجابي والتخطيط للأسبوع التالي", "متابعة المناوبة وانصراف الطلاب", "إعداد التقرير الأسبوعي وخطة المتابعة"],
];
type WeeklyVariant = "academic" | "school" | "students";
const blankWeek = (variant: WeeklyVariant = "academic"): Week => ({
  tasks: variant === "students"
    ? STUDENT_TASKS.flatMap((tasks, day) => tasks.map((text, i) => ({ id: `student-${day}-${i}`, text, marks: DAYS.map(() => null) })))
    : (variant === "school" ? SCHOOL_TASKS : TASKS).map((text, i) => ({ id: `source-${i}`, text, marks: DAYS.map(() => null) })),
  proposed: DAYS.map(() => Array.from({ length: 3 }, () => ({ text: "", status: null }))),
  notes: "",
});
const arabic = (n: number) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));
const inputClass = "w-full min-w-0 rounded-md border border-input bg-background px-2 py-1.5 text-sm";


export function AcademicWeeklyPlan({ plan, onBack, onSaved, variant = "academic" }: {
  variant?: WeeklyVariant;
  plan: { id: string; title: string; weekly_data?: unknown };
  onBack: () => void;
  onSaved: (data: WeeklyData) => void;
}) {
  const numericTask = (t: Task) => variant === "school"
    ? ["source-9", "source-10"].includes(t.id) || t.text.trim().startsWith("عدد ")
    : variant === "academic" && ["source-9", "source-10", "source-11"].includes(t.id);
  const blankWeekV = () => blankWeek(variant);
  const initial = plan.weekly_data as WeeklyData | undefined;
  const [saved, setSaved] = useState<WeeklyData>({ version: 1, weeks: initial?.weeks ?? {} });
  const [calendar, setCalendar] = useState<SchoolCalendar>(DEFAULT_CALENDAR);
  const [start, setStart] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - d.getDay()); return isoDate(d);
  });
  const [year, setYear] = useState("1448");
  const key = `${year}:${start}`;
  const weekFor = (k: string): Week => {
    const w = saved.weeks[k];
    if (!w) return blankWeekV();
    return variant === "school" ? { ...w, tasks: w.tasks.filter((t) => t.text.trim() !== RETIRED_SCHOOL_TASK) } : w;
  };
  const [draft, setDraft] = useState<Week>(() => weekFor(key));
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const generateWork = useServerFn(generateAcademicWeeklyWork);
  const loadCounts = useServerFn(loadWeeklyPlanCounts);
  const [linked, setLinked] = useState<{ key: string; days: WeeklyCounts } | null>(null);
  const [linkError, setLinkError] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    void supabase.from("school_calendar").select("first_week_start,total_weeks,holidays,second_semester_start,week_overrides").eq("id", 1).maybeSingle().then(({ data }) => {
      if (data) setCalendar({ ...data, holidays: (data.holidays as unknown as SchoolCalendar["holidays"]) ?? [], week_overrides: (data.week_overrides as unknown as SchoolCalendar["week_overrides"]) ?? {} });
    });
  }, []);
  const weeks = buildWeeks(calendarForYear(calendar, Number(year) || 1448));
  const week = weeks.find((w) => w.start === start);
  useEffect(() => {
    if (variant === "students" || !week) { setLinked(null); return; }
    let alive = true; setLinkError("");
    const load = () => void loadCounts({ data: { planId: plan.id, role: variant, year: Number(year), start } }).then((r) => { if (alive) setLinked({ key, days: r.days }); }).catch(() => { if (alive) setLinkError("تعذر تحديث الأعداد التلقائية؛ تظهر آخر أعداد محفوظة"); });
    load(); const timer = window.setInterval(() => { if (document.visibilityState === "visible") load(); }, 15000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [key, week?.start, variant]);
  const liveCount = (t: Task, n: number) => { const metric = linkedWeeklyMetric(variant, t.id); return metric && linked?.key === key ? String(linked.days[n]?.[metric] ?? 0) : null; };
  useEffect(() => {
    if (!linked || linked.key !== key) return;
    setDraft((d) => ({ ...d, tasks: d.tasks.map((t) => linkedWeeklyMetric(variant, t.id) ? { ...t, marks: DAYS.map(() => null), counts: DAYS.map((_, n) => liveCount(t, n) ?? "") } : t) }));
  }, [linked]);
  const label = week?.number ? `الأسبوع ${weekOrdinal(week.number)}` : "الأسبوع المحدد";
  const dirty = JSON.stringify(draft) !== JSON.stringify(weekFor(key));
  const switchWeek = (nextYear: string, nextStart: string) => {
    if (dirty && !confirm("توجد تعديلات غير محفوظة. الانتقال دون حفظ؟")) return;
    setYear(nextYear); setStart(nextStart);
    setDraft(weekFor(`${nextYear}:${nextStart}`));
  };
  const save = async () => {
    setSaving(true);
    const next: WeeklyData = { version: 1, weeks: { ...saved.weeks, [key]: draft } };
    const { data, error } = await supabase.from("school_plans").update({ weekly_data: next as unknown as NonNullable<Json>, updated_at: new Date().toISOString() }).eq("id", plan.id).select("id").single();
    setSaving(false);
    if (error || !data) { toast.error("تعذّر حفظ الخطة الأسبوعية"); return; }
    setSaved(next); onSaved(next); toast.success("تم حفظ الخطة الأسبوعية");
  };
  const markTask = (id: string, day: number, mark: Mark) => setDraft((d) => ({ ...d, tasks: d.tasks.map((t) => t.id === id ? { ...t, marks: DAYS.map((_, i) => i === day ? t.marks[i] === mark ? null : mark : t.marks[i] ?? null) } : t) }));
  const updateProposed = (day: number, col: number, patch: Partial<Proposed>) => setDraft((d) => ({ ...d, proposed: d.proposed.map((row, i) => i === day ? row.map((p, j) => j === col ? { ...p, ...patch } : p) : row) }));
  const markDay = (day: number, mark: Mark) => setDraft((d) => ({ ...d, tasks: d.tasks.map((t) => numericTask(t) || (variant === "students" && !t.id.startsWith(`student-${day}-`)) ? t : { ...t, marks: DAYS.map((_, i) => i === day ? mark : t.marks[i] ?? null) }) }));
  const generate = async () => {
    if (variant === "students") return;
    setGenerating(true); setGenerationError(null);
    try {
      const result = await generateWork({ data: { planId: plan.id, role: variant, week: `${label} ${year} ${start}`, tasks: draft.tasks.map((t) => t.text), existing: draft.proposed.map((row) => row.map((p) => p.text)), notes: draft.notes } });
      if (result.error || !result.days) { setGenerationError(result.error ?? "تعذر التوليد"); return; }
      const days = result.days;
      setDraft((d) => ({ ...d, proposed: d.proposed.map((row, i) => row.map((p, j) => p.text.trim() ? p : { ...p, text: days[i]?.[j] ?? "" })) }));
      toast.success("تم توليد الأعمال المقترحة؛ يمكنك تعديلها ثم حفظ الأسبوع");
    } catch { setGenerationError("تعذر توليد الأعمال المقترحة؛ لم تتغير خطتك."); }
    finally { setGenerating(false); }
  };
  const statusButtons = (value: Mark, change: (mark: Mark) => void, name: string) => <div className="flex justify-center gap-1">
    {(["done", "not"] as const).map((s) => <Button key={s} size="sm" variant="outline" aria-label={`${s === "done" ? "نفذ" : "لم ينفذ"} — ${name}`} aria-pressed={value === s} onClick={() => change(s)} className={`h-8 px-2 text-xs ${value === s ? s === "done" ? "border-success bg-success/15 text-success" : "border-destructive bg-destructive/15 text-destructive" : "text-muted-foreground"}`}>{s === "done" ? "نفذ" : "لم ينفذ"}</Button>)}
  </div>;
  const countInput = (t: Task, day: string, n: number) => <label className="block min-w-0">
    <input type="number" min={0} step={1} inputMode="numeric" readOnly={!!linkedWeeklyMetric(variant, t.id)} title={linkedWeeklyMetric(variant, t.id) ? "عدد تلقائي من سجلات المنصة" : undefined} aria-label={`${t.text} — ${day}`} value={t.counts?.[n] ?? ""} className={`${inputClass} text-center ${linkedWeeklyMetric(variant, t.id) ? "bg-muted font-bold" : ""}`} onChange={(e) => {
      if (linkedWeeklyMetric(variant, t.id)) return;
      const value = e.target.value;
      if (value !== "" && (!Number.isInteger(Number(value)) || Number(value) < 0)) return;
      setDraft((d) => ({ ...d, tasks: d.tasks.map((x) => x.id === t.id ? { ...x, counts: DAYS.map((_, k) => k === n ? value : x.counts?.[k] ?? "") } : x) }));
    }} />
  </label>;
  return <>
    <style>{`@media print {
      @page {size:A4 landscape;margin:10mm}
      body:has(>.academic-week-print)>*:not(.academic-week-print){display:none!important}
      .academic-week-print{display:block!important;color:var(--print-ink);background:var(--print-paper);font-size:8pt;line-height:1.2;direction:rtl}
      .academic-week-print .ph-logo{height:65px}.academic-week-print .ph-side{font-size:9pt;line-height:1.4}
      .academic-week-print .ph-div{min-height:60px}.academic-week-print .ph-title{font-size:13pt;margin:3px 0}
      .academic-week-print table{width:100%;border-collapse:collapse;table-layout:fixed}
      .academic-week-print th,.academic-week-print td{border:1px solid var(--print-rule);padding:3px 4px;text-align:center;overflow-wrap:anywhere}
      .academic-week-print th{font-weight:700}.academic-week-print .task-text{text-align:right}
      .academic-week-print tr{break-inside:avoid}.academic-week-print thead{display:table-header-group}
      .academic-week-print h2{font-size:11pt;margin:3mm 0 2mm}
      .academic-week-print .print-signatures{display:flex;justify-content:space-between;margin-top:4mm}
    }`}</style>
    {ready && createPortal(<section className="academic-week-print hidden" dir="rtl">
      <PrintHeader title={plan.title} sub={`${label} · العام الدراسي ${arabic(Number(year))}هـ`} />
      {variant === "students" ? <table><colgroup><col style={{ width: "12%" }} /><col /><col style={{ width: "8%" }} /><col style={{ width: "10%" }} /></colgroup>
        <thead><tr><th>اليوم</th><th>البند</th><th>نفذ</th><th>لم ينفذ</th></tr></thead>
        <tbody>{DAYS.flatMap((day, dayIndex) => draft.tasks.filter((t) => t.id.startsWith(`student-${dayIndex}-`)).map((t, taskIndex, dayTasks) => <tr key={t.id}>{taskIndex === 0 && <th rowSpan={dayTasks.length}>{day}</th>}<td className="task-text">{t.text}</td><td>{t.marks[dayIndex] === "done" ? "✓" : ""}</td><td>{t.marks[dayIndex] === "not" ? "✓" : ""}</td></tr>))}</tbody>
      </table> : <table><colgroup><col style={{ width: "36%" }} />{DAYS.flatMap((d) => [<col key={`${d}-a`} />, <col key={`${d}-b`} />])}</colgroup>
        <thead><tr><th rowSpan={2}>الأعمال المطلوب إنجازها</th>{DAYS.map((d) => <th key={d} colSpan={2}>{d}</th>)}</tr><tr>{DAYS.flatMap((d) => [<th key={`${d}-a`}>نفذ</th>, <th key={`${d}-b`}>لم ينفذ</th>])}</tr></thead>
        <tbody>{draft.tasks.map((t) => <tr key={t.id}><td className="task-text">{t.text}</td>{DAYS.flatMap((d, i) => numericTask(t) ? [<td key={d} colSpan={2}>{t.counts?.[i] ? arabic(Number(t.counts[i])) : ""}</td>] : [<td key={`${d}-a`}>{t.marks[i] === "done" ? "✓" : ""}</td>, <td key={`${d}-b`}>{t.marks[i] === "not" ? "✓" : ""}</td>])}</tr>)}</tbody>
      </table>}
      <h2>أعمال أخرى يخطط لها خلال الأسبوع الحالي</h2>
      <table><colgroup><col style={{ width: "9%" }} />{[0, 1, 2].map((i) => <col key={i} />)}</colgroup><thead><tr><th>الأيام</th>{[0, 1, 2].map((i) => <th key={i}>أعمال مقترحة</th>)}</tr></thead>
        <tbody>{DAYS.map((day, i) => <tr key={day}><th>{day}</th>{draft.proposed[i]?.map((p, j) => <td key={j} className="task-text">{p.text}</td>)}</tr>)}</tbody>
      </table><p>ملاحظات: {draft.notes || "................................................................................"}</p>
      <div className="print-signatures"><span>{variant === "school" ? "وكيل الشؤون المدرسية" : variant === "students" ? "وكيل شؤون الطلاب" : "المسؤول عن الخطة"}: ................................</span><span>مدير المدرسة: ................................</span></div>
    </section>, document.body)}
    <div className="mx-auto max-w-7xl px-4 py-6 pb-24" dir="rtl">
      <header className="mb-5 flex flex-wrap items-center gap-3"><Button variant="outline" size="icon" aria-label="رجوع" disabled={generating} onClick={() => { if (!dirty || confirm("الخروج دون حفظ التعديلات؟")) onBack(); }}><ArrowRight /></Button><h1 className="min-w-0 flex-1 text-xl font-extrabold sm:text-2xl">{plan.title}</h1><Button variant="outline" onClick={() => printPage()}><Printer />طباعة الأسبوع</Button></header>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <label className="text-sm font-bold">العام الدراسي<input aria-label="العام الدراسي" disabled={generating} type="number" min={1400} max={1500} value={year} onChange={(e) => switchWeek(e.target.value, start)} className={`${inputClass} mt-1 max-w-28`} /></label>
        <label className="text-sm font-bold">الأسبوع<select aria-label="الأسبوع" disabled={generating} value={start} onChange={(e) => switchWeek(year, e.target.value)} className={`${inputClass} mt-1`}>
          {!week && <option value={start}>{label} — {start}</option>}{weeks.map((w) => <option value={w.start} key={w.start}>{w.number ? `الأسبوع ${weekOrdinal(w.number)}` : w.holiday} — {w.start}</option>)}
        </select></label><span className="text-sm text-muted-foreground">{label} · {arabic(Number(year))}هـ</span>
      </div>
      {variant !== "students" && <p className={`mb-4 text-sm ${linkError ? "text-destructive" : "text-muted-foreground"}`}>{linkError || (variant === "academic" ? "حصص الانتظار وعدد المعلمين المنتظرين وعدد المواد تُسحب تلقائيًا لكل يوم من جدول الانتظار المسند في اليوم نفسه." : "عدد المعلمين المتأخرين والغائبين يُسحب تلقائيًا لكل يوم، بعذر وبدون عذر، دون الدورات التدريبية.")}</p>}
      {variant === "students" ? <div className="grid gap-4 lg:grid-cols-2">
        {DAYS.map((day, dayIndex) => {
          const dayTasks = draft.tasks.filter((t) => t.id.startsWith(`student-${dayIndex}-`));
          return <section key={day} className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted px-3 py-2"><h2 className="font-extrabold">{day}</h2><div className="flex gap-1">{(["done", "not"] as const).map((status) => <Button key={status} size="sm" variant="outline" onClick={() => markDay(dayIndex, status)} aria-label={`${status === "done" ? "نفذ" : "لم ينفذ"} جميع بنود ${day}`}>{status === "done" ? "نفذ الكل" : "لم ينفذ الكل"}</Button>)}</div></div>
            <div className="divide-y divide-border">{dayTasks.map((task, taskIndex) => <div key={task.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3"><label className="min-w-0"><span className="mb-1 block text-xs text-muted-foreground">البند {arabic(taskIndex + 1)}</span><textarea aria-label={`${day} — البند ${taskIndex + 1}`} rows={2} value={task.text} onChange={(e) => setDraft((d) => ({ ...d, tasks: d.tasks.map((t) => t.id === task.id ? { ...t, text: e.target.value } : t) }))} className={`${inputClass} resize-y`} /></label>{statusButtons(task.marks[dayIndex] ?? null, (status) => markTask(task.id, dayIndex, status), `${task.text} — ${day}`)}</div>)}</div>
          </section>;
        })}
      </div> : <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[1060px] table-fixed text-sm"><colgroup><col className="w-[32%]" />{DAYS.map((d) => <col key={d} />)}</colgroup>
        <thead className="bg-muted"><tr><th className="p-3 text-right">الأعمال المطلوب إنجازها</th>{DAYS.map((d, i) => <th key={d} className="p-2"><div className="mb-2">{d}</div><div className="flex justify-center gap-1">{(["done", "not"] as const).map((s) => <Button key={s} size="sm" variant="outline" className="h-8 px-2 text-xs" aria-label={`${s === "done" ? "نفذ" : "لم ينفذ"} جميع بنود ${d}`} onClick={() => markDay(i, s)}>{s === "done" ? "نفذ" : "لم ينفذ"}</Button>)}</div></th>)}</tr></thead>
        <tbody>{draft.tasks.map((t, i) => <tr key={t.id} className="border-t border-border"><td className="p-2"><div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">{arabic(i + 1)}</span><textarea aria-label={`البند ${i + 1}`} rows={2} value={t.text} onChange={(e) => setDraft((d) => ({ ...d, tasks: d.tasks.map((x) => x.id === t.id ? { ...x, text: e.target.value } : x) }))} className={`${inputClass} resize-y`} /><Button variant="ghost" size="icon" aria-label={`حذف البند ${i + 1}`} onClick={() => { if (confirm("حذف هذا البند من الأسبوع الحالي؟")) setDraft((d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== t.id) })); }}><Trash2 className="text-destructive" /></Button></div></td>{DAYS.map((day, n) => <td className="border-r border-border px-1" key={day}>{numericTask(t) ? countInput(t, day, n) : statusButtons(t.marks[n] ?? null, (s) => markTask(t.id, n, s), `${t.text} — ${day}`)}</td>)}</tr>)}</tbody>
      </table></div>}
      {variant !== "students" && <Button variant="outline" className="mt-3" onClick={() => setDraft((d) => ({ ...d, tasks: [...d.tasks, { id: crypto.randomUUID(), text: "", marks: DAYS.map(() => null) }] }))}><Plus />إضافة بند</Button>}
      <div className="mb-3 mt-7 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-extrabold">أعمال أخرى لكل يوم</h2>{variant !== "students" && <Button variant="outline" onClick={() => void generate()} disabled={generating || draft.proposed.every((row) => row.every((p) => p.text.trim()))}>{generating ? <Loader2 className="animate-spin" /> : <Sparkles />}{generating ? "جارٍ التوليد" : "توليد بالذكاء الاصطناعي"}</Button>}</div>
      {generationError && <p role="alert" className="mb-3 text-sm text-destructive">{generationError}</p>}
      <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[800px] table-fixed text-sm"><thead className="bg-muted"><tr><th className="w-24 p-3">الأيام</th>{[1, 2, 3].map((n) => <th key={n} className="p-3">أعمال مقترحة {arabic(n)}</th>)}</tr></thead><tbody>{DAYS.map((day, i) => <tr key={day} className="border-t border-border"><th className="p-3">{day}</th>{draft.proposed[i]?.map((p, j) => <td key={j} className="border-r border-border p-2"><textarea aria-label={`أعمال مقترحة ${j + 1} — ${day}`} value={p.text} rows={2} className={`${inputClass} resize-y`} onChange={(e) => updateProposed(i, j, { text: e.target.value })} /></td>)}</tr>)}</tbody></table></div>
      <label className="mt-5 block text-sm font-bold">ملاحظات<textarea aria-label="ملاحظات الخطة" rows={2} value={draft.notes} className={`${inputClass} mt-2`} onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))} /></label>
      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 p-3 backdrop-blur"><div className="mx-auto flex max-w-7xl items-center justify-between gap-3"><span className="text-xs text-muted-foreground">{dirty ? "توجد تعديلات غير محفوظة" : "الخطة محفوظة"}</span><Button disabled={saving || !dirty} onClick={() => void save()}>{saving ? <Loader2 className="animate-spin" /> : dirty ? <Save /> : <Check />}حفظ الأسبوع</Button></div></footer>
    </div>
  </>;
}