import { printPage } from "@/lib/print";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BarChart3, BookOpen, CalendarCheck, CheckCheck, ChevronLeft, ChevronRight, ClipboardList, Eye, EyeOff, FileText, Loader2, Printer, Search, Star, X } from "lucide-react";
import { MyTeacherWork } from "@/components/self-views";
import { supabase } from "@/integrations/supabase/client";
import { IconTeacher } from "@/components/sultan-icons";
import { PrintHeader } from "@/components/print-header";
import { Button } from "@/components/ui/button";
import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { ar } from "@/lib/schedule-utils";
import { DEFAULT_CALENDAR, semesterOf, weekInfo, weekOrdinal, type Holiday, type SchoolCalendar } from "@/lib/school-weeks";

export const Route = createFileRoute("/_authenticated/teacher-work")({
  beforeLoad: async ({ context }) => {
    const { data: canFollow } = await supabase.rpc("can_view_daily_followup");
    if (!context.isAdmin && !context.isTeacher && !canFollow) throw redirect({ to: "/dashboard" });
    return { canFollow: Boolean(canFollow) };
  },
  head: () => ({
    meta: [
      { title: "أعمال المعلم | منصة السلطان المدرسية" },
      { name: "description", content: "متابعة الخطة الأسبوعية وتوزيع المنهج وأنشطة وأعمال المعلم بسلالم تقدير." },
      { property: "og:title", content: "أعمال المعلم | منصة السلطان المدرسية" },
      { property: "og:description", content: "متابعة الممارسات التعليمية للمعلمين أسبوعيًا." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => {
    const c = Route.useRouteContext();
    const navigate = useNavigate();
    if (c.isAdmin) return <TeacherWorkPage />;
    if (c.canFollow && !c.isTeacher) return <main dir="rtl" className="mx-auto max-w-6xl p-5"><Button asChild variant="outline"><Link to="/dashboard">الرئيسية</Link></Button><h1 className="my-5 font-display text-3xl">أعمال المعلم</h1><FunctionGrid label="وظائف أعمال المعلم"><FunctionCard icon={BookOpen} onClick={() => navigate({ to: "/teacher-work/grading", search: { tab: "new", teacher: "" } })}>متابعة تصحيح الكتب والواجبات</FunctionCard><FunctionCard icon={BookOpen} onClick={() => navigate({ to: "/teacher-work/diagnostics" })}>الاختبارات التشخيصية ونواتج التعلم</FunctionCard></FunctionGrid></main>;
    return <><div dir="rtl" className="mx-auto max-w-4xl px-5 pt-4">{c.canFollow && <Button asChild variant="outline"><Link to="/teacher-work/grading" search={{ tab: "new", teacher: "" }}>متابعة تصحيح الكتب والواجبات</Link></Button>} <Button asChild variant="outline"><Link to="/teacher-work/diagnostics">الاختبارات التشخيصية ونواتج التعلم</Link></Button></div><MyTeacherWork /></>;
  },
});

type Teacher = { id: string; full_name: string; specialization: string };
type Tab = "plan" | "curriculum" | "rubric" | DelTab;
type DelTab = "results" | "remedial" | "grades";
const DELIV: Record<DelTab, { label: string; title: string; items: { key: string; label: string }[] }> = {
  results: { label: "تسليم تحليل النتائج", title: "سجل تسليم تحليل النتائج", items: [{ key: "results_p1", label: "الفترة الأولى" }, { key: "results_p2", label: "الفترة الثانية" }] },
  remedial: { label: "تسليم الخطط العلاجية", title: "سجل تسليم الخطط العلاجية", items: [{ key: "remedial", label: "الخطط العلاجية" }] },
  grades: { label: "رصد الدرجات", title: "سجل رصد الدرجات", items: [{ key: "grades_p1", label: "الفترة الأولى" }, { key: "grades_p2", label: "الفترة الثانية" }] },
};
const DONE: Record<string, { label: string; cls: string }> = {
  done: { label: "تم التسليم", cls: "border-status/50 bg-status/15 text-status" },
  not: { label: "لم يتم التسليم", cls: "border-destructive/50 bg-destructive/10 text-destructive" },
};

const RUBRIC_ITEMS = [
  { key: "books", label: "الكتب المدرسية" },
  { key: "notebooks", label: "دفاتر الطلاب" },
  { key: "tasks", label: "المهام الأدائية" },
  { key: "grades", label: "سجل المتابعة والدرجات" },
  { key: "strategies", label: "استراتيجيات التدريس" },
  { key: "tech", label: "توظيف التقنية والوسائل" },
] as const;
const RUBRIC: { v: string; label: string; cls: string; pts: number }[] = [
  { v: "excellent", label: "ممتاز", cls: "border-status/50 bg-status/15 text-status", pts: 3 },
  { v: "vgood", label: "جيد جدًا", cls: "border-primary/40 bg-primary/10 text-primary", pts: 2 },
  { v: "good", label: "جيد", cls: "border-gold/50 bg-gold/15 text-gold", pts: 1 },
  { v: "none", label: "لا يوجد متابعة", cls: "border-destructive/50 bg-destructive/10 text-destructive", pts: 0 },
];
const PLAN: Record<string, { label: string; cls: string }> = {
  sent: { label: "أُرسلت", cls: "border-status/50 bg-status/15 text-status" },
  late: { label: "متأخرة", cls: "border-gold/50 bg-gold/15 text-gold" },
  not: { label: "لم تُرسل", cls: "border-destructive/50 bg-destructive/10 text-destructive" },
};
const PLAN_CYCLE = ["", "sent", "late", "not"];
const CURR: Record<string, { label: string; cls: string }> = {
  done: { label: "سُلِّم", cls: "border-status/50 bg-status/15 text-status" },
  not: { label: "لم يُسلَّم", cls: "border-destructive/50 bg-destructive/10 text-destructive" },
};
const EMPTY = "border-dashed border-border text-muted-foreground hover:border-primary hover:text-primary";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const sunday = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - x.getDay()); return x; };
const parseISO = (s: string) => { const [y = 1970, m = 1, dd = 1] = s.split("-").map(Number); return new Date(y, m - 1, dd); };
const addDays = (s: string, n: number) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
const gDate = (s: string) => parseISO(s).toLocaleDateString("ar-SA-u-ca-gregory", { day: "numeric", month: "short", year: "numeric" });
const hDate = (s: string) => new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long" }).format(parseISO(s));

function TeacherWorkPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("plan");
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [cal, setCal] = useState<SchoolCalendar>(DEFAULT_CALENDAR);
  const [week, setWeek] = useState(() => iso(sunday(new Date())));
  const [vals, setVals] = useState<Record<string, string>>({});
  const [disabled, setDisabled] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState("");
  const [stmt, setStmt] = useState<null | { kind: "plan" | "curriculum"; weeks: string[]; recs: Record<string, string> }>(null);
  const [stmtLoading, setStmtLoading] = useState(false);
  const [stmtMonth, setStmtMonth] = useState("");
  const [ana, setAna] = useState(false);

  async function openStatement(kind: "plan" | "curriculum") {
    setStmtLoading(true);
    const recs: Record<string, string> = {};
    const keys = new Set<string>();
    for (let from = 0; ; from += 1000) {
      const { data } = await supabase.from("teacher_work_records").select("teacher_id, period_key, value").eq("item", kind).range(from, from + 999);
      for (const r of data ?? []) {
        if (!r.value) continue;
        recs[`${r.teacher_id}|${r.period_key}`] = r.value;
        keys.add(r.period_key);
      }
      if (!data || data.length < 1000) break;
    }
    const weeks = kind === "plan"
      ? [...keys].filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort()
      : [`sem1-${cal.first_week_start}`, `sem2-${cal.first_week_start}`];
    setStmt({ kind, weeks, recs });
    setStmtLoading(false);
  }

  useEffect(() => {
    void supabase.from("teachers").select("id, full_name, specialization").order("full_name").then(({ data }) => setTeachers(data ?? []));
    void supabase.from("teacher_work_settings").select("disabled_items").eq("id", 1).maybeSingle().then(({ data }) => setDisabled((data?.disabled_items as string[]) ?? []));
    void supabase.from("school_calendar").select("first_week_start,total_weeks,holidays,second_semester_start,week_overrides").eq("id", 1).maybeSingle().then(({ data }) => {
      if (data) setCal({ first_week_start: data.first_week_start, total_weeks: data.total_weeks, holidays: (data.holidays as Holiday[]) ?? [], second_semester_start: data.second_semester_start, week_overrides: (data.week_overrides as SchoolCalendar["week_overrides"]) ?? {} });
    });
  }, []);

  const semKey = `sem${semesterOf(cal, week)}-${cal.first_week_start}`;
  const del = tab in DELIV ? DELIV[tab as DelTab] : null;
  const periodKey = tab === "curriculum" || del ? semKey : week;
  const items: string[] = del ? del.items.map((i) => i.key) : tab === "plan" ? ["plan"] : tab === "curriculum" ? ["curriculum"] : RUBRIC_ITEMS.map((i) => i.key);

  useEffect(() => {
    setLoading(true);
    void supabase.from("teacher_work_records").select("teacher_id, item, value").eq("period_key", periodKey).in("item", items).then(({ data }) => {
      const m: Record<string, string> = {};
      for (const r of data ?? []) m[`${r.teacher_id}|${r.item}`] = r.value;
      setVals(m);
      setLoading(false);
    });
  }, [periodKey, tab]);

  async function save(rows: { teacher_id: string; item: string; value: string }[]) {
    setVals((p) => { const n = { ...p }; for (const r of rows) n[`${r.teacher_id}|${r.item}`] = r.value; return n; });
    setSaving(true);
    const { data: u } = await supabase.auth.getUser();
    await supabase.from("teacher_work_records").upsert(rows.map((r) => ({ ...r, period_key: periodKey, updated_by: u.user?.id ?? null, updated_at: new Date().toISOString() })), { onConflict: "period_key,teacher_id,item" });
    setSaving(false);
  }

  async function toggleItem(key: string) {
    const next = disabled.includes(key) ? disabled.filter((k) => k !== key) : [...disabled, key];
    setDisabled(next);
    await supabase.from("teacher_work_settings").upsert({ id: 1, disabled_items: next, updated_at: new Date().toISOString() });
  }

  const [solo, setSolo] = useState<null | { t: Teacher; recs: Record<string, string> }>(null);
  useEffect(() => { const f = () => setSolo(null); window.addEventListener("afterprint", f); return () => window.removeEventListener("afterprint", f); }, []);
  async function printSolo(t: Teacher) {
    const { data } = await supabase.from("teacher_work_records").select("item, value, period_key").eq("teacher_id", t.id).in("period_key", [week, semKey]);
    const recs: Record<string, string> = {};
    for (const r of data ?? []) if ((r.item === "curriculum") === (r.period_key === semKey)) recs[r.item] = r.value;
    setSolo({ t, recs });
    setTimeout(() => printPage(), 300);
  }

  const list = useMemo(() => teachers.filter((t) => !q || t.full_name.includes(q) || t.specialization.includes(q)), [teachers, q]);
  const v = (tid: string, item: string) => vals[`${tid}|${item}`] ?? "";
  const activeRubric = RUBRIC_ITEMS.filter((i) => !disabled.includes(i.key));

  const stat = (item: string, val: string) => teachers.filter((t) => v(t.id, item) === val).length;
  const rubricScore = (tid: string) => {
    const got = activeRubric.map((i) => RUBRIC.find((r) => r.v === v(tid, i.key))).filter(Boolean) as typeof RUBRIC;
    return got.length ? Math.round((got.reduce((s, r) => s + r.pts, 0) / (got.length * 3)) * 100) : null;
  };

  const wInfo = weekInfo(cal, week);
  const weekTitle = wInfo?.number ? `الأسبوع ${weekOrdinal(wInfo.number)}` : wInfo?.holiday ? `إجازة: ${wInfo.holiday}` : "خارج التقويم الدراسي";
  const semTitle = `الفصل الدراسي ${semesterOf(cal, week) === 2 ? "الثاني" : "الأول"}`;
  const title = del ? del.title : tab === "plan" ? "متابعة إرسال الخطة الأسبوعية" : tab === "curriculum" ? "متابعة تسليم توزيع المنهج" : "متابعة أنشطة وأعمال المعلم";

  const tabBtn = (k: Tab, label: string, Icon: typeof BookOpen) => (
    <FunctionCard active={tab === k} icon={Icon} axis="التعليم" onClick={() => setTab(k)}>{label}</FunctionCard>
  );
  const chip = (cls: string, label: string, onClick: () => void, title?: string) => (
    <button onClick={onClick} title={title} className={`min-w-24 rounded-full border px-3 py-1.5 text-xs font-bold transition-all duration-200 hover:-translate-y-0.5 ${cls}`}>{label}</button>
  );
  const navBtn = "grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition hover:border-gold hover:text-gold";

  const printStyle = <style>{`.tw-print{display:block!important;align-items:initial!important}
      @media print{
        @page{size:A4 landscape;margin:8mm}
        body{color:var(--print-ink)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .no-print{display:none!important}
        .print-only{display:block!important}
        .tw-print{border:none!important;box-shadow:none!important;padding:0!important;background:var(--print-paper)!important}
        html,body{background:var(--print-paper)!important}
        .min-h-screen{min-height:0!important;background:var(--print-paper)!important}
        main{padding:0!important;max-width:none!important;margin:0!important}
        .tw-print{border-radius:0!important;overflow:visible!important}
        .tw-print::before,.tw-print::after{display:none!important}
        .tw-print table{width:100%!important;min-width:0!important;table-layout:fixed!important;border-collapse:collapse!important;font-size:9px!important}
        .tw-print td button,.tw-print td span{font-size:9px!important;font-weight:600!important}
        .tw-sign{break-inside:avoid;margin-top:4mm!important;font-size:8pt!important}
        .tw-print th,.tw-print td{border:1px solid var(--border)!important;padding:.55mm .8mm!important;line-height:1.05!important;text-align:center!important;overflow-wrap:anywhere!important}
        .tw-print td button{border:none!important;background:none!important;padding:0!important;min-width:0!important;color:var(--print-ink)!important}
        .tw-print tr{break-inside:avoid}
        .tw-print thead{display:table-header-group}
        .tw-print .overflow-x-auto{overflow:visible!important}
        .tw-print .text-muted-foreground{color:var(--print-ink)!important}
        .tw-print thead tr{background:var(--royal-100)!important}
        .tw-print .ph-logo{height:64px!important;max-width:145px!important}
      }`}</style>;

  if (ana) {
    const rows = teachers.map((t) => {
      const got = activeRubric.map((i) => v(t.id, i.key)).filter((x) => RUBRIC.some((r) => r.v === x));
      const c = (k: string) => got.filter((x) => x === k).length;
      const n = got.length;
      const pct = (x: number) => (n ? Math.round((x / n) * 100) : 0);
      return { t, n, ex: c("excellent"), vg: c("vgood"), gd: c("good"), no: c("none"), exP: pct(c("excellent")), gdP: pct(c("vgood") + c("good")), score: rubricScore(t.id) };
    });
    const tot = rows.reduce((a, r) => ({ n: a.n + r.n, ex: a.ex + r.ex, vg: a.vg + r.vg, gd: a.gd + r.gd, no: a.no + r.no }), { n: 0, ex: 0, vg: 0, gd: 0, no: 0 });
    const tp = (x: number) => (tot.n ? Math.round((x / tot.n) * 100) : 0);
    return (
      <div className="min-h-screen bg-background" dir="rtl">
        {printStyle}
        <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
            <button onClick={() => setAna(false)} className={navBtn} aria-label="إغلاق التحليل"><X className="h-5 w-5" /></button>
            <button onClick={() => setWeek(addDays(week, -7))} className={navBtn} aria-label="الأسبوع السابق"><ChevronRight className="h-5 w-5" /></button>
            <div className="text-sm font-medium">{weekTitle}</div>
            <button onClick={() => setWeek(addDays(week, 7))} className={navBtn} aria-label="الأسبوع التالي"><ChevronLeft className="h-5 w-5" /></button>
            <button onClick={() => printPage()} className="ms-auto inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:-translate-y-0.5"><Printer className="h-4 w-4" /> طباعة التقرير</button>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
          <div className="no-print mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[["عدد التقييمات", ar(tot.n)], ["نسبة الممتاز", `${ar(tp(tot.ex))}٪`], ["نسبة الجيد (جيد جدًا + جيد)", `${ar(tp(tot.vg + tot.gd))}٪`], ["لا يوجد متابعة", `${ar(tp(tot.no))}٪`]].map(([l, x]) => (
              <div key={l} className="ds-card p-4 text-center"><div className="text-xs text-muted-foreground">{l}</div><div className="mt-1 font-display text-2xl text-primary">{x}</div></div>
            ))}
          </div>
          <section className="tw-print ds-card overflow-x-auto bg-print-paper p-5 text-print-ink">
            <div className="text-center">
              <PrintHeader title="تقرير تحليل ممارسات التعليم الأسبوعي" />
              <p className="mb-3 text-xs">{weekTitle} · {gDate(week)} – {gDate(addDays(week, 4))} · البنود: {activeRubric.map((i) => i.label).join("، ")}</p>
            </div>
            {loading ? <div className="grid place-items-center p-8"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
              <table className="w-full text-sm" style={{ minWidth: 760, tableLayout: "fixed" }}>
                <thead>
                  <tr className="bg-muted/50">
                    <th style={{ width: 30 }} className="p-2">م</th>
                    <th style={{ width: 170 }} className="p-2 text-start">المعلم</th>
                    {["عدد التقييمات", "ممتاز", "جيد جدًا", "جيد", "لا يوجد", "نسبة الممتاز", "نسبة الجيد", "الأداء العام"].map((h) => <th key={h} className="p-1 text-[11px]">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, idx) => (
                    <tr key={r.t.id} className="border-t border-border">
                      <td className="p-1.5 text-center">{ar(idx + 1)}</td>
                      <td className="p-1.5 text-start font-medium">{r.t.full_name}</td>
                      <td className="p-1 text-center">{ar(r.n)}</td>
                      <td className="p-1 text-center">{ar(r.ex)}</td>
                      <td className="p-1 text-center">{ar(r.vg)}</td>
                      <td className="p-1 text-center">{ar(r.gd)}</td>
                      <td className="p-1 text-center">{ar(r.no)}</td>
                      <td className="p-1 text-center font-bold" style={{ color: "var(--success)" }}>{r.n ? `${ar(r.exP)}٪` : "—"}</td>
                      <td className="p-1 text-center font-bold" style={{ color: "var(--royal-700)" }}>{r.n ? `${ar(r.gdP)}٪` : "—"}</td>
                      <td className="p-1 text-center font-bold">{r.score == null ? "—" : `${ar(r.score)}٪${r.score >= 85 ? " ★" : ""}`}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-border bg-muted/40 font-bold">
                    <td className="p-1.5" colSpan={2}>الإجمالي</td>
                    <td className="p-1 text-center">{ar(tot.n)}</td>
                    <td className="p-1 text-center">{ar(tot.ex)}</td>
                    <td className="p-1 text-center">{ar(tot.vg)}</td>
                    <td className="p-1 text-center">{ar(tot.gd)}</td>
                    <td className="p-1 text-center">{ar(tot.no)}</td>
                    <td className="p-1 text-center">{ar(tp(tot.ex))}٪</td>
                    <td className="p-1 text-center">{ar(tp(tot.vg + tot.gd))}٪</td>
                    <td className="p-1 text-center">—</td>
                  </tr>
                </tbody>
              </table>
            )}
            <p className="mt-3 text-[11px]">نسبة الممتاز = تقديرات «ممتاز» ÷ عدد التقييمات · نسبة الجيد = «جيد جدًا» + «جيد» ÷ عدد التقييمات · ★ أداء عام ٨٥٪ فأكثر.</p>
            <div className="tw-sign mt-8 flex justify-between px-4 text-xs">
              <span>المسؤول عن المتابعة: ....................</span>
              <span>مدير المدرسة: ....................</span>
            </div>
          </section>
        </main>
      </div>
    );
  }

  if (stmt) {
    const isPlan = stmt.kind === "plan";
    const monthOf = (k: string) => new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { month: "long", year: "numeric" }).format(parseISO(k));
    const months = isPlan ? [...new Set(stmt.weeks.map(monthOf))] : [];
    const monthWeeks = (m: string) => stmt.weeks.filter((k) => monthOf(k) === m);
    const groups: { title: string; weeks: string[] }[] = !isPlan || stmtMonth === ""
      ? [{ title: "", weeks: stmt.weeks }]
      : stmtMonth === "*" ? months.map((m) => ({ title: m, weeks: monthWeeks(m) })) : [{ title: stmtMonth, weeks: monthWeeks(stmtMonth) }];
    const st = (tid: string, k: string) => stmt.recs[`${tid}|${k}`] ?? "";
    const SYM: Record<string, { t: string; c: string }> = isPlan
      ? { sent: { t: "✓", c: "var(--success)" }, late: { t: "ت", c: "var(--royal-700)" }, not: { t: "✗", c: "var(--danger)" } }
      : { done: { t: "✓", c: "var(--success)" }, not: { t: "✗", c: "var(--danger)" } };
    const goodKey = isPlan ? "sent" : "done";
    const head = (k: string, i: number) => {
      if (!isPlan) return { top: k.startsWith("sem2") ? "الفصل الثاني" : "الفصل الأول", sub: "" };
      const n = weekInfo(cal, k)?.number;
      const d = parseISO(k);
      return { top: ar(n ?? i + 1), sub: `${ar(d.getDate())}/${ar(d.getMonth() + 1)}` };
    };
    return (
      <div className="min-h-screen bg-background" dir="rtl">
        {printStyle}
        <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
            <button onClick={() => setStmt(null)} className={navBtn} aria-label="إغلاق البيان"><X className="h-5 w-5" /></button>
            <div className="text-sm font-medium">معاينة البيان قبل الطباعة</div>
            {isPlan && months.length > 0 && (
              <select value={stmtMonth} onChange={(e) => setStmtMonth(e.target.value)} className="rounded-lg border border-border bg-card px-2 py-2 text-sm" aria-label="اختيار الشهر">
                <option value="">كل الأسابيع</option>
                <option value="*">شهريًا (كل شهر في صفحة)</option>
                {months.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            )}
            <button onClick={() => printPage()} className="ms-auto inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:-translate-y-0.5"><Printer className="h-4 w-4" /> طباعة البيان</button>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
          {groups.map((g, gi) => (
          <section key={gi} style={gi ? { breakBefore: "page" } : undefined} className="mb-6 tw-print ds-card overflow-x-auto bg-print-paper p-5 text-print-ink">
           <div className="w-full">
            <div className="text-center">
              <PrintHeader title={isPlan ? "بيان متابعة إرسال الخطة الأسبوعية" : "بيان تسليم توزيع المنهج"} />
              <p className="mb-3 text-xs">
                {isPlan ? `${g.title ? `شهر ${g.title} · ` : ""}الأسابيع المعتمدة: ${ar(g.weeks.length)} أسبوعًا` : "الفصلان الدراسيان الأول والثاني"}
              </p>
            </div>
            {isPlan && g.weeks.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">لا توجد أسابيع معتمدة بعد. أشّر على الخطة لأسبوع واحد على الأقل ثم أعد المحاولة.</p>
            ) : (
              <table className="w-full text-sm" style={{ minWidth: isPlan ? Math.max(640, 220 + g.weeks.length * 34) : 480, tableLayout: "fixed" }}>
                <thead>
                  <tr className="bg-muted/50">
                    <th style={{ width: 30 }} className="p-2">م</th>
                    <th style={{ width: isPlan ? 150 : 220 }} className="p-2 text-start">المعلم</th>
                    {g.weeks.map((k, i) => { const h = head(k, i); return <th key={k} className="p-1 text-[11px]">{h.top}{h.sub && <span className="block text-[9px] font-normal">{h.sub}</span>}</th>; })}
                    {isPlan ? (
                      <>
                        <th style={{ width: 44 }} className="p-1 text-[11px]">أُرسلت</th>
                        <th style={{ width: 44 }} className="p-1 text-[11px]">متأخرة</th>
                        <th style={{ width: 44 }} className="p-1 text-[11px]">لم تُرسل</th>
                        <th style={{ width: 48 }} className="p-1 text-[11px]">النسبة</th>
                      </>
                    ) : <th style={{ width: 90 }} className="p-1 text-[11px]">الحالة</th>}
                  </tr>
                </thead>
                <tbody>
                  {teachers.map((t, idx) => {
                    const cnt = (val: string) => g.weeks.filter((k) => st(t.id, k) === val).length;
                    const pct = g.weeks.length ? Math.round((cnt(goodKey) / g.weeks.length) * 100) : 0;
                    return (
                      <tr key={t.id} className="border-t border-border">
                        <td className="p-1.5 text-center">{ar(idx + 1)}</td>
                        <td className="p-1.5 text-start font-medium">{t.full_name}</td>
                        {g.weeks.map((k) => { const x = SYM[st(t.id, k)]; return <td key={k} className="p-1 text-center font-bold" style={{ color: x?.c }}>{x?.t ?? "—"}</td>; })}
                        {isPlan ? (
                          <>
                            <td className="p-1 text-center">{ar(cnt("sent"))}</td>
                            <td className="p-1 text-center">{ar(cnt("late"))}</td>
                            <td className="p-1 text-center">{ar(cnt("not"))}</td>
                            <td className="p-1 text-center font-bold">{ar(pct)}٪</td>
                          </>
                        ) : (
                          <td className="p-1 text-center font-bold" style={{ color: cnt("done") === g.weeks.length ? "var(--success)" : cnt("not") ? "var(--danger)" : undefined }}>
                            {cnt("done") === g.weeks.length ? "سلّم الفصلين" : cnt("done") ? "سلّم فصلًا واحدًا" : cnt("not") ? "لم يُسلّم" : "لم يُرصد"}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <p className="mt-3 text-[11px]">
              {isPlan ? "المفتاح: ✓ أُرسلت · ت متأخرة · ✗ لم تُرسل · — لم يُرصد. الأرقام أعلى الجدول هي أرقام الأسابيع الدراسية وتحتها تاريخ بداية الأسبوع." : "المفتاح: ✓ سُلِّم · ✗ لم يُسلَّم · — لم يُرصد."}
            </p>
            <div className="tw-sign mt-8 flex justify-between px-4 text-xs">
              <span>المسؤول عن المتابعة: ....................</span>
              <span>مدير المدرسة: ....................</span>
            </div>
           </div>
          </section>
          ))}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      {printStyle}

      <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto grid min-h-16 max-w-6xl grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-5 py-3 sm:flex sm:px-8">
          <Link to="/dashboard" className={navBtn} aria-label="العودة إلى الرئيسية"><ArrowRight className="h-5 w-5" /></Link>
          <div className="min-w-0 text-sm text-muted-foreground">الرئيسية <span className="mx-1">/</span> <span className="font-medium text-foreground">أعمال المعلم</span></div>
          {saving && <span className="ms-auto flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> جارٍ الحفظ…</span>}
          <Link to="/teacher-work/results" className={`${saving ? "" : "ms-auto"} inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-bold text-primary-foreground`}><BarChart3 className="h-4 w-4" /> تحليل النتائج</Link>
          <Link to="/teacher-work/curriculum" className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-gold/60 bg-gold/10 px-3 text-sm font-bold text-foreground hover:bg-gold/20"><BookOpen className="h-4 w-4 text-gold" /> متابعة تنفيذ المنهج</Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
        <div className="no-print ds-rise mb-6 flex flex-wrap items-center gap-4">
          <div className="ds-glyph"><IconTeacher className="h-6 w-6" /></div>
          <div>
            <h1 className="font-display text-3xl sm:text-4xl">أعمال المعلم</h1>
            <p className="mt-1 text-sm text-muted-foreground">متابعة الممارسات التعليمية أسبوعيًا</p>
          </div>
          {tab === "plan" && <Button onClick={() => printPage()} className="ms-auto"><Printer />طباعة تقرير الأسبوع</Button>}
        </div>

        <FunctionGrid label="وظائف أعمال المعلم" className="no-print mb-5">
          <FunctionCard icon={BookOpen} axis="التعليم" onClick={() => navigate({ to: "/teacher-work/grading", search: { tab: "new", teacher: "" } })}>متابعة تصحيح الكتب والواجبات</FunctionCard>
          {tabBtn("plan", "الخطة الأسبوعية", CalendarCheck)}
          {tabBtn("curriculum", "توزيع المنهج", BookOpen)}
          {(Object.keys(DELIV) as DelTab[]).map((k) => <span key={k} className="contents">{tabBtn(k, DELIV[k].label, FileText)}</span>)}
          {tabBtn("rubric", "أنشطة وأعمال المعلم", ClipboardList)}
          <FunctionCard icon={BookOpen} axis="التعليم" onClick={() => navigate({ to: "/teacher-work/diagnostics" })}>الاختبارات التشخيصية ونواتج التعلم</FunctionCard>
        </FunctionGrid>

        {/* الفترة */}
        <section className="no-print ds-card mb-5 flex flex-wrap items-center gap-3 p-4">
          {tab === "curriculum" || del ? (
            <div><div className="font-display text-base font-bold text-gold">{semTitle}</div><div className="text-xs text-muted-foreground">يُتابع التسليم مرة لكل فصل دراسي</div></div>
          ) : (
            <>
              <button className={navBtn} onClick={() => setWeek(addDays(week, -7))} aria-label="الأسبوع السابق"><ChevronRight className="h-4 w-4" /></button>
              <div className="min-w-48 text-center">
                <div className="font-display text-base font-bold text-gold">{weekTitle}</div>
                <div className="text-xs text-muted-foreground">{gDate(week)} – {gDate(addDays(week, 4))} · {hDate(week)}هـ</div>
              </div>
              <button className={navBtn} onClick={() => setWeek(addDays(week, 7))} aria-label="الأسبوع التالي"><ChevronLeft className="h-4 w-4" /></button>
              <button onClick={() => setWeek(iso(sunday(new Date())))} className="rounded-lg border border-border px-3 py-2 text-xs text-primary hover:border-gold">الأسبوع الحالي</button>
              {tab === "plan" && <button onClick={() => printPage()} className="inline-flex items-center gap-1.5 rounded-lg border border-gold/60 bg-gold/10 px-3 py-2 text-xs font-medium text-gold hover:-translate-y-0.5 transition"><Printer className="h-3.5 w-3.5" /> طباعة الخطة الأسبوعية</button>}
            </>
          )}
          <label className="relative ms-auto">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث عن معلم" className="w-48 rounded-lg border border-border bg-background py-2 pe-3 ps-9 text-sm" />
          </label>
        </section>

        {/* أدوات سريعة وإحصاء */}
        <section className="no-print mb-5 flex flex-wrap items-center gap-2">
          {tab === "plan" && (
            <>
              <button onClick={() => save(teachers.map((t) => ({ teacher_id: t.id, item: "plan", value: "sent" })))} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:-translate-y-0.5 transition"><CheckCheck className="h-4 w-4" /> تأشير الكل: أُرسلت</button>
              <span className="text-xs text-muted-foreground">ثم اضغط على من لم يُرسل لتغيير حالته</span>
              <button onClick={() => openStatement("plan")} disabled={stmtLoading} className="inline-flex items-center gap-2 rounded-lg border border-gold/60 bg-gold/10 px-4 py-2.5 text-sm font-medium text-gold transition hover:-translate-y-0.5 disabled:opacity-60">{stmtLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} طباعة بيان الخطة (كل الأسابيع المعتمدة)</button>
              <span className="ms-auto flex gap-2 text-xs">
                {Object.entries(PLAN).map(([k, p]) => <span key={k} className={`rounded-full border px-3 py-1 ${p.cls}`}>{p.label}: {ar(stat("plan", k))}</span>)}
              </span>
            </>
          )}
          {tab === "curriculum" && (
            <>
              <button onClick={() => save(teachers.map((t) => ({ teacher_id: t.id, item: "curriculum", value: "done" })))} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:-translate-y-0.5 transition"><CheckCheck className="h-4 w-4" /> تأشير الكل: سُلِّم</button>
              <span className="text-xs text-muted-foreground">ثم اضغط على من لم يُسلّم</span>
              <button onClick={() => openStatement("curriculum")} disabled={stmtLoading} className="inline-flex items-center gap-2 rounded-lg border border-gold/60 bg-gold/10 px-4 py-2.5 text-sm font-medium text-gold transition hover:-translate-y-0.5 disabled:opacity-60">{stmtLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} طباعة بيان تسليم توزيع المنهج</button>
              <span className="ms-auto flex gap-2 text-xs">
                {Object.entries(CURR).map(([k, p]) => <span key={k} className={`rounded-full border px-3 py-1 ${p.cls}`}>{p.label}: {ar(stat("curriculum", k))}</span>)}
              </span>
            </>
          )}
          {del && (
            <>
              {del.items.map((i) => <button key={i.key} onClick={() => save(teachers.map((t) => ({ teacher_id: t.id, item: i.key, value: "done" })))} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:-translate-y-0.5 transition"><CheckCheck className="h-4 w-4" /> تأشير الكل: تم التسليم{del.items.length > 1 ? ` (${i.label})` : ""}</button>)}
              <span className="text-xs text-muted-foreground">أو اضغط عند اسم المعلم للتأشير الفردي</span>
              <button onClick={() => printPage()} className="inline-flex items-center gap-2 rounded-lg border border-gold/60 bg-gold/10 px-4 py-2.5 text-sm font-medium text-gold transition hover:-translate-y-0.5"><Printer className="h-4 w-4" /> طباعة السجل</button>
              <span className="ms-auto flex flex-wrap gap-2 text-xs">
                {del.items.map((i) => <span key={i.key} className={`rounded-full border px-3 py-1 ${DONE["done"]!.cls}`}>{del.items.length > 1 ? `${i.label}: ` : ""}تم التسليم {ar(stat(i.key, "done"))} · لم يتم {ar(teachers.length - stat(i.key, "done"))}</span>)}
              </span>
            </>
          )}
          {tab === "rubric" && (
            <div className="ds-card w-full p-4">
              <div className="mb-2 text-xs text-muted-foreground">البنود المفعّلة (اضغط لتعطيل أو تفعيل بند)، ثم اضغط على الخانة لاختيار التقدير:</div>
              <div className="flex flex-wrap gap-2">
                {RUBRIC_ITEMS.map((i) => {
                  const off = disabled.includes(i.key);
                  return (
                    <button key={i.key} onClick={() => toggleItem(i.key)} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition ${off ? "border-dashed border-border text-muted-foreground line-through" : "border-primary/40 bg-primary/10 text-primary"}`}>
                      {off ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />} {i.label}
                    </button>
                  );
                })}
                <button onClick={() => { setSolo(null); setTimeout(() => printPage(), 50); }} className="ms-auto inline-flex items-center gap-2 rounded-lg border border-gold/60 bg-gold/10 px-4 py-2 text-xs font-medium text-gold transition hover:-translate-y-0.5"><Printer className="h-4 w-4" /> طباعة سجل الأسبوع (جماعي)</button>
                <button onClick={() => setAna(true)} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition hover:-translate-y-0.5"><BarChart3 className="h-4 w-4" /> تحليل ممارسات التعليم (تقرير أسبوعي)</button>
              </div>
              <div className="mt-2 text-xs text-muted-foreground">للطباعة الفردية: اضغط أيقونة الطابعة بجانب اسم المعلم.</div>
              <div>
              </div>
            </div>
          )}
        </section>

        {solo && (
          <section className="tw-print hidden print-only bg-print-paper text-print-ink">
            <PrintHeader title="سجل متابعة عمل المعلم" />
            <table className="mb-3 w-full text-sm">
              <tbody>
                <tr><th className="p-2">اسم المعلم</th><td className="p-2">{solo.t.full_name}</td><th className="p-2">التخصص</th><td className="p-2">{solo.t.specialization || "—"}</td></tr>
                <tr><th className="p-2">الأسبوع</th><td className="p-2">{weekTitle}</td><th className="p-2">الفترة</th><td className="p-2">{gDate(week)} – {gDate(addDays(week, 4))} · {semTitle}</td></tr>
              </tbody>
            </table>
            <table className="w-full text-sm">
              <thead><tr><th className="w-10 p-2">م</th><th className="p-2">البند</th><th className="p-2">التقدير / الحالة</th></tr></thead>
              <tbody>
                <tr><td className="p-2">{ar(1)}</td><td className="p-2">إرسال الخطة الأسبوعية</td><td className="p-2">{PLAN[solo.recs["plan"] ?? ""]?.label ?? "لم يُرصد"}</td></tr>
                <tr><td className="p-2">{ar(2)}</td><td className="p-2">تسليم توزيع المنهج</td><td className="p-2">{CURR[solo.recs["curriculum"] ?? ""]?.label ?? "لم يُرصد"}</td></tr>
                {activeRubric.map((i, k) => (
                  <tr key={i.key}><td className="p-2">{ar(k + 3)}</td><td className="p-2">{i.label}</td><td className="p-2">{RUBRIC.find((x) => x.v === solo.recs[i.key])?.label ?? "—"}</td></tr>
                ))}
                <tr><td className="p-2" colSpan={2}><b>نسبة الممارسات</b></td><td className="p-2"><b>{(() => { const g = activeRubric.map((i) => RUBRIC.find((r) => r.v === solo.recs[i.key])).filter(Boolean) as typeof RUBRIC; return g.length ? `${ar(Math.round((g.reduce((s, r) => s + r.pts, 0) / (g.length * 3)) * 100))}٪` : "—"; })()}</b></td></tr>
              </tbody>
            </table>
            <div className="mt-4 text-xs">ملاحظات: ..............................................................................................................</div>
            <div className="tw-sign mt-8 flex justify-between px-4 text-xs" style={{ display: "flex" }}>
              <span>توقيع المعلم: ....................</span>
              <span>المسؤول عن المتابعة: ....................</span>
              <span>مدير المدرسة: ....................</span>
            </div>
          </section>
        )}

        <section className={`tw-print ds-card overflow-hidden p-0 ${solo ? "no-print" : ""}`}>
          <div className="hidden p-0 text-center print-only">
            <PrintHeader title={tab === "rubric" ? "سجل متابعة عمل المعلمين الأسبوعي" : title} />
            <p className="mb-2 text-xs">{tab === "curriculum" || del ? semTitle : `${weekTitle} · ${gDate(week)} – ${gDate(addDays(week, 4))}`}</p>
          </div>
          {loading ? (
            <div className="flex h-40 items-center justify-center text-muted-foreground"><Loader2 className="me-2 h-5 w-5 animate-spin" /> جارٍ التحميل…</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" style={{ minWidth: tab === "rubric" ? 760 : 480 }}>
                <thead>
                  <tr className="bg-muted/50 text-muted-foreground">
                    <th className="w-10 p-3">م</th>
                    <th className="p-3 text-start">المعلم</th>
                    {tab === "plan" && <th className="p-3">حالة الخطة</th>}
                    {tab === "curriculum" && <th className="p-3">توزيع المنهج</th>}
                    {del?.items.map((i) => <th key={i.key} className="p-3">{i.label}</th>)}
                    {tab === "rubric" && activeRubric.map((i) => <th key={i.key} className="p-3">{i.label}</th>)}
                    {tab === "rubric" && <th className="p-3">النسبة</th>}
                  </tr>
                </thead>
                <tbody>
                  {list.map((t, idx) => (
                    <tr key={t.id} className="border-t border-border transition hover:bg-muted/30">
                      <td className="p-3 text-center text-muted-foreground">{ar(idx + 1)}</td>
                      <td className="p-3"><div className="flex items-center gap-2"><span className="font-medium">{t.full_name}</span><button onClick={() => printSolo(t)} title="طباعة سجل المعلم" aria-label={`طباعة سجل ${t.full_name}`} className="no-print text-gold hover:text-primary"><Printer className="h-3.5 w-3.5" /></button></div><div className="text-xs text-muted-foreground no-print">{t.specialization}</div></td>
                      {tab === "plan" && (() => {
                        const cur = v(t.id, "plan");
                        const next = PLAN_CYCLE[(PLAN_CYCLE.indexOf(cur) + 1) % PLAN_CYCLE.length]!;
                        return <td className="p-3 text-center">{chip(PLAN[cur]?.cls ?? EMPTY, PLAN[cur]?.label ?? "لم يُرصد", () => save([{ teacher_id: t.id, item: "plan", value: next }]))}</td>;
                      })()}
                      {tab === "curriculum" && (() => {
                        const cur = v(t.id, "curriculum");
                        const next = cur === "done" ? "not" : cur === "not" ? "" : "done";
                        return <td className="p-3 text-center">{chip(CURR[cur]?.cls ?? EMPTY, CURR[cur]?.label ?? "لم يُرصد", () => save([{ teacher_id: t.id, item: "curriculum", value: next }]))}</td>;
                      })()}
                      {del?.items.map((i) => {
                        const done = v(t.id, i.key) === "done";
                        const s = DONE[done ? "done" : "not"]!;
                        return <td key={i.key} className="p-3 text-center">{chip(s.cls, s.label, () => save([{ teacher_id: t.id, item: i.key, value: done ? "not" : "done" }]))}</td>;
                      })}
                      {tab === "rubric" && activeRubric.map((i) => {
                        const cur = v(t.id, i.key);
                        const r = RUBRIC.find((x) => x.v === cur);
                        return (
                          <td key={i.key} className="p-2 text-center">
                            <select value={cur} onChange={(e) => save([{ teacher_id: t.id, item: i.key, value: e.target.value }])} className={`no-print w-full max-w-32 cursor-pointer rounded-full border px-2 py-1.5 text-center text-xs font-bold ${r?.cls ?? EMPTY}`}>
                              <option value="">—</option>
                              {RUBRIC.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}
                            </select>
                            <span className="hidden print-only">{r?.label ?? "—"}</span>
                          </td>
                        );
                      })}
                      {tab === "rubric" && (() => {
                        const s = rubricScore(t.id);
                        return (
                          <td className="p-3 text-center">
                            {s === null ? <span className="text-muted-foreground">—</span> : (
                              <span className={`inline-flex items-center gap-1 font-bold ${s >= 85 ? "text-status" : s >= 60 ? "text-primary" : "text-destructive"}`}>{s >= 85 && <Star className="h-3.5 w-3.5 fill-current no-print" />}{ar(s)}٪</span>
                            )}
                          </td>
                        );
                      })()}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="hidden print-only">
            <div className="tw-sign mt-6 flex justify-between px-4 text-xs" style={{ display: "flex" }}>
              <span>المسؤول عن المتابعة: ....................</span>
              <span>مدير المدرسة: ....................</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
