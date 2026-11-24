import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Award, Download, Loader2, Medal, Pencil, Printer, Search, Settings2, Sparkles, Trash2, X } from "lucide-react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { MyRecognition } from "@/components/self-views";
import { PrintHeader } from "@/components/print-header";
import { safePrint, printPage } from "@/lib/print";
import { DEFAULT_SETTINGS, evaluate, INDICATORS, iso, loadData, range, type Period, type Result, type Settings } from "@/lib/recognition";

export const Route = createFileRoute("/_authenticated/recognition")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher && !context.isStaff) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "التحفيز والتكريم | منصة السلطان المدرسية" },
      { name: "description", content: "نظام ذكي يحدد المعلمين المستحقين للتحفيز تلقائيًا من بيانات المنصة، مع سجل موحد للتكريم." },
      { property: "og:title", content: "التحفيز والتكريم | منصة السلطان المدرسية" },
      { property: "og:description", content: "المستحقون للتحفيز وسجل التكريم بشكل آلي." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (Route.useRouteContext().isAdmin ? <RecognitionPage /> : <MyRecognition />),
});

const KINDS: [string, ...string[]] = ["شكر وتقدير", "شهادة تميز", "هدية تحفيزية", "تكريم في الطابور", "أخرى"];
type Rec = { id: string; teacher_id: string; rec_date: string; reason: string; kind: string; notes: string };
type Tab = "due" | "log" | "rules";
const DAY = (v: string) => new Date(v + "T12:00:00").toLocaleDateString("ar-SA", { weekday: "long" });
const HIJ = (v: string) => new Date(v + "T12:00:00").toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" });
const GRE = (v: string) => new Date(v + "T12:00:00").toLocaleDateString("ar-EG", { day: "numeric", month: "numeric", year: "numeric" });
const daysAgo = (v: string) => Math.max(0, Math.round((Date.now() - new Date(v + "T12:00:00").getTime()) / 864e5));
const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30";

function RecognitionPage() {
  const [tab, setTab] = useState<Tab>("due");
  const [period, setPeriod] = useState<Period>("week");
  const [results, setResults] = useState<Result[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [recs, setRecs] = useState<Rec[]>([]);
  const [teachers, setTeachers] = useState<{ id: string; full_name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Partial<Rec> & { teacher_id: string } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [sortBy, setSortBy] = useState<"pct" | "disc">("pct");
  const [q, setQ] = useState(""); const [fT, setFT] = useState(""); const [fK, setFK] = useState(""); const [fFrom, setFFrom] = useState(""); const [fTo, setFTo] = useState("");
  const [printing, setPrinting] = useState(false);
  const [boardPrint, setBoardPrint] = useState(false);

  const [cFrom, setCFrom] = useState(""); const [cTo, setCTo] = useState("");
  async function refresh() {
    setLoading(true);
    const r = cFrom && cTo && cFrom <= cTo ? { from: cFrom, to: cTo } : range(period);
    const d = await loadData(r.from, r.to);
    setResults(evaluate(d)); setSettings(d.settings); setTeachers(d.teachers);
    const { data } = await supabase.from("recognitions").select("id, teacher_id, rec_date, reason, kind, notes").order("rec_date", { ascending: false });
    setRecs(data ?? []); setLoading(false);
  }
  useEffect(() => { refresh(); }, [period, cFrom, cTo]);
  useEffect(() => {
    let tm: ReturnType<typeof setTimeout> | undefined; const kick = () => { clearTimeout(tm); tm = setTimeout(() => void refresh(), 600); };
    const ch = supabase.channel("rec-discipline");
    for (const table of ["teacher_absences", "teacher_lateness"]) ch.on("postgres_changes", { event: "*", schema: "public", table }, kick);
    ch.subscribe(); window.addEventListener("focus", kick);
    return () => { void supabase.removeChannel(ch); window.removeEventListener("focus", kick); clearTimeout(tm); };
  }, [period, cFrom, cTo]);
  useEffect(() => { if (new URLSearchParams(location.search).get("autoprint") === "recognition") { setTab("log"); setTimeout(() => { setPrinting(true); setTimeout(() => printPage(), 600); }, 1200); } }, []);

  const name = (id: string) => teachers.find((t) => t.id === id)?.full_name ?? "—";
  const due = results.filter((r) => r.eligible);
  const shown = (showAll ? results : due).slice().sort((a, b) => sortBy === "disc" ? b.disc.total - a.disc.total || b.pct - a.pct : b.pct - a.pct);

  function openRecognize(r: Result) {
    if (r.recent && r.last && !window.confirm(`تم تكريم ${r.name} قبل ${daysAgo(r.last.rec_date)} يومًا (${r.last.kind}). هل تريد تكريمه مرة أخرى؟`)) return;
    setForm({ teacher_id: r.id, rec_date: iso(new Date()), reason: r.reason, kind: KINDS[0], notes: "" });
  }
  async function saveForm() {
    if (!form?.teacher_id || !form.reason?.trim()) { toast.error("اختر المعلم واكتب سبب التميز"); return; }
    const ind = results.find((r) => r.id === form.teacher_id)?.met.map((m) => m.key) ?? [];
    const row = { teacher_id: form.teacher_id, rec_date: form.rec_date || iso(new Date()), reason: form.reason, kind: form.kind || KINDS[0], notes: form.notes ?? "" };
    const { error } = form.id ? await supabase.from("recognitions").update(row).eq("id", form.id) : await supabase.from("recognitions").insert({ ...row, indicators: ind });
    if (error) { toast.error("تعذّر الحفظ"); return; }
    toast.success("تم حفظ التكريم 🎖️"); setForm(null); refresh();
  }
  async function del(id: string) { if (!window.confirm("حذف هذا السجل؟")) return; await supabase.from("recognitions").delete().eq("id", id); refresh(); }
  async function saveSettings(s: Settings) {
    setSettings(s);
    const { error } = await supabase.from("recognition_settings").upsert({ id: 1, ...s, updated_at: new Date().toISOString() });
    if (error) toast.error("تعذّر حفظ المعايير"); else { toast.success("تم حفظ المعايير"); refresh(); }
  }

  const filtered = useMemo(() => recs.filter((r) => (!fT || r.teacher_id === fT) && (!fK || r.kind === fK) && (!fFrom || r.rec_date >= fFrom) && (!fTo || r.rec_date <= fTo) && (!q || `${name(r.teacher_id)} ${r.reason} ${r.notes}`.includes(q))), [recs, fT, fK, fFrom, fTo, q, teachers]);
  function exportXlsx() {
    const ws = XLSX.utils.json_to_sheet(filtered.map((r) => ({ "اسم المعلم": name(r.teacher_id), "اليوم": DAY(r.rec_date), "التاريخ الهجري": HIJ(r.rec_date), "التاريخ الميلادي": r.rec_date, "سبب التميز": r.reason, "نوع التحفيز": r.kind, "الملاحظات": r.notes })));
    ws["!views"] = [{ RTL: true }] as never;
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "سجل التكريم"); XLSX.writeFile(wb, "سجل-التحفيز-والتكريم.xlsx");
  }
  function doPrint() { if (window.self !== window.top) return safePrint("recognition"); setPrinting(true); setTimeout(() => printPage(), 300); }
  useEffect(() => { const f = () => { setPrinting(false); setBoardPrint(false); }; window.addEventListener("afterprint", f); return () => window.removeEventListener("afterprint", f); }, []);

  if (boardPrint) return (
    <div dir="rtl" className="rc-print bg-print-paper p-6 text-print-ink">
      <style>{`@media print{@page{size:A4 landscape;margin:10mm}.no-print{display:none!important}} .rc-print table{width:100%;border-collapse:collapse;font-size:11px}.rc-print th,.rc-print td{border:1px solid var(--print-rule);padding:5px;text-align:center}.rc-print th{background:var(--royal-100)}`}</style>
      <div className="no-print mb-4 flex gap-2"><button onClick={() => setBoardPrint(false)} className="rounded-lg border px-4 py-2 text-sm">رجوع</button><button onClick={() => printPage()} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">طباعة</button></div>
      <PrintHeader title="تقرير الأداء والتقدير العام للمعلمين" sub={`الفترة: ${period === "day" ? "يومي" : period === "week" ? "أسبوعي" : "شهري"}`} />
      <table className="mt-3"><thead><tr><th>م</th><th>اسم المعلم</th><th>التقدير العام</th><th>الانضباط /٢٠٠</th><th>أيام الغياب (مساءلات)</th><th>ساعات التأخر / الهدر</th><th>نقاط المجتمعات</th><th>اكتمال الشواهد</th><th>مؤشرات التميز</th></tr></thead>
        <tbody>{results.map((r, i) => <tr key={r.id}><td>{i + 1}</td><td style={{ textAlign: "right" }}>{r.name}</td><td>{r.pct}٪</td><td>{r.disc.total} ({r.disc.pct}٪)</td><td>{r.accDays.toLocaleString("ar-SA", { useGrouping: false })}</td><td>{fmtMin(r.accMinutes)}</td><td>{r.plc.toLocaleString("ar-SA", { useGrouping: false })}</td><td>{r.evidence === null ? "—" : `${r.evidence}٪`}</td><td>{r.met.map((m) => m.badge).join("، ")}</td></tr>)}</tbody></table>
      <div className="mt-10 flex justify-end text-sm"><div className="text-center">مدير المدرسة<br /><br />الاسم: ........................ التوقيع: ................</div></div>
    </div>
  );
  if (printing) return (
    <div dir="rtl" className="rc-print bg-print-paper p-6 text-print-ink">
      <style>{`@media print{@page{size:A4 landscape;margin:10mm}.no-print{display:none!important}} .rc-print table{width:100%;border-collapse:collapse;font-size:11px;table-layout:fixed}.rc-print th,.rc-print td{border:1px solid var(--print-rule);padding:5px;vertical-align:top;overflow-wrap:break-word}.rc-print th{background:var(--royal-100)}`}</style>
      <div className="no-print mb-4 flex gap-2"><button onClick={() => setPrinting(false)} className="rounded-lg border px-4 py-2 text-sm">رجوع</button><button onClick={() => printPage()} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">طباعة</button></div>
      <PrintHeader title="سجل التحفيز والتكريم" />
      <table className="mt-3"><thead><tr><th style={{ width: "4%" }}>م</th><th style={{ width: "17%" }}>اسم المعلم</th><th style={{ width: "8%" }}>اليوم</th><th style={{ width: "15%" }}>التاريخ</th><th style={{ width: "28%" }}>سبب التميز</th><th style={{ width: "12%" }}>نوع التحفيز</th><th>الملاحظات</th></tr></thead>
        <tbody>{filtered.map((r, i) => <tr key={r.id}><td className="text-center">{i + 1}</td><td>{name(r.teacher_id)}</td><td>{DAY(r.rec_date)}</td><td>{HIJ(r.rec_date)}<br />{GRE(r.rec_date)}م</td><td>{r.reason}</td><td>{r.kind}</td><td>{r.notes}</td></tr>)}</tbody></table>
      <div className="mt-10 flex justify-end text-sm"><div className="text-center">مدير المدرسة<br /><br />الاسم: ........................ التوقيع: ................</div></div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-8">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border hover:bg-muted" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <Award className="h-6 w-6 text-accent" />
          <h1 className="font-display text-lg sm:text-xl">التحفيز والتكريم</h1>
          <Link to="/recognition/certificates" className="ms-auto flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-foreground shadow transition hover:-translate-y-0.5"><Award className="h-4 w-4" />شهادات الشكر والتقدير</Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-8">
        <div className="mb-5 grid grid-cols-3 gap-2 rounded-xl border border-border bg-muted/40 p-1">
          {([["due", "المستحقون للتحفيز", Medal], ["log", "سجل التكريم", Award], ["rules", "المعايير", Settings2]] as const).map(([k, l, I]) => (
            <button key={k} onClick={() => setTab(k)} className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs font-medium transition sm:text-sm ${tab === k ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}><I className="h-4 w-4" />{l}</button>
          ))}
        </div>

        {tab === "due" && (<>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {([["day", "يومي"], ["week", "أسبوعي"], ["month", "شهري"]] as const).map(([k, l]) => <button key={k} onClick={() => { setPeriod(k); setCFrom(""); setCTo(""); }} className={`rounded-full border px-4 py-1.5 text-sm transition ${period === k && !(cFrom && cTo) ? "border-accent bg-accent text-accent-foreground" : "border-border hover:bg-muted"}`}>{l}</button>)}
            <label className="flex items-center gap-1 text-sm">من <input type="date" value={cFrom} onChange={(e) => setCFrom(e.target.value)} className="rounded-lg border border-border bg-background px-2 py-1" /></label>
            <label className="flex items-center gap-1 text-sm">إلى <input type="date" value={cTo} onChange={(e) => setCTo(e.target.value)} className="rounded-lg border border-border bg-background px-2 py-1" /></label>
            <button onClick={() => { setBoardPrint(true); setTimeout(() => printPage(), 400); }} className="rounded-full border border-border px-4 py-1.5 text-sm hover:bg-muted">طباعة تقرير الأداء</button>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as "pct" | "disc")} className="ms-auto rounded-lg border border-border bg-background px-2 py-1 text-sm"><option value="pct">ترتيب: التقدير العام</option><option value="disc">ترتيب: الانضباط (الأعلى أولًا)</option></select>
            <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> عرض جميع المعلمين</label>
          </div>
          <div className="mb-5 grid grid-cols-3 gap-3">
            {[["المستحقون", due.length], ["كُرّموا مؤخرًا", due.filter((d) => d.recent).length], ["حد الاستحقاق", `${settings.threshold}٪`]].map(([l, v]) => <div key={l} className="rounded-xl border border-border bg-card p-3 text-center"><div className="text-xs text-muted-foreground">{l}</div><div className="mt-1 font-display text-2xl text-primary">{v}</div></div>)}
          </div>
          {loading ? <div className="grid place-items-center p-12"><Loader2 className="h-6 w-6 animate-spin" /></div> : shown.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground"><Sparkles className="mx-auto mb-2 h-6 w-6 text-accent" />لا يوجد مستحقون في هذه الفترة بعد. سيظهرون تلقائيًا عند تحقق المؤشرات.</div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((r) => (
                <div key={r.id} className={`group relative overflow-hidden rounded-2xl border bg-card p-5 transition hover:-translate-y-0.5 hover:shadow-lg ${r.eligible ? "border-accent/60" : "border-border"}`}>
                  {r.eligible && <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-l from-accent to-primary" />}
                  <div className="flex items-start gap-3">
                    <div className="relative grid h-16 w-16 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(var(--color-primary, var(--royal-700)) ${r.pct * 3.6}deg, var(--muted) 0)` }}>
                      <div className="grid h-12 w-12 place-items-center rounded-full bg-card font-display text-sm text-primary">{r.pct}٪</div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{r.name}</div>
                      {r.eligible && <div className="mt-0.5 text-xs font-medium text-primary">معلم يستحق التحفيز 🎖️</div>}
                      {r.recent && <span className="mt-1 inline-block rounded-full bg-muted px-2 py-0.5 text-[11px]">كُرّم مؤخرًا</span>}
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-lg border border-border bg-muted/40 px-2 py-1.5"><div className="text-muted-foreground">نقاط المجتمعات المنجزة</div><div className="font-display text-base font-bold text-primary">{r.plc.toLocaleString("ar-SA", { useGrouping: false })}</div></div>
                    <div className="rounded-lg border border-border bg-muted/40 px-2 py-1.5"><div className="text-muted-foreground">اكتمال شواهد الأداء</div><div className="font-display text-base font-bold text-primary">{r.evidence === null ? "—" : `${r.evidence.toLocaleString("ar-SA", { useGrouping: false })}٪`}</div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${r.evidence ?? 0}%` }} /></div></div>
                    <div className="col-span-2 rounded-lg border border-border bg-muted/40 px-2 py-1.5"><div className="flex justify-between text-muted-foreground"><span>مؤشر الانضباط</span><span>{r.disc.pct.toLocaleString("ar-SA", { useGrouping: false })}٪</span></div><div className={`font-display text-base font-bold ${r.disc.pct >= 85 ? "text-primary" : "text-destructive"}`}>{r.disc.total.toLocaleString("ar-SA", { useGrouping: false })} / ٢٠٠</div><div className="text-muted-foreground">الغياب {r.disc.absence.toLocaleString("ar-SA", { useGrouping: false })} · التأخر {r.disc.late.toLocaleString("ar-SA", { useGrouping: false })}</div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${r.disc.pct}%` }} /></div></div>
                    <div className="col-span-2 rounded-lg border border-border bg-muted/40 px-2 py-1.5"><div className="text-muted-foreground">المساءلات في الفترة</div><div className={`font-display text-sm font-bold ${r.accDays || r.accMinutes ? "text-destructive" : "text-primary"}`}>{r.accDays || r.accMinutes ? `غياب ${r.accDays.toLocaleString("ar-SA", { useGrouping: false })} يوم · تأخر ${fmtMin(r.accMinutes)}` : "لا توجد مساءلات"}</div></div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">{r.met.map((m) => <span key={m.key} className="rounded-full border border-primary/20 bg-primary/5 px-2 py-0.5 text-[11px] text-primary">{m.badge}</span>)}</div>
                  {r.reason && <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{r.reason}</p>}
                  <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-xs">
                    <span className="text-muted-foreground">{r.last ? `آخر تكريم: ${r.last.kind} · منذ ${daysAgo(r.last.rec_date)} يومًا` : "لم يُكرّم بعد"}</span>
                    <button onClick={() => openRecognize(r)} className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-primary-foreground transition hover:-translate-y-0.5"><Medal className="h-3.5 w-3.5" />تكريم الآن</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>)}

        {tab === "log" && (<>
          <div className="mb-4 grid gap-2 sm:grid-cols-6">
            <div className="relative sm:col-span-2"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم أو السبب" className={`${inp} pr-9`} /></div>
            <select value={fT} onChange={(e) => setFT(e.target.value)} className={inp}><option value="">كل المعلمين</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>
            <select value={fK} onChange={(e) => setFK(e.target.value)} className={inp}><option value="">كل الأنواع</option>{KINDS.map((k) => <option key={k}>{k}</option>)}</select>
            <input type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} className={inp} aria-label="من" />
            <input type="date" value={fTo} onChange={(e) => setFTo(e.target.value)} className={inp} aria-label="إلى" />
          </div>
          <div className="mb-4 flex flex-wrap gap-2">
            <button onClick={() => setForm({ teacher_id: "", rec_date: iso(new Date()), reason: "", kind: KINDS[0], notes: "" })} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground"><Medal className="h-4 w-4" />تكريم يدوي</button>
            <button onClick={doPrint} className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm"><Printer className="h-4 w-4" />طباعة</button>
            <button onClick={exportXlsx} className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm"><Download className="h-4 w-4" />تصدير Excel</button>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-primary text-primary-foreground"><tr>{["اسم المعلم", "اليوم", "التاريخ", "سبب التميز", "نوع التحفيز", "الملاحظات", ""].map((h) => <th key={h} className="p-3 text-right font-medium">{h}</th>)}</tr></thead>
              <tbody>{filtered.length === 0 ? <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">لا توجد سجلات</td></tr> : filtered.map((r) => (
                <tr key={r.id} className="border-t border-border even:bg-muted/30">
                  <td className="p-3 font-medium">{name(r.teacher_id)}</td><td className="p-3">{DAY(r.rec_date)}</td>
                  <td className="p-3 text-xs">{HIJ(r.rec_date)}<div className="text-muted-foreground">{r.rec_date}</div></td>
                  <td className="p-3 text-xs">{r.reason}</td><td className="p-3"><span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs">{r.kind}</span></td>
                  <td className="p-3 text-xs">{r.notes}</td>
                  <td className="p-3"><div className="flex gap-1"><button onClick={() => setForm(r)} aria-label="تعديل" className="rounded p-1.5 hover:bg-muted"><Pencil className="h-4 w-4" /></button><button onClick={() => del(r.id)} aria-label="حذف" className="rounded p-1.5 text-destructive hover:bg-muted"><Trash2 className="h-4 w-4" /></button></div></td>
                </tr>))}</tbody>
            </table>
          </div>
        </>)}

        {tab === "rules" && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="rounded-xl border border-border bg-card p-4 text-sm">حد الاستحقاق (٪)<input type="number" min={50} max={100} value={settings.threshold} onChange={(e) => setSettings({ ...settings, threshold: Number(e.target.value) })} className={`${inp} mt-2`} /></label>
              <label className="rounded-xl border border-border bg-card p-4 text-sm">مدة منع التكرار (أيام)<input type="number" min={0} max={180} value={settings.cooldown_days} onChange={(e) => setSettings({ ...settings, cooldown_days: Number(e.target.value) })} className={`${inp} mt-2`} /></label>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="mb-2 text-sm font-bold">قيم خصم مؤشر الانضباط</div>
              <div className="grid gap-3 sm:grid-cols-3">
                {([["excused_day", "خصم كل يوم غياب بعذر (نقطة)"], ["late_block_min", "كل كم دقيقة تأخر"], ["late_block_pts", "نقاط الخصم لكل كتلة تأخر"]] as const).map(([k, l]) => <label key={k} className="text-xs text-muted-foreground">{l}<input type="number" min={k === "late_block_min" ? 1 : 0} value={settings.discipline[k]} onChange={(e) => setSettings({ ...settings, discipline: { ...settings.discipline, [k]: Number(e.target.value) } })} className={`${inp} mt-1`} /></label>)}
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">الغياب بدون عذر يجعل نقاط الغياب صفرًا. الدرجة = الغياب (١٠٠) + التأخر (١٠٠) من ٢٠٠، ولا تقل عن صفر.</p>
            </div>
            <div className="divide-y divide-border rounded-2xl border border-border bg-card">
              {INDICATORS.map((i) => { const off = settings.disabled.includes(i.key); return (
                <div key={i.key} className="flex items-center gap-3 p-4">
                  <input type="checkbox" checked={!off} onChange={() => setSettings({ ...settings, disabled: off ? settings.disabled.filter((k) => k !== i.key) : [...settings.disabled, i.key] })} className="h-4 w-4" />
                  <div className={`flex-1 text-sm ${off ? "text-muted-foreground line-through" : ""}`}>{i.label}</div>
                  <span className="text-xs text-muted-foreground">الوزن</span>
                  <input type="number" min={0} max={10} value={settings.weights[i.key] ?? i.weight} onChange={(e) => setSettings({ ...settings, weights: { ...settings.weights, [i.key]: Number(e.target.value) } })} className="w-16 rounded-lg border border-border bg-background px-2 py-1 text-center text-sm" />
                </div>); })}
            </div>
            <p className="text-xs text-muted-foreground">يُستحق التحفيز عند بلوغ الحد وتحقيق ٣ مؤشرات متميزة على الأقل. المؤشر الذي لا تتوفر له بيانات في الفترة لا يُحسب ضد المعلم.</p>
            <button onClick={() => saveSettings(settings)} className="rounded-lg bg-primary px-5 py-2.5 text-sm text-primary-foreground">حفظ المعايير</button>
          </div>
        )}
      </main>

      {form && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-overlay sm:place-items-center" onClick={() => setForm(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg space-y-3 rounded-t-2xl bg-card p-5 sm:rounded-2xl">
            <div className="flex items-center"><h2 className="font-display text-lg">{form.id ? "تعديل التكريم" : "تكريم معلم 🎖️"}</h2><button onClick={() => setForm(null)} className="ms-auto rounded p-1 hover:bg-muted" aria-label="إغلاق"><X className="h-5 w-5" /></button></div>
            <select value={form.teacher_id} onChange={(e) => setForm({ ...form, teacher_id: e.target.value })} className={inp}><option value="">اختر المعلم</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>
            <div className="grid grid-cols-2 gap-2"><input type="date" value={form.rec_date} onChange={(e) => setForm({ ...form, rec_date: e.target.value })} className={inp} /><select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className={inp}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select></div>
            <textarea value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="سبب التميز" rows={3} className={inp} />
            <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="ملاحظات" rows={2} className={inp} />
            <button onClick={saveForm} className="w-full rounded-lg bg-primary py-2.5 text-sm text-primary-foreground">حفظ</button>
          </div>
        </div>
      )}
    </div>
  );
}

function fmtMin(m: number) { if (!m) return "٠"; const h = Math.floor(m / 60), r = m % 60; return [h ? `${h.toLocaleString("ar-SA", { useGrouping: false })} ساعة` : "", r ? `${r.toLocaleString("ar-SA", { useGrouping: false })} دقيقة` : ""].filter(Boolean).join(" و"); }
