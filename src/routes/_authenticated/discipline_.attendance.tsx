import { PrintHeader } from "@/components/print-header";
import { DayOffBanner } from "@/hooks/use-school-day-off";
import { mergeDual } from "@/lib/people";
import { isAttendanceIncluded } from '@/lib/attendance-roster';
import { includedAttendancePeople } from '@/lib/attendance-roster-browser';
import { printPage } from "@/lib/print";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Clock, Pencil, Plus, Printer, Search, Sparkles, Trash2, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { analyzeLateness, type LatenessInsights } from "@/lib/lateness-insights.functions";
import { classLabel } from "@/lib/schedule-utils";
import { fetchSemesterRange } from "@/lib/school-weeks";
import { appreciation } from "@/lib/appreciation";
import { supabase } from "@/integrations/supabase/client";
import { LateRegister } from "@/components/late-register";
import { AttendanceRates } from "@/components/attendance-rates";
import { AbsenceReportDetails } from "@/components/absence-report-details";
import { MissingDepartureReport } from "@/components/missing-departure-report";
import { LatenessReportDetails } from "@/components/lateness-report-details";
import { filterLatenessReport } from "@/lib/lateness-report";
import { Button } from "@/components/ui/button";
import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { PersonRow, RecordRow, StatCard, StatCardContent, StatusSegment } from "@/components/record-presentation";
import { countedAbsences, isTrainingAbsence, requiresAbsenceAccountability, trainingAbsencePatch } from "@/lib/absence-accountability";
import { AttendanceDayModeControl } from "@/components/attendance-day-mode";
import { HadouriImport } from "@/components/hadouri-import";
import { LEAVE_TYPES } from "@/lib/attendance-links";
import { deductedAbsenceKeys, isDeductedAbsence, matchesFollowup, type FollowupDecision, type FollowupFilter } from "@/lib/absence-followup";
import { AttendanceDeductions } from "@/components/attendance-deductions";
import { attendancePresenceLabel, type AttendanceDayMode } from "@/lib/attendance-day-mode";

export const Route = createFileRoute("/_authenticated/discipline_/attendance")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "سجل الدوام | منصة السلطان المدرسية" },
      { name: "description", content: "سجل دوام الموظفين ونسب الغياب الفعلية مع استبعاد الإجازات والجمعة والسبت." },
      { property: "og:title", content: "سجل الدوام | منصة السلطان المدرسية" },
      { property: "og:description", content: "متابعة دوام الموظفين ونسب غيابهم من أيام العمل المستحقة دون الإجازات وعطلة نهاية الأسبوع." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AttendanceGate,
});

const KINDS = {
  morning: { label: "التأخر الصباحي", group: "تأخر" },
  early_leave: { label: "الخروج قبل نهاية الدوام", group: "تأخر" },
  late_entry: { label: "التأخر عن دخول الحصة", group: "هدر" },
  early_exit: { label: "الخروج قبل نهاية الحصة", group: "هدر" },
  missed_standby: { label: "عدم حضور حصة الانتظار", group: "هدر" },
  missed_duty: { label: "عدم تفعيل مناوبة نهاية الدوام", group: "هدر" },
} as const;
type Kind = keyof typeof KINDS;

const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const fmtMin = (m: number) => {
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${ar(h)} س ${r ? `${ar(r)} د` : ""}` : `${ar(r)} د`;
};
const hijri = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00")); } catch { return ""; } };
const Hj = ({ d }: { d: string }) => <span className="mt-1 block text-[11px] text-gold">{hijri(d)}</span>;
const inputCls = "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

type Teacher = { id: string; full_name: string; specialization: string; staff?: boolean };
const byName = (a: { full_name: string }, b: { full_name: string }) => a.full_name.localeCompare(b.full_name, "ar");
const FIX_TAG = "تثبيت حضور";
const isFixed = (r: { excused: boolean; note?: string | null }) => r.excused && (r.note ?? "").startsWith(FIX_TAG);

async function loadPeople(): Promise<Teacher[]> {
  const [t, s] = await Promise.all([
    supabase.from("teachers").select("id, full_name, specialization").order("full_name"),
    supabase.from("staff").select("id, full_name, position").eq("is_active", true).order("full_name"),
  ]);
  const staff: Teacher[] = (s.data ?? []).map((r) => ({ id: r.id, full_name: r.full_name, specialization: r.position, staff: true }));
  const included = await includedAttendancePeople([...(t.data ?? []), ...staff].filter(isAttendanceIncluded));
  return mergeDual<Teacher>(included, "full_name", "specialization", "").sort(byName);
}
async function fetchLates(f: (q: any) => any): Promise<Late[]> {
  const [a, b] = await Promise.all([f(supabase.from("teacher_lateness")), f(supabase.from("staff_lateness"))]);
  return [...(a.data ?? []), ...(b.data ?? [])] as Late[];
}
type Late = { id: string; teacher_id: string; late_date: string; kind: Kind; minutes: number; excused: boolean; note: string; event_time?: string | null; season?: string | null; shift_time?: string | null; period_no?: number | null };
type Shift = { active_season: "summer" | "winter"; summer_start: string; summer_end: string; winter_start: string; winter_end: string; summer_from?: string | null; winter_from?: string | null };
const seasonFor = (s: Shift, d: string): "summer" | "winter" => {
  if (!s.summer_from || !s.winter_from) return s.active_season;
  if (s.summer_from < s.winter_from) return d >= s.summer_from && d < s.winter_from ? "summer" : "winter";
  return d >= s.winter_from && d < s.summer_from ? "winter" : "summer";
};
const DEFAULT_SHIFT: Shift = { active_season: "winter", summer_start: "06:30", summer_end: "12:30", winter_start: "07:00", winter_end: "13:00" };
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const pad = (n: number) => String(n).padStart(2, "0");
const fmtTime = (t: string) => { const [h = 0, m = 0] = t.split(":").map(Number); const hh = h % 12 || 12; return `${ar(hh)}:${pad(m).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(+d))} ${h < 12 ? "ص" : "م"}`; };
const SEASON = { summer: "الدوام الصيفي", winter: "الدوام الشتوي" } as const;

function AttendanceGate() {
  const { isAdmin } = Route.useRouteContext();
  return isAdmin ? <AttendancePage /> : <MyAttendance />;
}

function MyAttendance() {
  const [me, setMe] = useState<Teacher | null | undefined>(undefined);
  const [absences, setAbsences] = useState<string[]>([]);
  const [absExcused, setAbsExcused] = useState<Set<string>>(new Set());
  const [absenceNotes, setAbsenceNotes] = useState<Map<string, string>>(new Map());
  const [lates, setLates] = useState<Late[]>([]);

  async function load(id: string) {
    const [a, l] = await Promise.all([
      supabase.from("teacher_absences").select("absence_date, excused, excuse_note").eq("teacher_id", id).gte("absence_date", yStart(CUR_YEAR)).lte("absence_date", yEnd(CUR_YEAR)).order("absence_date", { ascending: false }),
      supabase.from("teacher_lateness").select("*").eq("teacher_id", id).gte("late_date", yStart(CUR_YEAR)).lte("late_date", yEnd(CUR_YEAR)).order("late_date", { ascending: false }),
    ]);
    setAbsences(countedAbsences(a.data ?? []).map((r) => r.absence_date));
    setAbsExcused(new Set(countedAbsences(a.data ?? []).filter((r) => r.excused).map((r) => r.absence_date)));
    setAbsenceNotes(new Map((a.data ?? []).map(r => [r.absence_date, r.excuse_note ?? ""])));
    setLates((l.data ?? []) as Late[]);
  }
  useEffect(() => {
    supabase.from("teachers").select("id, full_name, specialization").limit(1).then(({ data }) => {
      const t = data?.[0] ?? null;
      setMe(t);
      if (t) load(t.id);
    });
  }, []);

  const netUnexcused = lates.filter((r) => !r.excused).reduce((n, r) => n + r.minutes, 0);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center gap-3 px-5 sm:px-8">
          <Link to="/discipline" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div className="truncate text-sm text-muted-foreground">الانضباط المدرسي <span className="mx-1">/</span> <span className="font-medium text-foreground">سجل دوامي</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-6 px-5 pb-16 pt-8 sm:px-8">
        {me === undefined && <p className="text-sm text-muted-foreground">جارٍ التحميل…</p>}
        {me === null && <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">حسابك غير مرتبط ببيانات معلم. تواصل مع الإدارة.</p>}
        {me && (<>
          <div className="ds-rise rounded-2xl border border-border bg-card p-5">
            <div className="text-xs text-muted-foreground">المعلم (تلقائي من حسابك)</div>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl">{me.full_name}</h1>
            <div className="mt-1 text-xs text-muted-foreground">{me.specialization}</div>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-destructive/10 px-3 py-1.5 text-destructive">أيام الغياب: {ar(absences.length)}</span>
              <span className="rounded-full bg-primary/10 px-3 py-1.5 text-primary">التأخر بدون عذر: {fmtMin(netUnexcused)}</span>
            </div>
          </div>
          <p className="rounded-xl border border-border bg-gold/5 px-4 py-3 text-xs text-muted-foreground">تسجيل الغياب والتأخر يتم من قِبل الإدارة. هذه الصفحة لعرض سجلاتك وإجمالياتك فقط.</p>

          <AttendanceRates ownPerson={me} />
          <section>
            <h2 className="mb-2 font-display text-lg">سجلاتي</h2>
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>{["التاريخ", "النوع", "الدقائق", "العذر"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-3 text-right font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {absences.length + lates.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-muted-foreground">لا توجد سجلات</td></tr>}
                  {absences.map((d) => <tr key={"a" + d} className="border-t border-border"><td className="px-3 py-3 text-xs">{d}<Hj d={d} /></td><td className="px-3 py-3 text-destructive">غياب</td><td className="px-3 py-3">—</td><td className="px-3 py-3 text-xs">{absExcused.has(d) ? `بعذر${absenceNotes.get(d) ? ` — ${absenceNotes.get(d)}` : ""}` : "بدون عذر"}</td></tr>)}
                  {lates.map((r) => <tr key={r.id} className="border-t border-border"><td className="px-3 py-3 text-xs">{r.late_date}<Hj d={r.late_date} /></td><td className="whitespace-nowrap px-3 py-3">{KINDS[r.kind].label}</td><td className="px-3 py-3">{ar(r.minutes)}</td><td className="px-3 py-3 text-xs">{r.excused ? "بعذر" : "بدون عذر"}</td></tr>)}
                </tbody>
              </table>
            </div>
          </section>
        </>)}
      </main>
    </div>
  );
}

function AttendancePage() {
  const [tab, setTab] = useState<"hadouri" | "departure" | "absence" | "deductions" | "rates" | "followup" | "late" | "reports" | "insights" | "fairness" | "staffSubs" | "subsReport" | "subsNotifs" | "archive">("absence");
  const [recordDate, setRecordDate] = useState('');
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [people, setPeople] = useState<Teacher[]>([]);
  useEffect(() => {
    supabase.from("teachers").select("id, full_name, specialization").order("full_name").then(({ data }) => setTeachers(data ?? []));
    loadPeople().then(setPeople);
    const refresh = () => { void loadPeople().then(setPeople); };
    window.addEventListener('attendance-roster-changed', refresh);
    return () => window.removeEventListener('attendance-roster-changed', refresh);
  }, []);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          <Link to="/discipline" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="رجوع">
            <ArrowRight className="h-5 w-5" />
          </Link>
          <div className="truncate text-sm text-muted-foreground">الانضباط المدرسي <span className="mx-1">/</span> <span className="font-medium text-foreground">سجل الدوام</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
        <h1 className="ds-rise font-display text-3xl sm:text-4xl">سجل الدوام</h1>
        <FunctionGrid label="وظائف سجل الدوام" className="mt-6">
          {([["absence", "الغياب"], ["hadouri", "حضوري والسجل اليومي"], ["departure", "تقرير الانصراف"], ["deductions", "قرارات الحسم"], ["rates", "نسب الغياب"], ["followup", "متابعة الغياب"], ["late", "التأخر"], ["reports", "التقارير"], ["fairness", "ميزان العدالة"], ["staffSubs", "سند غير المعلمين"], ["subsReport", "تقرير السند"], ["subsNotifs", "إشعارات الانتظار"], ["insights", "التحليل الذكي"], ["archive", "الأرشيف"]] as const).map(([k, l]) => (
            <FunctionCard key={k} active={tab === k} onClick={() => { if (k !== 'hadouri') setRecordDate(''); setTab(k); }}>{l}</FunctionCard>
          ))}
        </FunctionGrid>
        <div className="mt-6">{tab === "hadouri" ? <><HadouriImport initialDate={recordDate} onOpenRecords={(next, date) => { setRecordDate(date); setTab(next); }} /></> : tab === "departure" ? <MissingDepartureReport /> : tab === "absence" ? <Absence teachers={people} initialDate={recordDate} /> : tab === "deductions" ? <AttendanceDeductions /> : tab === "rates" ? <AttendanceRates /> : tab === "followup" ? <AbsenceFollowup teachers={people} initialDate={recordDate} /> : tab === "late" ? <Lateness teachers={people} initialDate={recordDate} /> : tab === "reports" ? <Reports teachers={people} /> : tab === "fairness" ? <FairnessReport /> : tab === "staffSubs" ? <StaffSubsLog /> : tab === "subsReport" ? <SubsReport /> : tab === "subsNotifs" ? <SubsNotifs /> : tab === "archive" ? <Archive teachers={people} /> : <Insights goToLate={() => setTab("late")} />}</div>
      </main>
    </div>
  );
}

function Absence({ teachers, initialDate = '' }: { teachers: Teacher[]; initialDate?: string }) {
  const [date, setDate] = useState(initialDate || today());
  const [dayMode, setDayMode] = useState<AttendanceDayMode>("onsite");
  const [absent, setAbsent] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [personFilter, setPersonFilter] = useState<"all" | "teacher" | "staff">("all");
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");
  const [saving, setSaving] = useState(false);
  const [excusedIds, setExcusedIds] = useState<Set<string>>(new Set());
  const [excuseNotes, setExcuseNotes] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    setMsg(""); setOk("");
    Promise.all([
      supabase.from("teacher_absences").select("teacher_id, excused, excuse_note").eq("absence_date", date),
      supabase.from("staff_absences").select("teacher_id, excused, excuse_note").eq("absence_date", date),
    ]).then(([a, b]) => {
        const rows = [...(a.data ?? []), ...(b.data ?? [])];
        const ids = new Set(rows.map((r) => r.teacher_id));
        setSaved(ids); setAbsent(new Set(ids));
        setExcusedIds(new Set(rows.filter((r) => r.excused).map((r) => r.teacher_id)));
        setExcuseNotes(new Map(rows.filter((r) => r.excuse_note).map((r) => [r.teacher_id, r.excuse_note as string])));
      });
  }, [date]);

  async function toggleExcuse(id: string) {
    const isStaff = !!teachers.find((t) => t.id === id)?.staff;
    const to = !excusedIds.has(id);
    const note = to ? (prompt("سبب العذر (اختياري)", "") ?? null) : "";
    if (note === null) return;
    const { error } = await supabase.from(isStaff ? "staff_absences" : "teacher_absences").update({ excused: to, excuse_note: note }).eq("absence_date", date).eq("teacher_id", id);
    if (error) return setMsg("تعذّر تحديث العذر");
    setMsg("");
    const next = new Set(excusedIds); if (to) next.add(id); else next.delete(id); setExcusedIds(next);
    setExcuseNotes(prev => { const notes = new Map(prev); if (note) notes.set(id, note); else notes.delete(id); return notes; });
  }

  async function toggleTraining(id: string) {
    const enabled = !isTrainingAbsence({ excused: excusedIds.has(id), excuse_note: excuseNotes.get(id) });
    const patch = trainingAbsencePatch(enabled);
    if (enabled && !absent.has(id)) setAbsent(prev => new Set([...prev, id]));
    if (saved.has(id)) {
      const tbl = teachers.find(t => t.id === id)?.staff ? "staff_absences" : "teacher_absences";
      const { error } = await supabase.from(tbl).update(patch).eq("absence_date", date).eq("teacher_id", id);
      if (error) { setMsg("تعذّر حفظ الدورة التدريبية"); return; }
    }
    setExcusedIds(prev => { const ids = new Set(prev); if (enabled) ids.add(id); else ids.delete(id); return ids; });
    setExcuseNotes(prev => { const notes = new Map(prev); if (patch.excuse_note) notes.set(id, patch.excuse_note); else notes.delete(id); return notes; });
    setMsg("");
  }

  function toggle(id: string) {
    setMsg(""); setOk("");
    const next = new Set(absent);
    if (next.has(id)) next.delete(id); else next.add(id);
    setAbsent(next);
  }

  const toAdd = [...absent].filter((id) => !saved.has(id));
  const toRemove = [...saved].filter((id) => !absent.has(id));
  const dirty = toAdd.length + toRemove.length > 0;

  async function save() {
    setMsg(""); setOk(""); setSaving(true);
    const isStaff = (id: string) => !!teachers.find((t) => t.id === id)?.staff;
    for (const [tbl, st] of [["teacher_absences", false], ["staff_absences", true]] as const) {
      const rem = toRemove.filter((id) => isStaff(id) === st), add = toAdd.filter((id) => isStaff(id) === st);
      if (rem.length) {
        const { error } = await supabase.from(tbl).delete().eq("absence_date", date).in("teacher_id", rem);
        if (error) { setSaving(false); return setMsg("تعذّر الحفظ"); }
      }
      if (add.length) {
        const { error } = await supabase.from(tbl).insert(add.map((teacher_id) => ({ teacher_id, absence_date: date, excused: excusedIds.has(teacher_id), excuse_note: excuseNotes.get(teacher_id) ?? "" })));
        if (error) { setSaving(false); return setMsg("تعذّر الحفظ"); }
      }
    }
    setSaved(new Set(absent)); setSaving(false);
    setExcusedIds((prev) => new Set([...prev].filter((id) => absent.has(id))));
    setOk(`تم حفظ الغياب بنجاح (${ar(absent.size - [...absent].filter(id => isTrainingAbsence({ excused: excusedIds.has(id), excuse_note: excuseNotes.get(id) })).length)} غائب، ${ar(teachers.length - absent.size + [...absent].filter(id => isTrainingAbsence({ excused: excusedIds.has(id), excuse_note: excuseNotes.get(id) })).length)} حاضر)`);
  }

  const trainingIds = new Set([...absent].filter(id => isTrainingAbsence({ excused: excusedIds.has(id), excuse_note: excuseNotes.get(id) })));
  const absenceCount = absent.size - trainingIds.size;
  const list = teachers.filter((t) => t.full_name.includes(q.trim()) && (personFilter === "all" || (personFilter === "staff" ? t.staff : !t.staff)));
  return (
    <section className="ds-rise">
      <div className="flex flex-wrap items-start gap-3">
        <label className="text-xs text-muted-foreground">التاريخ<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} mt-1 w-44`} /><Hj d={date} /></label>
        <AttendanceDayModeControl key={date} date={date} onModeChange={setDayMode} />
        <div className="basis-full"><DayOffBanner date={date} note="لا يُسمح بالإدخال في أيام الإجازات حسب التقويم المدرسي." /></div>
      </div>
      <div className="attendance-summary">
        <StatCard label="حاضر" value={teachers.length - absenceCount} tone="present" />
        <StatCard label="غائب" value={absenceCount} tone="absent" />
      </div>
      <div className="attendance-search relative"><Search className="absolute right-3 top-3.5 h-4 w-4 text-muted-foreground" /><input placeholder="بحث باسم المعلم" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputCls} pr-9`} /></div>
      <div className="mt-3 flex flex-wrap gap-2">{([['all', 'الكل'], ['teacher', 'المعلمون'], ['staff', 'الإداريون']] as const).map(([key, label]) => <Button key={key} variant={personFilter === key ? 'default' : 'outline'} className="person-filter-chip" size="sm" aria-pressed={personFilter === key} onClick={() => setPersonFilter(key)}>{label}</Button>)}</div>
      <p className="mt-3 text-xs text-muted-foreground">أشّر على المعلم لتحويله إلى غائب، ومن لم يُؤشَّر عليه يُعدّ حاضرًا في هذا اليوم.</p>
      {msg && <p className="mt-2 text-sm text-destructive">{msg}</p>}
      {ok && !dirty && <p role="status" className="mt-2 text-sm text-primary">{ok}</p>}
      <div className="person-list mt-4">
        {list.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">لا يوجد معلمون</p>}
        {list.map((t) => {
          const a = absent.has(t.id);
          return (
            <PersonRow key={t.id} name={t.full_name} role={t.specialization} badge={t.staff ? "إداري" : null} tone={t.staff ? "gold" : "royal"} note={<span className={a && !trainingIds.has(t.id) ? "text-destructive" : "text-success"}>{trainingIds.has(t.id) ? "حاضر — دورة تدريبية" : a ? (excusedIds.has(t.id) ? "غائب بعذر" : "غائب") : attendancePresenceLabel(dayMode)}</span>} actions={<StatusSegment name={t.full_name} value={a && !trainingIds.has(t.id) ? "absent" : "present"} options={["present", "absent"]} onChange={status => { if (trainingIds.has(t.id) || (status === "absent") !== a) { if (trainingIds.has(t.id) && status === "absent") void toggleTraining(t.id); else toggle(t.id); } }} />}>
              {<Button type="button" size="sm" variant={isTrainingAbsence({ excused: excusedIds.has(t.id), excuse_note: excuseNotes.get(t.id) }) ? "default" : "outline"} aria-pressed={isTrainingAbsence({ excused: excusedIds.has(t.id), excuse_note: excuseNotes.get(t.id) })} disabled={saving} onClick={e => { e.preventDefault(); void toggleTraining(t.id); }}>لديه دورة تدريبية</Button>}
              {a && !trainingIds.has(t.id) && saved.has(t.id) && (
                <>
                  <button type="button" onClick={(e) => { e.preventDefault(); toggleExcuse(t.id); }} title="تعديل يدوي: تحويل بين بعذر وبدون عذر" className={`rounded-full border px-3 py-1 text-xs transition ${excusedIds.has(t.id) ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary hover:text-primary"}`}>{excusedIds.has(t.id) ? "بعذر ✓ (إلغاء)" : "بدون عذر ← تحويل إلى عذر"}</button>
                  {excusedIds.has(t.id) && excuseNotes.get(t.id) && <span className="max-w-44 truncate text-[11px] text-primary" title={excuseNotes.get(t.id)}>سبب العذر: {excuseNotes.get(t.id)}</span>}
                </>
              )}
            </PersonRow>
          );
        })}
      </div>
      <div className="attendance-save flex flex-wrap items-center justify-between gap-3">
        <div><span className="block text-sm font-bold">{ar(teachers.length - absent.size + [...absent].filter(id => isTrainingAbsence({ excused: excusedIds.has(id), excuse_note: excuseNotes.get(id) })).length)} حاضر · {ar(absent.size - [...absent].filter(id => isTrainingAbsence({ excused: excusedIds.has(id), excuse_note: excuseNotes.get(id) })).length)} غائب</span><span className="text-xs text-muted-foreground">{dirty ? "لديك تغييرات غير محفوظة" : "لا توجد تغييرات"}</span></div>
        <Button onClick={save} disabled={!dirty || saving}>{saving ? "جارٍ الحفظ…" : "حفظ الغياب"}</Button>
      </div>
    </section>
  );
}

const ALERT_STEPS = [30, 60, 120, 180, 240, 300, 420, 630, 840, 1260, 1680, 2100, 2520, 2940, 3360, 3780, 4200];

function LateAlerts({ names, refresh }: { names: Record<string, string>; refresh: unknown }) {
  const [all, setAll] = useState<Late[]>([]);
  const [printAlert, setPrintAlert] = useState<{ tid: string; step: number; date: string; idx: number } | null>(null);
  useEffect(() => {
    fetchLates((q) => q.select("*").eq("excused", false).gte("late_date", yStart(CUR_YEAR)).lte("late_date", yEnd(CUR_YEAR)).order("late_date").order("created_at")).then((d) => setAll(d.sort((x, y) => x.late_date.localeCompare(y.late_date))));
  }, [refresh]);
  const alerts = useMemo(() => {
    const cum: Record<string, number> = {};
    const out: { tid: string; step: number; date: string; idx: number }[] = [];
    for (const r of all) {
      const before = cum[r.teacher_id] ?? 0;
      const after = before + r.minutes;
      cum[r.teacher_id] = after;
      ALERT_STEPS.forEach((s, i) => { if (before < s && after >= s) out.push({ tid: r.teacher_id, step: s, date: r.late_date, idx: i + 1 }); });
    }
    return { list: out.reverse(), cum };
  }, [all]);
  function openAlertPrint(a: { tid: string; step: number; date: string; idx: number }) {
    setPrintAlert(a);
    setTimeout(() => { void printPage().finally(() => setPrintAlert(null)); }, 200);
  }
  return (
    <div>
      <h2 className="mb-1 font-display text-lg">سجل تنبيهات التأخر</h2>
      <p className="mb-3 text-xs text-muted-foreground">يُسجَّل تنبيه تلقائيًا عند بلوغ مجموع تأخر المنسوب بدون عذر: {ALERT_STEPS.map(ar).join("، ")} دقيقة.</p>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
            {["المنسوب", "التنبيه", "الحد المبلوغ", "تاريخ البلوغ", "الإجمالي الحالي", "طباعة الخطاب"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-3 text-right font-medium sm:px-4">{h}</th>)}
          </tr></thead>
          <tbody>
            {alerts.list.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">لا توجد تنبيهات</td></tr>}
            {alerts.list.map((a) => (
              <tr key={a.tid + a.step} className="border-t border-border">
                <td className="sticky right-0 bg-card px-3 py-3 font-medium sm:px-4">{names[a.tid] ?? "—"}</td>
                <td className="whitespace-nowrap px-3 py-3 sm:px-4"><span className={`rounded-full px-2 py-0.5 text-xs ${a.idx >= 7 ? "bg-destructive/15 text-destructive" : "bg-accent/20 text-foreground"}`}>التنبيه {ar(a.idx)}</span></td>
                <td className="whitespace-nowrap px-3 py-3 font-semibold text-destructive sm:px-4">{ar(a.step)} دقيقة</td>
                <td className="whitespace-nowrap px-3 py-3 text-xs sm:px-4">{a.date}<Hj d={a.date} /></td>
                <td className="whitespace-nowrap px-3 py-3 sm:px-4">{fmtMin(alerts.cum[a.tid] ?? 0)}</td>
                <td className="px-3 py-3 sm:px-4"><button onClick={() => openAlertPrint(a)} title="طباعة خطاب التنبيه" aria-label="طباعة خطاب التنبيه" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium transition hover:border-gold hover:text-gold"><Printer className="h-4 w-4" /> خطاب</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {printAlert && (() => {
        const name = names[printAlert.tid] ?? "—";
        const recs = all.filter((r) => r.teacher_id === printAlert.tid && r.late_date <= printAlert.date);
        const total = recs.reduce((s, r) => s + r.minutes, 0);
        const B = { border: "1px solid var(--print-ink)", padding: "4px 6px", textAlign: "center" as const };
        const H = { ...B, background: "var(--royal-100)", color: "var(--royal-700)" };
        return createPortal(
          <section className="alert-print-doc" dir="rtl" style={{ fontSize: "10.5pt" }}>
            <PrintHeader title="خطاب تنبيه تأخر" sub={name} />
            <p style={{ marginTop: 4, fontWeight: 700 }}>المكرم/ {name}</p>
            <p>السلام عليكم ورحمة الله وبركاته، وبعد:</p>
            <p style={{ lineHeight: 1.9, textAlign: "justify" }}>نحيطكم علماً بأنه وبتاريخ {hijri(printAlert.date)} بلغ مجموع دقائق تأخركم بدون عذر {ar(printAlert.step)} دقيقة خلال العام الدراسي الحالي، وفق سجل الانضباط المدرسي المرفق أدناه.</p>
            <p style={{ lineHeight: 1.9, textAlign: "justify" }}>ونأمل منكم الالتزام بتوقيت الدوام الرسمي وتفادي التأخر{printAlert.step < 420 ? "، حيث تُتخذ الإجراءات النظامية عند وصولها ٤٢٠ دقيقة" : "، حيث تُتخذ الإجراءات النظامية المقررة"}.</p>
            <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 10 }}>
              <thead><tr>{["م", "التاريخ", "نوع التأخر", "الدقائق"].map((h) => <th key={h} style={H}>{h}</th>)}</tr></thead>
              <tbody>
                {recs.map((r, i) => <tr key={r.id} style={{ breakInside: "avoid" }}><td style={{ ...B, width: "8%" }}>{ar(i + 1)}</td><td style={B}>{hijri(r.late_date)}</td><td style={B}>{KINDS[r.kind].label}</td><td style={{ ...B, width: "16%" }}>{ar(r.minutes)}</td></tr>)}
                {!recs.length && <tr><td colSpan={4} style={B}>لا توجد سجلات</td></tr>}
                <tr><td colSpan={3} style={{ ...B, fontWeight: 700 }}>مجموع الدقائق بدون عذر حتى تاريخ التنبيه</td><td style={{ ...B, fontWeight: 700 }}>{ar(total)}</td></tr>
              </tbody>
            </table>
            <p style={{ marginTop: 8, fontSize: "9pt" }}>يُعد هذا الخطاب شاهدًا رسميًا لبلوغ الحد المذكور، ويُحفظ في ملف المنسوب مع توقيعه بالاطلاع.</p>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 28, fontSize: "10pt", fontWeight: 700, color: "var(--royal-700)" }}>
              <div>توقيع المنسوب بالاطلاع: ....................</div>
              <div>مدير المدرسة: ....................</div>
            </div>
            <style>{`.alert-print-doc{display:none}@media print{@page{size:A4 portrait;margin:12mm}body *{visibility:hidden}header{display:none!important}.alert-print-doc,.alert-print-doc *{visibility:visible}.alert-print-doc{display:block;position:absolute;inset:0;background:var(--print-paper);color:var(--print-ink)}.no-print{display:none!important}}`}</style>
          </section>, document.body);
      })()}
    </div>
  );
}

function Lateness({ teachers, initialDate = '' }: { teachers: Teacher[]; initialDate?: string }) {
  const [rows, setRows] = useState<Late[]>([]);
  const [from, setFrom] = useState(initialDate || today().slice(0, 8) + "01");
  const [to, setTo] = useState(initialDate || today());
  const [form, setForm] = useState<Omit<Late, "id"> | null>(null);
  const [msg, setMsg] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [shift, setShift] = useState<Shift>(DEFAULT_SHIFT);
  const [editShift, setEditShift] = useState<Shift | null>(null);
  const [tH, setTH] = useState(7); const [tM, setTM] = useState(0);
  const [dH, setDH] = useState(0); const [dM, setDM] = useState(0);
  const [hoursStr, setHoursStr] = useState("");
  const [periodNo, setPeriodNo] = useState(0);
  const [periods, setPeriods] = useState<{ period_no: number; label: string; start_time: string; end_time: string; season: string }[]>([]);
  useEffect(() => { supabase.from("school_periods").select("period_no,label,start_time,end_time,season").order("period_no").then(({ data }) => setPeriods(data ?? [])); }, []);
  const names = useMemo(() => Object.fromEntries(teachers.map((t) => [t.id, t.full_name])), [teachers]);
  const [lq, setLq] = useState("");
  const match = (id: string) => !lq.trim() || (names[id] ?? "").includes(lq.trim());
  const fRows = rows.filter((r) => match(r.teacher_id));
  useEffect(() => { supabase.from("attendance_settings").select("*").eq("id", 1).maybeSingle().then(({ data }) => { if (data) setShift(data as Shift); }); }, []);
  const isTimed = form?.kind === "morning" || form?.kind === "early_leave";
  const curSeason = seasonFor(shift, form?.late_date ?? today());
  const seasonPeriods = periods.filter((p) => p.season === curSeason);
  const [lockedShift, setLockedShift] = useState<{ kind: Kind; time: string; season: "summer" | "winter" } | null>(null);
  const locked = lockedShift && form?.kind === lockedShift.kind ? lockedShift : null;
  const start = locked && locked.kind === "morning" ? locked.time : curSeason === "summer" ? shift.summer_start : shift.winter_start;
  const end = locked && locked.kind === "early_leave" ? locked.time : curSeason === "summer" ? shift.summer_end : shift.winter_end;
  const eventTime = `${pad(tH)}:${pad(tM)}`;
  const autoMin = !form ? 0 : form.kind === "morning" ? Math.max(0, toMin(eventTime) - toMin(start)) : form.kind === "early_leave" ? Math.max(0, toMin(end) - toMin(eventTime)) : dH * 60 + dM;
  function openForm() {
    setMsg(""); setEditId(null); const [h = 7, m = 0] = start.split(":").map(Number); setTH(h); setTM(m); setDH(0); setDM(0); setHoursStr(""); setPeriodNo(0); setLockedShift(null);
    setForm({ teacher_id: "", late_date: today(), kind: "morning", minutes: 0, excused: false, note: "" });
  }
  function openEdit(r: Late) {
    setMsg(""); setEditId(r.id);
    setLockedShift(r.shift_time && (r.kind === "morning" || r.kind === "early_leave") ? { kind: r.kind, time: r.shift_time.slice(0, 5), season: (r.season as "summer" | "winter") ?? "summer" } : null);
    const timed = r.kind === "morning" || r.kind === "early_leave";
    if (timed && r.event_time) { const [h = 7, m = 0] = r.event_time.split(":").map(Number); setTH(h); setTM(m); }
    else { const ref = r.kind === "early_leave" ? end : start; const [h = 7, m = 0] = ref.split(":").map(Number); setTH(h); setTM(m); }
    setDH(Math.floor(r.minutes / 60)); setDM(r.minutes % 60); setHoursStr(String(Math.round((r.minutes / 60) * 100) / 100)); setPeriodNo(r.period_no ?? 0);
    setForm({ teacher_id: r.teacher_id, late_date: r.late_date, kind: r.kind, minutes: r.minutes, excused: r.excused, note: r.note ?? "" });
  }
  function pickKind(k: Kind) {
    if (!form) return; setForm({ ...form, kind: k });
    const ref = k === "early_leave" ? end : start; const [h = 7, m = 0] = ref.split(":").map(Number); setTH(h); setTM(m);
  }
  async function saveShift() {
    if (!editShift) return;
    const { error } = await supabase.from("attendance_settings").upsert({ id: 1, ...editShift, updated_at: new Date().toISOString() });
    if (error) return alert("تعذّر حفظ إعدادات الدوام");
    setShift(editShift); setEditShift(null);
  }

  async function load() {
    const d = await fetchLates((q) => q.select("*").gte("late_date", from).lte("late_date", to).order("late_date", { ascending: false }));
    setRows(d.sort((x, y) => y.late_date.localeCompare(x.late_date)));
  }
  useEffect(() => { load(); }, [from, to]);

  async function save() {
    if (!form) return;
    if (!form.teacher_id) return setMsg("اختر الشخص");
    if (!(autoMin > 0)) return setMsg(form.kind === "morning" ? "وقت الحضور ليس بعد بداية الدوام" : form.kind === "early_leave" ? "وقت الخروج ليس قبل نهاية الدوام" : "حدد مدة التأخر");
    const tbl = teachers.find((t) => t.id === form.teacher_id)?.staff ? "staff_lateness" : "teacher_lateness";
    const payload = { ...form, note: form.excused ? form.note : "", minutes: autoMin, event_time: isTimed ? eventTime : null, season: isTimed ? (locked?.season ?? curSeason) : null, shift_time: isTimed ? (form.kind === "morning" ? start : end) : null, period_no: !isTimed && periodNo ? periodNo : null };
    const { error } = editId
      ? await supabase.from(tbl).update(payload).eq("id", editId)
      : await supabase.from(tbl).insert(payload);
    if (error) return setMsg("تعذّر الحفظ");
    setForm(null); setEditId(null); setMsg(""); load();
  }
  async function toggleExcuse(r: Late) {
    const to = !r.excused;
    const note = to ? (prompt("سبب العذر (اختياري)", r.note ?? "") ?? null) : r.note;
    if (note === null) return;
    const tbl = teachers.find((t) => t.id === r.teacher_id)?.staff ? "staff_lateness" : "teacher_lateness";
    const { error } = await supabase.from(tbl).update({ excused: to, note }).eq("id", r.id);
    if (error) return alert("تعذّر تحديث العذر");
    load();
  }
  async function fixAttendance(r: Late) {
    const tbl = teachers.find((t) => t.id === r.teacher_id)?.staff ? "staff_lateness" : "teacher_lateness";
    if (isFixed(r)) {
      if (!confirm("إلغاء تثبيت الحضور وإعادة احتساب التأخر؟")) return;
      const { error } = await supabase.from(tbl).update({ excused: false, note: "" }).eq("id", r.id);
      if (error) return alert("تعذّر التحديث"); return load();
    }
    const t = prompt("وقت الحضور الفعلي (مثال 6:45)", "");
    if (t === null) return;
    const why = prompt("السبب: نسيان التسجيل / خلل تقني في التطبيق / غير ذلك", "نسيان التسجيل");
    if (why === null) return;
    const note = `${FIX_TAG}${t.trim() ? ` — حضر ${t.trim()}` : ""}${why.trim() ? ` — ${why.trim()}` : ""}`;
    const { error } = await supabase.from(tbl).update({ excused: true, note }).eq("id", r.id);
    if (error) return alert("تعذّر التثبيت");
    load();
  }
  async function remove(id: string) {
    if (!confirm("حذف هذا السجل؟")) return;
    const tbl = teachers.find((t) => t.id === rows.find((r) => r.id === id)?.teacher_id)?.staff ? "staff_lateness" : "teacher_lateness";
    await supabase.from(tbl).delete().eq("id", id); load();
  }

  const summary = useMemo(() => {
    const m: Record<string, { morning: number; early: number; waste: number; excused: number }> = {};
    for (const r of rows) {
      const s = (m[r.teacher_id] ??= { morning: 0, early: 0, waste: 0, excused: 0 });
      if (r.kind === "morning") s.morning += r.minutes; else if (r.kind === "early_leave") s.early += r.minutes; else s.waste += r.minutes;
      if (r.excused) s.excused += r.minutes;
    }
    return Object.entries(m).map(([id, s]) => ({ id, ...s, total: s.morning + s.early + s.waste, net: s.morning + s.early + s.waste - s.excused })).sort((a, b) => b.net - a.net);
  }, [rows]);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start gap-3">
        <label className="text-xs text-muted-foreground">من<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} mt-1 w-44`} /><Hj d={from} /></label>
        <label className="text-xs text-muted-foreground">إلى<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} mt-1 w-44`} /><Hj d={to} /></label>
        <button onClick={() => setEditShift(shift)} className="mr-auto inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm transition hover:border-primary"><Clock className="h-4 w-4 text-gold" />إعدادات الدوام<span className="text-[11px] text-muted-foreground">({SEASON[curSeason]} · {fmtTime(start)})</span></button>
        <button onClick={openForm} className=" inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition hover:-translate-y-0.5"><Plus className="h-4 w-4" />تسجيل تأخر</button>
      </div>

      <div className="relative">
        <Search className="absolute right-3 top-3.5 h-4 w-4 text-muted-foreground" />
        <input placeholder="بحث باسم المعلم لعرض تأخيراته وتعديل العذر…" value={lq} onChange={(e) => setLq(e.target.value)} className={`${inputCls} pr-9`} />
        {lq && <p className="mt-1 text-xs text-muted-foreground">عدد السجلات: {ar(fRows.length)} · بدون عذر: {fmtMin(fRows.filter((r) => !r.excused).reduce((a, r) => a + r.minutes, 0))}</p>}
      </div>

      <LateAlerts names={names} refresh={rows} />
      <div className="mt-6"><LateRegister /></div>

      <div>
        <h2 className="mb-1 font-display text-lg">الإجمالي لكل معلم</h2>
        <p className="mb-3 text-[11px] text-muted-foreground sm:hidden">اسحب الجدول جانبيًا لعرض باقي الأعمدة</p>
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
              {["المعلم", "التأخر الصباحي", "الخروج قبل نهاية الدوام", "ساعات الهدر", "الإجمالي", "بعذر (يُخصم)", "الصافي المحتسب"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-3 text-right font-medium sm:px-4">{h}</th>)}
            </tr></thead>
            <tbody>
              {summary.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">لا توجد سجلات في هذه الفترة</td></tr>}
              {summary.filter((s) => match(s.id)).map((s) => (
                <tr key={s.id} className="border-t border-border">
                  <td className="sticky right-0 bg-card px-3 py-3 font-medium sm:px-4">{names[s.id] ?? "—"}</td>
                  <td className="whitespace-nowrap px-3 py-3 sm:px-4">{fmtMin(s.morning)}</td>
                  <td className="whitespace-nowrap px-3 py-3 sm:px-4">{fmtMin(s.early)}</td>
                  <td className="whitespace-nowrap px-3 py-3 sm:px-4">{fmtMin(s.waste)}</td>
                  <td className="whitespace-nowrap px-3 py-3 sm:px-4">{fmtMin(s.total)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-primary sm:px-4">{fmtMin(s.excused)}</td>
                  <td className="whitespace-nowrap px-3 py-3 font-semibold text-destructive sm:px-4">{fmtMin(s.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h2 className="mb-1 font-display text-lg">السجلات</h2>
        <p className="mb-3 text-[11px] text-muted-foreground sm:hidden">اسحب الجدول جانبيًا لعرض باقي الأعمدة</p>
        <div className="hidden overflow-x-auto rounded-xl lg:block border border-border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
              {["التاريخ", "المعلم", "النوع", "الدقائق", "العذر", "تعديل يدوي", ""].map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-3 text-right font-medium sm:px-4">{h}</th>)}
            </tr></thead>
            <tbody>
              {fRows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">{lq ? "لا توجد تأخيرات لهذا الاسم في الفترة المحددة" : "لا توجد سجلات"}</td></tr>}
              {fRows.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-3 py-3 sm:px-4 text-xs">{r.late_date}<Hj d={r.late_date} /></td>
                  <td className="px-3 py-3 sm:px-4 font-medium">{names[r.teacher_id] ?? "—"}</td>
                  <td className="whitespace-nowrap px-3 py-3 sm:px-4">{KINDS[r.kind].label}{KINDS[r.kind].group === "هدر" && <span className="mr-1 text-[10px] text-gold">هدر</span>}</td>
                  <td className="px-3 py-3 sm:px-4">{ar(r.minutes)}{r.event_time && <div className="whitespace-nowrap text-[11px] text-muted-foreground">{r.kind === "morning" ? "حضر" : "خرج"} {fmtTime(r.event_time)}{r.shift_time && ` · الدوام ${fmtTime(r.shift_time)}`}</div>}</td>
                  <td className="px-3 py-3 sm:px-4">{isFixed(r) ? <span className="rounded-full bg-gold/15 px-2 py-0.5 text-xs text-gold">حضور مثبّت</span> : r.excused ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">بعذر</span> : <span className="text-xs text-muted-foreground">بدون عذر</span>}{r.note && <div className="text-[11px] text-muted-foreground">{r.note}</div>}</td>
                  <td className="px-3 py-3 sm:px-4"><button onClick={() => toggleExcuse(r)} title="تعديل يدوي" className="whitespace-nowrap rounded-md border border-border px-2 py-1 text-xs transition hover:border-primary hover:text-primary">{r.excused ? "إلغاء العذر" : "تحويل إلى عذر"}</button>{(isFixed(r) || !r.excused) && <button onClick={() => fixAttendance(r)} title="حضر في وقته لكن نسي التسجيل أو تعطل التطبيق" className="mt-1 block whitespace-nowrap rounded-md border border-gold/50 px-2 py-1 text-xs text-gold transition hover:bg-gold/10">{isFixed(r) ? "إلغاء التثبيت" : "تثبيت الحضور"}</button>}</td>
                  <td className="px-3 py-3 sm:px-4"><div className="flex items-center gap-3"><button onClick={() => openEdit(r)} aria-label="تعديل السجل" title="تعديل السجل" className="text-muted-foreground hover:text-primary"><Pencil className="h-4 w-4" /></button><button onClick={() => remove(r.id)} aria-label="حذف" className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="lg:hidden">{[...new Set(fRows.map(r => r.late_date))].map(date => <section key={date}><div className="record-day"><span>{date}<Hj d={date} /></span><span className="record-day-count">{ar(fRows.filter(r => r.late_date === date).length)}</span></div><div className="person-list">{fRows.filter(r => r.late_date === date).map(r => <RecordRow key={r.id} name={names[r.teacher_id] ?? "—"} role={teachers.find(t => t.id === r.teacher_id)?.specialization} tone={teachers.find(t => t.id === r.teacher_id)?.staff ? "gold" : "royal"} status="late" statusLabel={KINDS[r.kind].label} time={<>{ar(r.minutes)}{r.event_time && <div>{r.kind === "morning" ? "حضر" : "خرج"} {fmtTime(r.event_time)}{r.shift_time && ` · الدوام ${fmtTime(r.shift_time)}`}</div>}</>}>
          {KINDS[r.kind].group === "هدر" && <span className="text-xs text-gold">هدر</span>}
          <span className="text-xs text-muted-foreground">{isFixed(r) ? "حضور مثبّت" : r.excused ? "بعذر" : "بدون عذر"}{r.note && <span className="block">{r.note}</span>}</span>
          <Button size="sm" variant="outline" onClick={() => toggleExcuse(r)} title="تعديل يدوي">{r.excused ? "إلغاء العذر" : "تحويل إلى عذر"}</Button>
          {(isFixed(r) || !r.excused) && <Button size="sm" variant="outline" onClick={() => fixAttendance(r)} title="حضر في وقته لكن نسي التسجيل أو تعطل التطبيق">{isFixed(r) ? "إلغاء التثبيت" : "تثبيت الحضور"}</Button>}
          <Button size="icon" variant="ghost" onClick={() => openEdit(r)} aria-label="تعديل السجل" title="تعديل السجل"><Pencil /></Button><Button size="icon" variant="ghost" onClick={() => remove(r.id)} aria-label="حذف"><Trash2 /></Button>
        </RecordRow>)}</div></section>)}{fRows.length === 0 && <p className="p-6 text-center text-muted-foreground">{lq ? "لا توجد تأخيرات لهذا الاسم في الفترة المحددة" : "لا توجد سجلات"}</p>}</div>
      </div>

      {form && createPortal(
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4" onClick={() => { setForm(null); setEditId(null); }}>
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="font-display text-xl">{editId ? "تعديل سجل تأخر" : "تسجيل تأخر"}</h3><button onClick={() => { setForm(null); setEditId(null); }} aria-label="إغلاق"><X className="h-5 w-5" /></button></div>
            <label className="block text-xs text-muted-foreground">المعلم / الهيئة الإدارية
              <select value={form.teacher_id} disabled={!!editId} onChange={(e) => setForm({ ...form, teacher_id: e.target.value })} className={`${inputCls} mt-1 disabled:opacity-60`}>
                <option value="">اختر الاسم</option>
                <optgroup label="المعلمون">{teachers.filter((t) => !t.staff).map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</optgroup>
                <optgroup label="الهيئة الإدارية">{teachers.filter((t) => t.staff).map((t) => <option key={t.id} value={t.id}>{t.full_name} — {t.specialization}</option>)}</optgroup>
              </select>
            </label>
            <label className="block text-xs text-muted-foreground">نوع التأخر
              <select value={form.kind} onChange={(e) => pickKind(e.target.value as Kind)} className={`${inputCls} mt-1`}>
                <option value="morning">التأخر الصباحي</option>
                <option value="early_leave">الخروج قبل نهاية الدوام</option>
                <optgroup label="ساعات الهدر">
                  <option value="late_entry">التأخر عن دخول الحصة</option>
                  <option value="early_exit">الخروج قبل نهاية الحصة</option>
                  <option value="missed_standby">عدم حضور حصة الانتظار</option>
                </optgroup>
              </select>
            </label>
            <label className="block text-xs text-muted-foreground">التاريخ<input type="date" value={form.late_date} onChange={(e) => setForm({ ...form, late_date: e.target.value })} className={`${inputCls} mt-1`} /><Hj d={form.late_date} /></label>
            {!isTimed && (
              <label className="block text-xs text-muted-foreground">الحصة
                <select value={periodNo} onChange={(e) => setPeriodNo(+e.target.value)} className={`${inputCls} mt-1`}>
                  <option value={0}>{seasonPeriods.length ? "اختر الحصة" : "لم يُحدد جدول الحصص بعد"}</option>
                  {seasonPeriods.map((p) => <option key={p.period_no} value={p.period_no}>{p.label || `الحصة ${ar(p.period_no)}`} ({fmtTime(p.start_time)} – {fmtTime(p.end_time)})</option>)}
                </select>
              </label>
            )}
            <div className="rounded-xl border border-border bg-muted/30 p-3">
              <p className="mb-2 text-xs text-muted-foreground">{isTimed ? (form.kind === "morning" ? `وقت الحضور — بداية الدوام ${fmtTime(start)}` : `وقت الخروج — نهاية الدوام ${fmtTime(end)}`) : "مدة التأخر"} {isTimed && <span className="text-gold">({SEASON[curSeason]})</span>}</p>
              {isTimed ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-muted-foreground">الساعة
                    <select value={tH} onChange={(e) => setTH(+e.target.value)} className="h-11 w-full rounded-lg border border-border bg-background px-2 text-sm">{Array.from({ length: 14 }, (_, i) => i + 5).map((h) => <option key={h} value={h}>{fmtTime(`${pad(h)}:00`).replace(/:.*? /, " ")}</option>)}</select>
                  </label>
                  <label className="text-[11px] text-muted-foreground">الدقيقة
                    <select value={tM} onChange={(e) => setTM(+e.target.value)} className="h-11 w-full rounded-lg border border-border bg-background px-2 text-sm">{Array.from({ length: 60 }, (_, i) => <option key={i} value={i}>{ar(i)} د</option>)}</select>
                  </label>
                </div>
              ) : (
                <label className="block text-[11px] text-muted-foreground">المدة بالساعات — تُحوَّل تلقائيًا إلى دقائق
                  <input type="number" min={0} step={0.25} inputMode="decimal" value={hoursStr} onChange={(e) => { const v = e.target.value; setHoursStr(v); const n = Math.max(0, Number(v) || 0); setDH(Math.floor(n)); setDM(Math.round((n - Math.floor(n)) * 60)); }} placeholder="مثال: 1.5" className="mt-1 h-11 w-full rounded-lg border border-border bg-background px-3 text-sm" />
                </label>
              )}
              <p className="mt-3 text-sm">مدة التأخر المحسوبة: <b className={autoMin > 0 ? "text-destructive" : "text-muted-foreground"}>{fmtMin(autoMin)}{autoMin > 0 ? ` (${ar(autoMin)} دقيقة)` : ""}</b></p>
            </div>
            <div className="flex gap-2">
              {[false, true].map((v) => (
                <button key={String(v)} onClick={() => setForm({ ...form, excused: v })} className={`flex-1 rounded-lg border px-3 py-2 text-sm transition ${form.excused === v ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}>{v ? "بعذر" : "بدون عذر"}</button>
              ))}
            </div>
            {form.excused && <input placeholder="سبب العذر (اختياري)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} />}
            {msg && <p className="text-sm text-destructive">{msg}</p>}
            <button onClick={save} className="h-11 w-full rounded-lg bg-primary text-sm font-medium text-primary-foreground">{editId ? "حفظ التعديلات" : "حفظ"}</button>
          </div>
        </div>, document.body
      )}

      {editShift && createPortal(
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4" onClick={() => setEditShift(null)}>
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="font-display text-xl">إعدادات الدوام</h3><button onClick={() => setEditShift(null)} aria-label="إغلاق"><X className="h-5 w-5" /></button></div>
            <div className="rounded-xl border border-border p-3">
              <p className="mb-2 text-sm font-medium">التقويم المدرسي للمواسم</p>
              <div className="grid grid-cols-2 gap-2">
                {(["winter", "summer"] as const).map((k) => (
                  <label key={k} className="text-[11px] text-muted-foreground">بداية {SEASON[k]}
                    <input type="date" value={editShift[`${k}_from`] ?? ""} onChange={(e) => setEditShift({ ...editShift, [`${k}_from`]: e.target.value || null })} className={`${inputCls} mt-1`} />
                    {editShift[`${k}_from`] && <Hj d={editShift[`${k}_from`]!} />}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">{editShift.summer_from && editShift.winter_from ? `يُختار الدوام تلقائيًا حسب تاريخ التأخر — اليوم: ${SEASON[seasonFor(editShift, today())]}` : "إذا تركت التاريخين فارغين يُستخدم الدوام المختار يدويًا بالأسفل."}</p>
            </div>
            <div className="flex gap-2">
              {(["winter", "summer"] as const).map((k) => (
                <button key={k} onClick={() => setEditShift({ ...editShift, active_season: k })} className={`flex-1 rounded-lg border px-3 py-2 text-sm transition ${editShift.active_season === k ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}>{SEASON[k]}</button>
              ))}
            </div>
            {(["winter", "summer"] as const).map((k) => (
              <div key={k} className={`rounded-xl border p-3 ${editShift.active_season === k ? "border-gold/60 bg-gold/5" : "border-border"}`}>
                <p className="mb-2 text-sm font-medium">{SEASON[k]}{editShift.active_season === k && <span className="mr-2 text-[11px] text-gold">المعتمد حاليًا</span>}</p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-muted-foreground">بداية الدوام<input type="time" value={editShift[`${k}_start`]} onChange={(e) => setEditShift({ ...editShift, [`${k}_start`]: e.target.value })} className={`${inputCls} mt-1`} /></label>
                  <label className="text-[11px] text-muted-foreground">نهاية الدوام<input type="time" value={editShift[`${k}_end`]} onChange={(e) => setEditShift({ ...editShift, [`${k}_end`]: e.target.value })} className={`${inputCls} mt-1`} /></label>
                </div>
              </div>
            ))}
            <p className="text-[11px] text-muted-foreground">تغيير أوقات الدوام يطبَّق على التسجيلات الجديدة فقط، والسجلات السابقة تبقى محفوظة بدقائقها ووقت دوامها.</p>
            <button onClick={saveShift} className="h-11 w-full rounded-lg bg-primary text-sm font-medium text-primary-foreground">حفظ الإعدادات</button>
          </div>
        </div>, document.body
      )}
    </section>
  );
}


const CUR_YEAR = new Date().getFullYear();
const yStart = (y: number) => `${y}-01-01`;
const yEnd = (y: number) => `${y}-12-31`;

function Archive({ teachers }: { teachers: Teacher[] }) {
  const years = Array.from({ length: 6 }, (_, i) => CUR_YEAR - 1 - i);
  const [y, setY] = useState<number>(CUR_YEAR - 1);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gold/40 bg-card p-4">
        <span className="text-sm text-muted-foreground">أرشيف السنة الميلادية:</span>
        <select value={y} onChange={(e) => setY(+e.target.value)} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
          {years.map((v) => <option key={v} value={v}>{v}م</option>)}
        </select>
        <span className="text-xs text-muted-foreground">سجلات محفوظة للاطلاع فقط ولا تُحتسب في تقارير السنة الحالية.</span>
      </div>
      <Reports key={y} teachers={teachers} year={y} />
    </div>
  );
}

const weekday = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA", { weekday: "long" }).format(new Date(d + "T12:00:00")); } catch { return ""; } };

function Reports({ teachers, year = CUR_YEAR }: { teachers: Teacher[]; year?: number }) {
  const ys = yStart(year), ye = yEnd(year);
  const [report, setReport] = useState<"absence" | "late" | "late_detailed">("absence");
  const [teacherId, setTeacherId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [q, setQ] = useState("");
  const [absences, setAbsences] = useState<string[]>([]);
  const [absEx, setAbsEx] = useState<Set<string>>(new Set());
  const [lates, setLates] = useState<Late[]>([]);
  const [allAbs, setAllAbs] = useState<{ teacher_id: string; absence_date: string; excused: boolean | null; excuse_note: string | null }[]>([]);
  const [allLate, setAllLate] = useState<Late[]>([]);
  const [loading, setLoading] = useState(false);
  const [absNotes, setAbsNotes] = useState<Map<string, string>>(new Map());
  const [absEdit, setAbsEdit] = useState<{ old: string; date: string; excused: boolean; note: string } | null>(null);
  const [absMsg, setAbsMsg] = useState("");
  const [profile, setProfile] = useState<{ school_name: string; edu_dept: string } | null>(null);

  useEffect(() => {
    supabase.from("school_profile").select("school_name, edu_dept").eq("id", 1).maybeSingle().then(({ data }) => setProfile(data));
  }, []);

  useEffect(() => {
    if (!teacherId) { setAbsences([]); setLates([]); setAllAbs([]); setAllLate([]); return; }
    let live = true;
    setLoading(true);
    setAbsNotes(new Map());
    const isAll = teacherId === "all";
    if (report === "absence") {
      if (isAll) {
        setAbsences([]); setLates([]);
        const mk = (tbl: "teacher_absences" | "staff_absences") => supabase.from(tbl).select("teacher_id, absence_date, excused, excuse_note").order("absence_date", { ascending: false }).limit(5000).gte("absence_date", from > ys ? from : ys).lte("absence_date", to && to < ye ? to : ye);
        Promise.all([mk("teacher_absences"), mk("staff_absences")]).then(([a, b]) => { if (live) { setAllAbs(countedAbsences([...(a.data ?? []), ...(b.data ?? [])]).sort((x, y) => y.absence_date.localeCompare(x.absence_date))); setLoading(false); } });
      } else {
        setAllAbs([]); setAllLate([]);
        let qs = supabase.from(teachers.find((t) => t.id === teacherId)?.staff ? "staff_absences" : "teacher_absences").select("absence_date, excused, excuse_note").eq("teacher_id", teacherId).order("absence_date", { ascending: false });
        qs = qs.gte("absence_date", from > ys ? from : ys);
        qs = qs.lte("absence_date", to && to < ye ? to : ye);
        qs.then(({ data }) => { if (live) { setAbsences(countedAbsences(data ?? []).map((r) => r.absence_date)); setAbsEx(new Set(countedAbsences(data ?? []).filter((r) => r.excused).map((r) => r.absence_date))); setAbsNotes(new Map((data ?? []).filter((r) => r.excuse_note).map((r) => [r.absence_date, r.excuse_note as string]))); setLoading(false); } });
      }
    } else {
      if (isAll) {
        setAbsences([]); setLates([]);
        fetchLates((q) => q.select("*").order("late_date", { ascending: false }).limit(5000).gte("late_date", from > ys ? from : ys).lte("late_date", to && to < ye ? to : ye))
          .then((d) => { if (live) { setAllLate(d.sort((x, y) => y.late_date.localeCompare(x.late_date))); setLoading(false); } });
      } else {
        setAllAbs([]); setAllLate([]);
        let qs = supabase.from(teachers.find((t) => t.id === teacherId)?.staff ? "staff_lateness" : "teacher_lateness").select("*").eq("teacher_id", teacherId).order("late_date", { ascending: false });
        qs = qs.gte("late_date", from > ys ? from : ys);
        qs = qs.lte("late_date", to && to < ye ? to : ye);
        qs.then(({ data }) => { if (live) { setLates((data ?? []) as Late[]); setLoading(false); } });
      }
    }
    return () => { live = false; };
  }, [report, teacherId, from, to, ys, ye]);

  const teacher = teachers.find((t) => t.id === teacherId);
  const unexcused = lates.filter((r) => !r.excused);
  const unexcusedTotal = unexcused.reduce((a, r) => a + r.minutes, 0);
  const excusedTotal = lates.filter((r) => r.excused).reduce((a, r) => a + r.minutes, 0);
  const byKind = (Object.keys(KINDS) as Kind[]).map((k) => ({ k, m: unexcused.filter((r) => r.kind === k).reduce((a, r) => a + r.minutes, 0) })).filter((x) => x.m > 0 || x.k === "morning" || x.k === "early_leave");

  const nameOf = (id: string) => teachers.find((t) => t.id === id)?.full_name ?? "—";
  const matchQ = (id: string) => !q.trim() || nameOf(id).includes(q.trim());
  const detailedLates = filterLatenessReport(teacherId === "all" ? allLate : lates, (id) => teacherId !== "all" || matchQ(id));
  const latenessKindLabel = (kind: string) => kind in KINDS ? KINDS[kind as Kind].label : kind === "period" || kind === "class" ? "التأخر عن دخول الحصة" : "نوع تأخر آخر";
  const absByTeacher = useMemo(() => {
    const m = new Map<string, { dates: string[]; excused: number; unexcused: number }>();
    for (const r of allAbs) {
      const s = m.get(r.teacher_id) ?? { dates: [], excused: 0, unexcused: 0 };
      s.dates.push(r.absence_date);
      if (r.excused) s.excused += 1; else s.unexcused += 1;
      m.set(r.teacher_id, s);
    }
    return [...m.entries()]
      .filter(([id]) => matchQ(id))
      .map(([id, s]) => ({ id, name: nameOf(id), count: s.dates.length, last: s.dates[0] ?? "", excused: s.excused, unexcused: s.unexcused }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ar"));
  }, [allAbs, q, teachers]);
  const lateByTeacher = useMemo(() => {
    const m = new Map<string, { u: number; e: number; n: number }>();
    for (const r of allLate) {
      const s = m.get(r.teacher_id) ?? { u: 0, e: 0, n: 0 };
      if (r.excused) s.e += r.minutes;
      else { s.u += r.minutes; s.n += 1; }
      m.set(r.teacher_id, s);
    }
    return [...m.entries()]
      .filter(([id]) => matchQ(id))
      .map(([id, s]) => ({ id, name: nameOf(id), ...s }))
      .sort((a, b) => b.u - a.u || a.name.localeCompare(b.name, "ar"));
  }, [allLate, q, teachers]);
  const lateByDay = useMemo(() => {
    const src = teacherId === "all" ? allLate : lates;
    const m = new Map<string, { recs: Late[]; teachers: Set<string>; u: number; e: number }>();
    for (const r of src) {
      const d = m.get(r.late_date) ?? { recs: [], teachers: new Set<string>(), u: 0, e: 0 };
      d.recs.push(r);
      d.teachers.add(r.teacher_id);
      if (r.excused) d.e += r.minutes; else d.u += r.minutes;
      m.set(r.late_date, d);
    }
    return [...m.entries()]
      .filter(([, d]) => teacherId !== "all" || [...d.teachers].some((id) => matchQ(id)))
      .map(([date, d]) => ({
        date,
        count: d.recs.length,
        teachers: d.teachers.size,
        u: d.u,
        e: d.e,
        kinds: (Object.keys(KINDS) as Kind[]).map((k) => ({ k, n: d.recs.filter((r) => r.kind === k).length })).filter((x) => x.n > 0),
        ex: d.recs.filter((r) => r.excused).length,
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [teacherId, allLate, lates, q, teachers]);

  const DayTable = () => (
    <div>
      <h3 className="mb-2 font-display text-base">الجدول اليومي</h3>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
            {["التاريخ", "الحصص المتأخرة", "المعلمون المتأخرون", "السبب", "بدون عذر", "بعذر"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-3 text-right font-medium sm:px-4">{h}</th>)}
          </tr></thead>
          <tbody>
            {loading && <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">جارٍ التحميل…</td></tr>}
            {!loading && lateByDay.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">لا توجد سجلات تأخر في هذه الفترة</td></tr>}
            {lateByDay.map((d) => (
              <tr key={d.date} className="border-t border-border">
                <td className="whitespace-nowrap px-3 py-3 sm:px-4 text-xs">
                  <span className="font-medium">{weekday(d.date)} · {d.date}</span>
                  <Hj d={d.date} />
                </td>
                <td className="px-3 py-3 sm:px-4">{ar(d.count)}</td>
                <td className="px-3 py-3 sm:px-4">{ar(d.teachers)}</td>
                <td className="px-3 py-3 sm:px-4">
                  <div className="flex flex-wrap gap-1">
                    {d.kinds.map(({ k, n }) => <span key={k} className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{KINDS[k].label}{n > 1 ? ` ×${ar(n)}` : ""}</span>)}
                    {d.ex > 0 && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">بعذر ×{ar(d.ex)}</span>}
                    {d.count - d.ex > 0 && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] text-destructive">بدون عذر ×{ar(d.count - d.ex)}</span>}
                  </div>
                </td>
                <td className="px-3 py-3 sm:px-4 text-destructive">{d.u ? fmtMin(d.u) : "—"}</td>
                <td className="px-3 py-3 sm:px-4 text-primary">{d.e ? fmtMin(d.e) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <>
      <style>{`.abs-rep-doc{display:none}@media print{@page{size:A4 portrait;margin:12mm}body> :not(.abs-rep-doc){display:none!important}header{display:none!important}.abs-rep-doc,.abs-rep-doc *{visibility:visible}.abs-rep-doc{display:block;position:static;background:var(--print-paper);color:var(--print-ink)}.abs-rep-doc thead{display:table-header-group}.abs-rep-doc tr{break-inside:avoid}.abs-rep-doc h3{break-after:avoid}.no-print{display:none!important}}`}</style>
      <section className="ds-rise space-y-6">
      <div className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg border border-border bg-card p-1">
        {([["absence", "تقرير الغياب"], ["late", "تقرير التأخر"], ["late_detailed", "التأخر — موجز ومفصل"]] as const).map(([k, l]) => (
          <Button key={k} variant={report === k ? "default" : "ghost"} onClick={() => setReport(k)}>{l}</Button>
        ))}
      </div>

      <div className="flex flex-wrap items-start gap-3">
        <label className="min-w-56 flex-1 text-xs text-muted-foreground">المعلم
          <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className={`${inputCls} mt-1`}>
            <option value="">اختر المعلم</option>
            <option value="all">الكل</option>
            {teachers.filter((t) => !q.trim() || t.full_name.includes(q.trim())).map((t) => <option key={t.id} value={t.id}>{t.full_name}{t.staff ? " — إداري" : ""}</option>)}
          </select>
        </label>
        <label className="min-w-52 flex-1 text-xs text-muted-foreground">بحث بالاسم
          <div className="relative mt-1">
            <Search className="absolute right-3 top-3.5 h-4 w-4 text-muted-foreground" />
            <input placeholder="اكتب اسم المعلم للبحث…" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputCls} pr-9`} />
          </div>
        </label>
        <label className="text-xs text-muted-foreground">من (اختياري)<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} mt-1 w-44`} />{from && <Hj d={from} />}</label>
        <label className="text-xs text-muted-foreground">إلى (اختياري)<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} mt-1 w-44`} />{to && <Hj d={to} />}</label>
      </div>

      {!teacherId && <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">اختر المعلم لعرض التقرير</p>}

      {teacherId && teacherId !== "all" && report === "absence" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-lg">غيابات {teacher?.full_name}</h2>
            <span className="rounded-full bg-destructive/10 px-3 py-1.5 text-xs text-destructive">بدون عذر: {ar(absences.length - absEx.size)}</span>
            <span className="rounded-full bg-primary/10 px-3 py-1.5 text-xs text-primary">بعذر: {ar(absEx.size)}</span>
            <span className="rounded-full bg-muted px-3 py-1.5 text-xs text-muted-foreground">إجمالي أيام الغياب: {ar(absences.length)}</span>
            <Button variant="outline" size="sm" disabled={loading} onClick={() => printPage()} className="no-print ms-auto"><Printer className="h-4 w-4" /> طباعة التقرير</Button>
          </div>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {loading && <p className="p-6 text-center text-sm text-muted-foreground">جارٍ التحميل…</p>}
            {!loading && absences.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">لا توجد غيابات مسجلة لهذا المعلم</p>}
            {absences.map((d, i) => (
              <div key={d} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-0">
                <span className="w-6 text-xs text-gold">{ar(i + 1)}</span>
                <span className="w-20 text-sm font-medium">{weekday(d)}</span>
                <span className="flex-1 text-sm">{d}<Hj d={d} />{absEx.has(d) && absNotes.get(d) && <span className="mt-1 block text-[11px] text-primary">سبب العذر: {absNotes.get(d)}</span>}</span>
                <button onClick={() => { setAbsMsg(""); setAbsEdit({ old: d, date: d, excused: absEx.has(d), note: absNotes.get(d) ?? "" }); }} aria-label="تعديل السجل" title="تعديل السجل" className="no-print text-muted-foreground hover:text-primary"><Pencil className="h-4 w-4" /></button>
                <button onClick={async () => {
                  if (!confirm("حذف سجل الغياب هذا؟")) return;
                  const { error } = await supabase.from(teacher?.staff ? "staff_absences" : "teacher_absences").delete().eq("teacher_id", teacherId).eq("absence_date", d);
                  if (error) return alert("تعذّر الحذف");
                  setAbsences((a) => a.filter((x) => x !== d));
                  const n = new Set(absEx); n.delete(d); setAbsEx(n);
                  const m = new Map(absNotes); m.delete(d); setAbsNotes(m);
                }} aria-label="حذف" title="حذف" className="no-print text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                <button onClick={async () => {
                  const to = !absEx.has(d);
                  const note = to ? (prompt("سبب العذر (اختياري)", "") ?? null) : "";
                  if (note === null) return;
                  const { error } = await supabase.from(teacher?.staff ? "staff_absences" : "teacher_absences").update({ excused: to, excuse_note: note }).eq("teacher_id", teacherId).eq("absence_date", d);
                  if (error) return alert("تعذّر تحديث العذر");
                  const n = new Set(absEx); if (to) n.add(d); else n.delete(d); setAbsEx(n);
                  const m = new Map(absNotes); if (to && note) m.set(d, note); else m.delete(d); setAbsNotes(m);
                }} title="تعديل يدوي" className="whitespace-nowrap rounded-md border border-border px-2 py-1 text-xs transition hover:border-primary hover:text-primary">{absEx.has(d) ? "إلغاء العذر" : "تحويل إلى عذر"}</button>
                <span className={`rounded-full px-3 py-1 text-xs ${absEx.has(d) ? "bg-primary text-primary-foreground" : "bg-destructive text-destructive-foreground"}`}>{absEx.has(d) ? "غائب بعذر" : "غائب"}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {absEdit && createPortal(
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4" onClick={() => setAbsEdit(null)}>
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="font-display text-xl">تعديل سجل غياب</h3><button onClick={() => setAbsEdit(null)} aria-label="إغلاق"><X className="h-5 w-5" /></button></div>
            <p className="text-sm font-medium">{teacher?.full_name}</p>
            <label className="block text-xs text-muted-foreground">تاريخ الغياب<input type="date" value={absEdit.date} onChange={(e) => setAbsEdit({ ...absEdit, date: e.target.value })} className={`${inputCls} mt-1`} />{absEdit.date && <Hj d={absEdit.date} />}</label>
            <div className="flex gap-2">
              {[false, true].map((v) => (
                <button key={String(v)} onClick={() => setAbsEdit({ ...absEdit, excused: v })} className={`flex-1 rounded-lg border px-3 py-2 text-sm transition ${absEdit.excused === v ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}>{v ? "بعذر" : "بدون عذر"}</button>
              ))}
            </div>
            {absEdit.excused && <input placeholder="سبب العذر (اختياري)" value={absEdit.note} onChange={(e) => setAbsEdit({ ...absEdit, note: e.target.value })} className={inputCls} />}
            {absMsg && <p className="text-sm text-destructive">{absMsg}</p>}
            <button onClick={async () => {
              if (!absEdit.date) return setAbsMsg("اختر التاريخ");
              if (absEdit.date !== absEdit.old && absences.includes(absEdit.date)) return setAbsMsg("يوجد غياب مسجل في هذا التاريخ");
              const note = absEdit.excused ? absEdit.note : "";
              const { error } = await supabase.from(teacher?.staff ? "staff_absences" : "teacher_absences").update({ absence_date: absEdit.date, excused: absEdit.excused, excuse_note: note }).eq("teacher_id", teacherId).eq("absence_date", absEdit.old);
              if (error) return setAbsMsg("تعذّر الحفظ");
              setAbsences((x) => x.map((d) => (d === absEdit.old ? absEdit.date : d)).sort((p, q) => q.localeCompare(p)));
              const n = new Set(absEx); n.delete(absEdit.old); if (absEdit.excused) n.add(absEdit.date); setAbsEx(n);
              const m = new Map(absNotes); m.delete(absEdit.old); if (absEdit.excused && note) m.set(absEdit.date, note); setAbsNotes(m);
              setAbsEdit(null);
            }} className="h-11 w-full rounded-lg bg-primary text-sm font-medium text-primary-foreground">حفظ التعديلات</button>
          </div>
        </div>, document.body
      )}
      {teacherId && teacherId !== "all" && report === "absence" && createPortal(
        <section className="abs-rep-doc" dir="rtl" style={{ fontSize: "10.5pt" }}>
          <PrintHeader title="تقرير غياب معلم" />
          <p style={{ textAlign: "center", fontSize: "10pt", margin: "0 0 8px" }}>{teacher?.full_name}{teacher?.specialization ? ` — ${teacher.specialization}` : ""}{(from || to) ? ` · الفترة: ${from || "بداية العام"} — ${to || "حتى تاريخه"}` : ""}</p>
          <p className="mb-3 border border-foreground p-2 text-center text-sm font-semibold">ملخص الغياب: {ar(absences.length)} يوم · بعذر: {ar(absEx.size)} · بدون عذر: {ar(absences.length - absEx.size)}</p>
          <h3 className="mb-2 font-display text-base font-semibold">تفاصيل أيام الغياب</h3>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>{["م", "اليوم", "التاريخ", "التاريخ الهجري", "الحالة", "سبب العذر", "التوقيع"].map((h) => <th key={h} style={{ border: "1px solid var(--print-ink)", background: "var(--royal-100)", padding: "4px 6px" }}>{h}</th>)}</tr></thead>
            <tbody>
              {absences.map((d, i) => (
                <tr key={d} style={{ breakInside: "avoid" }}>
                  <td style={{ border: "1px solid var(--print-ink)", padding: "4px 6px", textAlign: "center", width: "5%" }}>{ar(i + 1)}</td>
                  <td style={{ border: "1px solid var(--print-ink)", padding: "4px 6px", textAlign: "center", width: "12%" }}>{weekday(d)}</td>
                  <td style={{ border: "1px solid var(--print-ink)", padding: "4px 6px", textAlign: "center", width: "13%" }}>{d}</td>
                  <td style={{ border: "1px solid var(--print-ink)", padding: "4px 6px", textAlign: "center", width: "16%" }}>{hijri(d)}</td>
                  <td style={{ border: "1px solid var(--print-ink)", padding: "4px 6px", textAlign: "center", width: "13%" }}>{absEx.has(d) ? "غائب بعذر" : "غائب بدون عذر"}</td>
                  <td style={{ border: "1px solid var(--print-ink)", padding: "4px 6px", width: "27%" }}>{absEx.has(d) ? (absNotes.get(d) || "—") : "—"}</td>
                  <td style={{ border: "1px solid var(--print-ink)", padding: "4px 6px", width: "14%" }}></td>
                </tr>
              ))}
              {!absences.length && <tr><td colSpan={7} style={{ border: "1px solid var(--print-ink)", padding: "6px", textAlign: "center" }}>لا توجد غيابات مسجلة</td></tr>}
            </tbody>
          </table>
          <table className="mt-2 w-full border-collapse text-center text-sm">
            <thead><tr>{["الغياب بعذر", "الغياب بدون عذر", "إجمالي أيام الغياب"].map((h) => <th key={h} className="border border-foreground p-2">{h}</th>)}</tr></thead>
            <tbody><tr>{[absEx.size, absences.length - absEx.size, absences.length].map((n, i) => <td key={i} className="border border-foreground p-2 font-bold">{ar(n)}</td>)}</tr></tbody>
          </table>
          {absences.length - absEx.size === 0 && (
            <p style={{ marginTop: 10, fontSize: "10.5pt", fontWeight: 700, textAlign: "center", border: "1px solid var(--print-ink)", padding: "6px 10px" }}>
              بيان: لا يوجد غياب بدون عذر{absences.length ? " خلال هذه الفترة — جميع أيام الغياب بعذر" : " مسجل لهذا المعلم"}.
            </p>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 24, fontSize: "10pt" }}>
            <div>توقيع المعلم: ....................</div>
            <div>مدير المدرسة: ....................</div>
          </div>
        </section>, document.body
      )}

      {teacherId === "all" && report === "absence" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-lg">غياب جميع المعلمين</h2>
            <span className="rounded-full bg-destructive/10 px-3 py-1.5 text-xs text-destructive">إجمالي أيام الغياب: {ar(absByTeacher.reduce((a, r) => a + r.count, 0))}</span>
            <span className="rounded-full bg-muted px-3 py-1.5 text-xs text-muted-foreground">عدد المعلمين المتغيبين: {ar(absByTeacher.length)}</span>
            <span className="text-xs text-primary">بعذر: {ar(absByTeacher.reduce((n, r) => n + r.excused, 0))}</span>
            <span className="text-xs text-destructive">بدون عذر: {ar(absByTeacher.reduce((n, r) => n + r.unexcused, 0))}</span>
            <Button variant="outline" size="sm" disabled={loading} onClick={() => printPage()} className="no-print ms-auto"><Printer className="h-4 w-4" /> طباعة التقرير</Button>
          </div>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {loading && <p className="p-6 text-center text-sm text-muted-foreground">جارٍ التحميل…</p>}
            {!loading && absByTeacher.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">{q.trim() ? "لا يوجد معلم مطابق للبحث" : "لا توجد غيابات مسجلة في هذه الفترة"}</p>}
            {absByTeacher.map((r, i) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 last:border-0">
                <span className="w-6 text-xs text-gold">{ar(i + 1)}</span>
                <span className="min-w-32 flex-1 text-sm font-medium">{r.name}</span>
                <span className="rounded-full bg-destructive px-3 py-1 text-xs text-destructive-foreground">{ar(r.count)} {r.count === 1 ? "يوم" : "أيام"}</span>
                <span className="text-xs text-muted-foreground">آخر غياب: {r.last}<Hj d={r.last} /></span>
              </div>
            ))}
          </div>
          {!loading && <AbsenceReportDetails rows={allAbs.filter((r) => matchQ(r.teacher_id))} nameOf={nameOf} weekday={weekday} hijri={hijri} />}
        </div>
      )}

      {teacherId && teacherId !== "all" && report === "late" && (
        <div className="space-y-4">
          <div className="flex"><h2 className="font-display text-lg">تأخر {teacher?.full_name}</h2><button onClick={() => printPage()} className="no-print ms-auto inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium transition hover:border-gold hover:text-gold"><Printer className="h-4 w-4" /> طباعة التقرير</button></div>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-5">
              <div className="text-xs text-muted-foreground">مجموع دقائق التأخر</div>
              <div className="mt-2 font-display text-3xl">{fmtMin(unexcusedTotal + excusedTotal)}</div>
              <div className="mt-1 text-xs text-muted-foreground">{ar(Math.round(((unexcusedTotal + excusedTotal) / 60) * 100) / 100)} ساعة · {ar(unexcusedTotal + excusedTotal)} دقيقة</div>
            </div>
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
              <div className="text-xs text-muted-foreground">مجموع الدقائق بدون عذر</div>
              <div className="mt-2 font-display text-3xl text-destructive">{fmtMin(unexcusedTotal)}</div>
              <div className="mt-1 text-xs text-muted-foreground">{ar(Math.round((unexcusedTotal / 60) * 100) / 100)} ساعة · {ar(unexcusedTotal)} دقيقة — المعتمد في الخصم</div>
            </div>

            <div className="rounded-xl border border-border bg-card p-5">
              <div className="text-xs text-muted-foreground">تأخر بعذر (غير محتسب)</div>
              <div className="mt-2 font-display text-2xl text-primary">{fmtMin(excusedTotal)}</div>
              <div className="mt-1 text-xs text-muted-foreground">{ar(excusedTotal)} دقيقة</div>
            </div>
            <div className="rounded-xl border border-border bg-card p-5">
              <div className="text-xs text-muted-foreground">عدد المرات بدون عذر</div>
              <div className="mt-2 font-display text-2xl">{ar(unexcused.length)}</div>
            </div>
          </div>

          {byKind.length > 0 && (
            <div className="flex flex-wrap gap-2 text-xs">
              {byKind.map(({ k, m }) => <span key={k} className="rounded-full bg-muted px-3 py-1.5">{KINDS[k].label}: {fmtMin(m)}</span>)}
            </div>
          )}

          <DayTable />

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
                {["التاريخ", "النوع", "الدقائق", "العذر"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-3 text-right font-medium sm:px-4">{h}</th>)}
              </tr></thead>
              <tbody>
                {!loading && lates.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-muted-foreground">لا توجد سجلات تأخر لهذا المعلم</td></tr>}
                {lates.map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="px-3 py-3 sm:px-4 text-xs">{r.late_date}<Hj d={r.late_date} /></td>
                    <td className="whitespace-nowrap px-3 py-3 sm:px-4">{KINDS[r.kind].label}</td>
                    <td className="px-3 py-3 sm:px-4">{ar(r.minutes)}</td>
                    <td className="px-3 py-3 sm:px-4">{r.excused ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">بعذر</span> : <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">بدون عذر</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {teacherId === "all" && report === "late" && (
        <div className="space-y-4">
          <div className="flex"><h2 className="font-display text-lg">تأخر جميع المعلمين</h2><button onClick={() => printPage()} className="no-print ms-auto inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium transition hover:border-gold hover:text-gold"><Printer className="h-4 w-4" /> طباعة التقرير</button></div>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-5">
              <div className="text-xs text-muted-foreground">مجموع دقائق التأخر</div>
              <div className="mt-2 font-display text-3xl">{fmtMin(lateByTeacher.reduce((a, r) => a + r.u + r.e, 0))}</div>
              <div className="mt-1 text-xs text-muted-foreground">{ar(lateByTeacher.reduce((a, r) => a + r.u + r.e, 0))} دقيقة</div>
            </div>
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
              <div className="text-xs text-muted-foreground">مجموع الدقائق بدون عذر</div>
              <div className="mt-2 font-display text-3xl text-destructive">{fmtMin(lateByTeacher.reduce((a, r) => a + r.u, 0))}</div>
              <div className="mt-1 text-xs text-muted-foreground">{ar(lateByTeacher.reduce((a, r) => a + r.u, 0))} دقيقة — المعتمد في الخصم</div>
            </div>

            <div className="rounded-xl border border-border bg-card p-5">
              <div className="text-xs text-muted-foreground">تأخر بعذر (غير محتسب)</div>
              <div className="mt-2 font-display text-2xl text-primary">{fmtMin(lateByTeacher.reduce((a, r) => a + r.e, 0))}</div>
              <div className="mt-1 text-xs text-muted-foreground">{ar(lateByTeacher.reduce((a, r) => a + r.e, 0))} دقيقة</div>
            </div>
            <div className="rounded-xl border border-border bg-card p-5">
              <div className="text-xs text-muted-foreground">عدد المعلمين المسجل عليهم</div>
              <div className="mt-2 font-display text-2xl">{ar(lateByTeacher.length)}</div>
            </div>
          </div>
          <DayTable />

          <div className="space-y-3">
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
                  {([
                    ["المعلم", ""],
                    ["مجموع الدقائق بدون عذر", "كل دقائق التأخر المسجَّلة بلا عذر — هي المعتمدة في الخصم"],
                    ["مجموع الدقائق بعذر", "دقائق التأخر المسجَّلة بعذر — لا تدخل في الخصم"],
                    ["مجموع الدقائق الكلي", "بدون عذر + بعذر"],
                    ["عدد المرات بدون عذر", "عدد مرات التأخر بلا عذر"],
                  ] as [string, string][]).map(([h, sub]) => <th key={h} className="px-3 py-3 text-right font-medium sm:px-4">{h}{sub && <span className="mt-1 block max-w-36 text-[10px] font-normal leading-tight text-muted-foreground/80">{sub}</span>}</th>)}
                </tr></thead>
                <tbody>
                  {!loading && lateByTeacher.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">{q.trim() ? "لا يوجد معلم مطابق للبحث" : "لا توجد سجلات تأخر في هذه الفترة"}</td></tr>}
                  {lateByTeacher.map((r) => (
                    <tr key={r.id} className="border-t border-border">
                      <td className="px-3 py-3 sm:px-4 font-medium">{r.name}</td>
                      <td className="whitespace-nowrap px-3 py-3 font-semibold text-destructive sm:px-4">{r.u ? `${ar(r.u)} دقيقة` : "—"}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-primary sm:px-4">{r.e ? `${ar(r.e)} دقيقة` : "—"}</td>
                      <td className="whitespace-nowrap px-3 py-3 sm:px-4">{ar(r.u + r.e)} دقيقة</td>
                      <td className="px-3 py-3 sm:px-4">{ar(r.n)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
              <span className="font-semibold text-foreground">بيان الأعمدة:</span> «مجموع الدقائق بدون عذر» يجمع كل دقائق التأخر المسجَّلة على المعلم دون عذر مقبول، وهو المعتمد في خصم مؤشر الانضباط. «مجموع الدقائق بعذر» هو دقائق التأخر المسجَّلة بعذر ولا تدخل في الخصم. «مجموع الدقائق الكلي» يجمع الاثنين معًا للاطلاع فقط.
            </p>
          </div>

        </div>
      )}
      {teacherId && report === "late_detailed" && <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display text-lg">تقرير التأخر الموجز والمفصل{teacherId !== "all" ? ` — ${teacher?.full_name ?? ""}` : " — جميع المنسوبين"}</h2>
          <Button variant="outline" size="sm" className="ms-auto" disabled={loading} onClick={() => printPage()}><Printer className="h-4 w-4" />طباعة التقرير المفصل</Button>
        </div>
        {loading ? <p className="py-8 text-center text-sm text-muted-foreground">جارٍ تحميل التقرير…</p> : <LatenessReportDetails rows={detailedLates} collective={teacherId === "all"} nameOf={nameOf} weekday={weekday} hijri={hijri} kindLabel={latenessKindLabel} />}
        {!loading && createPortal(<section className="abs-rep-doc space-y-4 text-[10pt]" dir="rtl">
          <PrintHeader title="تقرير التأخر الموجز والمفصل" sub={[teacherId === "all" ? "جميع المنسوبين" : teacher?.full_name, `الفترة: ${from || ys} — ${to || ye}`, teacherId === "all" && q.trim() ? `البحث: ${q.trim()}` : ""].filter(Boolean).join(" · ")} />
          <LatenessReportDetails printed rows={detailedLates} collective={teacherId === "all"} nameOf={nameOf} weekday={weekday} hijri={hijri} kindLabel={latenessKindLabel} />
          <div className="flex justify-between pt-4 font-semibold">{teacherId !== "all" && <span>توقيع المنسوب: ....................</span>}<span>مدير المدرسة: ....................</span></div>
        </section>, document.body)}
      </div>}
      {report !== "late_detailed" && (teacherId === "all" || report === "late") && teacherId && (() => {
        const B = { border: "1px solid var(--print-ink)", padding: "4px 6px", textAlign: "center" as const };
        const H = { ...B, background: "var(--royal-100)", color: "var(--royal-700)" };
        const period = (from || to) ? `الفترة: ${from ? hijri(from) : "بداية العام"} — ${to ? hijri(to) : "حتى تاريخه"}` : undefined;
        const isAll = teacherId === "all";
        const title = report === "absence" ? "تقرير غياب جميع المعلمين" : isAll ? "تقرير تأخر جميع المعلمين" : "تقرير تأخر معلم";
        return createPortal(
          <section className="abs-rep-doc" dir="rtl" style={{ fontSize: "10.5pt" }}>
            <PrintHeader title={title} sub={!isAll ? [teacher?.full_name, period].filter(Boolean).join(" · ") : period} />
            {report === "absence" && <h3 className="mb-2 font-display text-base font-semibold">ملخص الغياب حسب المنسوب</h3>}
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              {report === "absence" ? (<>
                <thead><tr>{["م", "الاسم", "الغياب بعذر", "الغياب بدون عذر", "عدد أيام الغياب", "التوقيع"].map((h) => <th key={h} style={H}>{h}</th>)}</tr></thead>
                <tbody>{absByTeacher.map((r, i) => <tr key={r.id} style={{ breakInside: "avoid" }}><td style={{ ...B, width: "6%" }}>{ar(i + 1)}</td><td style={{ ...B, textAlign: "right" }}>{r.name}</td><td style={{ ...B, width: "14%" }}>{ar(r.excused)}</td><td style={{ ...B, width: "16%" }}>{ar(r.unexcused)}</td><td style={{ ...B, width: "15%" }}>{ar(r.count)}</td><td style={{ ...B, width: "16%" }} /></tr>)}
                  {!absByTeacher.length && <tr><td colSpan={6} style={B}>لا توجد غيابات مسجلة</td></tr>}</tbody>
              </>) : isAll ? (<>
                <thead><tr>{["م", "الاسم", "مجموع الدقائق بدون عذر", "مجموع الدقائق بعذر", "مجموع الدقائق الكلي", "التوقيع"].map((h) => <th key={h} style={H}>{h}</th>)}</tr></thead>
                <tbody>{lateByTeacher.map((r, i) => <tr key={r.id} style={{ breakInside: "avoid" }}><td style={{ ...B, width: "6%" }}>{ar(i + 1)}</td><td style={{ ...B, textAlign: "right" }}>{r.name}</td><td style={{ ...B, fontWeight: 700 }}>{r.u ? `${ar(r.u)} دقيقة` : "—"}</td><td style={B}>{r.e ? `${ar(r.e)} دقيقة` : "—"}</td><td style={B}>{ar(r.u + r.e)} دقيقة</td><td style={{ ...B, width: "14%" }} /></tr>)}
                  {!lateByTeacher.length && <tr><td colSpan={6} style={B}>لا توجد سجلات تأخر</td></tr>}</tbody>

              </>) : (<>
                <thead><tr>{["م", "اليوم", "التاريخ", "النوع", "الدقائق", "العذر"].map((h) => <th key={h} style={H}>{h}</th>)}</tr></thead>
                <tbody>{lates.map((r, i) => <tr key={r.id} style={{ breakInside: "avoid" }}><td style={{ ...B, width: "6%" }}>{ar(i + 1)}</td><td style={B}>{weekday(r.late_date)}</td><td style={B}>{hijri(r.late_date)}</td><td style={B}>{KINDS[r.kind].label}</td><td style={B}>{ar(r.minutes)}</td><td style={B}>{r.excused ? "بعذر" : "بدون عذر"}</td></tr>)}
                  {!lates.length && <tr><td colSpan={6} style={B}>لا توجد سجلات تأخر</td></tr>}</tbody>
                <tfoot>
                  <tr><td colSpan={5} style={{ ...B, textAlign: "right", fontWeight: 700 }}>مجموع الدقائق بدون عذر (المعتمد في الخصم)</td><td style={{ ...B, fontWeight: 700 }}>{ar(unexcusedTotal)} دقيقة</td></tr>
                  <tr><td colSpan={5} style={{ ...B, textAlign: "right" }}>مجموع الدقائق بعذر (غير محتسب)</td><td style={B}>{ar(excusedTotal)} دقيقة</td></tr>
                  <tr><td colSpan={5} style={{ ...B, textAlign: "right" }}>مجموع الدقائق الكلي</td><td style={B}>{ar(unexcusedTotal + excusedTotal)} دقيقة</td></tr>
                </tfoot>

              </>)}
            </table>
            {report === "absence" && <AbsenceReportDetails printed rows={allAbs.filter((r) => matchQ(r.teacher_id))} nameOf={nameOf} weekday={weekday} hijri={hijri} />}
            {report !== "absence" && <p style={{ marginTop: 6, fontSize: "9pt", textAlign: "right", color: "var(--print-ink)" }}><b>بيان:</b> «مجموع الدقائق بدون عذر» هو مجموع دقائق التأخر المسجَّلة دون عذر مقبول، وهو المعتمد في خصم مؤشر الانضباط. «مجموع الدقائق بعذر» لا يدخل في الخصم. «مجموع الدقائق الكلي» يجمع الاثنين للاطلاع فقط.</p>}

            <p style={{ marginTop: 8, fontSize: "10pt", fontWeight: 700 }}>{report === "absence" ? `إجمالي أيام الغياب: ${ar(absByTeacher.reduce((a, r) => a + r.count, 0))} · عدد المعلمين المتغيبين: ${ar(absByTeacher.length)}` : isAll ? `مجموع دقائق التأخر: ${ar(lateByTeacher.reduce((a, r) => a + r.u + r.e, 0))} دقيقة — بدون عذر: ${ar(lateByTeacher.reduce((a, r) => a + r.u, 0))} دقيقة · بعذر: ${ar(lateByTeacher.reduce((a, r) => a + r.e, 0))} دقيقة · عدد المعلمين: ${ar(lateByTeacher.length)}` : `مجموع دقائق التأخر: ${ar(unexcusedTotal + excusedTotal)} دقيقة — بدون عذر: ${ar(unexcusedTotal)} دقيقة · بعذر: ${ar(excusedTotal)} دقيقة`}</p>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 24, fontSize: "10pt", fontWeight: 700, color: "var(--royal-700)" }}>
              {!isAll && <div>توقيع المعلم: ....................</div>}
              <div>مدير المدرسة: ....................</div>
            </div>
          </section>, document.body
        );
      })()}
      </section>
    </>
  );
}


const SEV = {
  high: { label: "متابعة عاجلة", cls: "border-destructive/40 bg-destructive/5 text-destructive" },
  medium: { label: "تستحق المتابعة", cls: "border-gold/50 bg-gold/10 text-foreground" },
  low: { label: "للعلم", cls: "border-border bg-muted/40 text-muted-foreground" },
} as const;

function Insights({ goToLate }: { goToLate: () => void }) {
  const run = useServerFn(analyzeLateness);
  const [from, setFrom] = useState(today().slice(0, 8) + "01");
  const [to, setTo] = useState(today());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<LatenessInsights | null>(null);

  async function analyze() {
    setBusy(true); setErr(""); setRes(null);
    try {
      setRes(await run({ data: { from: from || undefined, to: to || undefined } }));
    } catch (e: any) {
      setErr(e?.message || "تعذّر إجراء التحليل الآن");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ds-rise space-y-6">
      <div className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-gold/15 text-gold"><Sparkles className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 className="font-display text-lg">تحليل أنماط التأخر بالذكاء الاصطناعي</h2>
            <p className="mt-1 text-xs leading-6 text-muted-foreground">
              يقرأ سجلات التأخر التي أدخلتها في الفترة المحددة، ويلخّص الأنماط المتكررة ويبرز الحالات التي تستحق المتابعة. تُرسل السجلات بدون أسماء المعلمين.
              لإضافة سجل جديد استخدم تبويب <button onClick={goToLate} className="text-primary underline underline-offset-2">التأخر</button>.
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-xs text-muted-foreground">من<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} mt-1 w-44`} />{from && <Hj d={from} />}</label>
          <label className="text-xs text-muted-foreground">إلى<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} mt-1 w-44`} />{to && <Hj d={to} />}</label>
          <button onClick={analyze} disabled={busy} className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground shadow transition hover:opacity-90 disabled:opacity-60">
            <Sparkles className="h-4 w-4" />{busy ? "جارٍ التحليل…" : "حلّل السجلات"}
          </button>
        </div>
      </div>

      {err && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{err}</p>}
      {busy && <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">يجري تحليل السجلات، قد يستغرق ذلك عدة ثوانٍ…</p>}

      {res && (
        <div className="space-y-6">
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-5">
            <div className="text-xs text-muted-foreground">الملخص · بناءً على {ar(res.recordCount)} سجل</div>
            <p className="mt-2 text-sm leading-7">{res.summary}</p>
          </div>

          {res.patterns.length > 0 && (
            <div>
              <h3 className="mb-3 font-display text-base">الأنماط المتكررة</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {res.patterns.map((p, i) => (
                  <div key={i} className="rounded-xl border border-border bg-card p-4">
                    <div className="text-sm font-medium"><span className="ml-2 text-gold">{ar(i + 1)}</span>{p.title}</div>
                    <p className="mt-1.5 text-xs leading-6 text-muted-foreground">{p.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <h3 className="mb-3 font-display text-base">حالات تستحق المتابعة</h3>
            {res.followUp.length === 0 && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لا توجد حالات تستدعي المتابعة في هذه الفترة</p>}
            <div className="space-y-3">
              {res.followUp.map((f, i) => (
                <div key={i} className={`flex flex-wrap items-start gap-3 rounded-xl border p-4 ${SEV[f.severity].cls}`}>
                  <span className="rounded-full border border-current px-3 py-1 text-[11px] font-medium">{SEV[f.severity].label}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-foreground">{f.name}</div>
                    <p className="mt-1 text-xs leading-6 text-muted-foreground">{f.reason}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">التحليل مساعد آلي مبني على السجلات المدخلة فقط؛ راجع الحالات قبل اتخاذ أي إجراء.</p>
        </div>
      )}
    </section>
  );
}

function monthEnd(d: string) {
  const m = d.slice(0, 7);
  return `${m}-${String(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate()).padStart(2, "0")}`;
}

function FairnessReport() {
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState(today().slice(0, 7) + "-01");
  const [to, setTo] = useState(monthEnd(today()));
  const [periodLabel, setPeriodLabel] = useState("الشهر الحالي");
  const [rows, setRows] = useState<{ id: string; name: string; exempt: boolean; scheduled: boolean; n: number; days: number }[]>([]);
  useEffect(() => {
    (async () => {
      setLoading(true);
      const [t, sch, subs] = await Promise.all([
        supabase.from("teachers").select("id, full_name, no_substitution").order("full_name"),
        supabase.from("teacher_schedule").select("teacher_id"),
        supabase.from("substitutions").select("substitute_teacher_id, sub_date").gte("sub_date", from).lte("sub_date", to),
      ]);
      const daySets = new Map<string, Set<string>>();
      (subs.data ?? []).forEach((r: { substitute_teacher_id: string | null; sub_date: string }) => { if (r.substitute_teacher_id) { const st = daySets.get(r.substitute_teacher_id) ?? new Set<string>(); st.add(r.sub_date); daySets.set(r.substitute_teacher_id, st); } });
      const scheduled = new Set<string>((sch.data ?? []).map((r: { teacher_id: string }) => r.teacher_id));
      const counts = new Map<string, number>();
      (subs.data ?? []).forEach((r: { substitute_teacher_id: string | null }) => { if (r.substitute_teacher_id) counts.set(r.substitute_teacher_id, (counts.get(r.substitute_teacher_id) ?? 0) + 1); });
      setRows(
        ((t.data ?? []) as { id: string; full_name: string; no_substitution: boolean }[])
          .map((t) => ({ id: t.id, name: t.full_name, exempt: !!t.no_substitution, scheduled: scheduled.has(t.id), n: counts.get(t.id) ?? 0, days: daySets.get(t.id)?.size ?? 0 }))
          .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "ar")),
      );
      setLoading(false);
    })();
  }, [from, to]);
  const inScale = rows.filter((r) => r.scheduled);
  const eligible = inScale.filter((r) => !r.exempt);
  const exempt = inScale.filter((r) => r.exempt);
  const shown = inScale.filter((r) => !q.trim() || r.name.includes(q.trim()));
  const maxN = Math.max(1, ...inScale.map((r) => r.n));
  return (
    <section className="ds-rise space-y-6">
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-display text-lg">تقرير ميزان العدالة</h2>
        <p className="mt-1 text-xs leading-6 text-muted-foreground">
          يشمل الميزان من لديه جدول مدرسي مسجّل، ويستثني من سُجّل عليه «لا يُسند إليه» من شاشة الجدول المدرسي ← جدول الانتظار ← ميزان العدالة. الفترة المعروضة: من {from} إلى {to}.
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <label className="text-xs text-muted-foreground">من<input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPeriodLabel("فترة مخصصة"); }} className={`${inputCls} mt-1`} /></label>
          <label className="text-xs text-muted-foreground">إلى<input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPeriodLabel("فترة مخصصة"); }} className={`${inputCls} mt-1`} /></label>
          <div className="flex items-end gap-2">
            <button onClick={() => { setFrom(today().slice(0, 7) + "-01"); setTo(monthEnd(today())); setPeriodLabel("الشهر الحالي"); }} className="h-10 rounded-lg border border-border px-4 text-xs font-bold hover:border-gold hover:text-gold">الشهر الحالي</button>
            <button onClick={() => { void fetchSemesterRange(today()).then((r) => { setFrom(r.from); setTo(r.to); setPeriodLabel(r.label); }); }} className="h-10 rounded-lg border border-border px-4 text-xs font-bold hover:border-gold hover:text-gold">الفصل الدراسي كاملًا</button>
            <button disabled={loading} onClick={() => printPage()} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-50"><Printer className="h-4 w-4" />طباعة ميزان العدالة</button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-gold/15 px-3 py-1 font-bold text-gold">إجمالي حصص الانتظار: {ar(inScale.reduce((a, r) => a + r.n, 0))}</span>
          <span className="rounded-full bg-primary/10 px-3 py-1 font-bold text-primary">معلمون سُنِد إليهم: {ar(inScale.filter((r) => r.n > 0).length)}</span>
          <span className="rounded-full bg-destructive/10 px-3 py-1 font-bold text-destructive">عدد الرافضين للسند: {ar(inScale.filter((r) => r.exempt).length)}</span>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-gold/40 bg-gold/10 p-5">
          <div className="text-xs text-muted-foreground">المعلمون في ميزان العدالة</div>
          <div className="mt-2 font-display text-3xl text-gold">{ar(inScale.length)}</div>
        </div>
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-5">
          <div className="text-xs text-muted-foreground">يُسند إليهم الانتظار</div>
          <div className="mt-2 font-display text-3xl text-primary">{ar(eligible.length)}</div>
        </div>
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
          <div className="text-xs text-muted-foreground">لا يُسند إليهم (مستثنون)</div>
          <div className="mt-2 font-display text-3xl text-destructive">{ar(exempt.length)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="text-xs text-muted-foreground">خارج الميزان (بلا جدول)</div>
          <div className="mt-2 font-display text-3xl">{ar(rows.length - inScale.length)}</div>
        </div>
      </div>
      <label className="block max-w-sm text-xs text-muted-foreground">بحث بالاسم
        <div className="relative mt-1">
          <Search className="absolute right-3 top-3.5 h-4 w-4 text-muted-foreground" />
          <input placeholder="اكتب اسم المعلم للبحث…" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputCls} pr-9`} />
        </div>
      </label>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {loading && <p className="p-6 text-center text-sm text-muted-foreground">جارٍ التحميل…</p>}
        {!loading && shown.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">{q.trim() ? "لا يوجد معلم مطابق للبحث" : "لا يوجد معلمون في الميزان — أدخل جداول المعلمين أولًا"}</p>}
        {shown.map((r, i) => (
          <div key={r.id} className={`flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 last:border-0 ${r.exempt ? "opacity-70" : ""}`}>
            <span className="w-6 text-xs text-gold">{ar(i + 1)}</span>
            <span className="min-w-32 flex-1 text-sm font-medium">{r.name}</span>
            {r.exempt
              ? <span className="rounded-full border border-destructive/40 bg-destructive/5 px-3 py-1 text-xs font-bold text-destructive">لا يُسند إليه</span>
              : <span className="rounded-full bg-primary/10 px-3 py-1 text-xs text-primary">يُسند إليه</span>}
            <span className="w-40 shrink-0">
              <span className="block text-xs text-muted-foreground">حصص: <b className="text-gold">{ar(r.n)}</b> · أيام: <b className="text-primary">{ar(r.days)}</b></span>
              <span className="mt-1 block h-1.5 rounded-full bg-muted"><span className="block h-full rounded-full bg-gradient-to-l from-gold to-primary transition-all" style={{ width: `${(r.n / maxN) * 100}%` }} /></span>
            </span>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground">لإضافة أو إزالة الاستثناء من الإسناد: الجدول المدرسي ← جدول الانتظار ← زر علامة المنع بجانب المعلم في ميزان العدالة.</p>
      {createPortal(
        <section className="fairness-print-doc" dir="rtl">
          <PrintHeader title="تقرير ميزان العدالة" sub={`${periodLabel} · من ${hijri(from)} إلى ${hijri(to)}`} />
          <div className="fairness-print-summary">
            <span>إجمالي حصص الانتظار: <b>{ar(inScale.reduce((a, r) => a + r.n, 0))}</b></span>
            <span>المعلمون في الميزان: <b>{ar(inScale.length)}</b></span>
            <span>المستثنون: <b>{ar(exempt.length)}</b></span>
          </div>
          <table>
            <thead><tr><th>م</th><th>اسم المعلم</th><th>حصص الانتظار</th><th>أيام الانتظار</th><th>حالة الإسناد</th><th>التوقيع</th></tr></thead>
            <tbody>
              {inScale.map((r, i) => <tr key={r.id}><td>{ar(i + 1)}</td><td>{r.name}</td><td>{ar(r.n)}</td><td>{ar(r.days)}</td><td>{r.exempt ? "لا يُسند إليه" : "يُسند إليه"}</td><td /></tr>)}
              {!inScale.length && <tr><td colSpan={6}>لا يوجد معلمون في الميزان</td></tr>}
            </tbody>
          </table>
          <p className="fairness-print-note">{appreciation("fairness_report")}</p>
          <div className="fairness-print-signatures"><span>المسؤول عن المتابعة: ........................</span><span>مدير المدرسة: ........................</span></div>
        </section>, document.body)}
      <style>{`.fairness-print-doc{display:none}@media print{@page{size:A4 portrait;margin:10mm}html,body{height:auto!important;min-height:0!important;overflow:visible!important}body:has(>.fairness-print-doc)>*:not(.fairness-print-doc){display:none!important}.fairness-print-doc{display:block!important;width:100%;height:auto;min-height:0;margin:0;background:var(--print-paper)!important;color:var(--print-ink)!important;font-size:9pt;box-sizing:border-box;overflow:hidden;break-inside:avoid;page-break-inside:avoid}.fairness-print-summary{display:flex;justify-content:space-between;gap:4mm;margin:0 0 3mm;padding:2.5mm;border:1px solid var(--royal-500)}.fairness-print-doc table{width:100%;border-collapse:collapse;table-layout:fixed}.fairness-print-doc th,.fairness-print-doc td{border:1px solid var(--print-rule);padding:1.6mm 2mm;text-align:center;line-height:1.25}.fairness-print-doc th{background:var(--royal-100)!important;color:var(--royal-700)!important}.fairness-print-doc th:nth-child(1){width:7%}.fairness-print-doc th:nth-child(2){width:31%;text-align:right}.fairness-print-doc td:nth-child(2){text-align:right}.fairness-print-doc th:nth-child(3),.fairness-print-doc th:nth-child(4){width:13%}.fairness-print-doc th:nth-child(5){width:18%}.fairness-print-doc th:nth-child(6){width:18%}.fairness-print-doc tr{break-inside:avoid;page-break-inside:avoid}.fairness-print-note{margin-top:4mm;font-weight:700;color:var(--royal-700)}.fairness-print-signatures{display:flex;justify-content:space-between;margin-top:6mm;font-weight:700;color:var(--royal-700)}}`}</style>
    </section>
  );
}

function StaffSubsLog() {
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<{ id: string; sub_date: string; period: number; staffName: string; absentName: string; grade: string; section: string; subject: string }[]>([]);
  useEffect(() => {
    (async () => {
      const [subs, staff, teachers] = await Promise.all([
        supabase.from("substitutions").select("id, sub_date, period, substitute_staff_id, absent_teacher_id, subject, grade, section").not("substitute_staff_id", "is", null).order("sub_date", { ascending: false }).limit(3000),
        supabase.from("staff").select("id, full_name"),
        supabase.from("teachers").select("id, full_name"),
      ]);
      type NameRow = { id: string; full_name: string };
      const sMap = new Map<string, string>(((staff.data ?? []) as NameRow[]).map((r) => [r.id, r.full_name]));
      const tMap = new Map<string, string>(((teachers.data ?? []) as NameRow[]).map((r) => [r.id, r.full_name]));
      setRows(
        ((subs.data ?? []) as { id: string; sub_date: string; period: number; substitute_staff_id: string | null; absent_teacher_id: string; subject: string; grade: string; section: string }[])
          .map((r) => ({
            id: r.id,
            sub_date: r.sub_date,
            period: r.period,
            staffName: r.substitute_staff_id ? sMap.get(r.substitute_staff_id) ?? "إداري محذوف" : "—",
            absentName: tMap.get(r.absent_teacher_id) ?? "—",
            grade: r.grade, section: r.section, subject: r.subject,
          }))
          .filter((r) => !q.trim() || r.staffName.includes(q.trim()) || r.absentName.includes(q.trim())),
      );
      setLoading(false);
    })();
  }, [q]);
  return (
    <section className="ds-rise space-y-6">
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-display text-lg">سجل السند لغير المعلمين</h2>
        <p className="mt-1 text-xs leading-6 text-muted-foreground">كل حصة سُنِدت لشخص من الهيئة الإدارية بدل معلم غائب، مرتبطة بتاريخها في سجل الدوام. يُنشأ إشعار للإدارة تلقائيًا عند كل سند من شاشة الجدول المدرسي.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-full bg-gold/15 px-3 py-1.5 text-xs font-bold text-gold">إجمالي الحصص المسندة: {ar(rows.length)}</span>
        <span className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary">عدد الأيام: {ar(new Set(rows.map((r) => r.sub_date)).size)}</span>
        <label className="block max-w-xs text-xs text-muted-foreground">بحث بالاسم
          <div className="relative mt-1">
            <Search className="absolute right-3 top-3.5 h-4 w-4 text-muted-foreground" />
            <input placeholder="اسم الساند أو المعلم الغائب…" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputCls} pr-9`} />
          </div>
        </label>
      </div>
      {rows.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-4">
          <h3 className="mb-3 text-sm font-bold">التفاصيل اليومية</h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {[...new Set(rows.map((r) => r.sub_date))].map((d) => {
              const dr = rows.filter((r) => r.sub_date === d);
              return (
                <div key={d} className="rounded-lg border border-gold/30 bg-gold/5 p-3 text-xs">
                  <div className="flex items-center justify-between"><b>{d}</b><span className="rounded-full bg-gold px-2 py-0.5 font-bold text-primary-foreground">{ar(dr.length)} حصة</span></div>
                  <Hj d={d} />
                  <ul className="mt-2 space-y-0.5 text-muted-foreground">
                    {[...new Set(dr.map((r) => r.staffName))].map((n) => <li key={n}>{n}: {ar(dr.filter((r) => r.staffName === n).length)}</li>)}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {loading && <p className="p-6 text-center text-sm text-muted-foreground">جارٍ التحميل…</p>}
        {!loading && rows.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">{q.trim() ? "لا يوجد سجل مطابق للبحث" : "لا توجد حصص مسندة لغير المعلمين بعد"}</p>}
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
                {["التاريخ", "الحصة", "الشخص الساند", "بدل المعلم الغائب", "الفصل", "المادة"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-3 text-right font-medium sm:px-4">{h}</th>)}
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="whitespace-nowrap px-3 py-3 sm:px-4 text-xs">{r.sub_date}<Hj d={r.sub_date} /></td>
                    <td className="px-3 py-3 sm:px-4"><span className="inline-grid h-7 w-7 place-items-center rounded-full border border-gold/50 font-display text-xs text-gold">{ar(r.period)}</span></td>
                    <td className="px-3 py-3 sm:px-4 font-medium">{r.staffName}<span className="ms-1 rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-bold text-gold">غير معلم</span></td>
                    <td className="px-3 py-3 sm:px-4">{r.absentName}</td>
                    <td className="whitespace-nowrap px-3 py-3 sm:px-4 text-xs">{classLabel(r.grade, r.section)}</td>
                    <td className="px-3 py-3 sm:px-4">{r.subject || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}


const methodLabel: Record<string, string> = { fair: "توليد بعدالة", staff: "توليد يدوي — غير المعلمين", manual: "إسناد يدوي" };

function SubsReport() {
  const [from, setFrom] = useState(today().slice(0, 7) + "-01");
  const [to, setTo] = useState(monthEnd(today()));
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<{ id: string; sub_date: string; period: number; sub: string; staff: boolean; absent: string; cls: string; subject: string; created_at: string; email: string; method: string }[]>([]);
  useEffect(() => {
    (async () => {
      setLoading(true);
      const [subs, staff, teachers] = await Promise.all([
        supabase.from("substitutions").select("id, sub_date, period, substitute_staff_id, substitute_teacher_id, absent_teacher_id, subject, grade, section, created_at, created_by_email, method").gte("sub_date", from).lte("sub_date", to).order("sub_date", { ascending: false }).order("period").limit(5000),
        supabase.from("staff").select("id, full_name"),
        supabase.from("teachers").select("id, full_name"),
      ]);
      const sM = new Map(((staff.data ?? []) as { id: string; full_name: string }[]).map((r) => [r.id, r.full_name]));
      const tM = new Map(((teachers.data ?? []) as { id: string; full_name: string }[]).map((r) => [r.id, r.full_name]));
      setRows((subs.data ?? []).map((r) => ({
        id: r.id, sub_date: r.sub_date, period: r.period,
        sub: r.substitute_staff_id ? sM.get(r.substitute_staff_id) ?? "—" : r.substitute_teacher_id ? tM.get(r.substitute_teacher_id) ?? "—" : "لم يُسند",
        staff: !!r.substitute_staff_id, absent: tM.get(r.absent_teacher_id) ?? "—",
        cls: classLabel(r.grade, r.section), subject: r.subject,
        created_at: r.created_at, email: r.created_by_email || "—", method: r.method,
      })));
      setLoading(false);
    })();
  }, [from, to]);
  const assigned = rows.filter((r) => r.sub !== "لم يُسند");
  return (
    <section className="ds-rise space-y-6">
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-display text-lg">تقرير السند من جدول الانتظار</h2>
        <p className="mt-1 text-xs leading-6 text-muted-foreground">كل حصة سُنِدت، مع تاريخ السند والحساب الذي حفظها وطريقة التوليد. السجلات القديمة قبل هذا التحديث لا تحمل اسم الحساب.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <label className="text-xs text-muted-foreground">من<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <label className="text-xs text-muted-foreground">إلى<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} mt-1`} /></label>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {[["الحصص المسندة", assigned.length, "text-gold"], ["للمعلمين", assigned.filter((r) => !r.staff).length, "text-primary"], ["للهيئة الإدارية", assigned.filter((r) => r.staff).length, "text-gold"], ["بلا بديل", rows.length - assigned.length, "text-destructive"]].map(([l, n, c]) => (
          <div key={l as string} className="rounded-xl border border-border bg-card p-5"><div className="text-xs text-muted-foreground">{l}</div><div className={`mt-2 font-display text-3xl ${c}`}>{ar(n as number)}</div></div>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {loading && <p className="p-6 text-center text-sm text-muted-foreground">جارٍ التحميل…</p>}
        {!loading && rows.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">لا توجد حصص انتظار في هذه الفترة</p>}
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
                {["التاريخ", "الحصة", "الساند", "بدل", "الفصل", "الطريقة", "تاريخ السند", "الحساب"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-3 text-right font-medium">{h}</th>)}
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="whitespace-nowrap px-3 py-3 text-xs">{r.sub_date}</td>
                    <td className="px-3 py-3">{ar(r.period)}</td>
                    <td className="px-3 py-3 font-medium">{r.sub}{r.staff && <span className="ms-1 rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-bold text-gold">إداري</span>}</td>
                    <td className="px-3 py-3">{r.absent}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs">{r.cls}{r.subject ? ` · ${r.subject}` : ""}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs">{methodLabel[r.method] ?? r.method}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs" dir="ltr">{new Date(r.created_at).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</td>
                    <td className="px-3 py-3 text-xs" dir="ltr">{r.email}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

type NotifDetail = { period: number; absent: string; substitute: string; staff: boolean; subject: string; grade: string; section: string };

function SubsNotifs() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<{ id: string; title: string; body: string; created_at: string; created_by_email: string; details: NotifDetail[] }[]>([]);
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("admin_notifications").select("id, title, body, created_at, created_by_email, details").order("created_at", { ascending: false }).limit(200);
      setRows((data ?? []).map((r) => ({ ...r, details: (Array.isArray(r.details) ? r.details : []) as unknown as NotifDetail[] })));
      setLoading(false);
    })();
  }, []);
  return (
    <section className="ds-rise space-y-4">
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-display text-lg">إشعارات جدول الانتظار</h2>
        <p className="mt-1 text-xs leading-6 text-muted-foreground">يُسجَّل إشعار تلقائيًا عند كل حفظ لتوليد الانتظار بعدالة أو التوليد اليدوي، مع تفاصيل كل حصة والساند.</p>
      </div>
      {loading && <p className="p-6 text-center text-sm text-muted-foreground">جارٍ التحميل…</p>}
      {!loading && rows.length === 0 && <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">لا توجد إشعارات بعد</p>}
      {rows.map((n) => (
        <article key={n.id} className="rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b className="text-sm text-primary">{n.title}</b>
            <span className="text-[11px] text-muted-foreground" dir="ltr">{new Date(n.created_at).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}{n.created_by_email ? ` · ${n.created_by_email}` : ""}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{n.body}</p>
          {n.details.length > 0 && (
            <ul className="mt-3 divide-y divide-border rounded-lg border border-border text-xs">
              {n.details.map((d, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <span className="inline-grid h-6 w-6 place-items-center rounded-full border border-gold/50 text-gold">{ar(d.period)}</span>
                  <b>{d.substitute}</b>{d.staff && <span className="rounded-full bg-gold/15 px-2 text-[10px] font-bold text-gold">إداري</span>}
                  <span className="text-muted-foreground">بدل {d.absent} · {classLabel(d.grade, d.section)}{d.subject ? ` · ${d.subject}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}
    </section>
  );
}

type FRow = { tbl: "teacher_absences" | "staff_absences"; id: string; teacher_id: string; absence_date: string; excused: boolean; excuse_note: string | null; accountability_done: boolean; leave_uploaded: boolean };
function AbsenceFollowup({ teachers, initialDate = '' }: { teachers: Teacher[]; initialDate?: string }) {
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [filter, setFilter] = useState<FollowupFilter>('all');
  const [decisions, setDecisions] = useState<FollowupDecision[]>([]);
  const [loadError, setLoadError] = useState(false);
  const deductedKeys = useMemo(() => deductedAbsenceKeys(decisions), [decisions]);
  const [leaveForm, setLeaveForm] = useState<{ row: FRow; type: string; note: string } | null>(null);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [rows, setRows] = useState<FRow[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const names = useMemo(() => Object.fromEntries(teachers.map((t) => [t.id, t.full_name])), [teachers]);
  useEffect(() => {
    const cols = "id, teacher_id, absence_date, excused, excuse_note, accountability_done, leave_uploaded";
    Promise.all([
      supabase.from("teacher_absences").select(cols).gte("absence_date", selectedDate || yStart(CUR_YEAR)).lte("absence_date", selectedDate || yEnd(CUR_YEAR)).limit(5000),
      supabase.from("staff_absences").select(cols).gte("absence_date", selectedDate || yStart(CUR_YEAR)).lte("absence_date", selectedDate || yEnd(CUR_YEAR)).limit(5000),
      supabase.from("absence_deduction_decisions").select("person_id,is_staff,absence_dates").limit(5000),
    ]).then(([a, b, d]) => {
      if (a.error || b.error || d.error) { setLoadError(true); setLoading(false); return; }
      setDecisions(d.data ?? []);
      const all: FRow[] = [...(a.data ?? []).map((r) => ({ ...r, tbl: "teacher_absences" as const })), ...(b.data ?? []).map((r) => ({ ...r, tbl: "staff_absences" as const }))];
      all.sort((x, y) => y.absence_date.localeCompare(x.absence_date));
      setRows(all); setLoading(false);
    });
  }, [selectedDate]);
  const [manual, setManual] = useState<Record<string, string>>({});
  const save = async (r: FRow, patch: Partial<FRow>) => {
    setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, ...patch } : x)));
    const { tbl: _t, id: _i, ...upd } = patch as FRow;
    const { error } = await supabase.from(r.tbl).update(upd as never).eq("id", r.id);
    if (error) { alert("تعذّر الحفظ"); setRows((rs) => rs.map((x) => (x.id === r.id ? r : x))); return false; }
    return true;
  };
  const toggle = async (r: FRow, k: "accountability_done" | "leave_uploaded") => {
    const v = !r[k];
    if (k === "accountability_done") return save(r, { accountability_done: v });
    if (v) { setLeaveForm({ row: r, type: LEAVE_TYPES.includes(r.excuse_note ?? "") ? r.excuse_note ?? "" : r.excuse_note ? "manual" : "", note: r.excuse_note ?? "" }); return; }
    // إلغاء رفع الإجازة لا يلغي عذر الدورة التدريبية.
    return save(r, v ? { leave_uploaded: true, excused: true } : { leave_uploaded: false, ...(isTrainingAbsence(r) ? trainingAbsencePatch(true) : trainingAbsencePatch(false)) });
  };
  const setType = (r: FRow, note: string | null) => save(r, { excuse_note: note });
  const list = rows.filter((r) => matchesFollowup(r, filter, deductedKeys) && (!q || (names[r.teacher_id] ?? "").includes(q)));
  const dayName = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("ar-SA", { weekday: "long" });
  const hijri = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" });
  const count = (value: FollowupFilter) => countedAbsences(rows).filter(r => matchesFollowup(r, value, deductedKeys)).length;
  const summaries: { value: FollowupFilter; label: string }[] = [{ value: 'all', label: 'إجمالي الغيابات' }, { value: 'accountability', label: 'مساءلة غير منجزة' }, { value: 'leave', label: 'إجازة لم تُرفع' }, { value: 'uploaded', label: 'تم رفع الإجازة' }, { value: 'deducted', label: 'تم الحسم' }];
  return (
    <div className="grid gap-4">
      {selectedDate && <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">متابعة غياب يوم {selectedDate}</h2><Button variant="outline" onClick={() => { setLoading(true); setLoadError(false); setSelectedDate(''); }}>عرض متابعة العام الحالي</Button></div>}
      {leaveForm && <div role="dialog" aria-modal="true" aria-label="تحديد نوع الإجازة" className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/50 p-4"><div className="w-full max-w-md space-y-4 rounded-lg border border-border bg-card p-5"><h2 className="font-display text-xl">تحديد نوع الإجازة</h2><p className="text-sm">{names[leaveForm.row.teacher_id]} · {leaveForm.row.absence_date}</p><select aria-label="نوع الإجازة" value={leaveForm.type} onChange={e => setLeaveForm({ ...leaveForm, type: e.target.value })} className={inputCls}><option value="">اختر نوع الإجازة</option>{LEAVE_TYPES.map(type => <option key={type}>{type}</option>)}<option value="manual">كتابة يدوية</option></select>{leaveForm.type === "manual" && <input aria-label="نوع الإجازة يدويًا" value={leaveForm.note} onChange={e => setLeaveForm({ ...leaveForm, note: e.target.value })} className={inputCls} placeholder="اكتب نوع الإجازة" />}<div className="flex gap-2"><Button disabled={leaveBusy || !leaveForm.type || (leaveForm.type === "manual" && !leaveForm.note.trim())} onClick={async () => { setLeaveBusy(true); const ok = await save(leaveForm.row, { leave_uploaded: true, excused: true, excuse_note: leaveForm.type === "manual" ? leaveForm.note.trim() : leaveForm.type }); setLeaveBusy(false); if (ok) setLeaveForm(null); }}>تأكيد رفع الإجازة</Button><Button variant="outline" disabled={leaveBusy} onClick={() => setLeaveForm(null)}>إلغاء</Button></div></div></div>}
      <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-3 lg:grid-cols-5">
        {summaries.map(s => <StatCard key={s.value} asChild label={s.label} value={count(s.value)}><Button variant="ghost" disabled={loading || loadError} aria-pressed={filter === s.value} onClick={() => { setFilter(s.value); setQ(''); }}><StatCardContent label={s.label} value={count(s.value)} icon={<Clock />} /></Button></StatCard>)}
      </div>
      {filter !== 'all' && <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{summaries.find(s => s.value === filter)?.label}</h3><Button variant="ghost" size="sm" onClick={() => setFilter('all')}>عرض الجميع</Button></div>}
      <div className="relative"><Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم" className="h-11 w-full rounded-xl border border-border bg-card pr-9 pl-3 text-sm" /></div>
      {loadError ? <p role="alert" className="text-sm text-destructive">تعذّر تحميل متابعة الغياب وقرارات الحسم. أعد فتح المتابعة.</p> : loading ? <p className="text-center text-sm text-muted-foreground">جارٍ التحميل…</p> : list.length === 0 ? <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">لا توجد حالات مطابقة.</p> : (
        <div>
          {[...new Set(list.map(r => r.absence_date))].map(date => <section key={date}>
            <div className="record-day"><span>{dayName(date)} — {hijri(date)} — {date}</span><span className="record-day-count">{ar(list.filter(r => r.absence_date === date).length)}</span></div>
            <div className="person-list">{list.filter(r => r.absence_date === date).map(r => (
            <RecordRow key={r.id} name={names[r.teacher_id] ?? "—"} role={teachers.find(t => t.id === r.teacher_id)?.specialization} tone={r.tbl === "staff_absences" ? "gold" : "royal"} status={isTrainingAbsence(r) ? "present" : "absent"} statusLabel={isTrainingAbsence(r) ? "حاضر — دورة تدريبية" : r.excused ? <>بعذر{r.excuse_note ? `: ${r.excuse_note}` : ""}</> : "غائب"} time={`${dayName(r.absence_date)} — ${hijri(r.absence_date)} — ${r.absence_date}`}>
              {isTrainingAbsence(r) ? <span className="text-sm font-medium text-primary">حاضر — دورة تدريبية (لا تلزم مساءلة)</span> : r.leave_uploaded && !r.accountability_done
                ? <button disabled title="رُفعت الإجازة فلا تلزم المساءلة" className="cursor-not-allowed rounded-xl border border-border bg-muted px-4 py-2 text-sm font-medium text-muted-foreground line-through opacity-60">عمل المساءلة — لا تلزم</button>
                : <button onClick={() => toggle(r, "accountability_done")} className={`rounded-xl px-4 py-2 text-sm font-medium transition ${r.accountability_done ? "bg-primary text-primary-foreground" : "border border-destructive/40 bg-destructive/5 text-destructive"}`}>{r.accountability_done ? "✓ تم عمل المساءلة" : "عمل المساءلة"}</button>}
              {isDeductedAbsence(r, deductedKeys) ? <span className="text-sm font-semibold text-primary">✓ تم الحسم</span> : <Button variant={r.leave_uploaded ? "default" : "outline"} onClick={() => toggle(r, "leave_uploaded")}>{r.leave_uploaded ? "✓ تم رفع الإجازة" : "لم يتم رفع الإجازة"}</Button>}
              {!isDeductedAbsence(r, deductedKeys) && <div className="sm:col-span-3"><Button type="button" size="sm" variant={isTrainingAbsence(r) ? "default" : "outline"} aria-pressed={isTrainingAbsence(r)} onClick={() => save(r, trainingAbsencePatch(!isTrainingAbsence(r)))}>لديه دورة تدريبية</Button></div>}
              {!isDeductedAbsence(r, deductedKeys) && r.leave_uploaded && (() => {
                const isManual = r.id in manual || (!!r.excuse_note && !LEAVE_TYPES.includes(r.excuse_note));
                return (
                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 sm:col-span-3">
                    <span className="text-xs text-muted-foreground">نوع العذر:</span>
                    {LEAVE_TYPES.map((t) => <Button size="sm" variant={r.excuse_note === t ? "default" : "outline"} key={t} onClick={() => { setManual(({ [r.id]: _, ...m }) => m); setType(r, t); }}>{t.replace("إجازة ", "")}</Button>)}
                    <Button size="sm" variant={isManual ? "default" : "outline"} onClick={() => setManual((m) => ({ ...m, [r.id]: isManual ? (r.excuse_note ?? "") : "" }))}>كتابة يدوية</Button>
                    {isManual && <input value={manual[r.id] ?? r.excuse_note ?? ""} onChange={(e) => setManual((m) => ({ ...m, [r.id]: e.target.value }))} onBlur={(e) => setType(r, e.target.value.trim() || null)} placeholder="اكتب سبب العذر" className="h-8 min-w-48 flex-1 rounded-lg border border-border bg-background px-2 text-xs" />}
                  </div>
                );
              })()}
            </RecordRow>
          ))}</div></section>)}
        </div>
      )}
    </div>
  );
}
