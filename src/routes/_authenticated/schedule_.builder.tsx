import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, BookOpen, CalendarCog, CheckCircle2, DoorOpen, ClipboardCheck, FileBarChart, Home, Layers, Lock, LockOpen, Plus, Printer, Save, Settings, Search, Shuffle, Trash2, Upload, Users, Wand2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { ar } from "@/lib/schedule-utils";
import { saveTimetable } from "@/lib/school-timetable";
import { generateTimetable, testTimetable, type BuilderCard, type BuilderRelation, type BuilderSlot } from "@/lib/timetable-builder";
import { LessonCardsPanel } from "@/components/lesson-cards-panel";
import type { LessonCard } from "@/lib/lesson-card-assignment";

const SECTIONS = ["home", "settings", "subjects", "teachers", "classes", "rooms", "cards", "timetable", "test", "reports"] as const;
type Sec = (typeof SECTIONS)[number];

export const Route = createFileRoute("/_authenticated/schedule_/builder")({
  validateSearch: (s: Record<string, unknown>): { s: Sec } => ({ s: SECTIONS.includes(s["s"] as Sec) ? (s["s"] as Sec) : "home" }),
  head: () => ({
    meta: [
      { title: "بناء الجدول الدراسي | منصة السلطان المدرسية" },
      { name: "description", content: "بناء الجدول الدراسي لعام جديد: الإعدادات والمواد والمعلمون والفصول وبطاقات الحصص والتوزيع والاختبار والتقارير." },
      { property: "og:title", content: "بناء الجدول الدراسي | منصة السلطان المدرسية" },
      { property: "og:description", content: "خطوات بناء الجدول الدراسي من الصفر مع توزيع تلقائي وتعديل يدوي واختبار قبل الاعتماد." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BuilderPage,
});

const NAV: { k: Sec; l: string; I: typeof Home }[] = [
  { k: "home", l: "الرئيسية", I: Home }, { k: "settings", l: "الإعدادات", I: Settings }, { k: "subjects", l: "المواد والنصاب", I: BookOpen },
  { k: "teachers", l: "المعلمون", I: Users }, { k: "classes", l: "الصفوف والفصول", I: Layers }, { k: "rooms", l: "الغرف", I: DoorOpen }, { k: "cards", l: "بطاقات الحصص", I: ClipboardCheck },
  { k: "timetable", l: "الجدول", I: CalendarCog }, { k: "test", l: "اختبار الجدول", I: CheckCircle2 }, { k: "reports", l: "التقارير", I: FileBarChart },
];
const inp = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";

type Year = { id: string; name: string; sem1_start: string | null; sem1_end: string | null; sem2_start: string | null; sem2_end: string | null; tested_at: string | null; approved_at: string | null; created_at: string; school_name: string; principal_name: string; logo_url: string; semester: string; school_type: string; stage_label: string; week_days: number; max_class_daily: number };
type Period = { id: string; period_no: number; start_time: string; end_time: string; name: string; kind: string; sort: number; stage_id: string | null };
type RelationRow = { id: string; name: string; kind: string; card_a: string; card_b: string; card_ids: string[] | null; strength: string; weight: number; min_gap: number | null; room_id: string | null; capacity: number | null };

type Data = {
  days: { id: string; day_index: number; name: string; active: boolean }[]; periods: Period[]; allPeriods: Period[]; special: { id: string; day_date: string; note: string; periods: unknown }[];
  holidays: { id: string; name: string; start_date: string; end_date: string; kind: string }[]; stages: { id: string; name: string }[]; rooms: { id: string; name: string; capacity: number | null; kind: string }[]; classGroups: { id: string; section_id: string; name: string }[];
  subjects: { id: string; name: string; short_name: string; color: string; kind: string; room_id: string | null; max_daily: number; allow_double: boolean; heavy: boolean; needs_room: boolean }[]; quotas: { id: string; subject_id: string; grade_id: string; weekly: number }[];
  teachers: { id: string; teacher_id: string | null; full_name: string; specialization: string; max_load: number; short_name: string; phone: string; color: string; stage_ids: string[]; subject_ids: string[]; is_vacant: boolean; max_daily: number | null; max_consecutive: number | null; max_gaps: number | null; rest_day: number | null }[];
  avail: { id: string; tt_teacher_id: string; day: number; period: number; status: string }[]; roles: { id: string; tt_teacher_id: string; role: string; reduction: number }[];
  grades: { id: string; name: string; sort: number; stage_id: string | null }[]; sections: { id: string; grade_id: string; name: string; homeroom_teacher_id: string | null; room_id: string | null; students: number | null }[];
  groups: { id: string; name: string; section_ids: string[] }[];
  cards: LessonCard[];
  relations: BuilderRelation[];
  slots: { id: string; card_id: string; day: number; period: number; locked: boolean }[]; versions: { id: string; name: string; slots: unknown; approved: boolean; created_at: string }[];
  fair: { id: string; max_daily: number; max_consecutive: number; spread_subjects: boolean } | null;
};
const EMPTY: Data = { days: [], periods: [], allPeriods: [], special: [], holidays: [], stages: [], rooms: [], subjects: [], quotas: [], teachers: [], avail: [], roles: [], grades: [], sections: [], groups: [], classGroups: [], cards: [], relations: [], slots: [], versions: [], fair: null };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tb = (t: string) => supabase.from(t as "tt_days") as any;
async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>) { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; }

function BuilderPage() {
  const { isAdmin } = Route.useRouteContext();
  const { s } = Route.useSearch();
  const [years, setYears] = useState<Year[]>([]);
  const [yearId, setYearId] = useState<string>("");
  const [d, setD] = useState<Data>(EMPTY);
  const [loading, setLoading] = useState(true);
  const year = years.find((y) => y.id === yearId) ?? null;

  const loadYears = useCallback(async () => {
    const { data } = await supabase.from("tt_academic_years").select("*").order("created_at", { ascending: false });
    const list = (data ?? []) as Year[]; setYears(list);
    setYearId((cur) => (cur && list.some((y) => y.id === cur) ? cur : list[0]?.id ?? ""));
    if (!list.length) setLoading(false);
  }, []);
  const load = useCallback(async () => {
    if (!yearId) return;
    const q = (t: string, order = "created_at") => tb(t).select("*").eq("year_id", yearId).order(order);
    const r = await Promise.all([q("tt_days", "day_index"), q("tt_periods", "sort"), q("tt_holidays", "start_date"), q("tt_stages", "sort"), q("tt_rooms"), q("tt_subjects", "sort"), tb("tt_subject_quotas").select("*").eq("year_id", yearId), q("tt_teachers", "full_name"), tb("tt_teacher_availability").select("*").eq("year_id", yearId), tb("tt_teacher_roles").select("*").eq("year_id", yearId), q("tt_grades", "sort"), q("tt_sections", "name"), q("tt_section_groups"), q("tt_lesson_cards"), tb("tt_timetable_slots").select("*").eq("year_id", yearId), q("tt_versions"), tb("tt_fairness_settings").select("*").eq("year_id", yearId).maybeSingle(), q("tt_special_days", "day_date"), q("tt_class_groups", "name"), q("tt_card_relations", "name")]);
    const v = r.map((x: { data: unknown }) => x.data ?? []);
    const all = v[1] as Period[];
    const relations: BuilderRelation[] = (v[19] as RelationRow[]).map((r) => ({ id: r.id, name: r.name, kind: r.kind as BuilderRelation["kind"], cardIds: r.card_ids?.length ? r.card_ids : [r.card_a, r.card_b], strength: r.strength as BuilderRelation["strength"], weight: r.weight, minGap: r.min_gap, roomId: r.room_id, capacity: r.capacity }));
    setD({ days: v[0], allPeriods: all, periods: all.filter((p) => !p.stage_id && p.kind === "teaching"), special: v[17], holidays: v[2], stages: v[3], rooms: v[4], subjects: v[5], quotas: v[6], teachers: v[7], avail: v[8], roles: v[9], grades: v[10], sections: v[11], groups: v[12], cards: v[13], slots: v[14], versions: v[15], fair: r[16].data ?? null, classGroups: v[18], relations } as Data);
    setLoading(false);
  }, [yearId]);
  useEffect(() => { if (isAdmin) void loadYears(); }, [isAdmin, loadYears]);
  useEffect(() => { setLoading(true); void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok); await load(); await loadYears(); } catch (e) { toast.error(e instanceof Error ? e.message : "تعذر الحفظ"); }
  };

  const steps = useMemo(() => {
    const totalWeekly = d.cards.reduce((a, c) => a + c.weekly, 0);
    return [
      { k: "settings" as Sec, l: "الإعدادات", done: d.days.some((x) => x.active) && d.periods.length > 0 },
      { k: "subjects" as Sec, l: "المواد", done: d.subjects.length > 0 },
      { k: "teachers" as Sec, l: "المعلمون", done: d.teachers.length > 0 },
      { k: "classes" as Sec, l: "الفصول", done: d.sections.length > 0 },
      { k: "cards" as Sec, l: "البطاقات", done: d.cards.length > 0 && d.cards.every((c) => c.tt_teacher_id) },
      { k: "timetable" as Sec, l: "الجدول", done: totalWeekly > 0 && d.slots.length >= totalWeekly },
      { k: "test" as Sec, l: "الاختبار", done: Boolean(year?.tested_at) },
    ];
  }, [d, year]);
  const unlocked = (k: Sec) => {
    if (k === "home" || k === "rooms") return true;
    if (k === "reports") return steps[5]?.done ?? false;
    const i = steps.findIndex((x) => x.k === k);
    return steps.slice(0, i).every((x) => x.done);
  };
  const pct = Math.round((steps.filter((x) => x.done).length / steps.length) * 100);

  if (!isAdmin) return <div className="p-10 text-center text-muted-foreground">هذه الأداة متاحة لمدير المنصة فقط.</div>;
  const active = unlocked(s) ? s : "home";

  return (
    <div dir="rtl" className="min-h-screen bg-background font-sans text-foreground">
      <header className="no-print border-b border-border bg-card/60">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-5 py-4 sm:px-8">
          <Link to="/schedule" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowRight className="h-4 w-4" />الجدول المدرسي</Link>
          <span className="text-muted-foreground">/</span><span className="text-sm font-medium">بناء الجدول الدراسي</span>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-8">
        <YearBar years={years} yearId={yearId} setYearId={setYearId} onChange={async (id) => { setYearId(id); await loadYears(); }} />
        {!year ? <p className="mt-10 text-center text-muted-foreground">{loading ? "جارٍ التحميل…" : "أنشئ عامًا دراسيًا للبدء."}</p> : (
          <div className="mt-6 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
            <nav className="no-print flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible" aria-label="أقسام بناء الجدول">
              {NAV.map(({ k, l, I }) => {
                const open = unlocked(k);
                return open ? (
                  <Link key={k} to="/schedule/builder" search={{ s: k }} className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm ${active === k ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}><I className="h-4 w-4" />{l}</Link>
                ) : <span key={k} title="أكمل الخطوة السابقة أولًا" className="flex shrink-0 cursor-not-allowed items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground/60"><Lock className="h-4 w-4" />{l}</span>;
              })}
            </nav>
            <section className="min-w-0">
              {loading ? <p className="text-muted-foreground">جارٍ التحميل…</p> : <>
                {active === "home" && <HomeSec steps={steps} pct={pct} unlocked={unlocked} year={year} />}
                {active === "settings" && <SettingsSec y={year} d={d} run={run} />}
                {active === "subjects" && <SubjectsSec y={year} d={d} run={run} />}
                {active === "teachers" && <TeachersSec y={year} d={d} run={run} />}
                {active === "classes" && <ClassesSec y={year} d={d} run={run} />}
                {active === "rooms" && <RoomsSec y={year} d={d} run={run} />}
                {active === "cards" && <CardsSec y={year} d={d} run={run} />}
                {active === "timetable" && <TimetableSec y={year} d={d} run={run} />}
                {active === "test" && <TestSec y={year} d={d} run={run} />}
                {active === "reports" && <ReportsSec d={d} />}
              </>}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

type SecProps = { y: Year; d: Data; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> };
const Card = ({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) => (
  <div className="mb-5 rounded-xl border border-border bg-card p-4 sm:p-5">
    <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><h2 className="min-w-0 truncate font-display text-lg">{title}</h2><div className="flex shrink-0 gap-2">{actions}</div></div>
    {children}
  </div>
);
const Del = ({ onClick }: { onClick: () => void }) => <Button size="icon" variant="ghost" aria-label="حذف" onClick={() => { if (confirm("تأكيد الحذف؟")) onClick(); }}><Trash2 className="h-4 w-4 text-destructive" /></Button>;
function AddLine({ placeholder, onAdd }: { placeholder: string; onAdd: (v: string) => void }) {
  const [v, setV] = useState("");
  return <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onAdd(v.trim()); setV(""); } }}><input className={inp} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} aria-label={placeholder} /><Button type="submit"><Plus className="h-4 w-4" />إضافة</Button></form>;
}

function YearBar({ years, yearId, setYearId, onChange }: { years: Year[]; yearId: string; setYearId: (v: string) => void; onChange: (id: string) => Promise<void> }) {
  const [name, setName] = useState("1448هـ");
  const [src, setSrc] = useState("");
  async function create() {
    try {
      let id: string;
      if (src) id = String(await must(supabase.rpc("tt_copy_year", { _src: src, _name: name })));
      else {
        const y = await must(supabase.from("tt_academic_years").insert({ name }).select("id").single()); if (!y) throw new Error("تعذر الإنشاء"); id = y.id;
        await must(tb("tt_days").insert(ALL_DAYS.map((n, i) => ({ year_id: id, day_index: i, name: n, active: i < 5 }))));
        await must(tb("tt_periods").insert(periodRows(id, null, defaultTemplate())));
        await must(tb("tt_fairness_settings").insert({ year_id: id }));
      }
      toast.success(src ? "أُنشئ العام بنسخ الهيكل دون الجدول" : "أُنشئ عام دراسي جديد فارغ");
      await onChange(id);
    } catch (e) { toast.error(e instanceof Error ? e.message : "تعذر الإنشاء"); }
  }
  return (
    <div className="no-print rounded-xl border border-border bg-card p-4">
      <h1 className="mb-3 font-display text-2xl">بناء الجدول الدراسي</h1>
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <label className="text-sm">العام الدراسي
          <select className={inp} value={yearId} onChange={(e) => setYearId(e.target.value)}>
            {!years.length && <option value="">لا توجد أعوام</option>}
            {years.map((y) => <option key={y.id} value={y.id}>{y.name}{y.approved_at ? " (معتمد)" : ""}</option>)}
          </select>
          {yearId && <Button variant="ghost" size="sm" className="mt-1 text-destructive" onClick={async () => { if (!confirm("حذف هذا العام وكل بيانات بنائه؟ لا يؤثر على الجدول المدرسي المعتمد.")) return; try { await must(supabase.from("tt_academic_years").delete().eq("id", yearId)); toast.success("حُذف العام"); await onChange(""); } catch (e) { toast.error(e instanceof Error ? e.message : "تعذر الحذف"); } }}><Trash2 className="h-4 w-4" />حذف العام</Button>}
        </label>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="text-sm">اسم العام الجديد<input className={inp} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="text-sm">طريقة الإنشاء
            <select className={inp} value={src} onChange={(e) => setSrc(e.target.value)}>
              <option value="">عام جديد فارغ</option>
              {years.map((y) => <option key={y.id} value={y.id}>نسخ هيكل {y.name} دون الجدول</option>)}
            </select>
          </label>
          <Button onClick={create} disabled={!name.trim()}><Plus className="h-4 w-4" />إنشاء العام</Button>
        </div>
      </div>
    </div>
  );
}

function HomeSec({ steps, pct, unlocked, year }: { steps: { k: Sec; l: string; done: boolean }[]; pct: number; unlocked: (k: Sec) => boolean; year: Year }) {
  return (
    <Card title={`خطوات بناء جدول ${year.name}`}>
      <div className="mb-2 flex justify-between text-sm"><span>نسبة الاكتمال</span><strong>{ar(pct)}٪</strong></div>
      <div className="mb-6 h-3 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((st, i) => {
          const open = unlocked(st.k);
          const body = <><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${st.done ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{st.done ? "✓" : ar(i + 1)}</span><span className="min-w-0"><span className="block font-medium">{st.l}</span><span className="text-xs text-muted-foreground">{st.done ? "مكتملة" : open ? "متاحة الآن" : "مقفلة حتى إكمال السابقة"}</span></span></>;
          return <li key={st.k}>{open ? <Link to="/schedule/builder" search={{ s: st.k }} className="flex items-center gap-3 rounded-lg border border-border p-3 hover:border-primary">{body}</Link> : <div className="flex items-center gap-3 rounded-lg border border-dashed border-border p-3 opacity-60">{body}</div>}</li>;
        })}
      </ol>
      {year.approved_at && <p className="mt-4 rounded-lg bg-primary/10 p-3 text-sm">اعتُمد هذا الجدول ونُقل إلى الجدول المدرسي في {new Date(year.approved_at).toLocaleDateString("ar-SA")}.</p>}
    </Card>
  );
}

const ORD = ["الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة", "التاسعة", "العاشرة"];
const ALL_DAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const KINDS: Record<string, { l: string; c: string }> = { teaching: { l: "تدريس", c: "bg-primary/10 text-primary" }, break: { l: "فسحة", c: "bg-accent/30 text-accent-foreground" }, prayer: { l: "صلاة", c: "bg-secondary text-secondary-foreground" } };
type PDraft = { name: string; start_time: string; end_time: string; kind: string };
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return (h ?? 0) * 60 + (m ?? 0); };
const toTime = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
function defaultTemplate(start = "07:00", count = 7, len = 45, gap = 15): PDraft[] {
  return Array.from({ length: count }, (_, i) => { const s = toMin(start) + i * (len + gap); return { name: `الحصة ${ORD[i] ?? i + 1}`, start_time: toTime(s), end_time: toTime(s + len), kind: "teaching" }; });
}
const periodRows = (yearId: string, stage: string | null, rows: PDraft[]) => { let n = 0; return rows.map((r, i) => ({ year_id: yearId, stage_id: stage, name: r.name, start_time: r.start_time, end_time: r.end_time, kind: r.kind, sort: i + 1, period_no: r.kind === "teaching" ? ++n : 0 })); };

function SettingsSec({ y, d, run }: SecProps) {
  const [yr, setYr] = useState(y);
  const [days, setDays] = useState(() => ALL_DAYS.map((n, i) => { const r = d.days.find((x) => x.day_index === i); return { day_index: i, name: r?.name ?? n, active: r?.active ?? i < 5 }; }));
  const [stage, setStage] = useState<string>("");
  const draftFor = (st: string) => d.allPeriods.filter((p) => (p.stage_id ?? "") === st).map((p) => ({ name: p.name || `الحصة ${ORD[p.period_no - 1] ?? p.period_no}`, start_time: p.start_time, end_time: p.end_time, kind: p.kind }));
  const [rows, setRows] = useState<PDraft[]>(() => draftFor(""));
  const [tplStart, setTplStart] = useState("07:00");
  const [h, setH] = useState({ name: "", start_date: "", end_date: "", kind: "national" });
  const [sp, setSp] = useState({ day_date: "", note: "", count: "", len: "", start: "" });
  const [hOpen, setHOpen] = useState(false);
  const teach = rows.filter((r) => r.kind === "teaching").length;
  const upd = (i: number, p: Partial<PDraft>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const move = (i: number, dir: number) => { const j = i + dir; if (j < 0 || j >= rows.length) return; const n = [...rows]; const a = n[i], b = n[j]; if (!a || !b) return; n[i] = b; n[j] = a; setRows(n); };
  const addRow = (kind: string) => { const last = rows.at(-1); const s = last?.end_time ? toMin(last.end_time) + (kind === "teaching" ? 15 : 0) : toMin(tplStart); const len = kind === "teaching" ? 45 : 15; setRows([...rows, { name: kind === "teaching" ? `الحصة ${ORD[teach] ?? teach + 1}` : kind === "break" ? "فسحة" : "صلاة الظهر", start_time: toTime(s), end_time: toTime(s + len), kind }]); };
  async function saveAll() {
    const active = days.filter((x) => x.active).length;
    if (active > yr.week_days) throw new Error(`فعّلت ${ar(active)} أيام والأسبوع ${ar(yr.week_days)} أيام`);
    if (teach > 7 && !stage) throw new Error("الحد الأعلى ٧ حصص تدريس ليتوافق مع الجدول المدرسي");
    if (rows.some((r) => r.start_time && r.end_time && toMin(r.end_time) <= toMin(r.start_time))) throw new Error("وقت النهاية يجب أن يكون بعد البداية");
    await must(supabase.from("tt_academic_years").update({ name: yr.name, school_name: yr.school_name, principal_name: yr.principal_name, logo_url: yr.logo_url, semester: yr.semester, school_type: yr.school_type, stage_label: yr.stage_label, week_days: yr.week_days, max_class_daily: yr.max_class_daily, sem1_start: yr.sem1_start || null, sem1_end: yr.sem1_end || null, sem2_start: yr.sem2_start || null, sem2_end: yr.sem2_end || null }).eq("id", y.id));
    await must(tb("tt_days").upsert(days.map((x) => ({ year_id: y.id, ...x })), { onConflict: "year_id,day_index" }));
    const q = tb("tt_periods").delete().eq("year_id", y.id);
    await must(stage ? q.eq("stage_id", stage) : q.is("stage_id", null));
    if (rows.length) await must(tb("tt_periods").insert(periodRows(y.id, stage || null, rows)));
  }
  async function copyToStages() {
    for (const st of ["", ...d.stages.map((s) => s.id)].filter((x) => x !== stage)) {
      const q = tb("tt_periods").delete().eq("year_id", y.id);
      await must(st ? q.eq("stage_id", st) : q.is("stage_id", null));
      if (rows.length) await must(tb("tt_periods").insert(periodRows(y.id, st || null, rows)));
    }
  }
  function onLogo(f: File | undefined) {
    if (!f) return; if (f.size > 400_000) { toast.error("حجم الشعار يجب ألا يتجاوز ٤٠٠ كيلوبايت"); return; }
    const r = new FileReader(); r.onload = () => setYr({ ...yr, logo_url: String(r.result) }); r.readAsDataURL(f);
  }
  const fair = d.fair ?? { id: "", max_daily: 6, max_consecutive: 4, spread_subjects: true };
  const saveFair = (p: Partial<typeof fair>) => run(() => must(fair.id ? tb("tt_fairness_settings").update(p).eq("id", fair.id) : tb("tt_fairness_settings").insert({ year_id: y.id, ...p })));
  const F = ({ label, k, ph }: { label: string; k: "school_name" | "principal_name" | "name" | "semester"; ph?: string }) => <label className="text-sm text-muted-foreground">{label}<input className={`${inp} mt-1 h-12 text-foreground`} placeholder={ph} value={yr[k]} onChange={(e) => setYr({ ...yr, [k]: e.target.value })} /></label>;
  return <>
    <div className="mb-5 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
      <div className="min-w-0"><h2 className="font-display text-2xl">إعدادات المدرسة واليوم الدراسي</h2><p className="text-sm text-muted-foreground">البيانات الأساسية وأيام الدراسة وجدول الحصص والعطل</p></div>
      <Button className="shrink-0" onClick={() => run(saveAll, "حُفظت الإعدادات")}><CheckCircle2 className="h-4 w-4" />حفظ الإعدادات</Button>
    </div>
    <Card title="بيانات المدرسة">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <F label="اسم المدرسة" k="school_name" /><F label="مدير المدرسة" k="principal_name" /><F label="العام الدراسي" k="name" />
        <label className="text-sm text-muted-foreground">الفصل الدراسي<select className={`${inp} mt-1 h-12 text-foreground`} value={yr.semester} onChange={(e) => setYr({ ...yr, semester: e.target.value })}><option value="">— اختر —</option><option>الفصل الأول</option><option>الفصل الثاني</option></select></label>
        <label className="text-sm text-muted-foreground">نوع المدرسة<select className={`${inp} mt-1 h-12 text-foreground`} value={yr.school_type} onChange={(e) => setYr({ ...yr, school_type: e.target.value })}><option value="">— اختر —</option><option>بنين</option><option>بنات</option></select></label>
        <label className="text-sm text-muted-foreground">المرحلة<select className={`${inp} mt-1 h-12 text-foreground`} value={yr.stage_label} onChange={(e) => setYr({ ...yr, stage_label: e.target.value })}><option value="">— اختر —</option><option>ابتدائي</option><option>متوسط</option><option>ثانوي</option><option>مجمع</option></select></label>
        <label className="text-sm text-muted-foreground sm:col-span-2">شعار المدرسة
          <div className="mt-1 flex items-center gap-3">{yr.logo_url && <img src={yr.logo_url} alt="شعار المدرسة" className="h-12 w-12 rounded border border-border object-contain" />}<input type="file" accept="image/*" aria-label="رفع الشعار" className="text-sm" onChange={(e) => onLogo(e.target.files?.[0])} />{yr.logo_url && <Button size="sm" variant="ghost" onClick={() => setYr({ ...yr, logo_url: "" })}>إزالة</Button>}</div>
        </label>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(["sem1_start", "sem1_end", "sem2_start", "sem2_end"] as const).map((k, i) => <label key={k} className="text-sm text-muted-foreground">{["بداية الفصل الأول", "نهاية الفصل الأول", "بداية الفصل الثاني", "نهاية الفصل الثاني"][i]}<input type="date" className={`${inp} mt-1 text-foreground`} value={yr[k] ?? ""} onChange={(e) => setYr({ ...yr, [k]: e.target.value })} /></label>)}
      </div>
    </Card>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
      <Card title="جدول الحصص" actions={<span className="rounded-full bg-primary/10 px-3 py-1 text-xs text-primary">{ar(teach)} حصص تدريس · {ar(rows.length - teach)} فترة غير تدريسية</span>}>
        <div className="mb-3 flex flex-wrap gap-2">
          {[{ id: "", name: "الجدول العام" }, ...d.stages].map((st) => <Button key={st.id} size="sm" variant={stage === st.id ? "default" : "outline"} onClick={() => { setStage(st.id); setRows(draftFor(st.id)); }}>{st.name}</Button>)}
        </div>
        {!rows.length && <div className="mb-3 grid gap-2 rounded-lg border border-dashed border-border p-3 sm:grid-cols-[1fr_auto] sm:items-end"><label className="text-sm">بداية اليوم للقالب الافتراضي (٧ حصص × ٤٥ دقيقة وبينها ١٥ دقيقة)<input type="time" className={inp} value={tplStart} onChange={(e) => setTplStart(e.target.value)} /></label><Button variant="outline" onClick={() => setRows(defaultTemplate(tplStart))}><Wand2 className="h-4 w-4" />تطبيق القالب</Button></div>}
        <div className="hidden grid-cols-[minmax(0,2fr)_1fr_1fr_110px_auto] gap-2 px-1 pb-1 text-xs text-muted-foreground sm:grid"><span>الاسم</span><span>البداية</span><span>النهاية</span><span>النوع</span><span /></div>
        <div className="space-y-2">{rows.map((r, i) => <div key={i} className={`grid grid-cols-2 gap-2 rounded-lg p-1 sm:grid-cols-[minmax(0,3fr)_1fr_1fr_110px_auto] ${r.kind !== "teaching" ? "bg-accent/10" : ""}`}>
          <input aria-label="اسم الحصة" className={`${inp} col-span-2 h-11 sm:col-span-1`} value={r.name} onChange={(e) => upd(i, { name: e.target.value })} />
          <input type="time" aria-label="البداية" className={`${inp} h-11`} value={r.start_time} onChange={(e) => upd(i, { start_time: e.target.value })} />
          <input type="time" aria-label="النهاية" className={`${inp} h-11`} value={r.end_time} onChange={(e) => upd(i, { end_time: e.target.value })} />
          <select aria-label="النوع" className={`h-11 rounded-full border-0 px-3 text-center text-sm ${KINDS[r.kind]?.c ?? ""}`} value={r.kind} onChange={(e) => upd(i, { kind: e.target.value })}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.l}</option>)}</select>
          <div className="flex items-center gap-1"><Button size="icon" variant="ghost" aria-label="أعلى" onClick={() => move(i, -1)}>↑</Button><Button size="icon" variant="ghost" aria-label="أسفل" onClick={() => move(i, 1)}>↓</Button><Button size="icon" variant="outline" aria-label="حذف الحصة" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4 text-destructive" /></Button></div>
        </div>)}</div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => addRow("teaching")}><Plus className="h-4 w-4" />إضافة حصة</Button>
          <Button variant="outline" onClick={() => addRow("break")}><Plus className="h-4 w-4" />إضافة فترة (فسحة/صلاة)</Button>
          <Button variant="outline" disabled={!d.stages.length} title={d.stages.length ? "" : "أضف المراحل أولًا"} onClick={() => { if (confirm("نسخ هذا الجدول لباقي المراحل؟ سيُستبدل جدول حصصها.")) void run(copyToStages, "نُسخت الإعدادات لباقي المراحل"); }}>نسخ لباقي المراحل</Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">احفظ الإعدادات بعد التعديل؛ التوزيع التلقائي يعتمد حصص التدريس في الجدول العام.</p>
      </Card>
      <div>
        <Card title="معاينة اليوم الدراسي">
          {rows.length ? <ul className="space-y-1.5">{rows.map((r, i) => <li key={i} className={`flex justify-between rounded-lg px-3 ${r.kind === "teaching" ? "py-2" : "py-1 text-xs"} ${KINDS[r.kind]?.c ?? ""}`}><strong className="text-sm">{r.name}</strong><span dir="ltr" className="text-xs">{r.start_time} - {r.end_time}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">لا توجد حصص بعد.</p>}
        </Card>
        <Card title="أيام الدراسة">
          <label className="mb-3 block text-sm text-muted-foreground">أيام الأسبوع<select className={`${inp} mt-1 text-foreground`} value={yr.week_days} onChange={(e) => setYr({ ...yr, week_days: Number(e.target.value) })}><option value={5}>٥ أيام</option><option value={6}>٦ أيام</option></select></label>
          <div className="space-y-2">{days.map((x, i) => <div key={x.day_index} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <input aria-label={`اسم اليوم ${ALL_DAYS[i]}`} className={`${inp} h-11 ${x.active ? "" : "text-muted-foreground"}`} value={x.name} onChange={(e) => setDays(days.map((z, j) => (j === i ? { ...z, name: e.target.value } : z)))} />
            <button type="button" role="switch" aria-checked={x.active} aria-label={`تفعيل ${ALL_DAYS[i]}`} onClick={() => setDays(days.map((z, j) => (j === i ? { ...z, active: !z.active } : z)))} className={`relative h-7 w-12 shrink-0 rounded-full transition ${x.active ? "bg-primary" : "bg-muted"}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-background shadow transition-all ${x.active ? "right-1" : "right-6"}`} /></button>
          </div>)}</div>
          <label className="mt-4 block text-sm text-muted-foreground">أقصى حصص تدريس للفصل في اليوم<select className={`${inp} mt-1 text-foreground`} value={yr.max_class_daily} onChange={(e) => setYr({ ...yr, max_class_daily: Number(e.target.value) })}>{[4, 5, 6, 7].map((n) => <option key={n} value={n}>{ar(n)} حصص</option>)}</select></label>
        </Card>
      </div>
    </div>
    <Card title="العطل والتقويم" actions={<Button variant="outline" onClick={() => setHOpen(!hOpen)}><Plus className="h-4 w-4" />إضافة عطلة</Button>}>
      {hOpen && <form className="mb-4 grid gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); if (!h.name || !h.start_date) { toast.error("أدخل اسم العطلة وتاريخ بدايتها"); return; } if (h.end_date && h.end_date < h.start_date) { toast.error("تاريخ النهاية قبل البداية"); return; } void run(() => must(tb("tt_holidays").insert({ year_id: y.id, ...h, end_date: h.end_date || h.start_date })), "أُضيفت العطلة").then(() => { setH({ name: "", start_date: "", end_date: "", kind: "national" }); setHOpen(false); }); }}>
        <input className={inp} placeholder="اسم العطلة" value={h.name} onChange={(e) => setH({ ...h, name: e.target.value })} />
        <input type="date" aria-label="تاريخ البداية" className={inp} value={h.start_date} onChange={(e) => setH({ ...h, start_date: e.target.value })} />
        <input type="date" aria-label="تاريخ النهاية" className={inp} value={h.end_date} onChange={(e) => setH({ ...h, end_date: e.target.value })} />
        <select aria-label="نوع العطلة" className={inp} value={h.kind} onChange={(e) => setH({ ...h, kind: e.target.value })}><option value="national">وطنية</option><option value="academic">أكاديمية</option></select>
        <Button type="submit">حفظ</Button>
      </form>}
      {!d.holidays.length ? <p className="text-sm text-muted-foreground">لا توجد عطل مضافة.</p> : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{d.holidays.map((x) => <div key={x.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-xl border border-border p-3">
        <div className="min-w-0"><div className="font-medium">{x.name}</div><div className="text-xs text-muted-foreground">من {x.start_date} إلى {x.end_date}</div><span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs ${holidayCls(x.kind)}`}>{x.kind === "national" ? "وطنية" : "أكاديمية"}</span></div>
        <Del onClick={() => run(() => must(tb("tt_holidays").delete().eq("id", x.id)))} />
      </div>)}</div>}
      <h3 className="mb-2 mt-5 text-sm font-medium">يوم بجدول مختلف</h3>
      <form className="grid gap-2 sm:grid-cols-[1fr_2fr_1fr_1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); if (!sp.day_date) { toast.error("حدد التاريخ"); return; } const per = sp.count && sp.len && sp.start ? defaultTemplate(sp.start, Number(sp.count), Number(sp.len), 5) : []; void run(() => must(tb("tt_special_days").insert({ year_id: y.id, day_date: sp.day_date, note: sp.note, periods: per })), "أُضيف اليوم").then(() => setSp({ day_date: "", note: "", count: "", len: "", start: "" })); }}>
        <input type="date" aria-label="تاريخ اليوم" className={inp} value={sp.day_date} onChange={(e) => setSp({ ...sp, day_date: e.target.value })} />
        <input className={inp} placeholder="السبب (مثال: يوم مفتوح)" value={sp.note} onChange={(e) => setSp({ ...sp, note: e.target.value })} />
        <input type="time" aria-label="بداية اليوم" className={inp} value={sp.start} onChange={(e) => setSp({ ...sp, start: e.target.value })} />
        <input type="number" min={1} max={10} className={inp} placeholder="عدد الحصص" value={sp.count} onChange={(e) => setSp({ ...sp, count: e.target.value })} />
        <input type="number" min={10} max={60} className={inp} placeholder="مدة الحصة" value={sp.len} onChange={(e) => setSp({ ...sp, len: e.target.value })} />
        <Button type="submit"><Plus className="h-4 w-4" /></Button>
      </form>
      <ul className="mt-2 text-sm">{d.special.map((x) => { const per = Array.isArray(x.periods) ? (x.periods as PDraft[]) : []; return <li key={x.id} className="flex items-center justify-between border-b border-border py-1.5"><span>{x.day_date} — {x.note || "جدول مختلف"}{per.length ? ` · ${ar(per.length)} حصص من ${per[0]?.start_time} إلى ${per.at(-1)?.end_time}` : ""}</span><Del onClick={() => run(() => must(tb("tt_special_days").delete().eq("id", x.id)))} /></li>; })}</ul>
      <p className="mt-3 text-xs text-muted-foreground">تظهر أيام العطل بلون مختلف في الجدول والتقارير.</p>
    </Card>
    <div className="grid gap-5 md:grid-cols-2">
      <Card title="المراحل الدراسية"><AddLine placeholder="مثال: الصفوف الأولية" onAdd={(name) => run(() => must(tb("tt_stages").insert({ year_id: y.id, name, sort: d.stages.length })))} /><NameList rows={d.stages} table="tt_stages" run={run} /></Card>
      <Card title="القاعات والمعامل"><AddLine placeholder="مثال: معمل العلوم" onAdd={(name) => run(() => must(tb("tt_rooms").insert({ year_id: y.id, name })))} /><NameList rows={d.rooms} table="tt_rooms" run={run} /></Card>
    </div>
    <Card title="العدالة في توزيع المعلمين">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">أقصى حصص للمعلم في اليوم<input type="number" min={1} max={7} className={inp} defaultValue={fair.max_daily} onBlur={(e) => saveFair({ max_daily: Number(e.target.value) })} /></label>
        <label className="text-sm">أقصى حصص متتالية<input type="number" min={1} max={7} className={inp} defaultValue={fair.max_consecutive} onBlur={(e) => saveFair({ max_consecutive: Number(e.target.value) })} /></label>
        <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" checked={fair.spread_subjects} onChange={(e) => saveFair({ spread_subjects: e.target.checked })} />توزيع حصص المادة على أيام الأسبوع</label>
      </div>
    </Card>
  </>;
}
const holidayCls = (k: string) => (k === "national" ? "bg-accent/30 text-accent-foreground" : "bg-secondary text-secondary-foreground");
function HolidayStrip({ d }: { d: Data }) {
  if (!d.holidays.length && !d.special.length) return null;
  return <div className="mb-3 flex flex-wrap gap-2 text-xs">{d.holidays.map((x) => <span key={x.id} className={`rounded-full px-3 py-1 ${holidayCls(x.kind)}`}>عطلة: {x.name} ({x.start_date}{x.end_date !== x.start_date ? ` – ${x.end_date}` : ""})</span>)}{d.special.map((x) => <span key={x.id} className="rounded-full border border-dashed border-primary px-3 py-1 text-primary">جدول مختلف: {x.day_date} {x.note}</span>)}</div>;
}
const NameList = ({ rows, table, run }: { rows: { id: string; name: string }[]; table: string; run: SecProps["run"] }) => <ul className="mt-2 divide-y divide-border text-sm">{rows.map((r) => <li key={r.id} className="flex items-center justify-between py-1.5"><span>{r.name}</span><Del onClick={() => run(() => must(tb(table).delete().eq("id", r.id)))} /></li>)}</ul>;

const SUBJECT_KINDS: Record<string, string> = { theory: "نظرية", lab: "معمل", physical: "بدنية", art: "فنية", activity: "نشاط" };
const PALETTE = ["#2563eb", "#0d9488", "#ca8a04", "#16a34a", "#7c3aed", "#dc2626", "#ea580c", "#db2777", "#4d7c0f", "#78716c", "#475569"];
type Tpl = { grades: string[]; subjects: { name: string; kind?: string; q?: number[] }[] };
const TEMPLATES: Record<string, { l: string; t: Tpl }> = {
  primary: { l: "قالب الابتدائي", t: { grades: ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"], subjects: [
    { name: "قرآن ودراسات", q: [5, 5, 5, 5, 5, 5] }, { name: "لغتي", q: [8, 7, 6, 5, 5, 5] }, { name: "رياضيات", q: [5, 6, 6, 6, 6, 6] }, { name: "علوم", kind: "lab", q: [3, 3, 4, 4, 4, 4] },
    { name: "اجتماعيات", q: [0, 0, 0, 2, 2, 2] }, { name: "لغة إنجليزية", q: [3, 3, 3, 3, 3, 3] }, { name: "مهارات رقمية", kind: "lab", q: [0, 0, 0, 2, 2, 2] }, { name: "تربية فنية", kind: "art", q: [2, 2, 2, 1, 1, 1] },
    { name: "تربية بدنية", kind: "physical", q: [3, 3, 3, 2, 2, 2] }, { name: "مهارات حياتية وأسرية", q: [1, 1, 1, 1, 1, 1] }, { name: "نشاط", kind: "activity", q: [3, 3, 3, 2, 2, 2] } ] } },
  middle: { l: "قالب المتوسط", t: { grades: ["أول متوسط", "ثاني متوسط", "ثالث متوسط"], subjects: [
    { name: "الدراسات الإسلامية" }, { name: "القرآن الكريم" }, { name: "لغتي الخالدة" }, { name: "رياضيات" }, { name: "علوم", kind: "lab" }, { name: "الدراسات الاجتماعية" }, { name: "لغة إنجليزية" },
    { name: "المهارات الرقمية", kind: "lab" }, { name: "التربية الفنية", kind: "art" }, { name: "التربية البدنية والدفاع عن النفس", kind: "physical" }, { name: "التفكير الناقد" }, { name: "المهارات الحياتية والأسرية" }, { name: "نشاط", kind: "activity" } ] } },
  secondary: { l: "قالب الثانوي", t: { grades: ["أول ثانوي", "ثاني ثانوي", "ثالث ثانوي"], subjects: [
    { name: "القرآن الكريم والتفسير" }, { name: "الحديث" }, { name: "الفقه" }, { name: "التوحيد" }, { name: "الكفايات اللغوية" }, { name: "رياضيات" }, { name: "الفيزياء", kind: "lab" }, { name: "الكيمياء", kind: "lab" },
    { name: "الأحياء", kind: "lab" }, { name: "اللغة الإنجليزية" }, { name: "التقنية الرقمية", kind: "lab" }, { name: "التربية البدنية والصحية", kind: "physical" }, { name: "التفكير الناقد" }, { name: "التاريخ" }, { name: "الجغرافيا" }, { name: "نشاط", kind: "activity" } ] } },
  empty: { l: "قالب فارغ", t: { grades: [], subjects: [] } },
};
/** حالة مجموع النصاب: أحمر عند التجاوز، أخضر حتى نقص حصة يوميًا كحد أقصى، برتقالي دون ذلك. */
function quotaStatus(total: number, available: number, days: number) {
  if (total > available) return "over";
  return total >= available - days ? "ok" : "under";
}

function SubjectsSec({ y, d, run }: SecProps) {
  const [sel, setSel] = useState<string>(d.subjects[0]?.id ?? "");
  const [form, setForm] = useState<{ id?: string; name: string; short_name: string; color: string; kind: string } | null>(null);
  const [tpl, setTpl] = useState("primary");
  const quota = (s: string, g: string) => d.quotas.find((q) => q.subject_id === s && q.grade_id === g);
  const setQuota = (s: string, g: string, v: number) => {
    const q = quota(s, g);
    return run(() => must(q ? (v > 0 ? tb("tt_subject_quotas").update({ weekly: v }).eq("id", q.id) : tb("tt_subject_quotas").delete().eq("id", q.id)) : v > 0 ? tb("tt_subject_quotas").insert({ year_id: y.id, subject_id: s, grade_id: g, weekly: v }) : Promise.resolve({ data: null, error: null })));
  };
  const activeDays = d.days.filter((x) => x.active).length;
  const available = activeDays * Math.min(d.periods.length, y.max_class_daily || d.periods.length);
  const subj = d.subjects.find((s) => s.id === sel) ?? d.subjects[0];
  const updS = (p: Record<string, unknown>) => subj && run(() => must(tb("tt_subjects").update(p).eq("id", subj.id)));
  const applyTpl = () => run(async () => {
    const t = TEMPLATES[tpl]?.t; if (!t) return;
    const gIds: string[] = [];
    for (const [i, gn] of t.grades.entries()) {
      const ex = d.grades.find((g) => g.name === gn);
      if (ex) gIds.push(ex.id); else { const g = await must(tb("tt_grades").insert({ year_id: y.id, name: gn, sort: d.grades.length + i }).select("id").single()) as { id: string }; gIds.push(g.id); }
    }
    for (const [i, s] of t.subjects.entries()) {
      let sid = d.subjects.find((x) => x.name === s.name)?.id;
      if (!sid) { const r = await must(tb("tt_subjects").insert({ year_id: y.id, name: s.name, kind: s.kind ?? "theory", color: PALETTE[i % PALETTE.length], sort: d.subjects.length + i, needs_room: s.kind === "lab" || s.kind === "physical" }).select("id").single()) as { id: string }; sid = r.id; }
      const rows = (s.q ?? []).map((v, j) => ({ v, g: gIds[j] })).filter((x) => x.v > 0 && x.g && !quota(sid ?? "", x.g)).map((x) => ({ year_id: y.id, subject_id: sid, grade_id: x.g, weekly: x.v }));
      if (rows.length) await must(tb("tt_subject_quotas").insert(rows));
    }
  }, "طُبق القالب — راجع الأرقام قبل الاعتماد");
  const saveForm = () => form && run(async () => {
    if (!form.name.trim()) throw new Error("اكتب اسم المادة");
    const p = { name: form.name.trim(), short_name: form.short_name.trim(), color: form.color, kind: form.kind };
    await must(form.id ? tb("tt_subjects").update(p).eq("id", form.id) : tb("tt_subjects").insert({ year_id: y.id, sort: d.subjects.length, ...p }));
    setForm(null);
  }, "حُفظت المادة");
  const tog = (label: string, k: "allow_double" | "heavy" | "needs_room") => subj && <div className="flex items-center justify-between py-1.5 text-sm"><span>{label}</span><button type="button" role="switch" aria-checked={subj[k]} aria-label={label} onClick={() => updS({ [k]: !subj[k] })} className={`relative h-7 w-12 rounded-full transition ${subj[k] ? "bg-primary" : "bg-muted"}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-background shadow transition-all ${subj[k] ? "right-1" : "right-6"}`} /></button></div>;
  const stCls = { ok: "border-success bg-success/10 text-success", under: "border-warning bg-warning/15 text-warning", over: "border-destructive bg-destructive/10 text-destructive" };
  return <>
    <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
      <div className="min-w-0"><h2 className="font-display text-2xl">المواد والنصاب</h2><p className="text-sm text-muted-foreground">النصاب الأسبوعي لكل مادة في كل صف، ومجموعه مقابل الحصص المتاحة</p></div>
      <div className="flex flex-wrap gap-2">
        <select aria-label="القالب" className="h-10 rounded-lg border border-border bg-background px-3 text-sm" value={tpl} onChange={(e) => setTpl(e.target.value)}>{Object.entries(TEMPLATES).map(([k, v]) => <option key={k} value={k}>{v.l}</option>)}</select>
        <Button variant="outline" disabled={tpl === "empty"} onClick={() => { if (confirm("تطبيق القالب؟ تُضاف المواد والصفوف الناقصة فقط دون حذف الموجود.")) void applyTpl(); }}>تطبيق القالب</Button>
        <Button onClick={() => setForm({ name: "", short_name: "", color: PALETTE[d.subjects.length % PALETTE.length] ?? "#2563eb", kind: "theory" })}><Plus className="h-4 w-4" />إضافة مادة</Button>
      </div>
    </div>
    <p role="note" className="mb-4 rounded-xl border border-accent bg-accent/15 p-3 text-sm">⚠ <strong>راجع النصاب</strong> مع الخطة الدراسية المعتمدة من الوزارة للعام الحالي، فالأرقام في القوالب أولية وقابلة للتعديل.</p>
    {form && <Card title={form.id ? "تعديل مادة" : "مادة جديدة"} actions={<Button size="icon" variant="ghost" aria-label="إغلاق" onClick={() => setForm(null)}><X className="h-4 w-4" /></Button>}>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto_auto] sm:items-end">
        <label className="text-sm">اسم المادة<input className={inp} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="text-sm">المختصر<input className={inp} value={form.short_name} onChange={(e) => setForm({ ...form, short_name: e.target.value })} /></label>
        <label className="text-sm">النوع<select className={inp} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{Object.entries(SUBJECT_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="text-sm">اللون<input type="color" className="block h-10 w-14 rounded border border-border" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} /></label>
        <Button onClick={saveForm}><Save className="h-4 w-4" />حفظ</Button>
      </div>
    </Card>}
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Card title="مصفوفة النصاب الأسبوعي">
        {!d.grades.length ? <p className="text-sm text-muted-foreground">طبّق قالبًا أو أضف الصفوف من «الصفوف والفصول» لتظهر الأعمدة.</p> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[560px] border-separate border-spacing-1 text-sm"><thead><tr><th />{d.grades.map((g) => <th key={g.id} className="rounded-lg bg-primary/10 p-2 text-primary">{g.name}</th>)}</tr></thead>
            <tbody>{d.subjects.map((s) => <tr key={s.id}>
              <td className={`rounded-lg p-0 ${subj?.id === s.id ? "ring-2 ring-primary" : ""}`}><div className="flex items-center gap-1 bg-muted/60 rounded-lg"><button type="button" onClick={() => setSel(s.id)} className="flex min-w-0 flex-1 items-center gap-2 p-2 text-right font-medium"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color || "currentColor" }} /><span className="truncate">{s.name}</span></button><Button size="icon" variant="ghost" aria-label={`تعديل ${s.name}`} onClick={() => setForm({ id: s.id, name: s.name, short_name: s.short_name, color: s.color || "#2563eb", kind: s.kind })}>✎</Button><Del onClick={() => run(() => must(tb("tt_subjects").delete().eq("id", s.id)))} /></div></td>
              {d.grades.map((g) => { const v = quota(s.id, g.id)?.weekly ?? 0; return <td key={g.id}><input inputMode="numeric" aria-label={`نصاب ${s.name} ${g.name}`} className={`h-11 w-full rounded-lg border bg-background text-center font-semibold outline-none focus:border-primary ${v ? "border-border" : "border-dashed border-border text-muted-foreground"}`} defaultValue={v ? ar(v) : "–"} key={`${s.id}${g.id}${v}`} onFocus={(e) => { if (e.target.value === "–") e.target.value = ""; }} onBlur={(e) => { const raw = e.target.value.replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).replace(/[^0-9]/g, ""); const nv = Math.min(20, Number(raw) || 0); if (nv !== v) void setQuota(s.id, g.id, nv); else e.target.value = v ? ar(v) : "–"; }} /></td>; })}
            </tr>)}
            <tr><td className="rounded-lg bg-primary/10 p-2"><div className="font-bold text-primary">المجموع الأسبوعي</div><div className="text-xs text-muted-foreground">من {ar(available)} حصة متاحة</div></td>
              {d.grades.map((g) => { const t = d.quotas.filter((q) => q.grade_id === g.id).reduce((a, q) => a + q.weekly, 0); const st = quotaStatus(t, available, activeDays); return <td key={g.id} data-status={st} className={`rounded-lg border p-2 text-center ${stCls[st]}`}><div className="text-lg font-bold">{ar(t)}</div><div className="text-xs">من {ar(available)}</div></td>; })}</tr>
            </tbody></table>
            <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground"><span>🟩 المجموع ضمن المتاح</span><span>🟧 نقص عن الحصص المتاحة</span><span>🟥 تجاوز الحصص المتاحة</span></div>
          </div>)}
      </Card>
      {subj ? <Card title={`خيارات مادة: ${subj.name}`}>
        <div className="space-y-3">
          <label className="block text-sm text-muted-foreground">نوع المادة<select className={`${inp} mt-1 text-foreground`} value={subj.kind} onChange={(e) => updS({ kind: e.target.value })}>{Object.entries(SUBJECT_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="block text-sm text-muted-foreground">القاعة المطلوبة<select className={`${inp} mt-1 text-foreground`} value={subj.room_id ?? ""} onChange={(e) => updS({ room_id: e.target.value || null })}><option value="">الفصل الدراسي</option>{d.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}{r.capacity ? ` · يتسع لـ ${ar(r.capacity)} فصول` : ""}</option>)}</select></label>
          {subj.room_id && <label className="block text-sm text-muted-foreground">سعة القاعة (عدد الفصول في الوقت نفسه)<input type="number" min={1} max={10} className={`${inp} mt-1 text-foreground`} defaultValue={d.rooms.find((r) => r.id === subj.room_id)?.capacity ?? 1} key={subj.room_id} onBlur={(e) => run(() => must(tb("tt_rooms").update({ capacity: Number(e.target.value) || 1 }).eq("id", subj.room_id)))} /></label>}
          <label className="block text-sm text-muted-foreground">أقصى حصص يومية للفصل<select className={`${inp} mt-1 text-foreground`} value={subj.max_daily} onChange={(e) => updS({ max_daily: Number(e.target.value) })}>{[1, 2, 3].map((n) => <option key={n} value={n}>{ar(n)} حصة</option>)}</select></label>
          {tog("حصتان متتاليتان", "allow_double")}{tog("مادة ثقيلة", "heavy")}{tog("تتطلب قاعة خاصة", "needs_room")}
          {!d.rooms.length && <p className="text-xs text-muted-foreground">أضف القاعات والمعامل من الإعدادات لاختيارها هنا.</p>}
        </div>
      </Card> : <Card title="خيارات المادة"><p className="text-sm text-muted-foreground">اختر مادة من المصفوفة.</p></Card>}
    </div>
  </>;
}

const ROLE_PRESETS: [string, number][] = [["وكيل", 12], ["رائد نشاط", 6], ["منسق", 4], ["مرشد", 12]];
type AvState = "available" | "preferred" | "unavailable";
function TeachersSec({ y, d, run }: SecProps) {
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [form, setForm] = useState<null | "one" | "paste">(null);
  const [paint, setPaint] = useState<AvState | null>(null);
  const red = (id: string) => d.roles.filter((r) => r.tt_teacher_id === id).reduce((a, r) => a + r.reduction, 0);
  const load = (id: string) => d.cards.filter((c) => c.tt_teacher_id === id).reduce((a, c) => a + c.weekly, 0);
  const net = (x: Data["teachers"][number]) => Math.max(0, x.max_load - red(x.id));
  const list = d.teachers.filter((x) => (x.full_name || "مقعد شاغر").includes(q.trim()));
  const t = d.teachers.find((x) => x.id === sel) ?? list[0];
  const importAll = () => run(async () => {
    const r = await must(supabase.from("teachers").select("id, full_name, specialization"));
    const have = new Set(d.teachers.map((x) => x.teacher_id));
    const rows = (r ?? []).filter((x) => !have.has(x.id)).map((x) => ({ year_id: y.id, teacher_id: x.id, full_name: x.full_name, specialization: x.specialization ?? "" }));
    if (rows.length) await must(tb("tt_teachers").insert(rows));
  }, "استُورد معلمو المنصة");
  const upd = (p: Record<string, unknown>) => t && run(() => must(tb("tt_teachers").update(p).eq("id", t.id)));
  const cellOf = (day: number, period: number) => d.avail.find((v) => v.tt_teacher_id === t?.id && v.day === day && v.period === period);
  const stateOf = (day: number, period: number): AvState => (cellOf(day, period)?.status as AvState) ?? "available";
  const setCell = (day: number, period: number, s: AvState) => {
    if (!t || stateOf(day, period) === s) return;
    const a = cellOf(day, period);
    run(() => must(s === "available" ? tb("tt_teacher_availability").delete().eq("id", a!.id) : a ? tb("tt_teacher_availability").update({ status: s }).eq("id", a.id) : tb("tt_teacher_availability").insert({ year_id: y.id, tt_teacher_id: t.id, day, period, status: s })));
  };
  const next: Record<AvState, AvState> = { available: "preferred", preferred: "unavailable", unavailable: "available" };
  const barColor = (x: Data["teachers"][number]) => { const l = load(x.id), n = net(x); return l > n ? "bg-destructive" : l === n ? "bg-emerald-600" : l >= n * 0.75 ? "bg-teal-600" : "bg-amber-600"; };
  const numSel = (label: string, key: "max_daily" | "max_consecutive" | "max_gaps", opts: number[], unit: (n: number) => string) => t && (
    <label className="text-sm text-muted-foreground">{label}<select className={`${inp} mt-1 h-12 text-foreground`} value={t[key] ?? ""} onChange={(e) => upd({ [key]: e.target.value === "" ? null : Number(e.target.value) })}><option value="">دون قيد</option>{opts.map((n) => <option key={n} value={n}>{unit(n)}</option>)}</select></label>);
  return <div onPointerUp={() => setPaint(null)} onPointerLeave={() => setPaint(null)}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0"><h2 className="text-2xl font-bold">المعلمون</h2><p className="text-sm text-muted-foreground">النصاب والتكليفات وأوقات التوفر وقيود كل معلم</p></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={importAll}><Users className="h-4 w-4" />من المنصة</Button>
        <Button variant="outline" onClick={() => run(() => must(tb("tt_teachers").insert({ year_id: y.id, full_name: "", is_vacant: true })), "أُضيف مقعد شاغر")}>مقعد شاغر</Button>
        <Button variant="outline" onClick={() => setForm("paste")}><Upload className="h-4 w-4" />لصق قائمة من Excel</Button>
        <Button onClick={() => setForm("one")}><Plus className="h-4 w-4" />إضافة معلم</Button>
      </div>
    </div>
    {form === "one" && <TeacherForm d={d} onClose={() => setForm(null)} onSave={(row) => run(async () => { await must(tb("tt_teachers").insert({ year_id: y.id, ...row })); setForm(null); }, "أُضيف المعلم")} />}
    {form === "paste" && <PasteForm onClose={() => setForm(null)} onSave={(rows) => run(async () => { if (rows.length) await must(tb("tt_teachers").insert(rows.map((r) => ({ year_id: y.id, ...r })))); setForm(null); }, "أُضيفت القائمة")} />}
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <Card title={`القائمة (${ar(d.teachers.length)})`}>
        <div className="relative mb-3"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><input className={`${inp} pr-9`} placeholder="ابحث باسم المعلم..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="grid gap-2">{list.map((x) => { const l = load(x.id), n = net(x); return (
          <button type="button" key={x.id} onClick={() => setSel(x.id)} className={`grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl border p-3 text-right ${t?.id === x.id ? "border-primary bg-primary/5" : "border-border"}`}>
            <span className="grid h-9 w-9 place-items-center rounded-lg text-sm font-bold text-white" style={{ background: x.color }}>{x.is_vacant ? "؟" : (x.short_name || x.full_name.replace(/^أ\.\s*/, "")).slice(0, 1)}</span>
            <span className="min-w-0"><span className="flex items-center justify-between gap-2"><span className="truncate font-medium">{x.is_vacant ? "مقعد شاغر" : x.full_name}</span><span className={`shrink-0 text-xs font-semibold ${l > n ? "text-destructive" : "text-muted-foreground"}`}>{ar(l)} / {ar(n)}</span></span>
              <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-muted"><span className={`block h-full rounded-full ${barColor(x)}`} style={{ width: `${n ? Math.min(100, (l / n) * 100) : 0}%` }} /></span></span>
          </button>); })}
          {!list.length && <p className="text-sm text-muted-foreground">لا يوجد معلمون.</p>}</div>
      </Card>
      {t ? <div className="grid min-w-0 gap-4">
        <Card title={t.is_vacant ? "مقعد شاغر" : t.full_name} actions={<Del onClick={() => run(() => must(tb("tt_teachers").delete().eq("id", t.id)))} />}>
          <div className="mb-3 flex flex-wrap gap-1.5">{t.subject_ids.map((s) => <span key={s} className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">{d.subjects.find((x) => x.id === s)?.name}</span>)}{d.roles.filter((r) => r.tt_teacher_id === t.id).map((r) => <span key={r.id} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{r.role}</span>)}</div>
          <div className="mb-4 grid grid-cols-3 gap-2 text-center">
            <div><div className="text-xs text-muted-foreground">النصاب الأساسي</div><input type="number" min={0} max={40} aria-label="النصاب الأساسي" key={t.id + t.max_load} defaultValue={t.max_load} onBlur={(e) => Number(e.target.value) !== t.max_load && upd({ max_load: Number(e.target.value) })} className="w-full bg-transparent text-center text-2xl font-bold outline-none" /></div>
            <div><div className="text-xs text-muted-foreground">التخفيض</div><div className="text-2xl font-bold text-amber-600">{red(t.id) ? `−${ar(red(t.id))}` : "—"}</div></div>
            <div><div className="text-xs text-muted-foreground">المسند / الصافي</div><div className={`text-2xl font-bold ${load(t.id) > net(t) ? "text-destructive" : "text-emerald-600"}`}>{ar(load(t.id))} / {ar(net(t))}</div></div>
          </div>
          {t.is_vacant && <VacantReplace onSave={(full_name, teacher_id) => upd({ full_name, teacher_id, is_vacant: false })} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-muted-foreground">الاسم<input className={`${inp} mt-1 text-foreground`} key={t.id + "n"} defaultValue={t.full_name} onBlur={(e) => e.target.value !== t.full_name && upd({ full_name: e.target.value })} /></label>
            <label className="text-sm text-muted-foreground">المختصر<input className={`${inp} mt-1 text-foreground`} key={t.id + "s"} defaultValue={t.short_name} onBlur={(e) => e.target.value !== t.short_name && upd({ short_name: e.target.value })} /></label>
            <label className="text-sm text-muted-foreground">الجوال<input dir="ltr" className={`${inp} mt-1 text-foreground`} key={t.id + "p"} defaultValue={t.phone} onBlur={(e) => e.target.value !== t.phone && upd({ phone: e.target.value })} /></label>
            <label className="text-sm text-muted-foreground">التخصص<input className={`${inp} mt-1 text-foreground`} key={t.id + "z"} defaultValue={t.specialization} onBlur={(e) => e.target.value !== t.specialization && upd({ specialization: e.target.value })} /></label>
            <label className="text-sm text-muted-foreground">اللون<input type="color" className="mt-1 h-10 w-full rounded-lg border border-border" value={t.color} onChange={(e) => upd({ color: e.target.value })} /></label>
          </div>
          <Chips label="المراحل المؤهل لها" items={d.stages} value={t.stage_ids} onChange={(v) => upd({ stage_ids: v })} />
          <Chips label="المواد المؤهل لها" items={d.subjects} value={t.subject_ids} onChange={(v) => upd({ subject_ids: v })} />
          <h3 className="mb-2 mt-4 font-medium">التخفيض حسب التكليف</h3>
          <div className="mb-2 flex flex-wrap gap-1.5">{ROLE_PRESETS.map(([r, n]) => <Button key={r} size="sm" variant="outline" onClick={() => run(() => must(tb("tt_teacher_roles").insert({ year_id: y.id, tt_teacher_id: t.id, role: r, reduction: n })))}>{r}</Button>)}</div>
          <RoleAdd onAdd={(role, reduction) => run(() => must(tb("tt_teacher_roles").insert({ year_id: y.id, tt_teacher_id: t.id, role, reduction })))} />
          <ul className="mt-2 text-sm">{d.roles.filter((r) => r.tt_teacher_id === t.id).map((r) => <li key={r.id} className="flex items-center justify-between gap-2 py-1">{r.role}<span className="flex items-center gap-2"><input type="number" min={0} aria-label={`تخفيض ${r.role}`} className="h-8 w-16 rounded border border-border bg-background px-2" defaultValue={r.reduction} onBlur={(e) => Number(e.target.value) !== r.reduction && run(() => must(tb("tt_teacher_roles").update({ reduction: Number(e.target.value) }).eq("id", r.id)))} /><Del onClick={() => run(() => must(tb("tt_teacher_roles").delete().eq("id", r.id)))} /></span></li>)}</ul>
        </Card>
        <Card title="أوقات التوفر" actions={<div className="flex gap-3 text-xs"><span className="flex items-center gap-1"><i className="h-3 w-3 rounded border border-border bg-background" />متاح</span><span className="flex items-center gap-1"><i className="h-3 w-3 rounded border border-teal-500 bg-teal-50" />مفضّل</span><span className="flex items-center gap-1"><i className="h-3 w-3 rounded border border-red-400 bg-red-50" />غير متاح</span></div>}>
          <div className="overflow-x-auto"><table className="w-full min-w-[560px] select-none border-separate border-spacing-1 text-center text-sm"><thead><tr><th />{d.periods.map((p) => <th key={p.id} className="rounded-lg bg-primary/5 p-2 font-medium text-primary">{p.name || `الحصة ${ar(p.period_no)}`}</th>)}</tr></thead><tbody>
            {d.days.filter((x) => x.active).map((day) => <tr key={day.id}><th className="rounded-lg bg-muted p-2 text-right">{day.name}</th>{d.periods.map((p) => { const s = stateOf(day.day_index, p.period_no); return (
              <td key={p.id} className="p-0"><button type="button" aria-label={`${day.name} ${p.name || p.period_no}`} style={{ touchAction: "none" }}
                onPointerDown={(e) => { e.preventDefault(); const n = next[s]; setPaint(n); setCell(day.day_index, p.period_no, n); }}
                onPointerEnter={() => paint && setCell(day.day_index, p.period_no, paint)}
                className={`h-11 w-full rounded-lg border text-xs font-medium ${s === "preferred" ? "border-teal-500 bg-teal-50 text-teal-700" : s === "unavailable" ? "border-red-400 bg-red-50 text-red-600" : "border-border bg-background"}`}>{s === "preferred" ? "مفضّل" : s === "unavailable" ? "غير متاح" : ""}</button></td>); })}</tr>)}
          </tbody></table></div>
          <p className="mt-2 text-xs text-muted-foreground">انقر أو اسحب فوق الخلايا لتغيير الحالة.</p>
        </Card>
        <Card title="قيود المعلم">
          <div className="grid gap-3 sm:grid-cols-3">
            {numSel("أقصى حصص يوميًا", "max_daily", [1, 2, 3, 4, 5, 6, 7, 8], (n) => `${ar(n)} حصص`)}
            {numSel("أقصى حصص متتالية", "max_consecutive", [1, 2, 3, 4, 5, 6], (n) => `${ar(n)} حصص`)}
            {numSel("الحصص الفارغة المسموحة", "max_gaps", [0, 1, 2, 3, 4, 5, 6], (n) => n === 0 ? "لا شيء" : `${ar(n)} أسبوعيًا`)}
            <label className="text-sm text-muted-foreground">يوم الراحة المفضّل<select className={`${inp} mt-1 h-12 text-foreground`} value={t.rest_day ?? ""} onChange={(e) => upd({ rest_day: e.target.value === "" ? null : Number(e.target.value) })}><option value="">لا يوجد</option>{d.days.filter((x) => x.active).map((x) => <option key={x.id} value={x.day_index}>{x.name}</option>)}</select></label>
          </div>
        </Card>
      </div> : <Card title="التفاصيل"><p className="text-sm text-muted-foreground">أضف معلمًا لعرض تفاصيله.</p></Card>}
    </div>
  </div>;
}
function Chips({ label, items, value, onChange }: { label: string; items: { id: string; name: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  return <div className="mt-3"><div className="mb-1 text-sm text-muted-foreground">{label}</div><div className="flex flex-wrap gap-1.5">{items.map((s) => { const on = value.includes(s.id); return <button type="button" key={s.id} aria-pressed={on} onClick={() => onChange(on ? value.filter((v) => v !== s.id) : [...value, s.id])} className={`rounded-full border px-3 py-1 text-xs ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{s.name}</button>; })}{!items.length && <span className="text-xs text-muted-foreground">لا توجد عناصر بعد.</span>}</div></div>;
}
function VacantReplace({ onSave }: { onSave: (name: string, teacherId: string | null) => void }) {
  const [list, setList] = useState<{ id: string; full_name: string }[]>([]); const [name, setName] = useState("");
  useEffect(() => { supabase.from("teachers").select("id, full_name").order("full_name").then((r) => setList(r.data ?? [])); }, []);
  return <div className="mb-4 rounded-xl border border-dashed border-primary/40 bg-primary/5 p-3 text-sm"><div className="mb-2 font-medium">استبدال المقعد بمعلم حقيقي (تبقى البطاقات كما هي)</div>
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><input list="tt-real-teachers" className={inp} placeholder="اسم المعلم" value={name} onChange={(e) => setName(e.target.value)} /><Button disabled={!name.trim()} onClick={() => onSave(name.trim(), list.find((x) => x.full_name === name.trim())?.id ?? null)}>استبدال</Button></div>
    <datalist id="tt-real-teachers">{list.map((x) => <option key={x.id} value={x.full_name} />)}</datalist></div>;
}
function TeacherForm({ d, onClose, onSave }: { d: Data; onClose: () => void; onSave: (r: Record<string, unknown>) => void }) {
  const [f, setF] = useState({ full_name: "", short_name: "", phone: "", specialization: "", color: "#1e3a8a", stage_ids: [] as string[], subject_ids: [] as string[] });
  return <Card title="إضافة معلم" actions={<Button size="icon" variant="ghost" aria-label="إغلاق" onClick={onClose}><X className="h-4 w-4" /></Button>}>
    <div className="grid gap-3 sm:grid-cols-2">
      {([["full_name", "الاسم"], ["short_name", "المختصر"], ["phone", "الجوال"], ["specialization", "التخصص"]] as const).map(([k, l]) => <label key={k} className="text-sm text-muted-foreground">{l}<input className={`${inp} mt-1 text-foreground`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
      <label className="text-sm text-muted-foreground">اللون<input type="color" className="mt-1 h-10 w-full rounded-lg border border-border" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></label>
    </div>
    <Chips label="المراحل المؤهل لها" items={d.stages} value={f.stage_ids} onChange={(v) => setF({ ...f, stage_ids: v })} />
    <Chips label="المواد المؤهل لها" items={d.subjects} value={f.subject_ids} onChange={(v) => setF({ ...f, subject_ids: v })} />
    <Button className="mt-4" disabled={!f.full_name.trim()} onClick={() => onSave({ ...f, full_name: f.full_name.trim() })}><Save className="h-4 w-4" />حفظ</Button>
  </Card>;
}
function PasteForm({ onClose, onSave }: { onClose: () => void; onSave: (r: Record<string, string>[]) => void }) {
  const [txt, setTxt] = useState("");
  const rows = txt.split(/\r?\n/).map((l) => l.split("\t").map((c) => c.trim())).filter((c) => c[0]).map(([full_name = "", short_name = "", phone = "", specialization = ""]) => ({ full_name, short_name, phone, specialization }));
  return <Card title="لصق قائمة من Excel" actions={<Button size="icon" variant="ghost" aria-label="إغلاق" onClick={onClose}><X className="h-4 w-4" /></Button>}>
    <p className="mb-2 text-sm text-muted-foreground">انسخ الأعمدة من Excel بالترتيب: الاسم، المختصر، الجوال، التخصص (الأعمدة بعد الاسم اختيارية).</p>
    <textarea aria-label="القائمة" className="h-40 w-full rounded-lg border border-border bg-background p-3 text-sm" value={txt} onChange={(e) => setTxt(e.target.value)} />
    <Button className="mt-3" disabled={!rows.length} onClick={() => onSave(rows)}><Save className="h-4 w-4" />إضافة {ar(rows.length)} معلم</Button>
  </Card>;
}
function RoleAdd({ onAdd }: { onAdd: (r: string, n: number) => void }) {
  const [r, setR] = useState(""); const [n, setN] = useState(0);
  return <form className="grid grid-cols-[1fr_90px_auto] gap-2" onSubmit={(e) => { e.preventDefault(); if (r.trim()) { onAdd(r.trim(), n); setR(""); setN(0); } }}><input className={inp} placeholder="المهمة (مثال: رائد نشاط)" value={r} onChange={(e) => setR(e.target.value)} /><input type="number" min={0} aria-label="التخفيض" className={inp} value={n} onChange={(e) => setN(Number(e.target.value))} /><Button type="submit"><Plus className="h-4 w-4" /></Button></form>;
}

const LETTERS = ["أ", "ب", "ج", "د", "هـ", "و", "ز", "ح", "ط", "ي", "ك", "ل"];
const GROUP_PRESETS = ["مجموعة ١", "مجموعة ٢", "أولاد", "بنات"];
function ClassesSec({ y, d, run }: SecProps) {
  const [gn, setGn] = useState(""); const [cnt, setCnt] = useState(2);
  const [gName, setG] = useState<string[]>([]);
  const importClasses = () => run(async () => {
    const cls = await must(supabase.from("classes").select("grade, section"));
    const gm = new Map(d.grades.map((g) => [g.name, g.id]));
    for (const c of cls ?? []) {
      if (!c.grade || !c.section) continue;
      let gid = gm.get(c.grade);
      if (!gid) { const g = await must(tb("tt_grades").insert({ year_id: y.id, name: c.grade, sort: gm.size }).select("id").single()) as { id: string }; gid = g.id; gm.set(c.grade, gid); }
      if (!d.sections.some((s) => s.grade_id === gid && s.name === c.section)) await must(tb("tt_sections").insert({ year_id: y.id, grade_id: gid, name: c.section }));
    }
  }, "استُوردت فصول المنصة");
  const addGrade = () => { const name = gn.trim(); if (!name) return; void run(async () => {
    const g = await must(tb("tt_grades").insert({ year_id: y.id, name, sort: d.grades.length }).select("id").single()) as { id: string };
    const n = Math.max(0, Math.min(LETTERS.length, cnt));
    if (n) await must(tb("tt_sections").insert(LETTERS.slice(0, n).map((l) => ({ year_id: y.id, grade_id: g.id, name: `${name} ${l}` }))));
    setGn("");
  }, "أُضيف الصف وفصوله"); };
  const addSection = (gid: string, gname: string) => { const used = new Set(d.sections.filter((s) => s.grade_id === gid).map((s) => s.name)); const l = LETTERS.find((x) => !used.has(`${gname} ${x}`)) ?? String(used.size + 1); return run(() => must(tb("tt_sections").insert({ year_id: y.id, grade_id: gid, name: `${gname} ${l}` }))); };
  const updSec = (id: string, p: Record<string, unknown>) => run(() => must(tb("tt_sections").update(p).eq("id", id)));
  const label = (id: string) => { const s = d.sections.find((x) => x.id === id); return s ? `${d.grades.find((g) => g.id === s.grade_id)?.name ?? ""} ${s.name}` : ""; };
  return <>
    <Card title="الصفوف والفصول" actions={<Button variant="outline" onClick={importClasses}><Layers className="h-4 w-4" />استيراد من فصول المنصة</Button>}>
      <form className="grid grid-cols-[minmax(0,1fr)_90px_auto] gap-2" onSubmit={(e) => { e.preventDefault(); addGrade(); }}>
        <input className={inp} placeholder="اسم الصف (مثال: أول)" value={gn} onChange={(e) => setGn(e.target.value)} />
        <input type="number" min={0} max={12} aria-label="عدد الفصول" className={inp} value={cnt} onChange={(e) => setCnt(Number(e.target.value))} />
        <Button type="submit"><Plus className="h-4 w-4" />إضافة</Button>
      </form>
      <p className="mt-1 text-xs text-muted-foreground">تُسمى الفصول تلقائيًا (أول أ، أول ب...) ويمكنك تعديل الاسم.</p>
    </Card>
    {d.grades.map((g) => { const secs = d.sections.filter((s) => s.grade_id === g.id); const weekly = d.cards.filter((c) => secs.some((s) => s.id === c.section_id)).reduce((a, c) => a + c.weekly, 0); return (
      <Card key={g.id} title={g.name} actions={<div className="flex items-center gap-2">
        {d.stages.length > 0 && <select aria-label="المرحلة" className="h-8 rounded border border-border bg-background px-2 text-xs" value={g.stage_id ?? ""} onChange={(e) => run(() => must(tb("tt_grades").update({ stage_id: e.target.value || null }).eq("id", g.id)))}><option value="">دون مرحلة</option>{d.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
        <Del onClick={() => run(() => must(tb("tt_grades").delete().eq("id", g.id)))} /></div>}>
        <div className="mb-3 flex flex-wrap gap-2 text-sm"><span className="rounded-full bg-primary/10 px-3 py-1 text-primary">{ar(secs.length)} فصول</span><span className="rounded-full bg-amber-100 px-3 py-1 text-amber-800">مجموع الحصص الأسبوعي: {ar(weekly)}</span></div>
        <div className="grid gap-3 md:grid-cols-2">{secs.map((s) => { const gs = d.classGroups.filter((x) => x.section_id === s.id); return (
          <div key={s.id} className="rounded-xl border border-border p-3">
            <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] gap-2"><input aria-label="اسم الفصل" className={`${inp} font-semibold`} key={s.id + s.name} defaultValue={s.name} onBlur={(e) => e.target.value.trim() && e.target.value !== s.name && updSec(s.id, { name: e.target.value.trim() })} /><Del onClick={() => { if (confirm("حذف الفصل؟")) void run(() => must(tb("tt_sections").delete().eq("id", s.id))); }} /></div>
            <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
              <label className="col-span-2">معلم الفصل<select className={`${inp} mt-1 text-foreground`} value={s.homeroom_teacher_id ?? ""} onChange={(e) => updSec(s.id, { homeroom_teacher_id: e.target.value || null })}><option value="">—</option>{d.teachers.map((t) => <option key={t.id} value={t.id}>{t.is_vacant ? "مقعد شاغر" : t.full_name}</option>)}</select></label>
              <label>الغرفة الرئيسية<select className={`${inp} mt-1 text-foreground`} value={s.room_id ?? ""} onChange={(e) => updSec(s.id, { room_id: e.target.value || null })}><option value="">—</option>{d.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
              <label>عدد الطلاب<input type="number" min={0} className={`${inp} mt-1 text-foreground`} key={s.id + "st"} defaultValue={s.students ?? ""} onBlur={(e) => updSec(s.id, { students: e.target.value === "" ? null : Number(e.target.value) })} /></label>
            </div>
            <div className="mt-3 text-xs text-muted-foreground">المجموعات</div>
            <div className="mt-1 flex flex-wrap gap-1.5"><span className="rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground">الفصل بالكامل</span>
              {gs.map((x) => <span key={x.id} className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs">{x.name}<button type="button" aria-label={`حذف ${x.name}`} onClick={() => run(() => must(tb("tt_class_groups").delete().eq("id", x.id)))}><X className="h-3 w-3" /></button></span>)}</div>
            <div className="mt-2 flex flex-wrap gap-1">{GROUP_PRESETS.filter((p) => !gs.some((x) => x.name === p)).map((p) => <Button key={p} size="sm" variant="outline" className="h-7 text-xs" onClick={() => run(() => must(tb("tt_class_groups").insert({ year_id: y.id, section_id: s.id, name: p })))}>+ {p}</Button>)}</div>
            <div className="mt-2"><AddLine placeholder="اسم مجموعة أخرى" onAdd={(name) => run(() => must(tb("tt_class_groups").insert({ year_id: y.id, section_id: s.id, name })))} /></div>
          </div>); })}</div>
        <Button className="mt-3" size="sm" variant="outline" onClick={() => addSection(g.id, g.name)}><Plus className="h-4 w-4" />فصل جديد</Button>
      </Card>); })}
    <Card title="قاعدة التزامن">
      <p className="text-sm text-muted-foreground">لا تتزامن حصتان لنفس المجموعة، ولا يتزامن «الفصل بالكامل» مع أي مجموعة منه، ويجوز تزامن مجموعتين مختلفتين من الفصل نفسه. حدّد المجموعة في بطاقة الحصة.</p>
    </Card>
    <Card title="دمج فصول (حصص مشتركة)">
      <div className="mb-2 flex flex-wrap gap-2">{d.sections.map((s) => <label key={s.id} className="flex items-center gap-1 rounded border border-border px-2 py-1 text-xs"><input type="checkbox" checked={gName.includes(s.id)} onChange={(e) => setG(e.target.checked ? [...gName, s.id] : gName.filter((x) => x !== s.id))} />{label(s.id)}</label>)}</div>
      <AddLine placeholder="اسم الدمج للفصول المحددة" onAdd={(name) => { if (gName.length < 2) { toast.error("حدد فصلين على الأقل"); return; } void run(() => must(tb("tt_section_groups").insert({ year_id: y.id, name, section_ids: gName }))).then(() => setG([])); }} />
      <ul className="mt-2 text-sm">{d.groups.map((g) => <li key={g.id} className="flex items-center justify-between py-1">{g.name}: {g.section_ids.map(label).join("، ")}<Del onClick={() => run(() => must(tb("tt_section_groups").delete().eq("id", g.id)))} /></li>)}</ul>
    </Card>
  </>;
}
const ROOM_KINDS = ["قاعة", "ملعب", "معمل", "مصادر تعلم", "أخرى"];
function RoomsSec({ y, d, run }: SecProps) {
  const [f, setF] = useState({ name: "", kind: "قاعة", capacity: 1 });
  const upd = (id: string, p: Record<string, unknown>) => run(() => must(tb("tt_rooms").update(p).eq("id", id)));
  return <Card title={`الغرف (${ar(d.rooms.length)})`}>
    <form className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_140px_110px_auto]" onSubmit={(e) => { e.preventDefault(); if (f.name.trim()) void run(async () => { await must(tb("tt_rooms").insert({ year_id: y.id, name: f.name.trim(), kind: f.kind, capacity: f.capacity || 1 })); setF({ ...f, name: "" }); }); }}>
      <input className={inp} placeholder="اسم الغرفة (مثال: معمل العلوم)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <select aria-label="النوع" className={inp} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{ROOM_KINDS.map((k) => <option key={k}>{k}</option>)}</select>
      <input type="number" min={1} max={20} aria-label="السعة" className={inp} value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} />
      <Button type="submit"><Plus className="h-4 w-4" />إضافة</Button>
    </form>
    <p className="mt-1 text-xs text-muted-foreground">السعة = كم فصلًا يمكن أن يستخدم الغرفة في الوقت نفسه.</p>
    <div className="mt-3 grid gap-2">{d.rooms.map((r) => <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-border p-2 sm:grid-cols-[minmax(0,1fr)_140px_110px_auto]">
      <input aria-label="اسم الغرفة" className={inp} key={r.id + r.name} defaultValue={r.name} onBlur={(e) => e.target.value.trim() && e.target.value !== r.name && upd(r.id, { name: e.target.value.trim() })} />
      <select aria-label="النوع" className={`${inp} hidden sm:block`} value={r.kind} onChange={(e) => upd(r.id, { kind: e.target.value })}>{ROOM_KINDS.map((k) => <option key={k}>{k}</option>)}</select>
      <input type="number" min={1} aria-label="السعة" className={`${inp} hidden sm:block`} key={r.id + "c"} defaultValue={r.capacity ?? 1} onBlur={(e) => upd(r.id, { capacity: Number(e.target.value) || 1 })} />
      <Del onClick={() => run(() => must(tb("tt_rooms").delete().eq("id", r.id)))} />
    </div>)}{!d.rooms.length && <p className="text-sm text-muted-foreground">لا توجد غرف بعد.</p>}</div>
  </Card>;
}

function useNames(d: Data) {
  return useMemo(() => {
    const sub = new Map(d.subjects.map((s) => [s.id, s.name])), tea = new Map(d.teachers.map((t) => [t.id, t.full_name])), gr = new Map(d.grades.map((g) => [g.id, g.name]));
    const sec = new Map(d.sections.map((s) => [s.id, `${gr.get(s.grade_id) ?? ""} ${s.name}`]));
    const card = (id: string) => { const c = d.cards.find((x) => x.id === id); return c ? `${sub.get(c.subject_id) ?? ""} — ${sec.get(c.section_id) ?? ""}` : ""; };
    return { sub, tea, sec, card };
  }, [d]);
}

function CardsSec({ y, d, run }: SecProps) {
  const invalidateTest = () => must(supabase.from("tt_academic_years").update({ tested_at: null }).eq("id", y.id));
  const save = (rows: Partial<LessonCard>[]) => run(async () => {
    const fresh = rows.filter((r) => !r.id);
    if (fresh.length) await must(tb("tt_lesson_cards").insert(fresh.map((r) => ({ ...r, year_id: y.id }))));
    for (const { id, ...patch } of rows.filter((r) => r.id)) {
      await must(tb("tt_lesson_cards").update(patch).eq("id", id).eq("year_id", y.id));
    }
    await invalidateTest();
  }, "حُفظت بطاقات الحصص والإسناد");
  const saveRelation = (relation: BuilderRelation) => run(async () => {
    if (relation.cardIds.length < 2) throw new Error("اختر بطاقتين على الأقل");
    const row = {
      year_id: y.id,
      card_a: relation.cardIds[0],
      card_b: relation.cardIds[1],
      card_ids: relation.cardIds,
      kind: relation.kind,
      name: relation.name.trim(),
      strength: relation.strength,
      weight: relation.weight,
      min_gap: relation.kind === "min_gap" ? Math.max(1, relation.minGap ?? 1) : null,
      room_id: relation.kind === "shared_room" ? relation.roomId : null,
      capacity: relation.kind === "shared_room" ? Math.max(1, relation.capacity ?? 1) : null,
    };
    await must(relation.id ? tb("tt_card_relations").update(row).eq("id", relation.id).eq("year_id", y.id) : tb("tt_card_relations").insert(row));
    await invalidateTest();
  }, "حُفظت العلاقة");
  const removeRelation = (id: string) => run(async () => {
    await must(tb("tt_card_relations").delete().eq("id", id).eq("year_id", y.id));
    await invalidateTest();
  }, "حُذفت العلاقة");
  return <LessonCardsPanel d={d} save={save} saveRelation={saveRelation} removeRelation={removeRelation} remove={(id) => run(async () => {
    await must(tb("tt_lesson_cards").delete().eq("id", id).eq("year_id", y.id));
    await invalidateTest();
  }, "حُذفت البطاقة من المسودة")} />;
}

function useEngine(d: Data) {
  return useMemo(() => {
    const cards: BuilderCard[] = d.cards.map((c) => ({ id: c.id, teacher: c.tt_teacher_id, section: c.section_id, subject: c.subject_id, weekly: c.weekly, group: c.class_group_id, consecutive: c.consecutive, maxDaily: d.subjects.find((x) => x.id === c.subject_id)?.max_daily ?? 1 }));
    const f = d.fair ?? { max_daily: 6, max_consecutive: 4, spread_subjects: true };
    const rules = { days: d.days.filter((x) => x.active).map((x) => x.day_index), periods: d.periods.map((p) => p.period_no), maxDaily: f.max_daily, maxConsecutive: f.max_consecutive, spreadSubjects: f.spread_subjects };
    const un = new Set(d.avail.filter((a) => a.status === "unavailable").map((a) => `${a.tt_teacher_id}|${a.day}|${a.period}`));
    return { cards, rules, un, relations: d.relations };
  }, [d]);
}
async function persistSlots(yearId: string, slots: BuilderSlot[]) {
  await must(tb("tt_timetable_slots").delete().eq("year_id", yearId));
  if (slots.length) await must(tb("tt_timetable_slots").insert(slots.map((s) => ({ year_id: yearId, card_id: s.card_id, day: s.day, period: s.period, locked: Boolean(s.locked) }))));
  await must(supabase.from("tt_academic_years").update({ tested_at: null }).eq("id", yearId));
}

function TimetableSec({ y, d, run }: SecProps) {
  const n = useNames(d); const eng = useEngine(d);
  const [slots, setSlots] = useState<BuilderSlot[]>(() => d.slots.map((s) => ({ card_id: s.card_id, day: s.day, period: s.period, locked: s.locked })));
  const [dirty, setDirty] = useState(false);
  const [view, setView] = useState<{ kind: "section" | "teacher"; id: string }>({ kind: "section", id: d.sections[0]?.id ?? "" });
  const [pick, setPick] = useState<{ card: string; from?: number } | null>(null);
  const change = (s: BuilderSlot[]) => { setSlots(s); setDirty(true); };
  const cardOf = (id: string) => d.cards.find((c) => c.id === id);
  const inView = (cid: string) => { const c = cardOf(cid); return c && (view.kind === "section" ? c.section_id === view.id : c.tt_teacher_id === view.id); };
  const days = d.days.filter((x) => x.active);
  const remaining = eng.cards.filter((c) => inView(c.id)).flatMap((c) => Array.from({ length: Math.max(0, c.weekly - slots.filter((s) => s.card_id === c.id).length) }, () => c.id));
  const auto = () => {
    const r = generateTimetable(eng.cards, eng.rules, eng.un, slots.filter((s) => s.locked), 30, eng.relations);
    change(r.slots);
    const issues = testTimetable(eng.cards, r.slots, eng.rules, eng.un, { card: n.card }, eng.relations);
    const hard = issues.filter((x) => x.kind !== "relation" || x.strength === "required");
    const preferred = issues.filter((x) => x.kind === "relation" && x.strength === "preferred");
    if (r.unplaced.length || hard.length) toast.warning(`وُزع الجدول مع ${ar(r.unplaced.length)} حصة غير موزعة و${ar(hard.length)} مخالفة؛ راجع اختبار الجدول`);
    else if (preferred.length) toast.warning(`وُزعت الحصص، وبقي ${ar(preferred.length)} تفضيل غير متحقق`);
    else toast.success("وُزعت جميع الحصص دون تعارض");
  };
  const drop = (day: number, period: number) => {
    if (!pick) return;
    const idx = slots.findIndex((s, i) => i !== pick.from && s.day === day && s.period === period && inView(s.card_id));
    const next = [...slots];
    if (pick.from !== undefined) {
      const moving = next[pick.from]; if (!moving) return;
      if (idx >= 0) { const other = next[idx]; if (other) next[idx] = { ...other, day: moving.day, period: moving.period }; }
      next[pick.from] = { ...moving, day, period };
    } else {
      if (idx >= 0) next.splice(idx, 1);
      next.push({ card_id: pick.card, day, period });
    }
    setPick(null); change(next);
  };
  const conflicts = useMemo(() => testTimetable(eng.cards, slots, eng.rules, eng.un, { card: n.card }, eng.relations).filter((c) => c.kind !== "unplaced"), [slots, eng, n]);
  return <Card title="توزيع الجدول" actions={<>
    <Button variant="outline" onClick={auto}><Shuffle className="h-4 w-4" />توزيع تلقائي</Button>
    <Button disabled={!dirty} onClick={() => run(() => persistSlots(y.id, slots), "حُفظ الجدول").then(() => setDirty(false))}><Save className="h-4 w-4" />حفظ</Button>
  </>}>
    <div className="mb-3 grid gap-2 sm:grid-cols-[auto_1fr_auto] sm:items-center">
      <select aria-label="نوع العرض" className={inp} value={view.kind} onChange={(e) => { const k = e.target.value as "section" | "teacher"; setView({ kind: k, id: (k === "section" ? d.sections[0]?.id : d.teachers[0]?.id) ?? "" }); }}><option value="section">جدول فصل</option><option value="teacher">جدول معلم</option></select>
      <select aria-label="الاختيار" className={inp} value={view.id} onChange={(e) => setView({ ...view, id: e.target.value })}>{(view.kind === "section" ? d.sections.map((s) => [s.id, n.sec.get(s.id)]) : d.teachers.map((t) => [t.id, t.full_name])).map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
      <Button variant="ghost" onClick={() => { if (confirm("مسح الحصص غير المثبتة؟")) change(slots.filter((s) => s.locked)); }}>مسح غير المثبت</Button>
    </div>
    <HolidayStrip d={d} />
    {conflicts.length > 0 && <div className="mb-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"><p className="mb-2 font-medium">{ar(conflicts.length)} تعارض أو تنبيه — راجع «اختبار الجدول».</p><ul className="max-h-48 space-y-1 overflow-y-auto">{conflicts.map((c, i) => <li key={`${c.relationId ?? c.kind}-${i}`} className={c.kind === "relation" && c.strength === "preferred" ? "text-warning" : "text-destructive"}>{c.message}</li>)}</ul></div>}
    <p className="mb-2 text-xs text-muted-foreground">اضغط على حصة ثم على خانة أخرى لنقلها أو تبديلها، أو اسحبها بالفأرة. القفل يثبت الحصة عند التوزيع التلقائي.</p>
    <div className="overflow-x-auto"><table className="w-full min-w-[640px] table-fixed border-collapse text-center text-xs"><thead><tr><th className="w-20 p-1" />{d.periods.map((p) => <th key={p.id} className="p-1">{p.name || `الحصة ${ar(p.period_no)}`}</th>)}</tr></thead><tbody>
      {days.map((day) => <tr key={day.id}><th className="border border-border bg-muted p-1">{day.name}</th>{d.periods.map((p) => {
        const i = slots.findIndex((s) => s.day === day.day_index && s.period === p.period_no && inView(s.card_id));
        const sl = slots[i]; const c = sl ? cardOf(sl.card_id) : undefined;
        return <td key={p.id} className={`h-16 border border-border p-0.5 align-top ${pick ? "cursor-pointer hover:bg-primary/10" : ""}`} onClick={() => pick && drop(day.day_index, p.period_no)} onDragOver={(e) => e.preventDefault()} onDrop={() => drop(day.day_index, p.period_no)}>
          {sl && c && <div draggable onDragStart={() => setPick({ card: sl.card_id, from: i })} onClick={(e) => { if (!pick) { e.stopPropagation(); setPick({ card: sl.card_id, from: i }); } }} className={`h-full rounded p-1 text-right ${pick?.from === i ? "ring-2 ring-primary" : ""} ${sl.locked ? "bg-primary/20" : "bg-secondary"}`}>
            <div className="font-medium">{n.sub.get(c.subject_id)}</div><div className="truncate text-muted-foreground">{view.kind === "section" ? n.tea.get(c.tt_teacher_id ?? "") : n.sec.get(c.section_id)}</div>
            <button type="button" aria-label={sl.locked ? "إلغاء التثبيت" : "تثبيت"} onClick={(e) => { e.stopPropagation(); const nx = [...slots]; nx[i] = { ...sl, locked: !sl.locked }; change(nx); }}>{sl.locked ? <Lock className="h-3 w-3" /> : <LockOpen className="h-3 w-3 opacity-50" />}</button>
            <button type="button" aria-label="إزالة" className="ms-2" onClick={(e) => { e.stopPropagation(); change(slots.filter((_, j) => j !== i)); }}><X className="h-3 w-3" /></button>
          </div>}
        </td>;
      })}</tr>)}
    </tbody></table></div>
    <h3 className="mb-2 mt-4 text-sm font-medium">حصص لم توزع في هذا العرض ({ar(remaining.length)})</h3>
    <div className="flex flex-wrap gap-2">{remaining.map((cid, k) => <button type="button" key={cid + k} draggable onDragStart={() => setPick({ card: cid })} onClick={() => setPick({ card: cid })} className={`rounded border border-dashed border-border px-2 py-1 text-xs ${pick?.card === cid && pick.from === undefined ? "ring-2 ring-primary" : ""}`}>{n.card(cid)}</button>)}</div>
    {pick && <Button size="sm" variant="ghost" className="mt-2" onClick={() => setPick(null)}>إلغاء الاختيار</Button>}
    <Versions y={y} d={d} run={run} slots={slots} onRestore={(s) => change(s)} />
  </Card>;
}

function Versions({ y, d, run, slots, onRestore }: SecProps & { slots: BuilderSlot[]; onRestore: (s: BuilderSlot[]) => void }) {
  return <div className="mt-6 border-t border-border pt-4">
    <h3 className="mb-2 text-sm font-medium">النسخ المحفوظة</h3>
    <AddLine placeholder="اسم النسخة (مثال: نسخة قبل التعديل)" onAdd={(name) => run(() => must(tb("tt_versions").insert({ year_id: y.id, name, slots })), "حُفظت النسخة")} />
    <ul className="mt-2 text-sm">{d.versions.map((v) => <li key={v.id} className="flex items-center justify-between py-1"><span>{v.name}{v.approved ? " (معتمدة)" : ""} — {new Date(v.created_at).toLocaleDateString("ar-SA")}</span><span className="flex gap-1"><Button size="sm" variant="outline" onClick={() => { if (confirm("استرجاع هذه النسخة؟ لن تُحفظ حتى تضغط حفظ.")) onRestore((v.slots as BuilderSlot[]).filter((s) => d.cards.some((c) => c.id === s.card_id))); }}>استرجاع</Button><Del onClick={() => run(() => must(tb("tt_versions").delete().eq("id", v.id)))} /></span></li>)}</ul>
  </div>;
}

function TestSec({ y, d, run }: SecProps) {
  const n = useNames(d); const eng = useEngine(d);
  const slots = d.slots.map((s) => ({ card_id: s.card_id, day: s.day, period: s.period }));
  const issues = testTimetable(eng.cards, slots, eng.rules, eng.un, { card: n.card }, eng.relations);
  const blocking = issues.filter((x) => x.kind !== "relation" || x.strength === "required");
  const unlinked = d.teachers.filter((t) => !t.teacher_id && d.cards.some((c) => c.tt_teacher_id === t.id));
  const badDays = d.days.some((x) => x.active && x.day_index > 4);
  async function approve() {
    if (!confirm("سيحل هذا الجدول محل جداول المعلمين والفصول الحالية ويظهر في الانتظار والمناوبة. متابعة؟")) return;
    await run(async () => {
      const ex = await must(supabase.from("teacher_schedule").select("id, teacher_id, day, period, subject, grade, section"));
      const rows = d.slots.flatMap((s) => {
        const c = d.cards.find((x) => x.id === s.card_id); const t = d.teachers.find((x) => x.id === c?.tt_teacher_id); const sec = d.sections.find((x) => x.id === c?.section_id);
        if (!c || !t?.teacher_id || !sec) return [];
        return [{ teacher_id: t.teacher_id, day: s.day, period: s.period, subject: n.sub.get(c.subject_id) ?? "", grade: d.grades.find((g) => g.id === sec.grade_id)?.name ?? "", section: sec.name }];
      });
      await saveTimetable(ex ?? [], rows, (ex ?? []).map((r) => r.id));
      await must(supabase.from("tt_academic_years").update({ approved_at: new Date().toISOString() }).eq("id", y.id));
      await must(tb("tt_versions").insert({ year_id: y.id, name: `النسخة المعتمدة ${new Date().toLocaleDateString("ar-SA")}`, slots: d.slots.map((s) => ({ card_id: s.card_id, day: s.day, period: s.period, locked: s.locked })), approved: true }));
    }, "اعتُمد الجدول ونُقل إلى الجدول المدرسي");
  }
  return <Card title="اختبار الجدول">
    {issues.length ? <ul className="mb-4 space-y-1 text-sm">{issues.map((x, i) => <li key={i} className={`rounded p-2 ${x.kind === "relation" && x.strength === "preferred" ? "bg-warning/10 text-warning" : "bg-destructive/10"}`}>{x.message}</li>)}</ul> : <p className="mb-4 rounded-lg bg-primary/10 p-3 text-sm">لا توجد تعارضات، وجميع الحصص موزعة ضمن القيود.</p>}
    {unlinked.length > 0 && <p className="mb-2 text-sm text-destructive">معلمون غير مرتبطين بالمنصة ولن تُنقل حصصهم عند الاعتماد: {unlinked.map((t) => t.full_name).join("، ")}</p>}
    {badDays && <p className="mb-2 text-sm text-destructive">الجدول المدرسي يدعم من الأحد إلى الخميس فقط.</p>}
    <div className="flex flex-wrap gap-2">
      <Button disabled={blocking.length > 0} onClick={() => run(() => must(supabase.from("tt_academic_years").update({ tested_at: new Date().toISOString() }).eq("id", y.id)), "اكتمل اختبار الجدول")}><CheckCircle2 className="h-4 w-4" />{y.tested_at ? "تم الاختبار" : "تأكيد سلامة الجدول"}</Button>
      <Button variant="outline" disabled={!y.tested_at || badDays} onClick={approve}><Save className="h-4 w-4" />اعتماد ونقله للجدول المدرسي</Button>
    </div>
  </Card>;
}

function ReportsSec({ d }: { d: Data }) {
  const n = useNames(d);
  const [kind, setKind] = useState<"section" | "teacher" | "load">("section");
  const [id, setId] = useState("");
  const list = kind === "section" ? d.sections.map((s) => [s.id, n.sec.get(s.id) ?? ""]) : d.teachers.map((t) => [t.id, t.full_name]);
  const cur = id || list[0]?.[0] || "";
  const days = d.days.filter((x) => x.active);
  const cell = (day: number, p: number) => d.slots.find((s) => { const c = d.cards.find((x) => x.id === s.card_id); return s.day === day && s.period === p && c && (kind === "section" ? c.section_id === cur : c.tt_teacher_id === cur); });
  return <Card title="التقارير" actions={<Button onClick={() => void printPage()}><Printer className="h-4 w-4" />طباعة</Button>}>
    <div className="no-print mb-3 grid gap-2 sm:grid-cols-2">
      <select aria-label="نوع التقرير" className={inp} value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); setId(""); }}><option value="section">جدول فصل</option><option value="teacher">جدول معلم</option><option value="load">أنصبة المعلمين</option></select>
      {kind !== "load" && <select aria-label="الاختيار" className={inp} value={cur} onChange={(e) => setId(e.target.value)}>{list.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
    </div>
    <style>{`@media print{@page{size:A4 landscape;margin:8mm}.no-print,header,nav{display:none!important}}`}</style>
    <div data-school-stamp-target>
      <HolidayStrip d={d} />
      <PrintHeader title={kind === "load" ? "أنصبة المعلمين" : `جدول ${list.find(([k]) => k === cur)?.[1] ?? ""}`} />
      {kind === "load" ? <table className="w-full border-collapse text-sm"><thead><tr><th className="border border-border p-2">المعلم</th><th className="border border-border p-2">الحصص</th><th className="border border-border p-2">الحد</th><th className="border border-border p-2">المهام</th></tr></thead><tbody>
        {d.teachers.map((t) => { const l = d.cards.filter((c) => c.tt_teacher_id === t.id).reduce((a, c) => a + c.weekly, 0); const rs = d.roles.filter((r) => r.tt_teacher_id === t.id); return <tr key={t.id}><td className="border border-border p-2">{t.full_name}</td><td className="border border-border p-2 text-center">{ar(l)}</td><td className="border border-border p-2 text-center">{ar(t.max_load - rs.reduce((a, r) => a + r.reduction, 0))}</td><td className="border border-border p-2">{rs.map((r) => r.role).join("، ")}</td></tr>; })}
      </tbody></table> : <table className="w-full table-fixed border-collapse text-center text-xs"><thead><tr><th className="border border-border p-1" />{d.periods.map((p) => <th key={p.id} className="border border-border p-1">{ar(p.period_no)}{p.start_time && <div className="font-normal">{p.start_time}</div>}</th>)}</tr></thead><tbody>
        {days.map((day) => <tr key={day.id}><th className="border border-border p-1">{day.name}</th>{d.periods.map((p) => { const s = cell(day.day_index, p.period_no); const c = s && d.cards.find((x) => x.id === s.card_id); return <td key={p.id} className="h-12 border border-border p-1">{c && <><div className="font-medium">{n.sub.get(c.subject_id)}</div><div>{kind === "section" ? n.tea.get(c.tt_teacher_id ?? "") : n.sec.get(c.section_id)}</div></>}</td>; })}</tr>)}
      </tbody></table>}
    </div>
  </Card>;
}

