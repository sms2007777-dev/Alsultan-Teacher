import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, BookOpenCheck, CheckCircle2, FileSpreadsheet, FileUp, Loader2, MessageSquareText, Pencil, Plus, Printer, Radio, Save, Search, ShieldCheck, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { ar, classLabel, normName, normSection, loadPdfjs, pdfToImages, shortGrade } from "@/lib/schedule-utils";
import { compareGradeLabels } from "@/lib/grade-order";
import { buildWeeks, dayOffMap, DEFAULT_CALENDAR, isoDate, parseDate, type Holiday, type SchoolCalendar } from "@/lib/school-weeks";
import { WeeklyPanel, CumulativePanel, AlertsPanel, type Action } from "@/components/curriculum-weekly";
import { agrees, aheadDetail, STATUS_OPTIONS } from "@/lib/curriculum-weekly";
import { useAheadReview } from "@/components/curriculum-ahead-review";
import { extractCurriculum, type DraftLesson } from "@/lib/curriculum-ai.functions";

export const Route = createFileRoute("/_authenticated/teacher-work_/curriculum")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "متابعة تنفيذ المنهج | منصة السلطان المدرسية" },
      { name: "description", content: "رفع توزيع المنهج وربطه بالجدول المدرسي ومتابعة تنفيذ الدروس ونسب الموافقة ومبررات المعلمين." },
      { property: "og:title", content: "متابعة تنفيذ المنهج | منصة السلطان المدرسية" },
      { property: "og:description", content: "متابعة ذكية لتنفيذ توزيع المنهج لكل معلم ومادة وفصل." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CurriculumPage,
});

type Plan = { id: string; academic_year: string; semester: number; teacher_id: string; subject: string; grade: string; section: string; file_name: string; is_approved: boolean; updated_at: string };
type Lesson = { id: string; plan_id: string; seq: number; week_no: number | null; lesson_date: string | null; unit: string; title: string; pages: string; periods: number };
type Exec = { ahead_agrees?: boolean | null; id: string; lesson_id: string; status: Status; exec_date: string; note: string; history: { status: string; exec_date: string; at: string }[]; updated_at: string };
type Just = { id: string; lesson_id: string; teacher_id: string; kind: "ahead" | "behind" | "note"; body: string; created_at: string; updated_at: string };
type Status = "full" | "partial" | "not" | "postponed" | "ahead";
type Slot = { teacher_id: string; day: number; period: number; subject: string; grade: string; section: string };
type Period = { period_no: number; start_time: string; end_time: string; season: string };

const STATUS: Record<Status, { label: string; cls: string }> = {
  full: { label: "مطابق تماماً", cls: "border-status/50 bg-status/15 text-status" },
  partial: { label: "مناسب", cls: "border-gold/50 bg-gold/15 text-gold" },
  not: { label: "متأخر", cls: "border-destructive/50 bg-destructive/10 text-destructive" },
  postponed: { label: "متأخر", cls: "border-border bg-muted text-muted-foreground" },
  ahead: { label: "متقدم", cls: "border-primary/40 bg-primary/10 text-primary" },
};
const KIND = { ahead: "سبب التقدم عن الموعد", behind: "سبب التأخر عن الموعد", note: "ملاحظة" } as const;
const YEARS = ["1447", "1448", "1449"];
const today = () => isoDate(new Date());
const addDays = (s: string, n: number) => { const d = parseDate(s); d.setDate(d.getDate() + n); return isoDate(d); };
const gDate = (s: string) => parseDate(s).toLocaleDateString("ar-SA-u-ca-gregory", { day: "numeric", month: "short" });
const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const key = (subject: string, grade: string, section: string) => `${normName(subject)}|${normName(shortGrade(grade))}|${normSection(section)}`;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const btn = "inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-bold text-foreground hover:border-primary hover:text-primary disabled:opacity-50";
const btnP = "inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-bold text-primary-foreground disabled:opacity-50";
const inp = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary";

/* ---------- التقويم: موعد كل درس ---------- */
function useSchedule(cal: SchoolCalendar) {
  return useMemo(() => {
    const weeks = buildWeeks(cal).filter((w) => w.number != null);
    const sem2 = cal.second_semester_start ? weeks.find((w) => w.start >= cal.second_semester_start!)?.number ?? null : null;
    const off = dayOffMap(cal);
    const weekStart = (sem: number, n: number) => {
      const target = sem >= 2 && sem2 ? n + sem2 - 1 : n;
      return weeks.find((w) => w.number === target)?.start ?? null;
    };
    /** بداية ونهاية موعد الدرس؛ null عند نقص البيانات. */
    const window = (plan: Plan, l: Lesson): { from: string; to: string } | null => {
      if (l.lesson_date) return { from: l.lesson_date, to: l.lesson_date };
      if (l.week_no == null) return null;
      const s = weekStart(plan.semester, l.week_no);
      return s ? { from: s, to: addDays(s, 4) } : null;
    };
    const currentWeek = (d: string) => weeks.find((w) => d >= w.start && d <= addDays(w.start, 6)) ?? null;
    return { window, off, currentWeek, weekStart, weeks };
  }, [cal]);
}

type Stat = { total: number; full: number; partial: number; not: number; postponed: number; ahead: number; behind: number; unrecorded: number; due: number; remaining: number; done: number; plannedPct: number; behindPeriods: number; undated: number };
function planStats(plan: Plan, lessons: Lesson[], execs: Map<string, Exec>, win: ReturnType<typeof useSchedule>["window"], now: string): Stat {
  const s: Stat = { total: lessons.length, full: 0, partial: 0, not: 0, postponed: 0, ahead: 0, behind: 0, unrecorded: 0, due: 0, remaining: 0, done: 0, plannedPct: 0, behindPeriods: 0, undated: 0 };
  for (const l of lessons) {
    const e = execs.get(l.id);
    const w = win(plan, l);
    if (!w) s.undated++;
    const due = !!w && w.to < now;
    if (due) s.due++;
    if (e) s[e.status]++;
    if (e && (e.status === "not" || e.status === "postponed")) { s.behind++; s.behindPeriods += Math.max(1, l.periods); }
    if (due && !e) s.unrecorded++;
  }
  s.done = lessons.filter((l) => agrees(execs.get(l.id))).length;
  s.remaining = s.total - s.done;
  s.plannedPct = pct(s.full + s.partial + s.not + s.postponed + s.ahead, s.total);
  return s;
}
const donePct = (s: Stat) => pct(s.done, s.full + s.partial + s.not + s.postponed + s.ahead);

function compensation(s: Stat, weekly: number): string[] {
  if (!s.behind) return [];
  const per = Math.max(1, weekly);
  const weeksNeeded = Math.ceil(s.behindPeriods / Math.max(1, Math.round(per / 2)));
  return [
    `يوجد ${ar(s.behind)} درس متأخر يحتاج ${ar(s.behindPeriods)} حصة تقريبًا.`,
    weekly ? `بإضافة حصة تعويضية كل أسبوع إلى نصاب المادة (${ar(weekly)} حصص أسبوعيًا) يُعوَّض التأخر خلال ${ar(Math.max(1, s.behindPeriods))} أسبوع.` : "لا توجد حصص لهذه المادة في الجدول المعتمد لحساب مدة التعويض؛ راجع الجدول المدرسي.",
    `أو بدمج أهداف الدروس المتقاربة واستثمار نصف حصة من كل حصة قادمة: نحو ${ar(weeksNeeded)} أسبوع.`,
    "استثمار حصص الانتظار والنشاط لنفس الفصل، وتكليف الطلاب بأنشطة إثرائية عبر منصة مدرستي للأجزاء القصيرة.",
  ];
}

/* ---------- قراءة الملفات ---------- */
const HEAD: Record<keyof DraftLesson, RegExp> = {
  week_no: /اسبوع|أسبوع|الأسبوع/,
  lesson_date: /تاريخ|التاريخ/,
  unit: /وحد|فصل الكتاب|الباب/,
  title: /درس|موضوع|عنوان/,
  pages: /صفح|ص\b/,
  periods: /حصص|عدد الحصص|الحصص/,
};
function toIsoDate(v: unknown): string | null {
  if (typeof v === "number" && v > 30000 && v < 80000) return isoDate(new Date(Math.round((v - 25569) * 864e5) + new Date().getTimezoneOffset() * 6e4));
  const s = String(v ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim();
  const m = s.match(/^(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/) ?? null;
  if (m) return `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
  const m2 = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})/);
  if (m2) return `${m2[3]}-${m2[2]!.padStart(2, "0")}-${m2[1]!.padStart(2, "0")}`;
  return null;
}
const num = (v: unknown) => { const n = parseInt(String(v ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^\d]/g, ""), 10); return Number.isFinite(n) && n > 0 ? n : null; };

async function readDistribution(file: File, subject: string, ai: (p: { data: { images: string[]; text: string; subject: string } }) => Promise<DraftLesson[]>): Promise<DraftLesson[]> {
  if (/\.(xlsx|xls|csv)$/i.test(file.name)) {
    const wb = XLSX.read(await file.arrayBuffer());
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0] ?? ""]!, { header: 1, blankrows: false, raw: true });
    const hi = rows.findIndex((r) => r.some((c) => HEAD.title.test(String(c ?? ""))));
    if (hi >= 0) {
      const h = rows[hi]!.map((c) => String(c ?? ""));
      const col = (k: keyof DraftLesson) => h.findIndex((c) => HEAD[k].test(c));
      const ci = { week_no: col("week_no"), lesson_date: col("lesson_date"), unit: col("unit"), title: col("title"), pages: col("pages"), periods: col("periods") };
      let lastWeek: number | null = null, lastUnit = "";
      const out: DraftLesson[] = [];
      for (const r of rows.slice(hi + 1)) {
        const g = (i: number) => (i >= 0 ? r[i] : undefined);
        const wk = num(g(ci.week_no)); if (wk) lastWeek = wk;
        const un = String(g(ci.unit) ?? "").trim(); if (un) lastUnit = un;
        const title = String(g(ci.title) ?? "").trim();
        if (!title) continue;
        out.push({ week_no: lastWeek, lesson_date: toIsoDate(g(ci.lesson_date)), unit: lastUnit, title, pages: String(g(ci.pages) ?? "").trim(), periods: num(g(ci.periods)) ?? 1 });
      }
      if (out.length) return out;
    }
    return ai({ data: { images: [], text: rows.map((r) => r.join(" | ")).join("\n").slice(0, 150_000), subject } });
  }
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await loadPdfjs();
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    let text = "";
    for (let i = 1; i <= Math.min(doc.numPages, 12); i++) text += (await (await doc.getPage(i)).getTextContent()).items.map((it: any) => it.str).join(" ") + "\n";
    if (text.replace(/\s/g, "").length > 120) return ai({ data: { images: [], text: text.slice(0, 150_000), subject } });
    return ai({ data: { images: await pdfToImages(file, 8), text: "", subject } });
  }
  throw new Error("الصيغة غير مدعومة: ارفع Excel أو PDF");
}

/* ---------- الصفحة ---------- */
function CurriculumPage() {
  const { isAdmin } = Route.useRouteContext();
  const [loading, setLoading] = useState(true);
  const [myId, setMyId] = useState<string | null>(null);
  const [teachers, setTeachers] = useState<{ id: string; full_name: string }[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [execs, setExecs] = useState<Exec[]>([]);
  const [justs, setJusts] = useState<Just[]>([]);
  const [actions, setActions] = useState<Action[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [assigns, setAssigns] = useState<{ teacher_id: string; subject: string; grade: string; section: string }[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [season, setSeason] = useState("winter");
  const [cal, setCal] = useState<SchoolCalendar>(DEFAULT_CALENDAR);
  const [tab, setTab] = useState<"today" | "board" | "plans" | "weekly" | "cum" | "alerts">(isAdmin ? "weekly" : "today");
  const [openPlan, setOpenPlan] = useState<string | null>(null);
  const [editPlan, setEditPlan] = useState<Plan | "new" | null>(null);
  const [preset, setPreset] = useState<{ teacher: string; year: string; sem: number } | null>(null);
  const [printMode, setPrintMode] = useState<null | "board" | "plan">(null);

  const load = useCallback(async () => {
    const fetchAll = async <T,>(q: (from: number) => PromiseLike<{ data: T[] | null }>) => {
      const out: T[] = [];
      for (let f = 0; ; f += 1000) { const { data } = await q(f); out.push(...(data ?? [])); if (!data || data.length < 1000) break; }
      return out;
    };
    const [me, t, p, l, e, j, s, a, per, att, c, acts] = await Promise.all([
      isAdmin ? Promise.resolve({ data: null }) : supabase.rpc("my_teacher_id"),
      supabase.from("teachers").select("id, full_name").order("full_name"),
      supabase.from("curriculum_plans").select("*").order("updated_at", { ascending: false }),
      fetchAll<Lesson>((f) => supabase.from("curriculum_lessons").select("*").order("seq").range(f, f + 999) as any),
      fetchAll<Exec>((f) => supabase.from("curriculum_executions").select("*").range(f, f + 999) as any),
      fetchAll<Just>((f) => supabase.from("curriculum_justifications").select("*").order("created_at", { ascending: false }).range(f, f + 999) as any),
      fetchAll<Slot>((f) => supabase.from("teacher_schedule").select("teacher_id, day, period, subject, grade, section").range(f, f + 999) as any),
      supabase.from("teacher_assignments").select("teacher_id, subject, grade, section"),
      supabase.from("school_periods").select("period_no, start_time, end_time, season").order("period_no"),
      supabase.from("attendance_settings").select("active_season, summer_from, winter_from").maybeSingle(),
      supabase.from("school_calendar").select("first_week_start,total_weeks,holidays,second_semester_start,week_overrides").eq("id", 1).maybeSingle(),
      supabase.from("curriculum_actions").select("*").order("created_at", { ascending: false }),
    ]);
    setActions((acts.data ?? []) as Action[]);
    setMyId((me.data as string | null) ?? null);
    setTeachers(t.data ?? []);
    setPlans((p.data ?? []) as Plan[]);
    setLessons(l); setExecs(e); setJusts(j); setSlots(s);
    setAssigns(a.data ?? []);
    setPeriods((per.data ?? []) as Period[]);
    const sh = att.data as { active_season: string; summer_from: string | null; winter_from: string | null } | null;
    if (sh) {
      const d = today();
      setSeason(!sh.summer_from || !sh.winter_from ? sh.active_season : sh.summer_from < sh.winter_from ? (d >= sh.summer_from && d < sh.winter_from ? "summer" : "winter") : (d >= sh.winter_from && d < sh.summer_from ? "winter" : "summer"));
    }
    if (c.data) setCal({ first_week_start: c.data.first_week_start, total_weeks: c.data.total_weeks, holidays: (c.data.holidays as Holiday[]) ?? [], second_semester_start: c.data.second_semester_start, week_overrides: (c.data.week_overrides as SchoolCalendar["week_overrides"]) ?? {} });
    setLoading(false);
  }, [isAdmin]);
  useEffect(() => { void load(); }, [load]);

  const sch = useSchedule(cal);
  const now = today();
  const tName = useMemo(() => new Map(teachers.map((t) => [t.id, t.full_name])), [teachers]);
  const execMap = useMemo(() => new Map(execs.map((e) => [e.lesson_id, e])), [execs]);
  const byPlan = useMemo(() => { const m = new Map<string, Lesson[]>(); for (const l of lessons) { const a = m.get(l.plan_id) ?? []; a.push(l); m.set(l.plan_id, a); } m.forEach((a) => a.sort((x, y) => x.seq - y.seq)); return m; }, [lessons]);
  const weekly = useCallback((p: Plan) => slots.filter((s) => s.teacher_id === p.teacher_id && key(s.subject, s.grade, s.section) === key(p.subject, p.grade, p.section)).length, [slots]);
  const stats = useMemo(() => new Map(plans.map((p) => [p.id, planStats(p, byPlan.get(p.id) ?? [], execMap, sch.window, now)])), [plans, byPlan, execMap, sch, now]);

  if (loading) return <div className="grid min-h-screen place-items-center" dir="rtl"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  const plan = openPlan ? plans.find((p) => p.id === openPlan) ?? null : null;
  const tabs: { k: typeof tab; label: string }[] = isAdmin
    ? [{ k: "weekly", label: "المتابعة الأسبوعية" }, { k: "cum", label: "المتابعة التراكمية والتقارير" }, { k: "alerts", label: "التنبيهات والإجراءات" }, { k: "board", label: "لوحة المتابعة" }, { k: "plans", label: "توزيعات المنهج" }, { k: "today", label: "درس الحصة" }]
    : [{ k: "today", label: "درس الحصة" }, { k: "weekly", label: "أسبوعي" }, { k: "cum", label: "موافقتي التراكمية" }, { k: "alerts", label: "التنبيهات" }, { k: "plans", label: "توزيعاتي" }];

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <style>{`@media print{@page{size:A4 ${printMode === "board" ? "landscape" : "portrait"};margin:9mm}.cur-print table{font-size:9pt}.cur-print th,.cur-print td{border:1px solid var(--royal-500)!important;padding:3px 5px!important}.cur-print tr{break-inside:avoid}}`}</style>
      <header className="no-print print:hidden sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-8">
          <Link to="/teacher-work" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="العودة"><ArrowRight className="h-5 w-5" /></Link>
          <div className="truncate text-sm text-muted-foreground">أعمال المعلم <span className="mx-1">/</span> <span className="font-medium text-foreground">متابعة تنفيذ المنهج</span></div>
        </div>
      </header>

      <main className={`${!plan && ["weekly", "cum", "alerts"].includes(tab) ? "" : "print:hidden"} mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-8`}>
        <div className="mb-5 flex items-center gap-3 print:hidden">
          <div className="grid h-12 w-12 place-items-center rounded-xl bg-primary/10 text-primary"><BookOpenCheck className="h-6 w-6" /></div>
          <div>
            <h1 className="text-xl font-extrabold text-foreground sm:text-2xl">متابعة تنفيذ المنهج</h1>
            <p className="text-sm text-muted-foreground">{isAdmin ? "التوزيع المعتمد مقابل التنفيذ لكل معلم ومادة وفصل" : "درس حصتك من التوزيع المعتمد، ومبرراتك وملاحظاتك"}</p>
          </div>
        </div>
        {!plan && (
          <FunctionGrid label="وظائف متابعة المنهج" className="mb-5">
            {tabs.map((t) => <FunctionCard key={t.k} onClick={() => setTab(t.k)} active={tab === t.k}>{t.label}</FunctionCard>)}
          </FunctionGrid>
        )}

        {plan ? (
          <PlanDetail plan={plan} lessons={byPlan.get(plan.id) ?? []} siblings={plans.filter((x) => x.id !== plan.id && x.teacher_id === plan.teacher_id && x.academic_year === plan.academic_year && x.semester === plan.semester && gKey(x.subject) === gKey(plan.subject) && gKey(x.grade) === gKey(plan.grade)).map((x) => ({ plan: x, lessons: byPlan.get(x.id) ?? [] }))} execMap={execMap} justs={justs} isAdmin={isAdmin} myId={myId} teacherName={tName.get(plan.teacher_id) ?? "—"}
            stat={stats.get(plan.id)!} weekly={weekly(plan)} sch={sch} now={now}
            onBack={() => setOpenPlan(null)} onChanged={load} onEdit={() => setEditPlan(plan)} onPrint={() => { setPrintMode("plan"); setTimeout(printPage, 80); }} />
        ) : ["weekly", "cum", "alerts"].includes(tab) ? (
          (() => { const cp = { teachers, plans, lessons, execMap: execMap as any, justs, sch: sch as any, now, isAdmin, myId, onChanged: load }; return tab === "weekly" ? <WeeklyPanel {...cp} /> : tab === "cum" ? <CumulativePanel {...cp} /> : <AlertsPanel {...cp} actions={actions} />; })()
        ) : tab === "today" ? (
          <TodayPanel isAdmin={isAdmin} myId={myId} teachers={teachers} slots={slots} periods={periods} season={season} plans={plans} byPlan={byPlan} execMap={execMap} sch={sch} now={now} onOpen={setOpenPlan} />
        ) : tab === "board" ? (
          <Board plans={plans} stats={stats} tName={tName} justs={justs} lessons={lessons} onOpen={setOpenPlan} onPrint={() => { setPrintMode("board"); setTimeout(printPage, 80); }} />
        ) : (
          <PlansList plans={plans} stats={stats} tName={tName} isAdmin={isAdmin} onOpen={setOpenPlan} onNew={() => { setPreset(null); setEditPlan("new"); }} onEdit={setEditPlan} onChanged={load} />
        )}
      </main>

      {editPlan && <PlanEditor initial={editPlan === "new" ? null : editPlan} lessons={editPlan === "new" ? [] : byPlan.get(editPlan.id) ?? []} execMap={execMap} teachers={teachers} assigns={assigns} slots={slots} preset={editPlan === "new" ? preset : null} key={editPlan === "new" ? `new-${preset?.teacher ?? ""}-${plans.length}` : editPlan.id}
        onClose={() => { setEditPlan(null); setPreset(null); }}
        onSaved={async (id, again) => { setEditPlan(null); await load(); if (again) { setPreset(again); setEditPlan("new"); } else { setPreset(null); setOpenPlan(id); } }} />}

      <div className="cur-print hidden print:block" dir="rtl">
        {printMode === "board" && <BoardPrint plans={plans} stats={stats} tName={tName} />}
        {printMode === "plan" && plan && <PlanPrint plan={plan} lessons={byPlan.get(plan.id) ?? []} execMap={execMap} justs={justs} stat={stats.get(plan.id)!} teacherName={tName.get(plan.teacher_id) ?? "—"} sch={sch} weekly={weekly(plan)} />}
      </div>
    </div>
  );
}

/* ---------- درس الحصة الحالية ---------- */
function TodayPanel({ isAdmin, myId, teachers, slots, periods, season, plans, byPlan, execMap, sch, now, onOpen }: {
  isAdmin: boolean; myId: string | null; teachers: { id: string; full_name: string }[]; slots: Slot[]; periods: Period[]; season: string; plans: Plan[];
  byPlan: Map<string, Lesson[]>; execMap: Map<string, Exec>; sch: ReturnType<typeof useSchedule>; now: string; onOpen: (id: string) => void;
}) {
  const [tid, setTid] = useState(myId ?? "");
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 30000); return () => clearInterval(t); }, []);
  const day = clock.getDay();
  const cur = clock.getHours() * 60 + clock.getMinutes();
  const plist = (periods.filter((p) => p.season === season).length ? periods.filter((p) => p.season === season) : periods);
  const live = plist.find((p) => cur >= mins(p.start_time) && cur < mins(p.end_time)) ?? plist.find((p) => cur < mins(p.start_time)) ?? null;
  const teacherId = isAdmin ? tid : myId;
  const offLabel = sch.off.get(now);
  const week = sch.currentWeek(now);
  const mine = slots.filter((s) => s.teacher_id === teacherId && s.day === day).sort((a, b) => a.period - b.period);

  const lessonFor = (s: Slot): { plan: Plan | null; lesson: Lesson | null; why?: string } => {
    const plan = plans.find((p) => p.is_approved && p.teacher_id === s.teacher_id && key(p.subject, p.grade, p.section) === key(s.subject, s.grade, s.section)) ?? null;
    if (!plan) return { plan: null, lesson: null, why: "لا يوجد توزيع منهج معتمد لهذه المادة والفصل." };
    const ls = byPlan.get(plan.id) ?? [];
    const byDate = ls.filter((l) => l.lesson_date === now);
    const inWeek = ls.filter((l) => { const w = sch.window(plan, l); return w && now >= w.from && now <= addDays(w.from, 6); });
    const pick = (arr: Lesson[]) => arr.find((l) => !agrees(execMap.get(l.id))) ?? arr[0] ?? null;
    const lesson = pick(byDate) ?? pick(inWeek);
    if (!lesson) return { plan, lesson: null, why: ls.some((l) => !sch.window(plan, l)) ? "بعض دروس التوزيع بلا أسبوع أو تاريخ صحيح؛ لا يمكن تحديد درس اليوم." : "لا يوجد درس مجدول لهذا الأسبوع في التوزيع المعتمد." };
    return { plan, lesson };
  };

  return (
    <div className="space-y-4">
      {isAdmin && (
        <select className={`${inp} max-w-sm`} value={tid} onChange={(e) => setTid(e.target.value)}>
          <option value="">اختر المعلم لعرض دروسه اليوم</option>
          {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
        </select>
      )}
      <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
        {new Date().toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { weekday: "long", day: "numeric", month: "long" })} · {gDate(now)} {week?.number ? `· الأسبوع ${ar(week.number)}` : ""}
      </div>
      {!teacherId ? <Empty text={isAdmin ? "اختر معلمًا." : "حسابك غير مرتبط بسجل معلم؛ تواصل مع الإدارة."} />
        : day > 4 ? <Empty text="اليوم عطلة نهاية الأسبوع؛ لا توجد حصص." />
        : offLabel ? <Empty text={`اليوم إجازة (${offLabel}) حسب التقويم المعتمد؛ لا تُحتسب دروسه.`} />
        : !mine.length ? <Empty text="لا توجد حصص مسجلة لهذا المعلم اليوم في الجدول المدرسي المعتمد." />
        : (
          <div className="grid gap-3 sm:grid-cols-2">
            {mine.map((s) => {
              const r = lessonFor(s);
              const isLive = live?.period_no === s.period;
              const e = r.lesson ? execMap.get(r.lesson.id) : undefined;
              return (
                <div key={`${s.period}-${s.subject}`} className={`rounded-xl border bg-card p-4 transition ${isLive ? "border-gold shadow-md ring-1 ring-gold/40" : "border-border"}`}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-primary">الحصة {ar(s.period)}</span>
                    {isLive && <span className="inline-flex items-center gap-1 rounded-full bg-gold/15 px-2 py-0.5 text-xs font-bold text-gold"><Radio className="h-3 w-3" /> الحصة الحالية</span>}
                  </div>
                  <div className="text-sm font-bold text-foreground">{s.subject} · {classLabel(s.grade, s.section)}</div>
                  {r.lesson ? (
                    <div className="mt-3 space-y-1 rounded-lg bg-muted/50 p-3 text-sm">
                      {r.lesson.unit && <div><span className="text-muted-foreground">الوحدة: </span>{r.lesson.unit}</div>}
                      <div className="font-bold text-foreground"><span className="font-normal text-muted-foreground">الدرس: </span>{r.lesson.title}</div>
                      {r.lesson.pages && <div><span className="text-muted-foreground">الصفحات: </span>{r.lesson.pages}</div>}
                      {e && <span className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-xs font-bold ${STATUS[e.status].cls}`}>{STATUS[e.status].label}{aheadDetail(e)}</span>}
                    </div>
                  ) : <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gold" />{r.why}</p>}
                  {r.plan && <button onClick={() => onOpen(r.plan!.id)} className="mt-3 text-xs font-bold text-primary hover:underline">فتح التوزيع</button>}
                </div>
              );
            })}
          </div>
        )}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">{text}</div>;
}

function Bar({ value, planned }: { value: number; planned?: number }) {
  return (
    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted">
      <div className="absolute inset-y-0 right-0 rounded-full bg-status" style={{ width: `${value}%` }} />
      {planned != null && <div className="absolute inset-y-0 w-0.5 bg-gold" style={{ right: `${planned}%` }} title="تغطية الرصد" />}
    </div>
  );
}

/* ---------- لوحة المدير ---------- */
function useFilters(plans: Plan[], tName: Map<string, string>) {
  const [q, setQ] = useState(""); const [teacher, setTeacher] = useState(""); const [subject, setSubject] = useState(""); const [cls, setCls] = useState("");
  const list = plans.filter((p) => (!teacher || p.teacher_id === teacher) && (!subject || p.subject === subject) && (!cls || classLabel(p.grade, p.section) === cls)
    && (!q || normName(`${tName.get(p.teacher_id) ?? ""} ${p.subject} ${classLabel(p.grade, p.section)}`).includes(normName(q))));
  const ui = (
    <div className="mb-4 grid gap-2 sm:grid-cols-4">
      <div className="relative"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><input className={`${inp} pr-9`} placeholder="بحث" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <select className={inp} value={teacher} onChange={(e) => setTeacher(e.target.value)}><option value="">كل المعلمين</option>{[...new Set(plans.map((p) => p.teacher_id))].map((id) => <option key={id} value={id}>{tName.get(id) ?? "—"}</option>)}</select>
      <select className={inp} value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">كل المواد</option>{[...new Set(plans.map((p) => p.subject))].map((s) => <option key={s}>{s}</option>)}</select>
      <select className={inp} value={cls} onChange={(e) => setCls(e.target.value)}><option value="">كل الفصول</option>{[...new Set(plans.map((p) => classLabel(p.grade, p.section)))].sort(compareGradeLabels).map((s) => <option key={s}>{s}</option>) }</select>
    </div>
  );
  return { list, ui };
}

function exportExcel(plans: Plan[], stats: Map<string, Stat>, tName: Map<string, string>) {
  const rows = [["المعلم", "المادة", "الفصل", "العام", "الفصل الدراسي", "إجمالي الدروس", "مطابق تماماً", "مناسب", "متقدم", "متأخر", "غير مرصود", "غير الموافق / غير المرصود", "تغطية الرصد %", "الموافقة %"]];
  for (const p of plans) {
    const s = stats.get(p.id)!;
    rows.push([tName.get(p.teacher_id) ?? "", p.subject, classLabel(p.grade, p.section), p.academic_year, String(p.semester), s.total, s.full, s.partial, s.ahead, s.behind, s.unrecorded, s.remaining, s.plannedPct, donePct(s)] as any);
  }
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = rows[0]!.map((_, i) => ({ wch: i < 3 ? 22 : 12 }));
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, "تنفيذ المنهج");
  XLSX.writeFile(wb, `تقرير-تنفيذ-المنهج-${today()}.xlsx`);
}

function Board({ plans, stats, tName, justs, lessons, onOpen, onPrint }: { plans: Plan[]; stats: Map<string, Stat>; tName: Map<string, string>; justs: Just[]; lessons: Lesson[]; onOpen: (id: string) => void; onPrint: () => void }) {
  const approved = plans.filter((p) => p.is_approved);
  const { list, ui } = useFilters(approved, tName);
  const tot = list.reduce((a, p) => { const s = stats.get(p.id)!; a.total += s.total; a.done += s.done; a.partial += s.partial; a.behind += s.behind; a.ahead += s.ahead; a.unrecorded += s.unrecorded; a.remaining += s.remaining; return a; }, { total: 0, done: 0, partial: 0, behind: 0, ahead: 0, unrecorded: 0, remaining: 0 });
  const lessonPlan = new Map(lessons.map((l) => [l.id, l]));
  const recent = justs.filter((j) => list.some((p) => p.id === lessonPlan.get(j.lesson_id)?.plan_id)).slice(0, 8);
  if (!approved.length) return <Empty text="لا توجد توزيعات معتمدة بعد. ابدأ من تبويب «توزيعات المنهج»." />;
  return (
    <div>
      {ui}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-6">
        {[["نسبة الموافقة", `${ar(pct(tot.done, list.reduce((n, p) => { const st = stats.get(p.id); return n + (st ? st.full + st.partial + st.not + st.postponed + st.ahead : 0); }, 0)))}٪`], ["الموافقة", ar(tot.done)], ["غير الموافقة / غير المرصودة", ar(tot.remaining)], ["المتقدمة", ar(tot.ahead)], ["المتأخرة", ar(tot.behind)], ["غير مرصودة", ar(tot.unrecorded)]].map(([l, v]) => (
          <div key={l} className="rounded-xl border border-border bg-card p-3"><div className="text-xs text-muted-foreground">{l}</div><div className="text-xl font-extrabold text-foreground">{v}</div></div>
        ))}
      </div>
      <p className="mb-3 text-xs text-muted-foreground">«غير مرصودة» دروس حان موعدها ولم تُرصد بعد — لا تُحتسب متأخرة. الخط الذهبي على الشريط يمثل تغطية الرصد.</p>
      <div className="mb-3 flex flex-wrap gap-2">
        <button className={btn} onClick={onPrint}><Printer className="h-4 w-4" /> طباعة / PDF</button>
        <button className={btn} onClick={() => exportExcel(list, stats, tName)}><FileSpreadsheet className="h-4 w-4" /> تصدير Excel</button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-muted/60 text-xs text-muted-foreground"><tr>{["المعلم", "المادة", "الفصل", "الموافقة", "موافق", "متأخر", "متقدم", "متبقٍ", ""].map((h) => <th key={h} className="p-2.5 text-right font-bold">{h}</th>)}</tr></thead>
          <tbody>
            {list.map((p) => { const s = stats.get(p.id)!; return (
              <tr key={p.id} className="border-t border-border hover:bg-muted/30">
                <td className="p-2.5 font-bold">{tName.get(p.teacher_id) ?? "—"}</td><td className="p-2.5">{p.subject}</td><td className="p-2.5">{classLabel(p.grade, p.section)}</td>
                <td className="w-40 p-2.5"><div className="mb-1 text-xs font-bold">{ar(donePct(s))}٪ <span className="font-normal text-muted-foreground">/ مخطط {ar(s.plannedPct)}٪</span></div><Bar value={donePct(s)} planned={s.plannedPct} /></td>
                <td className="p-2.5">{ar(s.done)}</td><td className={`p-2.5 ${s.behind ? "font-bold text-destructive" : ""}`}>{ar(s.behind)}</td><td className="p-2.5">{ar(s.ahead)}</td><td className="p-2.5">{ar(s.remaining)}</td>
                <td className="p-2.5"><button onClick={() => onOpen(p.id)} className="text-xs font-bold text-primary hover:underline">التفاصيل</button></td>
              </tr>); })}
          </tbody>
        </table>
      </div>
      {!!recent.length && (
        <div className="mt-5 rounded-xl border border-border bg-card p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold"><MessageSquareText className="h-4 w-4 text-gold" /> أحدث مبررات وملاحظات المعلمين</h3>
          <ul className="space-y-2 text-sm">{recent.map((j) => { const l = lessonPlan.get(j.lesson_id); const p = plans.find((x) => x.id === l?.plan_id); return (
            <li key={j.id} className="rounded-lg bg-muted/40 p-2.5"><div className="text-xs text-muted-foreground">{tName.get(j.teacher_id)} · {p?.subject} {p ? classLabel(p.grade, p.section) : ""} · {l?.title} · {gDate(j.created_at.slice(0, 10))}</div><div><b>{KIND[j.kind]}:</b> {j.body}</div>{p && <button onClick={() => onOpen(p.id)} className="text-xs font-bold text-primary">فتح</button>}</li>); })}</ul>
        </div>
      )}
    </div>
  );
}

function BoardPrint({ plans, stats, tName }: { plans: Plan[]; stats: Map<string, Stat>; tName: Map<string, string> }) {
  const list = plans.filter((p) => p.is_approved);
  return (
    <div>
      <PrintHeader title="تقرير إجمالي لمتابعة تنفيذ المنهج" />
      <table className="mt-3 w-full border-collapse">
        <thead><tr>{["م", "المعلم", "المادة", "الفصل", "الدروس", "مطابق تماماً", "مناسب", "متقدم", "متأخر", "غير مرصود", "غير موافق / غير مرصود", "تغطية الرصد", "الموافقة"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{list.map((p, i) => { const s = stats.get(p.id)!; return <tr key={p.id}><td>{ar(i + 1)}</td><td>{tName.get(p.teacher_id)}</td><td>{p.subject}</td><td>{classLabel(p.grade, p.section)}</td><td>{ar(s.total)}</td><td>{ar(s.full)}</td><td>{ar(s.partial)}</td><td>{ar(s.ahead)}</td><td>{ar(s.behind)}</td><td>{ar(s.unrecorded)}</td><td>{ar(s.remaining)}</td><td>{ar(s.plannedPct)}٪</td><td>{ar(donePct(s))}٪</td></tr>; })}</tbody>
      </table>
      <div className="mt-8 flex justify-end text-sm font-bold"><div className="text-center">مدير المدرسة<div className="mt-8">..............................</div></div></div>
    </div>
  );
}

/* ---------- قائمة التوزيعات ---------- */
function PlansList({ plans, stats, tName, isAdmin, onOpen, onNew, onEdit, onChanged }: { plans: Plan[]; stats: Map<string, Stat>; tName: Map<string, string>; isAdmin: boolean; onOpen: (id: string) => void; onNew: () => void; onEdit: (p: Plan) => void; onChanged: () => Promise<void> }) {
  const { list, ui } = useFilters(plans, tName);
  const del = async (p: Plan) => {
    if (!confirm(`حذف توزيع ${p.subject} ${classLabel(p.grade, p.section)} مع كل سجلات تنفيذه ومبرراته؟`)) return;
    const { error } = await supabase.from("curriculum_plans").delete().eq("id", p.id);
    if (error) return void toast.error("تعذّر الحذف");
    toast.success("حُذف التوزيع"); await onChanged();
  };
  return (
    <div>
      {isAdmin && <button className={`${btnP} mb-4`} onClick={onNew}><Plus className="h-4 w-4" /> توزيع منهج جديد</button>}
      {ui}
      {!list.length ? <Empty text={isAdmin ? "لا توجد توزيعات بعد." : "لا توجد توزيعات معتمدة لك بعد."} /> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => { const s = stats.get(p.id)!; return (
            <div key={p.id} className="rounded-xl border border-border bg-card p-4 transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md">
              <div className="mb-1 flex items-start justify-between gap-2">
                <div className="font-extrabold text-foreground">{p.subject} · {classLabel(p.grade, p.section)}</div>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${p.is_approved ? STATUS.full.cls : STATUS.partial.cls}`}>{p.is_approved ? "معتمد" : "مسودة"}</span>
              </div>
              <div className="mb-3 text-xs text-muted-foreground">{tName.get(p.teacher_id) ?? "—"} · {ar(Number(p.academic_year))}هـ · الفصل {ar(p.semester)} · {ar(s.total)} درس</div>
              <Bar value={donePct(s)} planned={s.plannedPct} />
              <div className="mt-3 flex flex-wrap gap-2">
                <button className={btn} onClick={() => onOpen(p.id)}>فتح</button>
                {isAdmin && <><button className={btn} onClick={() => onEdit(p)}><Pencil className="h-4 w-4" /> تعديل</button><button className={`${btn} hover:border-destructive hover:text-destructive`} onClick={() => void del(p)} aria-label="حذف"><Trash2 className="h-4 w-4" /></button></>}
              </div>
            </div>); })}
        </div>
      )}
    </div>
  );
}

/* ---------- محرر التوزيع ---------- */
type Row = DraftLesson & { id?: string; _k: string };
function PlanEditor({ initial, lessons, execMap, teachers, assigns, slots, preset, onClose, onSaved }: {
  initial: Plan | null; lessons: Lesson[]; execMap: Map<string, Exec>; teachers: { id: string; full_name: string }[]; assigns: { teacher_id: string; subject: string; grade: string; section: string }[]; slots: Slot[]; preset?: { teacher: string; year: string; sem: number } | null;
  onClose: () => void; onSaved: (id: string, again?: { teacher: string; year: string; sem: number }) => Promise<void>;
}) {
  const ai = useServerFn(extractCurriculum);
  const [year, setYear] = useState(initial?.academic_year ?? preset?.year ?? "1448");
  const [sem, setSem] = useState(initial?.semester ?? preset?.sem ?? 1);
  const [teacher, setTeacher] = useState(initial?.teacher_id ?? preset?.teacher ?? "");
  const [combo, setCombo] = useState(initial ? `${initial.subject}§${initial.grade}§${initial.section}` : "");
  const [fileName, setFileName] = useState(initial?.file_name ?? "");
  const [rows, setRows] = useState<Row[]>(() => lessons.map((l) => ({ ...l, _k: l.id })));
  const [busy, setBusy] = useState("");
  const [extra, setExtra] = useState<string[]>([]);
  const options = useMemo(() => {
    const m = new Map<string, { subject: string; grade: string; section: string }>();
    for (const a of [...assigns, ...slots]) if (a.teacher_id === teacher) { const k = key(a.subject, a.grade, a.section); if (!m.has(k)) m.set(k, { subject: a.subject, grade: a.grade, section: a.section }); }
    return [...m.values()];
  }, [assigns, slots, teacher]);
  const upd = (k: string, patch: Partial<Row>) => setRows((r) => r.map((x) => (x._k === k ? { ...x, ...patch } : x)));
  const [subject = "", grade = "", section = ""] = combo.split("§");
  const sameSubject = options.filter((o) => o.subject === subject && `${o.subject}§${o.grade}§${o.section}` !== combo);
  const sameGradeVals = sameSubject.filter((o) => normName(shortGrade(o.grade)) === normName(shortGrade(grade))).map((o) => `${o.subject}§${o.grade}§${o.section}`).join("|");
  // تطبيق التوزيع تلقائيًا على كل فصول نفس الصف (يمكن إلغاء أي فصل)
  useEffect(() => { setExtra(sameGradeVals ? sameGradeVals.split("|") : []); }, [sameGradeVals]);

  const onFile = async (f?: File) => {
    if (!f) return;
    setBusy("file");
    try {
      const out = await readDistribution(f, subject, ai);
      if (rows.length && !confirm(`استُخرج ${out.length} درسًا. استبدال الدروس الحالية؟ (إلغاء = إضافتها في النهاية)`)) setRows((r) => [...r, ...out.map((l) => ({ ...l, _k: crypto.randomUUID() }))]);
      else setRows((r) => [...r.filter((x) => x.id && execMap.has(x.id)), ...out.map((l) => ({ ...l, _k: crypto.randomUUID() }))]);
      setFileName(f.name);
      toast.success(`تم استخراج ${out.length} درسًا — راجعها قبل الحفظ`);
    } catch (e: any) { toast.error(e?.message ?? "تعذّر قراءة الملف"); }
    setBusy("");
  };

  const save = async (approve: boolean, again = false) => {
    if (!teacher || !combo) return void toast.error("اختر المعلم والمادة والفصل");
    const clean = rows.filter((r) => r.title.trim());
    if (!clean.length) return void toast.error("أضف درسًا واحدًا على الأقل");
    const bad = clean.filter((r) => r.week_no == null && !r.lesson_date).length;
    if (approve && bad && !confirm(`${bad} درسًا بلا أسبوع أو تاريخ ولن يظهر تلقائيًا في الحصة. الاعتماد على أي حال؟`)) return;
    setBusy("save");
    const payload = { academic_year: year, semester: sem, teacher_id: teacher, subject, grade, section, file_name: fileName, is_approved: approve };
    let id = initial?.id;
    if (id) {
      const { error } = await supabase.from("curriculum_plans").update(payload).eq("id", id);
      if (error) { setBusy(""); return void toast.error(error.code === "23505" ? "يوجد توزيع آخر لنفس المعلم والمادة والفصل والفصل الدراسي" : "تعذّر الحفظ"); }
    } else {
      const { data: u } = await supabase.auth.getUser();
      const { data, error } = await supabase.from("curriculum_plans").insert({ ...payload, created_by: u.user?.id ?? null }).select("id").single();
      if (error) { setBusy(""); return void toast.error(error.code === "23505" ? "يوجد توزيع لنفس المعلم والمادة والفصل والفصل الدراسي — افتحه وعدّله" : "تعذّر الحفظ"); }
      id = data.id;
    }
    const keep = new Set(clean.filter((r) => r.id).map((r) => r.id!));
    const removed = lessons.filter((l) => !keep.has(l.id)).map((l) => l.id);
    if (removed.length) await supabase.from("curriculum_lessons").delete().in("id", removed);
    const toRow = (r: Row, i: number, pid: string = id!) => ({ plan_id: pid, seq: i + 1, week_no: r.week_no, lesson_date: r.lesson_date || null, unit: r.unit.trim(), title: r.title.trim(), pages: r.pages.trim(), periods: Math.max(0, r.periods || 0) });
    for (const [i, r] of clean.entries()) if (r.id) await supabase.from("curriculum_lessons").update(toRow(r, i)).eq("id", r.id);
    const fresh = clean.map((r, i) => (r.id ? null : toRow(r, i))).filter(Boolean) as ReturnType<typeof toRow>[];
    if (fresh.length) { const { error } = await supabase.from("curriculum_lessons").insert(fresh); if (error) { setBusy(""); return void toast.error("تعذّر حفظ الدروس"); } }
    let added = 0, skipped = 0, synced = 0;
    {
      const { data: u } = await supabase.auth.getUser();
      for (const c of extra) {
        const [s2 = "", g2 = "", sec2 = ""] = c.split("§");
        const { data: cands } = await supabase.from("curriculum_plans").select("id, subject, grade, section").eq("academic_year", year).eq("semester", sem).eq("teacher_id", teacher);
        const ex = (cands ?? []).find((x) => key(x.subject, x.grade, x.section) === key(s2, g2, sec2));
        if (ex) {
          if (!initial) { skipped++; continue; }
          const { data: old } = await supabase.from("curriculum_lessons").select("id, seq").eq("plan_id", ex.id).order("seq");
          const oldL = old ?? [];
          let bad = false;
          for (const [i, r] of clean.entries()) {
            const o = oldL[i];
            const res = o ? await supabase.from("curriculum_lessons").update(toRow(r, i, ex.id)).eq("id", o.id) : await supabase.from("curriculum_lessons").insert(toRow(r, i, ex.id));
            if (res.error) { bad = true; break; }
          }
          if (bad) { skipped++; continue; }
          const surplus = oldL.slice(clean.length).map((o) => o.id);
          if (surplus.length) {
            const { data: used } = await supabase.from("curriculum_executions").select("lesson_id").in("lesson_id", surplus);
            const usedSet = new Set((used ?? []).map((x) => x.lesson_id));
            const del = surplus.filter((x) => !usedSet.has(x));
            if (del.length) await supabase.from("curriculum_lessons").delete().in("id", del);
          }
          await supabase.from("curriculum_plans").update({ file_name: fileName, is_approved: approve }).eq("id", ex.id);
          synced++;
          continue;
        }
        const { data, error } = await supabase.from("curriculum_plans").insert({ ...payload, subject: s2, grade: g2, section: sec2, created_by: u.user?.id ?? null }).select("id").single();
        if (error || !data) { skipped++; continue; }
        const { error: le } = await supabase.from("curriculum_lessons").insert(clean.map((r, i) => toRow(r, i, data.id)));
        if (le) { await supabase.from("curriculum_plans").delete().eq("id", data.id); skipped++; } else added++;
      }
    }
    setBusy("");
    toast.success((approve ? "تم حفظ التوزيع واعتماده" : "تم حفظ المسودة") + (added ? ` وتطبيقه على ${ar(added)} فصل إضافي` : "") + (synced ? ` وتحديث ${ar(synced)} فصل من نفس الصف` : "") + (skipped ? ` — تعذّر ${ar(skipped)} فصل (له توزيع سابق)` : ""));
    await onSaved(id!, again ? { teacher, year, sem } : undefined);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-foreground/40 p-2 backdrop-blur-sm sm:p-6 print:hidden" dir="rtl">
      <div className="mx-auto max-w-5xl rounded-2xl border border-border bg-background p-4 shadow-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-extrabold">{initial ? "تعديل توزيع المنهج" : "توزيع منهج جديد"}</h2><button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg border border-border" aria-label="إغلاق"><X className="h-4 w-4" /></button></div>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="text-xs font-bold text-muted-foreground">العام الدراسي<select className={inp} value={year} onChange={(e) => setYear(e.target.value)}>{YEARS.map((y) => <option key={y} value={y}>{y}هـ</option>)}</select></label>
          <label className="text-xs font-bold text-muted-foreground">الفصل الدراسي<select className={inp} value={sem} onChange={(e) => setSem(Number(e.target.value))}><option value={1}>الأول</option><option value={2}>الثاني</option><option value={3}>الثالث</option></select></label>
          <label className="text-xs font-bold text-muted-foreground">المعلم<select className={inp} value={teacher} onChange={(e) => { setTeacher(e.target.value); setCombo(""); }}><option value="">اختر</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select></label>
          <label className="text-xs font-bold text-muted-foreground">المادة والصف والفصل<select className={inp} value={combo} onChange={(e) => setCombo(e.target.value)} disabled={!teacher}><option value="">{teacher && !options.length ? "لا توجد مواد مسندة لهذا المعلم" : "اختر"}</option>{initial && !options.some((o) => `${o.subject}§${o.grade}§${o.section}` === combo) && <option value={combo}>{subject} · {classLabel(grade, section)}</option>}{options.map((o) => <option key={key(o.subject, o.grade, o.section)} value={`${o.subject}§${o.grade}§${o.section}`}>{o.subject} · {classLabel(o.grade, o.section)}</option>)}</select></label>
        </div>
        {sameSubject.length > 0 && (
          <div className="mt-3 rounded-xl border border-border bg-muted/40 p-3">
            <div className="mb-2 text-xs font-bold text-muted-foreground">تطبيق نفس التوزيع على بقية فصول الصف في مادة «{subject}» (محدّدة تلقائيًا — ألغِ ما لا تريده. لكل فصل تنفيذه الخاص ولا تتأثر حالات التنفيذ المسجلة)</div>
            <div className="flex flex-wrap gap-2">
              {sameSubject.map((o) => { const v = `${o.subject}§${o.grade}§${o.section}`; const on = extra.includes(v); return (
                <label key={v} className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold ${on ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>
                  <input type="checkbox" checked={on} onChange={() => setExtra((x) => (on ? x.filter((y) => y !== v) : [...x, v]))} />{classLabel(o.grade, o.section)}
                </label>); })}
            </div>
          </div>
        )}
        <div className="my-4 flex flex-wrap items-center gap-2">
          <label className={`${btn} cursor-pointer`}>{busy === "file" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} رفع التوزيع (Excel أو PDF)<input type="file" hidden accept=".xlsx,.xls,.csv,.pdf" disabled={!!busy} onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} /></label>
          <button className={btn} onClick={() => setRows((r) => [...r, { _k: crypto.randomUUID(), week_no: r[r.length - 1]?.week_no ?? 1, lesson_date: null, unit: r[r.length - 1]?.unit ?? "", title: "", pages: "", periods: 1 }])}><Plus className="h-4 w-4" /> درس يدويًا</button>
          {fileName && <span className="text-xs text-muted-foreground">الملف: {fileName}</span>}
        </div>
        <p className="mb-2 text-xs text-muted-foreground">راجع البيانات المستخرجة وصحّحها قبل الاعتماد. يكفي رقم الأسبوع (حسب تقويم المنصة) أو تاريخ الدرس.</p>
        <div className="max-h-[50vh] overflow-auto rounded-xl border border-border">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="sticky top-0 bg-muted text-xs text-muted-foreground"><tr>{["م", "الأسبوع", "التاريخ", "الوحدة", "الدرس", "الصفحات", "الحصص", ""].map((h) => <th key={h} className="p-2 text-right">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r._k} className="border-t border-border">
                  <td className="p-1.5 text-center text-xs">{ar(i + 1)}</td>
                  <td className="w-20 p-1.5"><input type="number" min={1} className={inp} value={r.week_no ?? ""} onChange={(e) => upd(r._k, { week_no: e.target.value ? Number(e.target.value) : null })} /></td>
                  <td className="w-36 p-1.5"><input type="date" className={inp} value={r.lesson_date ?? ""} onChange={(e) => upd(r._k, { lesson_date: e.target.value || null })} /></td>
                  <td className="p-1.5"><input className={inp} value={r.unit} onChange={(e) => upd(r._k, { unit: e.target.value })} /></td>
                  <td className="p-1.5"><input className={`${inp} ${!r.title.trim() ? "border-destructive" : ""}`} value={r.title} onChange={(e) => upd(r._k, { title: e.target.value })} /></td>
                  <td className="w-24 p-1.5"><input className={inp} value={r.pages} onChange={(e) => upd(r._k, { pages: e.target.value })} /></td>
                  <td className="w-16 p-1.5"><input type="number" min={0} className={inp} value={r.periods} onChange={(e) => upd(r._k, { periods: Number(e.target.value) || 0 })} /></td>
                  <td className="p-1.5"><button className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:text-destructive" aria-label="حذف الدرس" onClick={() => { if (r.id && execMap.has(r.id) && !confirm("لهذا الدرس سجل تنفيذ؛ سيُحذف معه. متابعة؟")) return; setRows((x) => x.filter((y) => y._k !== r._k)); }}><Trash2 className="h-4 w-4" /></button></td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={8} className="p-6 text-center text-sm text-muted-foreground">ارفع ملف التوزيع أو أضف الدروس يدويًا.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button className={btn} disabled={!!busy} onClick={() => void save(false)}><Save className="h-4 w-4" /> حفظ كمسودة</button>
          {!initial && <button className={btn} disabled={!!busy} onClick={() => void save(true, true)}><Plus className="h-4 w-4" /> حفظ واعتماد + توزيع مادة أخرى لنفس المعلم</button>}
          <button className={btnP} disabled={!!busy} onClick={() => void save(true)}>{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} حفظ واعتماد</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- رصد جماعي: يطبق الرصد على الدرس نفسه (بالترتيب) في جميع فصول المعلم المسندة بنفس الصف والمادة ---------- */
const gKey = (s: string) => String(s ?? "").replace(/\s+/g, " ").replace(/\s*الكل$/u, "").trim();
type Sib = { plan: Plan; lessons: Lesson[] };
const mirrorsOf = (l: Lesson, sibs: Sib[]) => sibs.map((s) => s.lessons.find((x) => x.seq === l.seq)).filter((x): x is Lesson => !!x);
async function recordMany(list: { lesson: Lesson; mode: "group" | "individual" }[], status: Status, now: string, ahead_agrees: boolean | null = null) {
  const { data: u } = await supabase.auth.getUser();
  const rows = list.map(({ lesson, mode }) => ({ lesson_id: lesson.id, status, ahead_agrees, edit_mode: mode, exec_date: now, recorded_by: u.user?.id ?? null }));
  return rows.length ? supabase.from("curriculum_executions").upsert(rows as any, { onConflict: "lesson_id" }) : { error: null };
}

function BulkWeeks({ lessons, siblings, all, execMap, now, onChanged }: { lessons: Lesson[]; siblings: Sib[]; all: boolean; execMap: Map<string, Exec>; now: string; onChanged: () => Promise<void> }) {
  const weeks = [...new Set(lessons.map((l) => l.week_no).filter((w): w is number => w != null))].sort((a, b) => a - b);
  const [from, setFrom] = useState<number>(weeks[0] ?? 1);
  const [to, setTo] = useState<number>(weeks[Math.min(3, weeks.length - 1)] ?? 1);
  const review = useAheadReview();
  const [status, setStatus] = useState<Status>("full");
  const [busy, setBusy] = useState(false);
  if (!weeks.length) return null;
  const own = lessons.filter((l) => l.week_no != null && l.week_no >= Math.min(from, to) && l.week_no <= Math.max(from, to));
  const target = [...own.map((l) => ({ lesson: l, mode: (all ? "group" : "individual") as "group" | "individual" })), ...(all ? own.flatMap((l) => mirrorsOf(l, siblings)).filter((m) => (execMap.get(m.id) as any)?.edit_mode !== "individual").map((m) => ({ lesson: m, mode: "group" as const })) : [])];
  const run = async () => {
    if (!target.length) return;
    if (!confirm(`رصد ${ar(target.length)} درسًا${all && siblings.length ? ` في ${ar(siblings.length + 1)} فصول` : ""} من الأسبوع ${ar(Math.min(from, to))} إلى ${ar(Math.max(from, to))} بحالة «${STATUS[status].label}»؟`)) return;
    const decision = status === "ahead" ? await review.ask() : null;
    if (status === "ahead" && decision === null) return;
    setBusy(true);
    const { error } = await recordMany(target, status, now, decision);
    if (error) toast.error("تعذّر الرصد"); else toast.success(`تم رصد ${ar(target.length)} درسًا: ${STATUS[status].label}`);
    await onChanged();
    setBusy(false);
  };
  const sel = "h-9 rounded-lg border border-border bg-background px-2 text-sm";
  return (
    <div className="mb-4 rounded-xl border border-primary/30 bg-primary/5 p-4">
      {review.dialog}
      <div className="mb-2 font-extrabold text-foreground">رصد سريع بالأسابيع</div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>من الأسبوع</span>
        <select className={sel} value={from} onChange={(e) => setFrom(Number(e.target.value))}>{weeks.map((w) => <option key={w} value={w}>{ar(w)}</option>)}</select>
        <span>إلى الأسبوع</span>
        <select className={sel} value={to} onChange={(e) => setTo(Number(e.target.value))}>{weeks.map((w) => <option key={w} value={w}>{ar(w)}</option>)}</select>
        <select className={sel} value={status} onChange={(e) => setStatus(e.target.value as Status)}>{STATUS_OPTIONS.map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}</select>
        <button className={btn} disabled={busy || !target.length} onClick={() => void run()}>{busy ? "جارٍ الرصد…" : `رصد ${ar(target.length)} درسًا`}</button>
      </div>
    </div>
  );
}

/* ---------- تفاصيل التوزيع ---------- */
function PlanDetail({ plan, lessons, siblings, execMap, justs, isAdmin, myId, teacherName, stat, weekly, sch, now, onBack, onChanged, onEdit, onPrint }: {
  plan: Plan; lessons: Lesson[]; siblings: Sib[]; execMap: Map<string, Exec>; justs: Just[]; isAdmin: boolean; myId: string | null; teacherName: string; stat: Stat; weekly: number;
  sch: ReturnType<typeof useSchedule>; now: string; onBack: () => void; onChanged: () => Promise<void>; onEdit: () => void; onPrint: () => void;
}) {
  const [busy, setBusy] = useState("");
  const [all, setAll] = useState(true);
  const [draft, setDraft] = useState<Record<string, { kind: Just["kind"]; body: string; id?: string }>>({});
  const review = useAheadReview();
  const comp = compensation(stat, weekly);
  const groupOn = all && siblings.length > 0;

  const setStatus = async (l: Lesson, status: Status | null) => {
    const decision = status === "ahead" ? await review.ask() : null;
    if (status === "ahead" && decision === null) return;
    setBusy(l.id);
    const mirrors = groupOn ? mirrorsOf(l, siblings).filter((m) => (execMap.get(m.id) as any)?.edit_mode !== "individual") : [];
    const { error } = status == null
      ? await supabase.from("curriculum_executions").delete().in("lesson_id", [l.id, ...mirrors.map((m) => m.id)])
      : await recordMany([{ lesson: l, mode: groupOn ? "group" : "individual" }, ...mirrors.map((m) => ({ lesson: m, mode: "group" as const }))], status, now, decision);
    if (error) toast.error("تعذّر حفظ الحالة"); else { toast.success(status ? `تم الرصد: ${STATUS[status].label}${mirrors.length ? ` في ${ar(mirrors.length + 1)} فصول` : ""}` : "أُلغي الرصد"); await onChanged(); }
    setBusy("");
  };
  const saveJust = async (l: Lesson) => {
    const d = draft[l.id]; if (!d?.body.trim() || !myId) return;
    setBusy(`j${l.id}`);
    const { data: u } = await supabase.auth.getUser();
    const { error } = d.id ? await supabase.from("curriculum_justifications").update({ kind: d.kind, body: d.body.trim() }).eq("id", d.id)
      : await supabase.from("curriculum_justifications").insert({ lesson_id: l.id, teacher_id: myId, kind: d.kind, body: d.body.trim(), created_by: u.user?.id ?? null });
    if (error) toast.error("تعذّر الحفظ"); else { toast.success("تم الحفظ وأصبح ظاهرًا للمدير"); setDraft((x) => { const n = { ...x }; delete n[l.id]; return n; }); await onChanged(); }
    setBusy("");
  };
  const delJust = async (j: Just) => { if (!confirm("حذف هذا المبرر؟")) return; const { error } = await supabase.from("curriculum_justifications").delete().eq("id", j.id); if (error) toast.error("تعذّر الحذف"); else await onChanged(); };

  return (
    <div>
      {review.dialog}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button className={btn} onClick={onBack}><ArrowRight className="h-4 w-4" /> رجوع</button>
        <button className={btn} onClick={onPrint}><Printer className="h-4 w-4" /> طباعة التقرير الفردي / PDF</button>
        {isAdmin && <button className={btn} onClick={onEdit}><Pencil className="h-4 w-4" /> تعديل التوزيع</button>}
        {!plan.is_approved && <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${STATUS.partial.cls}`}>مسودة — غير ظاهرة للمعلم</span>}
      </div>
      <div className="mb-4 rounded-xl border border-border bg-card p-4">
        <div className="text-lg font-extrabold text-foreground">{plan.subject} · {classLabel(plan.grade, plan.section)}</div>
        <div className="mb-3 text-sm text-muted-foreground">{teacherName} · {ar(Number(plan.academic_year))}هـ · الفصل الدراسي {ar(plan.semester)} · {ar(weekly)} حصص أسبوعيًا في الجدول</div>
        <div className="mb-2 text-sm font-bold">الموافقة {ar(donePct(stat))}٪ <span className="mt-1 block font-normal text-muted-foreground">تغطية الرصد {ar(stat.plannedPct)}٪</span></div>
        <Bar value={donePct(stat)} planned={stat.plannedPct} />
        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-7">
          {[["الدروس", stat.total], ["مطابق تماماً", stat.full], ["مناسب", stat.partial], ["متقدم", stat.ahead], ["متأخر", stat.behind], ["موافق", stat.done], ["غير مرصود", stat.total - stat.full - stat.partial - stat.not - stat.postponed - stat.ahead]].map(([l, v]) => <div key={l as string} className="rounded-lg bg-muted/50 p-2"><div className="text-muted-foreground">{l}</div><div className="text-base font-extrabold">{ar(v as number)}</div></div>)}
        </div>
        {stat.undated > 0 && <p className="mt-2 text-xs text-gold">{ar(stat.undated)} درس بلا أسبوع/تاريخ صحيح — لا يُحتسب في المقارنة.</p>}
      </div>
      {!!comp.length && (
        <div className="mb-4 rounded-xl border border-gold/50 bg-gold/10 p-4 text-sm">
          <div className="mb-2 font-extrabold text-foreground">خطة تعويض مقترحة</div>
          <ul className="list-disc space-y-1 pr-5">{comp.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      )}
      {isAdmin && siblings.length > 0 && (
        <label className="mb-3 flex cursor-pointer flex-wrap items-center gap-2 rounded-xl border border-gold/50 bg-gold/10 p-3 text-sm font-bold">
          <input type="checkbox" className="h-4 w-4" checked={all} onChange={(e) => setAll(e.target.checked)} />
          رصد جماعي: تطبيق الرصد على جميع فصول المعلم في هذا الصف ({[plan, ...siblings.map((s) => s.plan)].map((p) => classLabel(p.grade, p.section)).join("، ")})
          <span className="text-xs font-normal text-muted-foreground">— ألغِ التحديد لتعديل هذا الفصل فرديًا؛ الفصول المعدلة فرديًا لا تتأثر.</span>
        </label>
      )}
      {isAdmin && <BulkWeeks lessons={lessons} siblings={siblings} all={groupOn} execMap={execMap} now={now} onChanged={onChanged} />}
      <div className="space-y-2">
        {lessons.map((l, i) => {
          const e = execMap.get(l.id);
          const w = sch.window(plan, l);
          const off = l.lesson_date ? sch.off.get(l.lesson_date) : undefined;
          const due = !!w && w.to < now;
          const mine = justs.filter((j) => j.lesson_id === l.id);
          const d = draft[l.id];
          return (
            <div key={l.id} className={`rounded-xl border bg-card p-3 ${w && now >= w.from && now <= w.to ? "border-gold" : "border-border"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs text-muted-foreground">{ar(i + 1)} · {l.week_no ? `الأسبوع ${ar(l.week_no)}` : "بلا أسبوع"}{l.lesson_date ? ` · ${gDate(l.lesson_date)}` : w ? ` · ${gDate(w.from)}–${gDate(w.to)}` : ""}{l.unit ? ` · ${l.unit}` : ""}</div>
                  <div className="font-bold text-foreground">{l.title}</div>
                  <div className="text-xs text-muted-foreground">{l.pages ? `ص ${l.pages} · ` : ""}{ar(l.periods)} حصة</div>
                  {off && <div className="text-xs text-gold">موعده يوافق إجازة ({off}) — عدّل تاريخه.</div>}
                </div>
                <div className="text-left">
                  {e ? <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-bold ${STATUS[e.status].cls}`}>{STATUS[e.status].label}{aheadDetail(e)} · {gDate(e.exec_date)}</span>
                    : <span className="text-xs text-muted-foreground">{due ? "حان موعده — غير مرصود" : "لم يحن موعده"}</span>}
                </div>
              </div>
              {isAdmin && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {STATUS_OPTIONS.map((s) => <button key={s} disabled={busy === l.id} onClick={() => void setStatus(l, s)} className={`h-8 rounded-lg border px-2.5 text-xs font-bold transition ${e?.status === s ? STATUS[s].cls : "border-dashed border-border text-muted-foreground hover:border-primary hover:text-primary"}`}>{e?.status === s && <CheckCircle2 className="-mt-0.5 me-1 inline h-3.5 w-3.5" />}{STATUS[s].label}</button>)}
                  {e && <button disabled={busy === l.id} onClick={() => void setStatus(l, null)} className="h-8 px-2 text-xs text-muted-foreground hover:text-destructive">إلغاء الرصد</button>}
                  {e && e.history.length > 1 && <span className="self-center text-[11px] text-muted-foreground">عُدّل {ar(e.history.length - 1)} مرة</span>}
                </div>
              )}
              {mine.map((j) => (
                <div key={j.id} className="mt-2 rounded-lg bg-muted/50 p-2 text-sm">
                  <b>{KIND[j.kind]}:</b> {j.body} <span className="text-[11px] text-muted-foreground">({gDate(j.created_at.slice(0, 10))}{j.updated_at.slice(0, 16) !== j.created_at.slice(0, 16) ? " · معدّل" : ""})</span>
                  {!isAdmin && <span className="ms-2"><button className="text-xs font-bold text-primary" onClick={() => setDraft((x) => ({ ...x, [l.id]: { kind: j.kind, body: j.body, id: j.id } }))}>تعديل</button> <button className="ms-1 text-xs font-bold text-destructive" onClick={() => void delJust(j)}>حذف</button></span>}
                </div>
              ))}
              {!isAdmin && (d ? (
                <div className="mt-2 grid gap-2 sm:grid-cols-[180px_1fr_auto]">
                  <select className={inp} value={d.kind} onChange={(e2) => setDraft((x) => ({ ...x, [l.id]: { ...d, kind: e2.target.value as Just["kind"] } }))}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  <input className={inp} autoFocus value={d.body} maxLength={600} placeholder="اكتب السبب أو الملاحظة" onChange={(e2) => setDraft((x) => ({ ...x, [l.id]: { ...d, body: e2.target.value } }))} />
                  <div className="flex gap-1"><button className={btnP} disabled={!d.body.trim() || busy === `j${l.id}`} onClick={() => void saveJust(l)}>حفظ</button><button className={btn} onClick={() => setDraft((x) => { const n = { ...x }; delete n[l.id]; return n; })}>إلغاء</button></div>
                </div>
              ) : <button className="mt-2 text-xs font-bold text-primary hover:underline" onClick={() => setDraft((x) => ({ ...x, [l.id]: { kind: "note", body: "" } }))}>+ سبب تقدم/تأخر أو ملاحظة</button>)}
            </div>
          );
        })}
        {!lessons.length && <Empty text="لا توجد دروس في هذا التوزيع." />}
      </div>
    </div>
  );
}

function PlanPrint({ plan, lessons, execMap, justs, stat, teacherName, sch, weekly }: { plan: Plan; lessons: Lesson[]; execMap: Map<string, Exec>; justs: Just[]; stat: Stat; teacherName: string; sch: ReturnType<typeof useSchedule>; weekly: number }) {
  return (
    <div>
      <PrintHeader title="تقرير متابعة تنفيذ المنهج" sub={`${teacherName} · ${plan.subject} · ${classLabel(plan.grade, plan.section)} · ${ar(Number(plan.academic_year))}هـ · الفصل ${ar(plan.semester)}`} />
      <table className="mt-2 w-full border-collapse text-center">
        <tbody><tr>{[["الدروس", stat.total], ["مطابق تماماً", stat.full], ["مناسب", stat.partial], ["متقدم", stat.ahead], ["متأخر", stat.behind], ["موافق", stat.done], ["غير مرصود", stat.total - stat.full - stat.partial - stat.not - stat.postponed - stat.ahead]].map(([l, v]) => <td key={l as string}><div style={{ fontSize: "8pt" }}>{l}</div><b>{ar(v as number)}</b></td>)}<td><div style={{ fontSize: "8pt" }}>الموافقة / تغطية الرصد</div><b>{ar(donePct(stat))}٪ / {ar(stat.plannedPct)}٪</b></td></tr></tbody>
      </table>
      <table className="mt-3 w-full border-collapse">
        <thead><tr>{["م", "الأسبوع", "الموعد", "الوحدة", "الدرس", "الصفحات", "الحالة", "مبررات المعلم"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{lessons.map((l, i) => { const e = execMap.get(l.id); const w = sch.window(plan, l); return (
          <tr key={l.id}><td>{ar(i + 1)}</td><td>{l.week_no ? ar(l.week_no) : "—"}</td><td>{w ? gDate(w.from) : "—"}</td><td>{l.unit}</td><td>{l.title}</td><td>{l.pages}</td><td>{e ? STATUS[e.status].label + aheadDetail(e) : "—"}</td><td>{justs.filter((j) => j.lesson_id === l.id).map((j) => `${KIND[j.kind]}: ${j.body}`).join(" | ")}</td></tr>); })}</tbody>
      </table>
      {compensation(stat, weekly).length > 0 && <div className="mt-3 text-sm"><b>خطة تعويض مقترحة:</b><ul className="list-disc pr-5">{compensation(stat, weekly).map((c) => <li key={c}>{c}</li>)}</ul></div>}
      <div className="mt-8 flex justify-between text-sm font-bold"><div className="text-center">المعلم<div className="mt-1 font-normal">{teacherName}</div><div className="mt-6">..............................</div></div><div className="text-center">مدير المدرسة<div className="mt-7">..............................</div></div></div>
    </div>
  );
}
