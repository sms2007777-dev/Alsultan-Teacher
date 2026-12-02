import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Camera, Loader2, Printer, Save, Search, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { GRADING_RESULTS, GRADING_TYPES, commitmentPct, gradingSummary, trend, type GradingResult, type GradingType, type GradingVisit } from "@/lib/grading-followup";
import { GradingHistory, ResultBadge, hijri } from "@/components/grading-followup";

import { getGradingOverview, type GradingTeacher } from "@/lib/grading-followup.functions";
import { gradeDisplay } from "@/lib/grade-order";

const overviewOptions = queryOptions({ queryKey: ["grading-overview"], queryFn: () => getGradingOverview(), staleTime: 0 });

export const Route = createFileRoute("/_authenticated/teacher-work_/grading")({
  beforeLoad: async () => { const { data } = await supabase.rpc("can_view_daily_followup"); if (!data) throw redirect({ to: "/teacher-work" }); },
  validateSearch: (s: Record<string, unknown>) => ({ tab: s["tab"] === "record" ? "record" as const : s["tab"] === "report" ? "report" as const : "new" as const, teacher: typeof s["teacher"] === "string" ? s["teacher"] : "" }),
  loader: ({ context }) => context.queryClient.ensureQueryData(overviewOptions),
  errorComponent: () => <div className="p-6 text-destructive">تعذر تحميل متابعة التصحيح. <Button onClick={() => window.location.reload()}>إعادة المحاولة</Button></div>,
  notFoundComponent: () => <p>السجل غير موجود.</p>,
  head: () => ({ meta: [{ title: "متابعة تصحيح الكتب والواجبات | منصة السلطان المدرسية" }, { name: "description", content: "زيارات تصحيح الكتب والواجبات وشواهدها وتقارير التزام المعلمين." }, { property: "og:title", content: "متابعة تصحيح الكتب والواجبات | منصة السلطان المدرسية" }, { property: "og:description", content: "سجل الزيارات الميدانية ومقارنة التصحيح والتغذية الراجعة للطلاب." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: GradingPage,
});

type Teacher = GradingTeacher;
type Tab = "new" | "record" | "report";
const inp = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const n = (x: number) => x.toLocaleString("ar-SA");

function GradingPage() {
  const { tab, teacher: sel } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: overview } = useSuspenseQuery({ ...overviewOptions, refetchInterval: 60000 });
  const { teachers, observer_name: me, visits } = overview;
  const grades = Object.fromEntries(teachers.map((t) => [t.id, t.grades.map(gradeDisplay)]));
  const qc = useQueryClient();
  const setTab = (tab: Tab) => void navigate({ to: ".", search: (prev) => ({ ...prev, tab }) });
  const setSel = (teacher: string) => void navigate({ to: ".", search: (prev) => ({ ...prev, teacher }) });
  const name = (id: string) => teachers.find((t) => t.id === id)?.full_name ?? "—";

  return <div className="min-h-screen bg-background" dir="rtl">
    <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
      <div className="mx-auto grid min-h-16 max-w-6xl grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-5 py-3 sm:px-8">
        <Link to="/teacher-work" className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border hover:border-primary" aria-label="رجوع إلى أعمال المعلم"><ArrowRight className="h-5 w-5" /></Link>
        <div className="min-w-0 truncate text-sm text-muted-foreground">أعمال المعلم <span className="mx-1">/</span> <span className="font-medium text-foreground">متابعة تصحيح الكتب والواجبات</span></div>
      </div>
    </header>
    <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
      <h1 className="no-print mb-6 font-display text-3xl">متابعة تصحيح الكتب والواجبات</h1>
      <FunctionGrid label="وظائف متابعة التصحيح" className="no-print mb-5">
        <FunctionCard aria-current={tab === "new" ? "page" : undefined} onClick={() => setTab("new")}>تسجيل زيارة متابعة</FunctionCard>
        <FunctionCard aria-current={tab === "record" ? "page" : undefined} onClick={() => setTab("record")}>سجل المعلمين</FunctionCard>
        <FunctionCard aria-current={tab === "report" ? "page" : undefined} onClick={() => setTab("report")}>تقرير الالتزام بالتصحيح</FunctionCard>
      </FunctionGrid>
      {tab === "new" && <NewVisit teachers={teachers} grades={grades} me={me} onSaved={async (tid) => { await qc.invalidateQueries({ queryKey: ["grading-overview"] }); await qc.invalidateQueries({ queryKey: ["grading-history"] }); void navigate({ to: ".", search: { tab: "record", teacher: tid } }); }} />}
      {tab === "record" && <Record teachers={teachers} grades={grades} visits={visits} sel={sel} setSel={setSel} />}
      {tab === "report" && <Report teachers={teachers} visits={visits} name={name} />}
    </main>
  </div>;
}

function NewVisit({ teachers, grades, me, onSaved }: { teachers: Teacher[]; grades: Record<string, string[]>; me: string; onSaved: (tid: string) => Promise<void> }) {
  const [f, setF] = useState({ teacher_id: "", visit_date: today(), follow_type: "both" as GradingType, result: "" as GradingResult | "", notes: "", feedback: "" });
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const t = teachers.find((x) => x.id === f.teacher_id);
  async function save() {
    if (!f.teacher_id || !f.result) { toast.error("اختر المعلم ونتيجة المتابعة"); return; }
    if (!f.visit_date || f.visit_date > today()) { toast.error("اختر تاريخ زيارة صحيحًا غير مستقبلي"); return; }
    if (busy) return;
    setBusy(true);
    const paths: string[] = [];
    let saved = false;
    try {
      const { data: u, error: authError } = await supabase.auth.getUser();
      if (authError || !u.user) throw new Error("انتهت جلسة الدخول؛ سجّل الدخول مجددًا");
      for (const file of files) {
        if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) throw new Error("اختر صورة لا تتجاوز ١٠ ميجابايت");
        const path = `${f.teacher_id}/${u.user.id}/${crypto.randomUUID()}.${(file.name.split(".").pop() || "jpg").toLowerCase()}`;
        const { error } = await supabase.storage.from("grading-followups").upload(path, file, { contentType: file.type });
        if (error) throw new Error("تعذر رفع الصورة؛ حاول مجددًا");
        paths.push(path);
      }
      const { error } = await supabase.from("grading_followups").insert({ ...f, result: f.result, photos: paths });
      if (error) throw new Error(error.message.includes("إجازة") ? "لا يمكن تسجيل زيارة في يوم إجازة" : "تعذر حفظ الزيارة؛ حاول مجددًا");
      saved = true;
      setF({ teacher_id: "", visit_date: today(), follow_type: "both", result: "", notes: "", feedback: "" }); setFiles([]);
      toast.success("حُفظت زيارة المتابعة");
      await onSaved(f.teacher_id);
    } catch (e) {
      toast.error(saved ? "حُفظت الزيارة لكن تعذر تحديث العرض؛ حدّث الصفحة" : e instanceof Error ? e.message : "تعذر حفظ الزيارة");
      if (!saved && paths.length) await supabase.storage.from("grading-followups").remove(paths);
    } finally { setBusy(false); }
  }
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  function addFiles(next: FileList | null) {
    const chosen = Array.from(next ?? []);
    if (chosen.some((x) => !x.type.startsWith("image/") || x.size > 10 * 1024 * 1024)) { toast.error("صور فقط، حتى ١٠ ميجابايت للصورة"); return; }
    if (chosen.length + files.length > 12) { toast.error("حتى ١٢ صورة في الزيارة"); return; }
    setFiles((p) => [...p, ...chosen]);
  }

  return <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
    <label className="block text-sm font-bold">المعلم
      <select aria-label="المعلم" value={f.teacher_id} onChange={(e) => setF({ ...f, teacher_id: e.target.value })} className={`${inp} mt-1`}><option value="">— اختر المعلم —</option>{teachers.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select></label>
    {t && <div className="grid gap-2 rounded-lg bg-muted/50 p-3 text-sm sm:grid-cols-2"><div>المادة: <b>{t.subjects.join("، ") || t.specialization || "—"}</b></div><div>الصف: <b>{grades[t.id]?.join("، ") || "—"}</b></div></div>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm font-bold">تاريخ الزيارة<input aria-label="تاريخ الزيارة" type="date" max={today()} value={f.visit_date} onChange={(e) => setF({ ...f, visit_date: e.target.value })} className={`${inp} mt-1`} /><span className="mt-1 block text-xs font-normal text-muted-foreground">{f.visit_date && hijri(f.visit_date)}</span></label>
      <div className="text-sm font-bold">القائم بالمتابعة<div className={`${inp} mt-1 bg-muted/50`}>{me || "—"}</div></div>
    </div>
    <fieldset><legend className="mb-2 text-sm font-bold">نوع المتابعة</legend><div className="flex flex-wrap gap-2">{(Object.keys(GRADING_TYPES) as GradingType[]).map((k) => <Button variant="outline" aria-pressed={f.follow_type === k} key={k} type="button" onClick={() => setF({ ...f, follow_type: k })} className={`rounded-lg border px-3 py-2 text-sm font-bold ${f.follow_type === k ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{GRADING_TYPES[k]}</Button>)}</div></fieldset>
    <fieldset><legend className="mb-2 text-sm font-bold">نتيجة المتابعة</legend><div className="flex flex-wrap gap-2">{(Object.keys(GRADING_RESULTS) as GradingResult[]).map((k) => <Button variant="outline" aria-pressed={f.result === k} key={k} type="button" onClick={() => setF({ ...f, result: k })} className={`rounded-lg border px-3 py-2 text-sm font-bold ${f.result === k ? GRADING_RESULTS[k].cls + " ring-2 ring-current" : "border-border"}`}>{GRADING_RESULTS[k].label}</Button>)}</div></fieldset>
    <label className="block text-sm font-bold">ملاحظات على التصحيح<textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={5000} rows={3} className={`${inp} mt-1`} /></label>
    <label className="block text-sm font-bold">التغذية الراجعة المقدمة للطلاب<textarea value={f.feedback} onChange={(e) => setF({ ...f, feedback: e.target.value })} maxLength={5000} rows={3} className={`${inp} mt-1`} /></label>
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={() => camera.current?.click()}><Camera className="h-4 w-4" />تصوير شاهد</Button><Button variant="outline" disabled={busy} onClick={() => upload.current?.click()}><Camera className="h-4 w-4" />إرفاق صور</Button></div>
      <input ref={camera} aria-label="تصوير شاهد" type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
      <input ref={upload} aria-label="إرفاق صور" type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
      {!!files.length && <ul className="flex flex-wrap gap-2">{files.map((x, i) => <li key={i} className="flex max-w-full items-center gap-1 rounded-lg bg-muted pl-1 pr-3 text-xs"><span className="truncate">{x.name}</span><Button variant="ghost" size="icon" type="button" disabled={busy} aria-label="إزالة الصورة" onClick={() => setFiles(files.filter((_, j) => j !== i))}><X className="h-3 w-3" /></Button></li>)}</ul>}
    </div>
    <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save />}حفظ الزيارة</Button>
  </section>;
}

function Record({ teachers, grades, visits, sel, setSel }: { teachers: Teacher[]; grades: Record<string, string[]>; visits: GradingVisit[]; sel: string; setSel: (s: string) => void }) {
  const [q, setQ] = useState("");
  const list = teachers.filter((t) => t.full_name.includes(q.trim()));
  const t = teachers.find((x) => x.id === sel);
  const mine = visits.filter((v) => v.teacher_id === sel);
  return <div className="grid gap-4 md:grid-cols-[18rem_minmax(0,1fr)]">
    <aside className="rounded-2xl border border-border bg-card p-3"><div className="relative mb-2"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث عن معلم" className={`${inp} pr-9`} /></div>
      <ul className="max-h-[60vh] space-y-1 overflow-y-auto">{list.map((x) => { const c = visits.filter((v) => v.teacher_id === x.id).length; return <li key={x.id}><Button variant="ghost" onClick={() => setSel(x.id)} className={`grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-lg px-3 py-2 text-right text-sm ${sel === x.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}><span className="truncate">{x.full_name}</span><span className="text-xs opacity-80">{n(c)}</span></Button></li>; })}</ul></aside>
    <section className="min-w-0 rounded-2xl border border-border bg-card p-4">{t ? <><h2 className="font-display text-xl font-bold">{t.full_name}</h2><p className="mb-3 text-xs text-muted-foreground">{t.subjects.join("، ") || t.specialization || "—"} · {grades[t.id]?.join("، ") || "—"}</p><GradingHistory visits={mine} /></> : <p className="text-sm text-muted-foreground">اختر معلمًا لعرض سجل زياراته.</p>}</section>
  </div>;
}

function Report({ teachers, visits, name }: { teachers: Teacher[]; visits: GradingVisit[]; name: (id: string) => string }) {
  const s = useMemo(() => gradingSummary(teachers.map((t) => t.id), visits), [teachers, visits]);
  const rows = teachers.map((t) => { const mv = visits.filter((v) => v.teacher_id === t.id); return { t, last: s.latest.get(t.id), count: mv.length, pct: commitmentPct(mv), tr: trend(mv) }; });
  const stat = (l: string, v: string, c = "") => <div className="rounded-xl border border-border bg-card p-3 text-center"><div className={`text-2xl font-extrabold ${c}`}>{v}</div><div className="text-xs text-muted-foreground">{l}</div></div>;
  return <div className="space-y-4">
    <div className="no-print flex justify-end"><Button onClick={() => printPage()}><Printer />طباعة / تصدير PDF</Button></div>
    <style>{`@media print { body:has(.grading-print) * { visibility:hidden; } body:has(.grading-print) .grading-print, body:has(.grading-print) .grading-print *, body:has(.grading-print) #sultan-print-footer { visibility:visible; } body:has(.grading-print) .grading-print { position:absolute; top:0; right:0; width:100%; background:var(--print-paper); color:var(--print-ink); font-size:9pt; } .grading-print table { table-layout:fixed; } .grading-print td,.grading-print th { overflow-wrap:anywhere; } .grading-print tr { break-inside:avoid; } .grading-print thead { display:table-header-group; } .grading-print .overflow-x-auto { overflow:visible!important; } .grading-print .grading-stats { grid-template-columns:repeat(4,minmax(0,1fr)); } @page { size:A4 portrait; margin:12mm; } }`}</style>
    <div className="grading-print" data-school-stamp-target>
      <PrintHeader title="تقرير مستوى التزام المعلمين بتصحيح الكتب والواجبات" />
      <div className="grading-stats mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stat("تمت متابعتهم", `${n(s.followed)} من ${n(s.total)}`)}{stat("المتبقون", n(s.remaining), "text-gold")}
        {stat("نسبة الملتزمين", s.pct == null ? "—" : `${n(s.pct)}٪`, "text-primary")}{stat("يحتاجون متابعة", n(s.needsFollowup.length), "text-destructive")}
        {stat("ملتزم", n(s.committed), "text-status")}{stat("ملتزم جزئياً", n(s.partial), "text-gold")}{stat("غير ملتزم", n(s.not), "text-destructive")}{stat("إجمالي الزيارات", n(visits.length))}
      </div>
      {!!s.needsFollowup.length && <div className="mb-4 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm"><b>المعلمون الذين يحتاجون إلى متابعة:</b> {s.needsFollowup.map(name).join("، ")}</div>}
      <div className="overflow-x-auto"><table className="w-full min-w-[650px] border-collapse text-sm print:min-w-0">
        <thead><tr className="bg-muted">{["م", "المعلم", "المادة", "عدد الزيارات", "آخر زيارة", "آخر نتيجة", "نسبة الالتزام", "المقارنة"].map((h) => <th key={h} className="border border-border px-2 py-1.5 text-right">{h}</th>)}</tr></thead>
        <tbody>{rows.map(({ t, last, count, pct, tr }, i) => <tr key={t.id}><td className="border border-border px-2 py-1">{n(i + 1)}</td><td className="border border-border px-2 py-1">{t.full_name}</td><td className="border border-border px-2 py-1">{t.subjects.join("، ") || t.specialization}</td><td className="border border-border px-2 py-1 text-center">{n(count)}</td><td className="border border-border px-2 py-1">{last ? hijri(last.visit_date) : "لم تتم المتابعة"}</td><td className="border border-border px-2 py-1">{last ? <ResultBadge r={last.result} /> : "—"}</td><td className="border border-border px-2 py-1 text-center">{pct == null ? "—" : `${n(pct)}٪`}</td><td className="border border-border px-2 py-1">{tr == null ? "—" : tr > 0 ? "تحسّن" : tr < 0 ? "تراجع" : "ثابت"}</td></tr>)}</tbody>
      </table></div>
    </div>
  </div>;
}
