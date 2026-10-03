import { printPage } from "@/lib/print";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import * as XLSX from "xlsx";
import {
  ArrowRight, BarChart3, BrainCircuit, ChevronLeft, ChevronRight, FileUp, Loader2, Printer, Save, Trash2, Trophy, X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import moeLogo from "@/assets/moe-official-logo.png";
import { ar, pdfToImages } from "@/lib/schedule-utils";
import { DEFAULT_CALENDAR, weekInfo, weekOrdinal, type Holiday, type SchoolCalendar } from "@/lib/school-weeks";
import { compareMadrasatiTeachers, extractMadrasatiReport, type CompareInsights, type ExtractedRow } from "@/lib/madrasati-ai.functions";

export const Route = createFileRoute("/_authenticated/madrasati_/analysis")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "التحليل الذكي لتقارير مدرستي | منصة السلطان الذكية" },
      { name: "description", content: "تحليل تقارير منصة مدرستي من ملفات PDF وExcel وتفريغها في سجل أسبوعي وشهري مع مقارنة المعلمين." },
      { property: "og:title", content: "التحليل الذكي لتقارير مدرستي" },
      { property: "og:description", content: "رفع التقارير الأسبوعية وتحليلها ودمجها وطباعتها ومقارنة أداء المعلمين." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AnalysisPage,
});

type Teacher = { id: string; full_name: string };
type Report = { id: string; week_start: string; file_name: string; summary: string; created_at: string };
type Row = { report_id: string; week_start: string; teacher_id: string | null; teacher_name: string; prep: number; homework: number; enrichment: number; exams: number; other: number };
const METRICS = [
  { key: "prep", label: "التحضير" },
  { key: "homework", label: "الواجبات" },
  { key: "enrichment", label: "الإثراءات" },
  { key: "exams", label: "الاختبارات" },
  { key: "other", label: "أعمال أخرى" },
] as const;
type MKey = (typeof METRICS)[number]["key"];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const sunday = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - x.getDay()); return x; };
const parseISO = (s: string) => { const [y = 1970, m = 1, dd = 1] = s.split("-").map(Number); return new Date(y, m - 1, dd); };
const addDays = (s: string, n: number) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
const gDate = (s: string) => parseISO(s).toLocaleDateString("ar-SA-u-ca-gregory", { day: "numeric", month: "short" });
const monthName = (m: string) => parseISO(`${m}-01`).toLocaleDateString("ar-SA-u-ca-gregory", { month: "long", year: "numeric" });
const total = (r: Record<MKey, number>) => METRICS.reduce((s, m) => s + (r[m.key] || 0), 0);

function AnalysisPage() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [cal, setCal] = useState<SchoolCalendar>(DEFAULT_CALENDAR);
  const [mode, setMode] = useState<"week" | "month" | "compare">("week");
  const [week, setWeek] = useState(() => iso(sunday(new Date())));
  const [month, setMonth] = useState(() => iso(new Date()).slice(0, 7));
  const [scope, setScope] = useState("all");
  const [reports, setReports] = useState<Report[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [draft, setDraft] = useState<{ file: string; summary: string; rows: ExtractedRow[] } | null>(null);
  const [insights, setInsights] = useState<CompareInsights | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const extract = useServerFn(extractMadrasatiReport);
  const compare = useServerFn(compareMadrasatiTeachers);

  useEffect(() => {
    void supabase.from("teachers").select("id, full_name").order("full_name").then(({ data }) => setTeachers(data ?? []));
    void supabase.from("school_calendar").select("first_week_start,total_weeks,holidays,second_semester_start,week_overrides").eq("id", 1).maybeSingle().then(({ data }) => {
      if (data) setCal({ first_week_start: data.first_week_start, total_weeks: data.total_weeks, holidays: (data.holidays as Holiday[]) ?? [], second_semester_start: data.second_semester_start, week_overrides: (data.week_overrides as SchoolCalendar["week_overrides"]) ?? {} });
    });
  }, []);

  const range = useMemo(() => {
    if (mode === "week") return { from: week, to: week };
    if (mode === "compare") return { from: "2000-01-01", to: "2999-12-31" };
    const first = parseISO(`${month}-01`);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    return { from: iso(sunday(first)), to: iso(last) };
  }, [mode, week, month]);

  const load = async () => {
    setLoading(true);
    setInsights(null);
    let rq = supabase.from("madrasati_reports").select("id, week_start, file_name, summary, created_at").gte("week_start", range.from).lte("week_start", range.to).order("week_start");
    let wq = supabase.from("madrasati_report_rows").select("report_id, week_start, teacher_id, teacher_name, prep, homework, enrichment, exams, other").gte("week_start", range.from).lte("week_start", range.to).limit(5000);
    if (mode === "month") {
      // أسابيع الشهر: التي يقع أحدها (الأحد) ضمن الشهر
      rq = rq.gte("week_start", `${month}-01`);
      wq = wq.gte("week_start", `${month}-01`);
    }
    const [r, w] = await Promise.all([rq, wq]);
    setReports(r.data ?? []);
    setRows((w.data ?? []) as Row[]);
    setLoading(false);
  };
  useEffect(() => { void load(); }, [range.from, range.to, mode]);

  // دمج كل الملفات المرفوعة في الفترة لكل معلم
  const merged = useMemo(() => {
    const m = new Map<string, { key: string; name: string; weeks: Set<string> } & Record<MKey, number>>();
    for (const r of rows) {
      const key = r.teacher_id ?? `n:${r.teacher_name}`;
      const name = teachers.find((t) => t.id === r.teacher_id)?.full_name ?? r.teacher_name;
      const cur = m.get(key) ?? { key, name, weeks: new Set<string>(), prep: 0, homework: 0, enrichment: 0, exams: 0, other: 0 };
      for (const x of METRICS) cur[x.key] += r[x.key] || 0;
      cur.weeks.add(r.week_start);
      m.set(key, cur);
    }
    return [...m.values()].sort((a, b) => total(b) - total(a));
  }, [rows, teachers]);

  const shown = scope === "all" ? merged : merged.filter((x) => x.key === scope);
  const maxTotal = Math.max(1, ...merged.map(total));
  const avg = merged.length ? merged.reduce((s, x) => s + total(x), 0) / merged.length : 0;
  const colTotals = METRICS.map((m) => merged.reduce((s, x) => s + x[m.key], 0));
  const weeksInRange = [...new Set(rows.map((r) => r.week_start))].sort();
  const selected = scope !== "all" ? merged.find((x) => x.key === scope) : null;
  const perWeek = (key: string) => weeksInRange.map((w) => {
    const acc: Record<MKey, number> = { prep: 0, homework: 0, enrichment: 0, exams: 0, other: 0 };
    for (const r of rows) if (r.week_start === w && (r.teacher_id ?? `n:${r.teacher_name}`) === key) for (const m of METRICS) acc[m.key] += r[m.key] || 0;
    return { week: w, ...acc };
  });

  const delta = (d: number | null) => d == null ? "—" : <span style={{ color: d > 0 ? "#15803d" : d < 0 ? "#b91c1c" : undefined, fontWeight: 700 }}>{d > 0 ? "▲ " : d < 0 ? "▼ " : ""}{ar(Math.abs(d))}</span>;
  const wInfo = weekInfo(cal, week);
  const weekLabel = (w: string) => { const i = weekInfo(cal, w); return i?.number ? `الأسبوع ${weekOrdinal(i.number)}` : gDate(w); };
  const periodLabel = mode === "week" ? `${wInfo?.number ? `الأسبوع ${weekOrdinal(wInfo.number)} · ` : ""}${gDate(week)} – ${gDate(addDays(week, 4))}` : mode === "compare" ? `مقارنة بين جميع الأسابيع المرفوعة (${ar(weeksInRange.length)} أسبوعًا)` : `شهر ${monthName(month)}`;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setErr(""); setBusy("جارٍ قراءة الملف وتحليله…");
    try {
      let payload: { text?: string; images?: string[] };
      if (/\.pdf$/i.test(f.name)) payload = { images: await pdfToImages(f, 8) };
      else {
        const wb = XLSX.read(await f.arrayBuffer());
        payload = { text: wb.SheetNames.map((n) => `### ${n}\n${XLSX.utils.sheet_to_csv(wb.Sheets[n]!)}`).join("\n\n") };
      }
      const res = await extract({ data: payload });
      setDraft({ file: f.name, summary: res.summary, rows: res.rows });
    } catch (x: any) {
      setErr(x?.message ?? "تعذّر تحليل الملف");
    } finally { setBusy(""); }
  }

  async function saveDraft() {
    if (!draft) return;
    setBusy("جارٍ الحفظ والدمج…"); setErr("");
    const { data: u } = await supabase.auth.getUser();
    const { data: rep, error } = await supabase.from("madrasati_reports").insert({ week_start: week, file_name: draft.file, summary: draft.summary, uploaded_by: u.user?.id ?? null }).select("id").single();
    if (error || !rep) { setErr("تعذّر الحفظ"); setBusy(""); return; }
    const { error: e2 } = await supabase.from("madrasati_report_rows").insert(draft.rows.map((r) => ({
      report_id: rep.id, week_start: week, teacher_id: r.teacherId, teacher_name: r.name, prep: r.prep, homework: r.homework, enrichment: r.enrichment, exams: r.exams, other: r.other, note: r.note,
    })));
    if (e2) setErr("تعذّر حفظ بعض السطور");
    setDraft(null); setBusy("");
    await load();
  }

  async function removeReport(id: string) {
    if (!confirm("حذف هذا الملف وبياناته من السجل؟")) return;
    await supabase.from("madrasati_reports").delete().eq("id", id);
    await load();
  }

  async function runCompare() {
    setBusy("جارٍ تحليل المقارنة…"); setErr("");
    try {
      setInsights(await compare({ data: { period: periodLabel, rows: merged.map((x) => ({ name: x.name, prep: x.prep, homework: x.homework, enrichment: x.enrichment, exams: x.exams, other: x.other })) } }));
    } catch (x: any) { setErr(x?.message ?? "تعذّر التحليل"); } finally { setBusy(""); }
  }

  const updDraft = (i: number, patch: Partial<ExtractedRow>) => setDraft((d) => d && { ...d, rows: d.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const btn = "inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-gold hover:text-gold disabled:opacity-50";

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <style>{`@media print{
        @page{size:A4 portrait;margin:10mm}
        body{color:#000!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .no-print{display:none!important}
        .print-only{display:block!important}
        .an-print{display:block!important;width:100%!important;background:#fff!important;color:#000!important}
        .an-print table{width:100%!important;table-layout:fixed!important;border-collapse:collapse!important;font-size:9px!important}
        .an-print th,.an-print td{border:1px solid #999!important;padding:1.5mm 1mm!important;text-align:center!important;overflow-wrap:anywhere!important}
        .an-print tr{break-inside:avoid}
      }`}</style>

      <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5 sm:px-8">
          <Link to="/madrasati" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="العودة إلى منصة مدرستي">
            <ArrowRight className="h-5 w-5" />
          </Link>
          <div className="text-sm text-muted-foreground">منصة مدرستي <span className="mx-1">/</span> <span className="font-medium text-foreground">التحليل الذكي</span></div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-16 pt-8 sm:px-8">
        <div className="no-print ds-rise mb-6 flex flex-wrap items-center gap-4">
          <div className="ds-glyph"><BrainCircuit className="h-6 w-6" /></div>
          <div className="min-w-0">
            <h1 className="font-display text-3xl">التحليل الذكي للتقارير</h1>
            <p className="mt-1 text-sm text-muted-foreground">ارفع تقرير منصة مدرستي (PDF أو Excel) أسبوعيًا، ويُفرَّغ ويُدمج في السجل تلقائيًا</p>
          </div>
          <button onClick={() => printPage()} className={`${btn} ms-auto`} disabled={!shown.length}><Printer className="h-4 w-4" /> طباعة</button>
        </div>

        {/* الفترة والنطاق */}
        <section className="no-print ds-card mb-5 flex flex-wrap items-center gap-3 p-4">
          <div className="flex rounded-lg border border-border p-1">
            {(["week", "month", "compare"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} className={`rounded-md px-3 py-1.5 text-sm transition ${mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-primary"}`}>{m === "week" ? "أسبوعي" : m === "month" ? "شهري" : "مقارنة الأسابيع"}</button>
            ))}
          </div>
          {mode === "week" ? (
            <div className="flex items-center gap-2">
              <button className={btn} onClick={() => setWeek(addDays(week, -7))} aria-label="الأسبوع السابق"><ChevronRight className="h-4 w-4" /></button>
              <span className="min-w-44 text-center text-sm font-medium">{periodLabel}</span>
              <button className={btn} onClick={() => setWeek(addDays(week, 7))} aria-label="الأسبوع التالي"><ChevronLeft className="h-4 w-4" /></button>
            </div>
          ) : mode === "compare" ? (
            <span className="text-sm font-medium">{periodLabel}</span>
          ) : (
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          )}
          <select value={scope} onChange={(e) => setScope(e.target.value)} className="ms-auto rounded-lg border border-border bg-background px-3 py-2 text-sm">
            <option value="all">جميع المعلمين</option>
            {merged.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
          </select>
        </section>

        {/* الرفع */}
        {mode === "week" && (
          <section className="no-print ds-card mb-5 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <input ref={fileRef} type="file" accept=".pdf,.xlsx,.xls,.csv" hidden onChange={onFile} />
              <button onClick={() => fileRef.current?.click()} disabled={!!busy} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:-translate-y-0.5 disabled:opacity-60">
                <FileUp className="h-4 w-4" /> رفع تقرير لهذا الأسبوع
              </button>
              <span className="text-xs text-muted-foreground">كل ملف جديد يُدمج مع ما سبق في نفس الأسبوع</span>
              {busy && <span className="flex items-center gap-1.5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> {busy}</span>}
            </div>
            {reports.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {reports.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-xs">
                    {r.file_name || "تقرير"}
                    <button onClick={() => removeReport(r.id)} className="text-muted-foreground hover:text-destructive" aria-label="حذف الملف"><Trash2 className="h-3.5 w-3.5" /></button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {busy && mode === "month" && <p className="no-print mb-3 flex items-center gap-1.5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> {busy}</p>}
        {err && <p className="no-print mb-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{err}</p>}

        {/* مراجعة نتيجة التحليل قبل الحفظ */}
        {draft && (
          <section className="no-print ds-card mb-6 border-gold/50 p-5">
            <div className="mb-3 flex items-center gap-2">
              <h2 className="font-display text-lg">راجع نتيجة التحليل: {draft.file}</h2>
              <button onClick={() => setDraft(null)} className="ms-auto text-muted-foreground hover:text-destructive" aria-label="إلغاء"><X className="h-5 w-5" /></button>
            </div>
            {draft.summary && <p className="mb-3 text-sm text-muted-foreground">{draft.summary}</p>}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead><tr className="text-muted-foreground"><th className="p-2 text-start">المعلم</th>{METRICS.map((m) => <th key={m.key} className="p-2">{m.label}</th>)}<th /></tr></thead>
                <tbody>
                  {draft.rows.map((r, i) => (
                    <tr key={i} className="border-t border-border">
                      <td className="p-2">
                        <select value={r.teacherId ?? ""} onChange={(e) => { const t = teachers.find((x) => x.id === e.target.value); updDraft(i, { teacherId: t?.id ?? null, name: t?.full_name ?? r.name }); }} className={`w-full rounded border bg-background px-2 py-1 ${r.teacherId ? "border-border" : "border-gold"}`}>
                          <option value="">{r.teacherId ? "—" : `غير مطابق: ${r.name}`}</option>
                          {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                        </select>
                      </td>
                      {METRICS.map((m) => (
                        <td key={m.key} className="p-1"><input type="number" min={0} value={r[m.key]} onChange={(e) => updDraft(i, { [m.key]: Math.max(0, Number(e.target.value) || 0) } as any)} className="w-16 rounded border border-border bg-background px-1 py-1 text-center" /></td>
                      ))}
                      <td><button onClick={() => setDraft((d) => d && { ...d, rows: d.rows.filter((_, j) => j !== i) })} className="text-muted-foreground hover:text-destructive" aria-label="حذف السطر"><Trash2 className="h-4 w-4" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button onClick={saveDraft} disabled={!!busy} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-60"><Save className="h-4 w-4" /> حفظ ودمج في سجل الأسبوع</button>
          </section>
        )}

        {loading ? (
          <div className="flex h-40 items-center justify-center text-muted-foreground no-print"><Loader2 className="me-2 h-5 w-5 animate-spin" /> جارٍ التحميل…</div>
        ) : !merged.length ? (
          <div className="ds-card no-print p-10 text-center text-sm text-muted-foreground">لا توجد تقارير محفوظة في هذه الفترة{mode === "week" ? " — ارفع أول تقرير" : ""}</div>
        ) : (
          <>
            {/* لوحة المقارنة */}
            {scope === "all" && (
              <section className="no-print ds-card mb-6 p-5">
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <BarChart3 className="h-5 w-5 text-gold" />
                  <h2 className="font-display text-lg">مقارنة المعلمين</h2>
                  <span className="text-xs text-muted-foreground">المتوسط: {ar(Math.round(avg))} عمل لكل معلم</span>
                  <button onClick={runCompare} disabled={!!busy} className={`${btn} ms-auto`}><BrainCircuit className="h-4 w-4" /> تحليل ذكي للمقارنة</button>
                </div>
                <div className="space-y-2">
                  {merged.map((x, i) => {
                    const t = total(x);
                    return (
                      <button key={x.key} onClick={() => setScope(x.key)} className="flex w-full items-center gap-3 text-start text-sm hover:text-primary">
                        <span className="w-6 text-center text-xs text-muted-foreground">{i < 3 ? <Trophy className={`mx-auto h-4 w-4 ${i === 0 ? "text-gold" : "text-muted-foreground"}`} /> : ar(i + 1)}</span>
                        <span className="w-40 truncate">{x.name}</span>
                        <span className="relative h-3 flex-1 overflow-hidden rounded-full bg-muted">
                          <span className={`absolute inset-y-0 right-0 rounded-full ${t >= avg ? "bg-primary" : "bg-gold"}`} style={{ width: `${(t / maxTotal) * 100}%` }} />
                        </span>
                        <span className="w-10 text-end font-medium">{ar(t)}</span>
                      </button>
                    );
                  })}
                </div>
                {insights && (
                  <div className="mt-5 grid gap-4 rounded-xl border border-gold/40 bg-gold/5 p-4 text-sm sm:grid-cols-2">
                    <p className="sm:col-span-2 leading-7">{insights.summary}</p>
                    {insights.strengths.length > 0 && <div><h3 className="mb-1 font-bold text-primary">نقاط القوة</h3><ul className="list-disc space-y-1 ps-5">{insights.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
                    {insights.tips.length > 0 && <div><h3 className="mb-1 font-bold text-primary">توصيات</h3><ul className="list-disc space-y-1 ps-5">{insights.tips.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
                    {insights.follow_up.length > 0 && <div className="sm:col-span-2"><h3 className="mb-1 font-bold text-gold">يحتاجون متابعة ودعمًا</h3><ul className="space-y-1">{insights.follow_up.map((f, i) => <li key={i}><b>{f.name}:</b> {f.reason}</li>)}</ul></div>}
                  </div>
                )}
              </section>
            )}

            {/* السجل القابل للطباعة */}
            <section className="an-print ds-card p-5">
              <div className="mb-4 hidden text-center print-only">
                <img src={moeLogo} alt="وزارة التعليم" className="mx-auto h-12 w-auto" />
                <h2 className="mt-1 text-base font-bold">سجل أعمال المعلمين على منصة مدرستي{selected ? ` — ${selected.name}` : ""}</h2>
                <p className="text-xs">{periodLabel}</p>
              </div>
              <h2 className="no-print mb-3 font-display text-lg">{selected ? `سجل ${selected.name}` : "السجل المدمج"} <span className="text-sm text-muted-foreground">· {periodLabel}</span></h2>
              <div className="overflow-x-auto">
                {selected ? (
                  <table className="w-full min-w-[560px] text-sm">
                    <thead><tr className="bg-muted/50"><th className="p-2">الأسبوع</th>{METRICS.map((m) => <th key={m.key} className="p-2">{m.label}</th>)}<th className="p-2">المجموع</th><th className="p-2">التغير عن الأسبوع السابق</th></tr></thead>
                    <tbody>
                      {perWeek(selected.key).map((w, i, arr) => (
                        <tr key={w.week} className="border-t border-border text-center"><td className="p-2">{weekLabel(w.week)}</td>{METRICS.map((m) => <td key={m.key} className="p-2">{ar(w[m.key])}</td>)}<td className="p-2 font-bold">{ar(total(w))}</td><td className="p-2">{delta(i ? total(w) - total(arr[i - 1]!) : null)}</td></tr>
                      ))}
                      <tr className="border-t-2 border-border bg-muted/40 text-center font-bold"><td className="p-2">الإجمالي</td>{METRICS.map((m) => <td key={m.key} className="p-2">{ar(selected[m.key])}</td>)}<td className="p-2">{ar(total(selected))}</td><td className="p-2">المتوسط: {ar(Math.round(total(selected) / Math.max(1, weeksInRange.length)))}</td></tr>
                    </tbody>
                  </table>
                ) : mode === "compare" ? (
                  <table className="w-full text-sm" style={{ minWidth: 300 + weeksInRange.length * 70 }}>
                    <thead><tr className="bg-muted/50"><th className="w-8 p-2">م</th><th className="p-2 text-start">المعلم</th>{weeksInRange.map((w) => <th key={w} className="p-2 text-xs">{weekLabel(w)}</th>)}<th className="p-2">المجموع</th><th className="p-2">المتوسط</th><th className="p-2">آخر تغير</th></tr></thead>
                    <tbody>
                      {shown.map((x, i) => {
                        const pw = perWeek(x.key).map(total);
                        const n = pw.length;
                        return (
                          <tr key={x.key} className="border-t border-border text-center"><td className="p-2">{ar(i + 1)}</td><td className="p-2 text-start">{x.name}</td>{pw.map((v, j) => <td key={j} className="p-2">{ar(v)}</td>)}<td className="p-2 font-bold">{ar(total(x))}</td><td className="p-2">{ar(Math.round(total(x) / Math.max(1, n)))}</td><td className="p-2">{delta(n > 1 ? pw[n - 1]! - pw[n - 2]! : null)}</td></tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full min-w-[640px] text-sm">
                    <thead><tr className="bg-muted/50"><th className="w-8 p-2">م</th><th className="p-2 text-start">المعلم</th>{METRICS.map((m) => <th key={m.key} className="p-2">{m.label}</th>)}<th className="p-2">المجموع</th></tr></thead>
                    <tbody>
                      {shown.map((x, i) => (
                        <tr key={x.key} className="border-t border-border text-center"><td className="p-2">{ar(i + 1)}</td><td className="p-2 text-start">{x.name}</td>{METRICS.map((m) => <td key={m.key} className="p-2">{ar(x[m.key])}</td>)}<td className="p-2 font-bold">{ar(total(x))}</td></tr>
                      ))}
                      <tr className="border-t-2 border-border bg-muted/40 text-center font-bold"><td className="p-2" colSpan={2}>الإجمالي</td>{colTotals.map((c, i) => <td key={i} className="p-2">{ar(c)}</td>)}<td className="p-2">{ar(colTotals.reduce((a, b) => a + b, 0))}</td></tr>
                    </tbody>
                  </table>
                )}
              </div>
              <div className="mt-8 hidden justify-between text-xs print-only">
                <span>وكيل الشؤون التعليمية: ....................</span>
                <span>مدير المدرسة: ....................</span>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
