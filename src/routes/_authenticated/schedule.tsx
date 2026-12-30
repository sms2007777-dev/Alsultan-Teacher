import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { escapeHtml } from "@/lib/html-escape";
import { DayOffBanner } from "@/hooks/use-school-day-off";
import { ClassTimetables } from "@/components/class-timetables";
import { TimetableNotifications } from "@/components/timetable-notifications";
import { MergedClassRotation } from "@/components/merged-class-rotation";
import { saveTimetable, normalizeClass, timetableClassKey } from "@/lib/school-timetable";
import { Button } from "@/components/ui/button";
import { printPage } from "@/lib/print";
import { appreciation } from "@/lib/appreciation";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownUp, ArrowRight, BarChart3, Search, CalendarClock, FileUp, Printer, Sparkles, Trash2, UserCog, UserMinus, Wand2, X, Save, Loader2, Ban, Send, MessageCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { IconSchedule } from "@/components/sultan-icons";
import moeLogo from "@/assets/moe-official-logo.png";
import { PrintHeader } from "@/components/print-header";
import { extractSchedule, type ExtractedSlot } from "@/lib/schedule-import.functions";
import { syncClassPeriods } from "@/lib/class-sync";
import { fetchSemesterRange } from "@/lib/school-weeks";
import { classLabel, DAYS, PERIODS, ar, compareClasses, matchTeacher, pdfToImages, schoolDay, toneFor } from "@/lib/schedule-utils";
import { fetchAllRows } from "@/lib/fetch-all";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/schedule")({
  head: () => ({
    meta: [
      { title: "الجدول المدرسي | منصة السلطان المدرسية" },
      { name: "description", content: "جداول الفصول والمعلمين وجدول الانتظار ومداورة الفصول المدموجة مع سجل يومي واقتراحات عادلة." },
      { property: "og:title", content: "الجدول المدرسي | منصة السلطان المدرسية" },
      { property: "og:description", content: "جداول الفصول والمعلمين والانتظار ومداورة عادلة للفصول المدموجة بسجل يومي محفوظ." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SchedulePage,
});

export type ScheduleTeacher = { id: string; full_name: string; specialization: string; no_substitution?: boolean; phone?: string };
export type ScheduleSlot = { id?: string | undefined; teacher_id: string; day: number; period: number; subject: string; grade: string; section: string };
type Teacher = ScheduleTeacher;
type Slot = ScheduleSlot;
type Sub = { absent_teacher_id: string; period: number; substitute_teacher_id: string | null; substitute_staff_id?: string | null; subject: string; grade: string; section: string };
type SubExclusion = { id: string; absent_teacher_id: string; period: number };

const coll = new Intl.Collator("ar-SA", { sensitivity: "base" });
const today = () => new Date().toLocaleDateString("en-CA");
const inputCls = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";
const hijri = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" });
const miladi = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("ar-SA-u-ca-gregory", { day: "numeric", month: "long", year: "numeric" });
const dayLine = (d: string) => `${schoolDay(d) !== null ? DAYS[schoolDay(d) as number] : "عطلة نهاية الأسبوع"} · ${hijri(d)} · ${miladi(d)}`;

function SchedulePage() {
  const { isAdmin, isTeacher, isStaff, user } = Route.useRouteContext();
  const [tab, setTab] = useState<"teacher" | "classes" | "subs" | "load" | "rotation">("teacher");
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const tabs: ReadonlyArray<readonly ["teacher" | "classes" | "subs" | "load" | "rotation", string, typeof CalendarClock]> = isAdmin
    ? [["teacher", "جداول المعلمين", CalendarClock], ["classes", "جداول الفصول", CalendarClock], ["subs", "جدول الانتظار", UserMinus], ["rotation", "مداورة الفصول المدموجة", ArrowDownUp], ["load", "خريطة توزيع الأنصبة", BarChart3]]
    : [["teacher", "حصص المدرسة", CalendarClock], ["subs", "جدول الانتظار", UserMinus]];

  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  async function loadAll() {
    setLoading(true);
    try {
      setLoadError("");
      if (isAdmin) {
        const [t, sl] = await Promise.all([
          fetchAllRows<Teacher>((f, to) => supabase.from("teachers").select("id, full_name, specialization, no_substitution, phone").range(f, to) as never),
          fetchAllRows<Slot>((f, to) => supabase.from("teacher_schedule").select("id, teacher_id, day, period, subject, grade, section").range(f, to) as never),
        ]);
        setTeachers([...t].sort((a, b) => coll.compare(a.full_name, b.full_name)));
        setSlots(sl);
      } else if (isTeacher) {
        // المعلم: سجله وحصصه فقط، بلا أرقام جوالات الزملاء وبلا الاعتماد على RLS وحدها
        const uid = user.id;
        const { data: me, error: meErr } = await supabase.from("teachers").select("id, full_name, specialization, no_substitution").eq("user_id", uid).maybeSingle();
        if (meErr) throw new Error(meErr.message);
        setTeachers(me ? [me as Teacher] : []);
        setSlots(me ? await fetchAllRows<Slot>((f, to) => supabase.from("teacher_schedule").select("id, teacher_id, day, period, subject, grade, section").eq("teacher_id", me.id).range(f, to) as never) : []);
      } else {
        // هيئة إدارية: عدّادات الترويسة فقط، بلا بيانات معلمين أو جوالات
        setTeachers([]);
        setSlots(await fetchAllRows<Slot>((f, to) => supabase.from("teacher_schedule").select("id, teacher_id, day, period, subject, grade, section").range(f, to) as never));
      }
    } catch (e) {
      console.error("schedule load failed", e);
      setLoadError("تعذّر تحميل بيانات الجدول؛ حدّث الصفحة، وإن استمرت المشكلة أبلغ الإدارة.");
      toast.error("تعذّر تحميل بيانات الجدول");
    } finally { setLoading(false); }
  }
  useEffect(() => { loadAll(); }, []);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <style>{`@media print{
        @page{size:A4 landscape;margin:8mm}
        html,body{width:100%!important;height:auto!important;min-height:0!important;background:var(--print-paper)!important;overflow:visible!important}
        body{font-size:9px;color:var(--print-ink)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .no-print{display:none!important}
        .print-only{display:block!important}
        main{display:block!important;width:100%!important;max-width:none!important;margin:0!important;padding:0!important}
        main>div,.schedule-print-layout{display:block!important;width:100%!important;max-width:none!important}
        .schedule-print-page{display:block!important;width:100%!important;max-width:100%!important;border:1px solid var(--print-rule)!important;background:var(--print-paper)!important;color:var(--print-ink)!important;padding:5mm!important;box-sizing:border-box!important;break-inside:avoid!important;page-break-inside:avoid!important}
        .schedule-print-head{margin:0 0 3mm!important;padding-bottom:2mm!important;border-bottom:1px solid var(--print-rule)!important}
        .schedule-print-head img{height:72px!important;width:auto!important;max-width:150px!important}
        .schedule-print-head h2{margin:1mm 0 0!important;font-size:13px!important;line-height:16px!important}
        .schedule-print-head p{margin:0!important;font-size:8px!important;line-height:11px!important}
        .schedule-print-head .ph-sub{font-size:10.5px!important;font-weight:800!important;line-height:14px!important;color:var(--royal-700)!important}
        .schedule-print-grid{width:100%!important;max-width:100%!important;overflow:visible!important;border:0!important;border-radius:0!important;background:var(--print-paper)!important;box-shadow:none!important}
        .schedule-print-grid table{width:100%!important;max-width:100%!important;min-width:0!important;table-layout:fixed!important;border-collapse:collapse!important;border-spacing:0!important;padding:0!important;font-size:8px!important}
        .schedule-print-grid th,.schedule-print-grid td{border:1px solid var(--border)!important;padding:1.5mm 1mm!important;overflow:hidden!important;overflow-wrap:anywhere!important;word-break:normal!important;vertical-align:middle!important}
        .schedule-print-grid thead th:first-child{width:14%!important}
        .schedule-print-grid thead th:last-child{width:6%!important}
        .schedule-print-grid thead span{height:auto!important;width:auto!important;border:0!important;font-size:8px!important}
        .schedule-print-grid tbody th{padding:1.5mm 1mm!important;border-radius:0!important}
        .schedule-print-grid tbody td>div,.schedule-print-grid tbody td>button{height:11mm!important;min-height:0!important;border:0!important;border-radius:0!important;padding:0.5mm!important}
        .schedule-print-grid tbody td span{display:block!important;max-width:100%!important;font-size:7.5px!important;line-height:10px!important;white-space:normal!important;overflow-wrap:anywhere!important}
        .schedule-print-sign{margin-top:4mm!important}
        .schedule-print-sign>div{font-size:8.5px!important}
        .schedule-print-sign .signature-line{margin-top:7mm!important;width:42mm!important}
        .substitution-print-table{width:100%!important;max-width:100%!important;overflow:visible!important;border-radius:0!important;background:var(--print-paper)!important}
        .substitution-print-table table{width:100%!important;min-width:0!important;table-layout:fixed!important;border-collapse:collapse!important;font-size:8.5px!important}
        .substitution-print-table th,.substitution-print-table td{border:1px solid var(--print-rule)!important;padding:2mm!important;white-space:normal!important;overflow-wrap:anywhere!important;vertical-align:middle!important}
        .substitution-print-table th:nth-child(1){width:21%!important}.substitution-print-table th:nth-child(2){width:14%!important}.substitution-print-table th:nth-child(3){width:8%!important}.substitution-print-table th:nth-child(4){width:18%!important}.substitution-print-table th:nth-child(5){width:23%!important}.substitution-print-table th:nth-child(6){width:16%!important}
        .substitution-print-table .sub-period-badge{color:var(--print-ink)!important;border-color:var(--print-ink)!important;font-weight:800!important}
      }`}</style>
      <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-5 sm:px-8">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الرئيسية <span className="mx-1">/</span> <span className="font-medium text-foreground">الجدول المدرسي</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 pb-16 pt-8 sm:px-8">
        <div className="no-print ds-rise mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="ds-glyph"><IconSchedule className="h-6 w-6" /></div>
            <div>
              <h1 className="font-display text-3xl">الجدول المدرسي</h1>
              <p className="mt-1 text-sm text-muted-foreground">{loading ? "جارٍ تحميل الجدول…" : isTeacher && !isAdmin ? <>جدولك الأسبوعي · {ar(slots.length)} حصة</> : <>{ar(new Set(slots.map((s) => s.teacher_id)).size)} معلم بجداول · {ar(slots.length)} حصة أسبوعيًا</>}</p>
            </div>
          </div>
          <div className="flex items-center gap-2"><TimetableNotifications />{isAdmin && <Link to="/schedule/builder" search={{ s: "home" }} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground"><Wand2 className="h-4 w-4" />بناء الجدول الدراسي لعام جديد</Link>}</div>
          {(isAdmin || (isStaff && !isTeacher)) && (
            <FunctionGrid label="وظائف الجدول المدرسي" className="basis-full">
              {tabs.map(([k, l, I]) => (
                <FunctionCard key={k} onClick={() => setTab(k)} active={tab === k}><I className="h-4 w-4" />{l}</FunctionCard>
              ))}
            </FunctionGrid>
          )}
        </div>
        {loadError && <p role="alert" className="no-print mb-4 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm font-bold text-destructive">{loadError}</p>}
        {loading && !(isStaff && !isTeacher && !isAdmin) ? (
          <div role="status" aria-label="جارٍ تحميل جدولك" className="no-print space-y-4">
            <p className="text-sm font-bold text-muted-foreground">جارٍ تحميل جدولك…</p>
            <div className="overflow-hidden rounded-2xl border border-border bg-card p-4">
              <div className="mb-3 h-6 w-40 animate-pulse rounded bg-muted" />
              <div className="grid grid-cols-7 gap-2">{Array.from({ length: 35 }).map((_, i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-muted/70" />)}</div>
            </div>
          </div>
        ) : isStaff && !isTeacher && !isAdmin ? <StaffScheduleView tab={tab === "rotation" ? "teacher" : tab} />
          : !isAdmin ? <TeacherSelfView teachers={teachers} slots={slots} />
          : tab === "teacher" ? <TeacherTab teachers={teachers} slots={slots} reload={loadAll} />
          : tab === "classes" ? <ClassTab teachers={teachers} slots={slots} reload={loadAll} />
          : tab === "load" ? <WorkloadTab teachers={teachers} slots={slots} />
          : tab === "rotation" ? <Suspense fallback={<p className="p-8 text-center text-muted-foreground">جارٍ تحميل سجل المداورة…</p>}><MergedClassRotation /></Suspense>
          : <SubsTab teachers={teachers} slots={slots} reload={loadAll} />}
      </main>
    </div>
  );
}

function StaffScheduleView({ tab }: { tab: "teacher" | "classes" | "subs" | "load" }) {
  const [date, setDate] = useState(today());
  const [rows, setRows] = useState<Array<{ id?: string; period: number; teacher?: string; absent_teacher?: string; substitute?: string | null; subject: string; grade: string; section: string }>>([]);
  const [staffLoading, setStaffLoading] = useState(true);
  useEffect(() => {
    setStaffLoading(true);
    const d = new Date(date + "T12:00:00");
    const day = schoolDay(date) ?? 0;
    if (d.getDay() > 4) { setRows([]); setStaffLoading(false); return; }
    Promise.resolve(supabase.rpc("staff_school_schedule", { _day: day, _date: date })).then(({ data }) => {
      const x = data as { schedule?: typeof rows; substitutions?: typeof rows } | null;
      setRows(tab === "subs" ? x?.substitutions ?? [] : x?.schedule ?? []);
    }).finally(() => setStaffLoading(false));
  }, [date, tab]);
  return (
    <section className="space-y-4">
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="font-display text-2xl">{tab === "subs" ? "جدول الانتظار" : "حصص المدرسة"}</h2><p className="mt-1 text-sm text-muted-foreground">عرض فقط حسب اليوم المحدد</p></div>
        <label className="text-xs text-muted-foreground">التاريخ<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} mt-1 w-44`} /></label>
        <div className="basis-full"><DayOffBanner date={date} note="لا يُسمح بالإدخال في أيام الإجازات حسب التقويم المدرسي." /></div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[680px] text-sm"><thead className="bg-muted/50 text-muted-foreground"><tr><th className="p-3 text-right">الحصة</th><th className="p-3 text-right">{tab === "subs" ? "المعلم الغائب" : "المعلم"}</th><th className="p-3 text-right">الصف</th><th className="p-3 text-right">المادة</th>{tab === "subs" && <th className="p-3 text-right">المنتظر</th>}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={r.id ?? `${r.period}-${i}`} className="border-t border-border"><td className="p-3 font-bold text-primary">{ar(r.period)}</td><td className="p-3">{tab === "subs" ? r.absent_teacher : r.teacher}</td><td className="p-3">{classLabel(r.grade, r.section)}</td><td className="p-3">{r.subject}</td>{tab === "subs" && <td className="p-3 font-bold">{r.substitute ?? "لم يُسند"}</td>}</tr>)}</tbody></table>
        {staffLoading ? <p role="status" className="p-8 text-center text-sm text-muted-foreground">جارٍ تحميل حصص اليوم…</p> : !rows.length && <p className="p-8 text-center text-sm text-muted-foreground">لا توجد بيانات في هذا اليوم.</p>}
      </div>
    </section>
  );
}

/* ---------------- Workload map ---------------- */
function WorkloadTab({ teachers, slots }: { teachers: Teacher[]; slots: Slot[] }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"name" | "load">("name");
  const [spec, setSpec] = useState("");
  const MAX = DAYS.length * PERIODS.length;

  const rows = useMemo(() => {
    const byT = new Map<string, Slot[]>();
    slots.forEach((s) => { const a = byT.get(s.teacher_id); if (a) a.push(s); else byT.set(s.teacher_id, [s]); });
    return teachers.map((t) => {
      const mine = byT.get(t.id) ?? [];
      const subj = new Map<string, Map<string, { grade: string; section: string; n: number }>>();
      mine.forEach((s) => {
        const sub = (s.subject || "—").trim() || "—";
        const cl = classLabel(s.grade, s.section) || "—";
        const m = subj.get(sub) ?? new Map();
        const c = m.get(cl) ?? { grade: s.grade, section: s.section, n: 0 };
        c.n += 1; m.set(cl, c); subj.set(sub, m);
      });
      const groups = [...subj.entries()].map(([subject, m]) => {
        const classes = [...m.entries()].map(([label, v]) => ({ label, n: v.n, g: v.grade, s: v.section }))
          .sort((a, b) => compareClasses({ grade: a.g, section: a.s }, { grade: b.g, section: b.s }));
        return { subject, classes, total: classes.reduce((x, c) => x + c.n, 0) };
      }).sort((a, b) => b.total - a.total);
      const classSet = new Set(groups.flatMap((g) => g.classes.map((c) => c.label)));
      return { t, total: mine.length, classCount: classSet.size, groups };
    });
  }, [teachers, slots]);

  const specs = useMemo(() => [...new Set(teachers.map((t) => t.specialization).filter(Boolean))].sort(coll.compare), [teachers]);
  const shown = useMemo(() => {
    const n = q.trim();
    const f = rows.filter((r) => (!n || r.t.full_name.includes(n) || r.groups.some((g) => g.subject.includes(n) || g.classes.some((c) => c.label.includes(n)))) && (!spec || r.t.specialization === spec));
    return [...f].sort((a, b) => sort === "load" ? b.total - a.total || coll.compare(a.t.full_name, b.t.full_name) : coll.compare(a.t.full_name, b.t.full_name));
  }, [rows, q, sort, spec]);

  const withLoad = rows.filter((r) => r.total > 0);
  const totalPeriods = withLoad.reduce((x, r) => x + r.total, 0);
  const avg = withLoad.length ? totalPeriods / withLoad.length : 0;
  const top = withLoad.reduce<typeof rows[number] | null>((m, r) => (!m || r.total > m.total ? r : m), null);
  const low = withLoad.reduce<typeof rows[number] | null>((m, r) => (!m || r.total < m.total ? r : m), null);
  const noLoad = rows.length - withLoad.length;
  const barTone = (n: number) => n === 0 ? "bg-muted-foreground/30" : n > avg * 1.25 ? "bg-destructive" : n < avg * 0.75 ? "bg-gold" : "bg-primary";

  return (
    <div className="space-y-5">
      <style>{`@media print{
        *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .schedule-print-page.wl-page{border:0!important;padding:0!important;break-inside:auto!important;page-break-inside:auto!important}
        .wl-page .wl-grid{display:block!important;column-count:3!important;column-gap:2.5mm!important;column-fill:balance!important;orphans:1;widows:1}
        .wl-page .wl-grid>.wl-card{display:inline-block!important;width:100%!important;vertical-align:top!important;margin:0 0 2.5mm!important;box-sizing:border-box!important}
        .wl-card,.wl-card *{font-family:inherit!important;font-variant-numeric:tabular-nums!important;direction:rtl}
        .wl-card{break-inside:avoid!important;page-break-inside:avoid!important;-webkit-column-break-inside:avoid!important;overflow:hidden!important;border:1px solid var(--print-rule)!important;border-right:2.5px solid var(--print-ink)!important;border-radius:1.5mm!important;box-shadow:none!important;transform:none!important;background:var(--print-paper)!important;color:var(--print-ink)!important}
        .wl-head{background:var(--royal-100)!important;color:var(--print-ink)!important;border-bottom:1px solid var(--print-rule)!important;padding:1.4mm 2mm!important;gap:1.5mm!important;break-after:avoid!important}
        .wl-head .wl-idx{background:var(--print-paper)!important;border:1px solid var(--print-rule)!important;color:var(--print-ink)!important;width:5mm!important;height:5mm!important;font-size:7px!important}
        .wl-name{font-size:9.5px!important;line-height:12px!important;font-weight:800!important;white-space:normal!important;overflow:visible!important;text-overflow:clip!important;color:var(--print-ink)!important}
        .wl-spec{font-size:7.5px!important;line-height:10px!important;opacity:1!important;white-space:normal!important;color:var(--print-rule)!important}
        .wl-total{background:var(--print-ink)!important;border:1px solid var(--print-ink)!important;color:var(--print-paper)!important;padding:0.8mm 2mm!important;border-radius:1.2mm!important;min-width:9mm!important}
        .wl-total div{color:var(--print-paper)!important}
        .wl-total div:first-child{font-size:12px!important;font-weight:800!important}.wl-total div:last-child{font-size:6.5px!important}
        .wl-body{padding:1.6mm 2mm!important}.wl-body>*+*{margin-top:1.4mm!important}
        .wl-sub{padding-top:1.4mm!important;border-top:1px dashed var(--print-rule)!important}
        .wl-sub:first-child{border-top:0!important;padding-top:0!important}
        .wl-sub>div:first-child{margin-bottom:1mm!important}
        .wl-sub h4{font-size:8.5px!important;line-height:11px!important;font-weight:800!important;color:var(--print-ink)!important}.wl-sub h4 span:first-child{background:var(--print-ink)!important;height:3mm!important}
        .wl-sub h4 span:last-child{white-space:normal!important;overflow:visible!important}
        .wl-subtotal{font-size:7.5px!important;font-weight:800!important;color:var(--print-ink)!important;border:1px solid var(--print-rule)!important;border-radius:1mm!important;padding:0 1.2mm!important;background:var(--royal-100)!important}
        .wl-classes{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:0.8mm!important}
        .wl-chip{height:5mm!important;box-sizing:border-box!important;border:1px solid var(--border)!important;background:var(--print-paper)!important;color:var(--print-ink)!important;padding:0 0.6mm 0 1.2mm!important;border-radius:1mm!important;gap:0.6mm!important}
        .wl-chip span:first-child{font-size:7.5px!important;line-height:9px!important;white-space:nowrap!important}
        .wl-n{min-width:3.6mm!important;text-align:center!important;background:var(--royal-100)!important;border:1px solid var(--print-rule)!important;color:var(--print-ink)!important;font-size:7.5px!important;line-height:9px!important;padding:0 0.6mm!important}
        .wl-foot{background:var(--print-paper)!important;border-top:1px solid var(--border)!important;padding:0.8mm 2mm!important;font-size:7px!important;color:var(--print-rule)!important}
        .wl-bar{display:none!important}
        .wl-total-row{border:1px solid var(--print-rule)!important;background:var(--royal-100)!important;color:var(--print-ink)!important;font-size:9px!important;padding:1.5mm 3mm!important;margin-top:1mm!important;break-inside:avoid!important}
        .wl-total-row span{color:var(--print-ink)!important}
      }`}</style>

      <div className="no-print grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["المعلمون بجداول", ar(withLoad.length), noLoad ? `${ar(noLoad)} بلا حصص` : "الكل مسند"],
          ["إجمالي الحصص", ar(totalPeriods), "أسبوعيًا"],
          ["متوسط النصاب", ar(Math.round(avg * 10) / 10), "حصة لكل معلم"],
          ["أعلى / أدنى نصاب", `${ar(top?.total ?? 0)} / ${ar(low?.total ?? 0)}`, top && low ? `${top.t.full_name.split(" ")[0]} · ${low.t.full_name.split(" ")[0]}` : "—"],
        ].map(([l, v, sub]) => (
          <div key={l} className="rounded-xl border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">{l}</div>
            <div className="mt-1 font-display text-2xl text-primary">{v}</div>
            <div className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</div>
          </div>
        ))}
      </div>

      <div className="no-print flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالمعلم أو المادة أو الفصل…" className={`${inputCls} pr-9`} />
        </div>
        <select value={spec} onChange={(e) => setSpec(e.target.value)} className={`${inputCls} !w-auto min-w-[160px]`}>
          <option value="">كل التخصصات</option>
          {specs.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <div className="inline-flex rounded-lg border border-border bg-card p-1">
          {([["name", "أبجديًا"], ["load", "الأعلى نصابًا"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setSort(k)} className={`h-8 rounded-md px-3 text-xs font-bold transition ${sort === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-primary"}`}>{l}</button>
          ))}
        </div>
        <button onClick={() => printPage()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-bold text-primary hover:border-gold"><Printer className="h-4 w-4" />طباعة</button>
      </div>

      <div className="schedule-print-page wl-page">
        <PrintHead title="خريطة توزيع الأنصبة" sub={`${ar(withLoad.length)} معلم · ${ar(totalPeriods)} حصة أسبوعيًا · متوسط النصاب ${ar(Math.round(avg * 10) / 10)}`} />
        {shown.length === 0 && <div className="rounded-xl border border-border bg-card p-8 text-center text-muted-foreground">لا توجد نتائج</div>}
        <div className="wl-grid grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((r, i) => {
            const pct = Math.min(100, (r.total / MAX) * 100);
            return (
              <article key={r.t.id} className="wl-card overflow-hidden rounded-xl border border-border border-r-4 border-r-gold bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <header className="wl-head flex items-center justify-between gap-3 bg-primary px-4 py-3 text-primary-foreground">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="wl-idx grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-foreground/15 text-xs font-bold">{ar(i + 1)}</span>
                    <div className="min-w-0">
                      <h3 className="wl-name truncate text-base font-bold leading-tight">{r.t.full_name}</h3>
                      <div className="wl-spec truncate text-xs opacity-80">{r.t.specialization || "—"}</div>
                    </div>
                  </div>
                  <div className="wl-total shrink-0 rounded-lg bg-gold px-3 py-1 text-center text-primary">
                    <div className="font-display text-xl font-bold leading-none">{ar(r.total)}</div>
                    <div className="mt-0.5 text-[10px] font-bold leading-none">حصة</div>
                  </div>
                </header>

                <div className="wl-body space-y-3 p-4">
                  {r.groups.length === 0 ? <p className="text-xs text-muted-foreground">لا توجد حصص مسندة في الجدول</p> : r.groups.map((g, gi) => (
                    <section key={g.subject} className={gi > 0 ? "wl-sub border-t border-border pt-3" : "wl-sub"}>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h4 className="flex min-w-0 items-center gap-2 text-sm font-bold text-primary">
                          <span className="h-4 w-1 shrink-0 rounded-full bg-primary" />
                          <span className="truncate">{g.subject}</span>
                        </h4>
                        <span className="wl-subtotal shrink-0 text-xs text-muted-foreground">{ar(g.total)} حصة</span>
                      </div>
                      <div className="wl-classes grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {g.classes.map((c) => (
                          <div key={c.label} className="wl-chip flex items-center justify-between gap-1 rounded-md border border-border bg-muted/40 px-2 py-1.5">
                            <span className="truncate text-sm">{c.label}</span>
                            <span className={`wl-n shrink-0 rounded border px-1.5 text-xs font-bold ${toneFor(g.subject)}`}>{ar(c.n)}</span>
                          </div>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>

                <footer className="wl-foot flex items-center justify-between gap-3 border-t border-border bg-muted/40 px-4 py-2 text-[11px] font-medium text-muted-foreground">
                  <span>{ar(r.classCount)} فصول</span>
                  <div className="wl-bar h-1.5 w-24 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${barTone(r.total)}`} style={{ width: `${pct}%` }} /></div>
                </footer>
              </article>
            );
          })}
        </div>
        {shown.length > 0 && (
          <div className="wl-total-row mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm font-bold">
            <span>الإجمالي · {ar(shown.length)} معلم</span>
            <span className="text-primary">{ar(shown.reduce((x, r) => x + r.total, 0))} حصة أسبوعيًا</span>
          </div>
        )}
      </div>
      <p className="no-print text-xs text-muted-foreground">تُحدَّث الخريطة تلقائيًا من الجدول المدرسي. شريط النصاب: أحمر أعلى من المتوسط بكثير، ذهبي أقل بكثير، أزرق معتدل.</p>
    </div>
  );
}

/* ---------------- Weekly grid ---------------- */
export type PeriodTime = { period_no: number; start_time: string; end_time: string };
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return (h ?? 0) * 60 + (m ?? 0); };
const fmtTime = (t: string) => { const [h, m] = t.split(":").map(Number); const hh = ((h ?? 0) + 11) % 12 + 1; return `${ar(hh)}:${ar(m ?? 0).padStart(2, "٠")}`; };
function WeekGrid({ slots, onCell, onMove, label, periodTimes, highlightNow }: { slots: Slot[]; onCell?: (day: number, period: number) => void; onMove?: (from: { day: number; period: number }, to: { day: number; period: number }) => void; label?: (s: Slot) => string; periodTimes?: PeriodTime[]; highlightNow?: boolean }) {
  const [, setTick] = useState(0);
  useEffect(() => { if (!highlightNow) return; const id = setInterval(() => setTick((x) => x + 1), 60000); return () => clearInterval(id); }, [highlightNow]);
  const todayIdx = highlightNow ? schoolDay(today()) : null;
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const sortedTimes = [...(periodTimes ?? [])].sort((a, b) => a.period_no - b.period_no);
  const currentPeriod = todayIdx !== null ? sortedTimes.find((t) => nowMin >= toMin(t.start_time) && nowMin < toMin(t.end_time))?.period_no ?? null : null;
  const nextPeriod = todayIdx !== null && currentPeriod === null ? sortedTimes.find((t) => toMin(t.start_time) > nowMin)?.period_no ?? null : null;
  const timeOf = (per: number) => sortedTimes.find((t) => t.period_no === per);
  const [drag, setDrag] = useState<{ day: number; period: number } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null);
  const [coarse, setCoarse] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const suppress = useRef(false);
  useEffect(() => {
    const m = window.matchMedia("(pointer: coarse)");
    setCoarse(m.matches);
    const f = () => setCoarse(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);

  // سحب باللمس: ضغطة مطولة على الحصة ثم تحريك الإصبع فوق الخانة المستهدفة
  function startTouch(e: React.PointerEvent, d: number, p: number) {
    if (!onMove || e.pointerType === "mouse") return;
    const sx = e.clientX, sy = e.clientY;
    let lx = sx, ly = sy, active = false, raf = 0;
    const cellAt = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-cell]");
      return el ? { day: Number(el.dataset['day']), period: Number(el.dataset['period']) } : null;
    };
    const block = (ev: TouchEvent) => { if (active && ev.cancelable) ev.preventDefault(); };
    function cleanup() {
      clearTimeout(timer); cancelAnimationFrame(raf); active = false;
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", cleanup);
      document.removeEventListener("touchmove", block);
      setDrag(null); setGhost(null); setOver(null);
    }
    function move(ev: PointerEvent) {
      lx = ev.clientX; ly = ev.clientY;
      if (!active) { if (Math.hypot(lx - sx, ly - sy) > 8) cleanup(); return; }
      setGhost({ x: lx, y: ly });
      const c = cellAt(lx, ly);
      setOver(c ? `${c.day}:${c.period}` : null);
    }
    function end(ev: PointerEvent) {
      const was = active;
      const c = cellAt(ev.clientX, ev.clientY);
      cleanup();
      if (was) {
        suppress.current = true;
        setTimeout(() => { suppress.current = false; }, 500);
        if (c && (c.day !== d || c.period !== p)) onMove?.({ day: d, period: p }, c);
      }
    }
    function tick() {
      if (!active) return;
      const el = scrollRef.current;
      if (el) {
        const b = el.getBoundingClientRect();
        if (lx < b.left + 44) el.scrollLeft -= 10;
        else if (lx > b.right - 44) el.scrollLeft += 10;
        const c = cellAt(lx, ly);
        setOver(c ? `${c.day}:${c.period}` : null);
      }
      raf = requestAnimationFrame(tick);
    }
    const timer = setTimeout(() => {
      active = true;
      navigator.vibrate?.(15);
      setDrag({ day: d, period: p });
      setGhost({ x: lx, y: ly });
      raf = requestAnimationFrame(tick);
    }, 350);
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", cleanup);
    document.addEventListener("touchmove", block, { passive: false });
  }

  const at = (d: number, p: number) => slots.find((s) => s.day === d && s.period === p);
  const src = drag ? at(drag.day, drag.period) : undefined;
  const [od = -1, op = -1] = over ? over.split(":").map(Number) : [];
  const tgt = over ? at(od, op) : undefined;
  const isSelf = !!drag && od === drag.day && op === drag.period;
  return (
    <>
    <div ref={scrollRef} className="schedule-print-grid overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
      <table className="w-full min-w-[820px] border-separate border-spacing-1.5 p-2 text-sm">
        <thead><tr>
          <th className="w-24 p-2 text-right text-xs text-muted-foreground">اليوم / الحصة</th>
          {PERIODS.map((p) => { const t = timeOf(p); return <th key={p} className={`p-2 text-center ${p === currentPeriod ? "rounded-lg bg-gold/20" : ""}`}><span className={`inline-grid h-8 w-8 place-items-center rounded-full border font-display ${p === currentPeriod ? "border-gold bg-gold font-bold text-primary" : "border-gold/50 text-gold"}`}>{ar(p)}</span>{t && <span className="mt-1 block text-[10px] font-medium text-muted-foreground">{fmtTime(t.start_time)}–{fmtTime(t.end_time)}</span>}{p === currentPeriod && <span className="mt-0.5 block text-[10px] font-bold text-gold">الآن</span>}{p === nextPeriod && <span className="mt-0.5 block text-[10px] font-bold text-primary">القادمة</span>}</th>; })}
          <th className="p-2 text-center text-xs text-muted-foreground">النصاب</th>
        </tr></thead>
        <tbody>
          {DAYS.map((dn, d) => {
            const n = slots.filter((s) => s.day === d).length;
            return (
              <tr key={d}>
                <th className={`rounded-lg p-2 text-right font-display text-primary ${d === todayIdx ? "bg-gold/25 ring-1 ring-gold" : "bg-muted/60"}`}>{dn}{d === todayIdx && <span className="mt-0.5 block text-[10px] font-bold text-gold">اليوم</span>}</th>
                {PERIODS.map((p) => {
                  const s = at(d, p);
                  const Tag = onCell ? "button" : "div";
                  return (
                    <td key={p} className="p-0">
                      <Tag
                        data-cell="" data-day={d} data-period={p}
                        onClick={onCell ? () => { if (!suppress.current) onCell(d, p); } : undefined}
                        onPointerDown={onMove && s ? (e: React.PointerEvent) => startTouch(e, d, p) : undefined}
                        onContextMenu={onMove && s && coarse ? (e: React.MouseEvent) => e.preventDefault() : undefined}
                        draggable={!!onMove && !!s && !coarse}
                        onDragStart={onMove && s ? (e: React.DragEvent) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", `${d}:${p}`); setDrag({ day: d, period: p }); } : undefined}
                        onDragEnd={onMove ? () => { setDrag(null); setOver(null); } : undefined}
                        onDragOver={onMove && drag ? (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setOver(`${d}:${p}`); } : undefined}
                        onDragLeave={onMove && drag ? () => setOver((o) => (o === `${d}:${p}` ? null : o)) : undefined}
                        onDrop={onMove && drag ? (e: React.DragEvent) => { e.preventDefault(); const from = drag; setDrag(null); setOver(null); if (from.day !== d || from.period !== p) onMove(from, { day: d, period: p }); } : undefined}
                        className={`group relative flex h-20 w-full select-none flex-col ${d === todayIdx && p === currentPeriod ? "ring-2 ring-gold " : d === todayIdx ? "ring-1 ring-gold/50 " : ""} [-webkit-touch-callout:none] items-center justify-center rounded-xl border px-1 text-center transition ${s ? toneFor(s.subject) : "border-dashed border-border text-muted-foreground/60"} ${onCell ? "hover:-translate-y-0.5 hover:border-gold hover:shadow-md" : ""} ${onMove && s ? "cursor-grab active:cursor-grabbing" : ""} ${drag && drag.day === d && drag.period === p ? "opacity-40" : ""} ${over === `${d}:${p}` && !(drag && drag.day === d && drag.period === p) ? "scale-[1.04] border-gold ring-2 ring-gold/60" : ""}`}>
                        {drag && over === `${d}:${p}` && !(drag.day === d && drag.period === p) && (
                          <span className="absolute inset-x-1 top-1 z-10 rounded-md bg-gold px-1 text-[10px] font-bold text-primary-foreground">{s ? "⇄ تبادل" : "↓ هنا"}</span>
                        )}
                        {s ? (
                          <>
                            <span className="line-clamp-1 text-[13px] font-bold">{s.subject || "حصة"}</span>
                            <span className="mt-0.5 line-clamp-1 text-[11px] opacity-80">{label ? label(s) : classLabel(s.grade, s.section)}</span>
                          </>
                        ) : <span className="text-xs">{onCell ? <span className="opacity-0 transition group-hover:opacity-100">+ إضافة</span> : "فراغ"}</span>}
                      </Tag>
                    </td>
                  );
                })}
                <td className="text-center font-display text-lg text-gold">{ar(n)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    {ghost && src && (
      <div style={{ left: ghost.x, top: ghost.y }} className="no-print pointer-events-none fixed z-[60] flex h-16 w-28 -translate-x-1/2 -translate-y-[130%] rotate-3 flex-col items-center justify-center rounded-xl border-2 border-gold bg-card text-center shadow-2xl ring-4 ring-gold/30">
        <span className="line-clamp-1 text-[13px] font-bold">{src.subject || "حصة"}</span>
        <span className="text-[11px] opacity-80">{classLabel(src.grade, src.section)}</span>
      </div>
    )}
    {drag && src && (
      <div className="no-print pointer-events-none fixed inset-x-3 bottom-4 z-[60] mx-auto max-w-sm rounded-xl bg-primary px-4 py-2.5 text-center text-sm font-bold text-primary-foreground shadow-2xl">
        {!over || isSelf
          ? "حرّك إصبعك إلى الخانة المطلوبة ثم ارفعه للإفلات"
          : tgt
            ? `تبادل: ${src.subject || "حصة"} ⇄ ${tgt.subject || "حصة"}`
            : `نقل ${src.subject || "حصة"} إلى ${DAYS[od]} · الحصة ${ar(op)}`}
      </div>
    )}
    </>
  );
}

function PrintHead({ title, sub }: { title: string; sub?: string | undefined }) {
  const d = today();
  return (
    <div className="schedule-print-head print-only hidden">
      <PrintHeader title={title} sub={sub} />
      <p className="mt-1 text-center text-[10px] text-muted-foreground">طُبع بتاريخ {hijri(d)} · {miladi(d)}</p>
    </div>
  );
}

/** سطر توقيع المعلم يظهر عند الطباعة فقط. */
function PrintSign({ teacher }: { teacher?: string }) {
  return (
    <div className="schedule-print-sign print-only mt-6 hidden">
      <div className="flex items-end justify-between text-sm">
        <div>
          <div className="font-bold">توقيع المعلم{teacher ? `: ${teacher}` : ""}</div>
          <div className="signature-line mt-12 w-56 border-t border-dashed border-foreground/60" />
        </div>
      </div>
    </div>
  );
}

/* ---------------- Teacher schedules (admin) ---------------- */
function TeacherTab({ teachers, slots, reload }: { teachers: Teacher[]; slots: Slot[]; reload: () => Promise<void> }) {
  const [tid, setTid] = useState("");
  const after = async (ids: string[] = [tid]) => { await syncClassPeriods(ids); await reload(); };
  const [edit, setEdit] = useState<Slot | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [classes, setClasses] = useState<{ grade: string; section: string; subject: string }[]>([]);
  useEffect(() => { if (!tid && teachers[0]) setTid(teachers[0].id); }, [teachers, tid]);
  useEffect(() => {
    if (!tid) return;
    supabase.from("teacher_assignments").select("grade, section, subject").eq("teacher_id", tid).then(({ data }) => setClasses(data ?? []));
  }, [tid]);

  const mine = slots.filter((s) => s.teacher_id === tid);
  const teacher = teachers.find((t) => t.id === tid);
  const load = useMemo(() => {
    const m = new Map<string, number>();
    slots.forEach((s) => m.set(s.teacher_id, (m.get(s.teacher_id) ?? 0) + 1));
    return m;
  }, [slots]);

  async function apply(rows: Slot[], deleted: string[]) {
    try { await saveTimetable(slots, rows, deleted); setEdit(null); await after(); }
    catch (e) { alert(e instanceof Error ? e.message : "تعذر الحفظ"); }
  }
  async function saveSlot(s: Slot) {
    const old = mine.find(x => x.day === s.day && x.period === s.period);
    await apply([{ ...s, id: old?.id }], old?.id ? [old.id] : []);
  }
  async function delSlot(s: Slot) {
    if (s.id && confirm("حذف الحصة من جدول المعلم والفصل؟")) await apply([], [s.id]);
  }
  async function moveSlot(from: { day: number; period: number }, to: { day: number; period: number }) {
    const a = mine.find(s => s.day === from.day && s.period === from.period);
    if (!a) return;
    const b = mine.find(s => s.day === to.day && s.period === to.period);
    const rows = [{ ...a, ...to }];
    if (b) rows.push({ ...b, ...from });
    await apply(rows, [a.id, b?.id].filter((id): id is string => !!id));
  }
  async function clearAll() {
    if (!teacher || !confirm(`مسح جدول ${teacher.full_name} بالكامل؟`)) return;
    await apply([], mine.map(s => s.id).filter((id): id is string => !!id));
  }

  return (
    <div className="schedule-print-layout grid gap-6 print:grid-cols-1 lg:grid-cols-[260px_1fr]">
      <aside className="no-print rounded-2xl border border-border bg-card p-3">
        <div className="mb-2 px-2 text-xs font-bold text-muted-foreground">المعلمون ({ar(teachers.length)})</div>
        <div className="max-h-[70vh] space-y-1 overflow-y-auto">
          {teachers.map((t) => {
            const n = load.get(t.id) ?? 0;
            return (
              <button key={t.id} onClick={() => setTid(t.id)} className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-right text-sm transition ${tid === t.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                <span className="line-clamp-1">{t.full_name}</span>
                <span className={`shrink-0 rounded-full px-2 text-[11px] font-bold ${n ? (tid === t.id ? "bg-primary-foreground/20" : "bg-gold/15 text-gold") : "text-muted-foreground"}`}>{n ? ar(n) : "—"}</span>
              </button>
            );
          })}
        </div>
      </aside>
      <section className="schedule-print-page">
        <PrintHead title={`جدول المعلم: ${teacher?.full_name ?? ""}`} sub={`النصاب: ${ar(mine.length)} حصة`} />
        <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl">{teacher?.full_name ?? "اختر معلمًا"}</h2>
            <p className="text-sm text-muted-foreground">{teacher?.specialization || "—"} · النصاب {ar(mine.length)} حصة · الفراغ {ar(35 - mine.length)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setImportOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground transition hover:-translate-y-0.5"><FileUp className="h-4 w-4" />رفع جدول PDF</button>
            <button onClick={() => printPage()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-bold text-primary hover:border-gold"><Printer className="h-4 w-4" />طباعة</button>
            {!!mine.length && <button onClick={clearAll} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm text-destructive"><Trash2 className="h-4 w-4" /></button>}
          </div>
        </div>
        <WeekGrid slots={mine} onMove={moveSlot} onCell={(d, p) => setEdit(mine.find((s) => s.day === d && s.period === p) ?? { teacher_id: tid, day: d, period: p, subject: classes[0]?.subject ?? "", grade: classes[0]?.grade ?? "", section: classes[0]?.section ?? "" })} />
        <PrintSign teacher={teacher?.full_name ?? ""} />
        <p className="no-print mt-3 text-xs text-muted-foreground">اسحب أي حصة وأفلتها على خانة أخرى لنقلها (وإن كانت الخانة مشغولة تتبادل الحصتان)، أو اضغط على الحصة ضغطة مطولة (على الجوال) ثم حرّكها. اضغط الخانة للتعديل.</p>
      </section>

      {edit && <SlotEditor slot={edit} classes={classes} exists={!!mine.find((s) => s.day === edit.day && s.period === edit.period)} onClose={() => setEdit(null)} onSave={saveSlot} onDelete={delSlot} onMove={(to) => moveSlot({ day: edit.day, period: edit.period }, to)} />}
      {importOpen && <ImportDialog teachers={teachers} current={teacher ?? null} existing={slots} onClose={() => setImportOpen(false)} onDone={() => { setImportOpen(false); after(teachers.map((x) => x.id)); }} />}
    </div>
  );
}

function SlotEditor({ slot, classes, exists, onClose, onSave, onDelete, onMove }: { slot: Slot; classes: { grade: string; section: string; subject: string }[]; exists: boolean; onClose: () => void; onSave: (s: Slot) => void; onDelete: (s: Slot) => void; onMove: (to: { day: number; period: number }) => void }) {
  const [s, setS] = useState(slot);
  const [mv, setMv] = useState({ day: slot.day, period: slot.period });
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4 backdrop-blur-sm" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-xl">{DAYS[s.day]} · الحصة {ar(s.period)}</h3>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted" aria-label="إغلاق"><X className="h-4 w-4" /></button>
        </div>
        {!!classes.length && (
          <div className="mb-4">
            <div className="mb-1.5 text-xs font-bold text-primary">اختيار سريع من إسناد المعلم</div>
            <div className="flex flex-wrap gap-1.5">
              {classes.map((c, i) => (
                <button key={i} onClick={() => setS({ ...s, ...c })} className="rounded-full border border-gold/40 px-3 py-1 text-xs hover:bg-gold/10">{c.subject} · {classLabel(c.grade, c.section)}</button>
              ))}
            </div>
          </div>
        )}
        <div className="grid gap-3">
          <label><span className="mb-1 block text-xs font-bold text-primary">المادة</span><input value={s.subject} maxLength={60} onChange={(e) => setS({ ...s, subject: e.target.value })} className={inputCls} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label><span className="mb-1 block text-xs font-bold text-primary">الصف</span><input value={s.grade} maxLength={40} onChange={(e) => setS({ ...s, grade: e.target.value })} className={inputCls} /></label>
            <label><span className="mb-1 block text-xs font-bold text-primary">الفصل</span><input value={s.section} maxLength={10} onChange={(e) => setS({ ...s, section: e.target.value })} className={inputCls} /></label>
          </div>
        </div>
        {exists && (
          <div className="mt-4 rounded-xl border border-gold/40 bg-gold/5 p-3">
            <div className="mb-2 text-xs font-bold text-primary">نقل الحصة إلى</div>
            <div className="flex flex-wrap items-center gap-2">
              <select value={mv.day} onChange={(e) => setMv({ ...mv, day: +e.target.value })} className={`${inputCls} flex-1`}>{DAYS.map((dn, i) => <option key={i} value={i}>{dn}</option>)}</select>
              <select value={mv.period} onChange={(e) => setMv({ ...mv, period: +e.target.value })} className={`${inputCls} flex-1`}>{PERIODS.map((p) => <option key={p} value={p}>الحصة {ar(p)}</option>)}</select>
              <button disabled={mv.day === slot.day && mv.period === slot.period} onClick={() => onMove(mv)} className="h-10 rounded-lg border border-gold px-4 text-sm font-bold text-primary disabled:opacity-40">نقل</button>
            </div>
          </div>
        )}
        <div className="mt-6 flex items-center justify-between gap-2">
          {exists ? <button onClick={() => onDelete(s)} className="inline-flex h-10 items-center gap-1 rounded-lg px-3 text-sm text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4" />حذف الحصة</button> : <span />}
          <button onClick={() => onSave(s)} className="h-10 rounded-lg bg-primary px-6 text-sm font-bold text-primary-foreground">حفظ</button>
        </div>
      </div>
    </div>
  );
}

function ClassTab({ teachers, slots, reload }: { teachers: Teacher[]; slots: Slot[]; reload: () => Promise<void> }) {
  const [importClass, setImportClass] = useState<{ grade: string; section: string } | null>(null);
  return <><ClassTimetables teachers={teachers} slots={slots} reload={reload} onImport={setImportClass} />{importClass && <ImportDialog teachers={teachers} current={null} existing={slots} classHint={importClass} onClose={() => setImportClass(null)} onDone={async () => { setImportClass(null); await syncClassPeriods(teachers.map(t => t.id)); await reload(); }} />}</>;
}

function ImportDialog({ teachers, current, existing, classHint, onClose, onDone }: { teachers: Teacher[]; current: Teacher | null; existing: Slot[]; classHint?: { grade: string; section: string }; onClose: () => void; onDone: () => void }) {
  const extract = useServerFn(extractSchedule);
  const [mode, setMode] = useState<"one" | "all">(current ? "one" : "all");
  const [stage, setStage] = useState<"pick" | "reading" | "review" | "saving">("pick");
  const [err, setErr] = useState("");
  const [groups, setGroups] = useState<{ name: string; teacherId: string; slots: ExtractedSlot[] }[]>([]);

  async function onFile(f: File | undefined) {
    if (!f) return;
    if (f.type !== "application/pdf") return setErr("الملف يجب أن يكون PDF");
    setErr(""); setStage("reading");
    try {
      const images = await pdfToImages(f);
      const res = await extract({ data: { images, teacherHint: mode === "one" ? current?.full_name : undefined, classHint: classHint?.grade ? classHint : undefined } });
      const by = new Map<string, ExtractedSlot[]>();
      res.forEach((s) => { const k = mode === "one" ? current?.full_name ?? s.teacher.trim() : s.teacher.trim() || "غير معروف"; by.set(k, [...(by.get(k) ?? []), s]); });
      setGroups([...by.entries()].map(([name, sl]) => ({ name, slots: sl, teacherId: mode === "one" ? current?.id ?? "" : matchTeacher(name, teachers)?.id ?? "" })));
      setStage("review");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "تعذّر قراءة الملف"); setStage("pick");
    }
  }

  async function commit() {
    setStage("saving"); setErr("");
    try {
      const selected = groups.filter(g => g.teacherId);
      const rows = selected.flatMap(g => g.slots.map(s => ({ teacher_id: g.teacherId, day: s.day, period: s.period, subject: s.subject, ...normalizeClass(s.grade, s.section) })));
      const deleted = existing.filter(s => classHint ? (classHint.grade ? timetableClassKey(s) === timetableClassKey(classHint) : rows.some(r => timetableClassKey(r) === timetableClassKey(s))) : selected.some(g => g.teacherId === s.teacher_id)).map(s => s.id).filter((id): id is string => !!id);
      if (classHint?.grade && rows.some(s => timetableClassKey(s) !== timetableClassKey(classHint))) throw new Error("يوجد فصل مختلف في الملف؛ صحح الصف والفصل قبل الحفظ");
      await saveTimetable(existing, rows, deleted);
      onDone();
    } catch (e) { setErr(e instanceof Error ? e.message : "تعذر حفظ الجداول"); setStage("review"); }
  }

  function updateSlot(gi: number, si: number, patch: Partial<ExtractedSlot>) { setGroups(gs => gs.map((g, i) => i === gi ? { ...g, slots: g.slots.map((s, j) => j === si ? { ...s, ...patch } : s) } : g)); }
  const matched = groups.filter((g) => g.teacherId).length;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4 backdrop-blur-sm" onClick={stage === "reading" || stage === "saving" ? undefined : onClose}>
      <div onClick={(e) => e.stopPropagation()} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-display text-xl"><Sparkles className="h-5 w-5 text-gold" />قراءة الجدول من ملف PDF</h3>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted" aria-label="إغلاق"><X className="h-4 w-4" /></button>
        </div>
        {stage === "pick" && (
          <>
            <div className="mb-4 grid grid-cols-2 gap-2">
              {current && <button onClick={() => setMode("one")} className={`rounded-xl border p-3 text-right text-sm ${mode === "one" ? "border-gold bg-gold/10" : "border-border"}`}><b className="block">جدول معلم واحد</b><span className="text-xs text-muted-foreground">{current.full_name}</span></button>}
              <button onClick={() => setMode("all")} className={`rounded-xl border p-3 text-right text-sm ${mode === "all" ? "border-gold bg-gold/10" : "border-border"}`}><b className="block">جدول المدرسة كاملًا</b><span className="text-xs text-muted-foreground">يتعرف على كل المعلمين تلقائيًا</span></button>
            </div>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gold/50 bg-gold/5 p-10 text-center transition hover:bg-gold/10">
              <FileUp className="h-10 w-10 text-gold" />
              <span className="font-bold text-primary">اختر ملف PDF</span>
              <span className="text-xs text-muted-foreground">حتى ١٢ صفحة · ستراجع النتيجة قبل الحفظ</span>
              <input type="file" accept="application/pdf" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
          </>
        )}
        {(stage === "reading" || stage === "saving") && (
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <Loader2 className="h-10 w-10 animate-spin text-gold" />
            <p className="font-bold">{stage === "reading" ? "جارٍ قراءة الجدول بالذكاء الاصطناعي…" : "جارٍ حفظ الجداول…"}</p>
            {stage === "reading" && <p className="text-xs text-muted-foreground">قد يستغرق ذلك دقيقة للملفات الكبيرة</p>}
          </div>
        )}
        {stage === "review" && (
          <>
            <p className="mb-3 text-sm text-muted-foreground">تم التعرف على {ar(groups.length)} جدول، منها {ar(matched)} مطابق لمعلمين في المنصة. صحّح المطابقة إن لزم؛ الجداول غير المطابقة لن تُحفظ. {classHint ? "ستُستبدل حصص الفصول المستوردة فقط، وتبقى حصص المعلمين في بقية الفصول." : "سيُستبدل الجدول السابق لكل معلم مختار."}</p>
            <div className="space-y-2">
              {groups.map((g, i) => (
                <div key={i} className={`grid items-center gap-2 rounded-xl border p-3 sm:grid-cols-[1fr_1fr_auto] ${g.teacherId ? "border-border" : "border-destructive/40 bg-destructive/5"}`}>
                  <div className="text-sm"><b>{g.name}</b><div className="text-xs text-muted-foreground">{ar(g.slots.length)} حصة</div></div>
                  <select value={g.teacherId} onChange={(e) => setGroups(groups.map((x, j) => j === i ? { ...x, teacherId: e.target.value } : x))} className={inputCls}>
                    <option value="">— تجاهل —</option>
                    {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                  </select>
                  <span className={`text-xs font-bold ${g.teacherId ? "text-primary" : "text-destructive"}`}>{g.teacherId ? "مطابق" : "غير مطابق"}</span>
                  <div className="sm:col-span-3 space-y-2">{g.slots.map((slot, si) => <div key={si} className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                    <select aria-label="اليوم المستورد" className={inputCls} value={slot.day} onChange={e => updateSlot(i, si, { day: +e.target.value })}>{DAYS.map((d, di) => <option key={d} value={di}>{d}</option>)}</select>
                    <select aria-label="الحصة المستوردة" className={inputCls} value={slot.period} onChange={e => updateSlot(i, si, { period: +e.target.value })}>{PERIODS.map(p => <option key={p} value={p}>{ar(p)}</option>)}</select>
                    <input aria-label="المادة المستوردة" value={slot.subject} className={inputCls} onChange={e => updateSlot(i, si, { subject: e.target.value })} />
                    <input aria-label="الصف المستورد" value={slot.grade} className={inputCls} onChange={e => updateSlot(i, si, { grade: e.target.value })} />
                    <input aria-label="الفصل المستورد" value={slot.section} className={inputCls} onChange={e => updateSlot(i, si, { section: e.target.value })} />
                    <Button variant="ghost" aria-label="حذف الحصة المستوردة" onClick={() => setGroups(gs => gs.map((x, j) => j === i ? { ...x, slots: x.slots.filter((_, k) => k !== si) } : x))}><Trash2 /></Button>
                  </div>)}</div>
                </div>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setStage("pick")} className="h-10 rounded-lg border border-border px-4 text-sm">ملف آخر</button>
              <button disabled={!matched} onClick={commit} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-50"><Save className="h-4 w-4" />حفظ {ar(matched)} جدول</button>
            </div>
          </>
        )}
        {err && <p className="mt-3 text-sm text-destructive">{err}</p>}
      </div>
    </div>
  );
}

/* ---------------- Substitution (waiting) schedule ---------------- */
export function SubsTab({ teachers, slots, reload }: { teachers: Teacher[]; slots: Slot[]; reload: () => Promise<void> }) {
  const [date, setDate] = useState(today());
  const [absent, setAbsent] = useState<string[]>([]);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [excluded, setExcluded] = useState<SubExclusion[]>([]);
  const [monthCount, setMonthCount] = useState<Map<string, number>>(new Map());
  const [fairScope, setFairScope] = useState<"month" | "semester">("month");
  const [semCount, setSemCount] = useState<Map<string, number>>(new Map());
  const [semLabel, setSemLabel] = useState("الفصل الدراسي");
  useEffect(() => {
    let off = false;
    void (async () => {
      const r = await fetchSemesterRange(date);
      let data: { substitute_teacher_id: string | null }[] = [];
      try { data = await fetchAllRows<{ substitute_teacher_id: string | null }>((f, to) => supabase.from("substitutions").select("substitute_teacher_id, sub_date").gte("sub_date", r.from).lte("sub_date", r.to).neq("sub_date", date).range(f, to) as never); }
      catch (e) { console.error("semester standby load failed", e); if (!off) setMsg("تعذّر تحميل عدّادات عدالة الفصل؛ أعد التحميل قبل التوليد."); return; }
      if (off) return;
      const m = new Map<string, number>();
      data.forEach((x) => x.substitute_teacher_id && m.set(x.substitute_teacher_id, (m.get(x.substitute_teacher_id) ?? 0) + 1));
      setSemCount(m); setSemLabel(r.label);
    })();
    return () => { off = true; };
  }, [date]);
  const [addId, setAddId] = useState("");
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState("");
  const [staff, setStaff] = useState<{ id: string; full_name: string; position: string; phone?: string }[]>([]);
  const [staffSel, setStaffSel] = useState<string[]>([]);
  const [staffCounts, setStaffCounts] = useState<Map<string, number>>(new Map());
  const [staffPanel, setStaffPanel] = useState(false);
  const [method, setMethod] = useState<"fair" | "staff" | "manual">("manual");
  const [sharing, setSharing] = useState(false);
  const [notifyPanel, setNotifyPanel] = useState(false);
  const day = schoolDay(date);
  const name = (id: string | null) => staff.find((s) => s.id === id)?.full_name ?? teachers.find((t) => t.id === id)?.full_name ?? "—";

  async function load() {
    setMsg(""); setDirty(false);
    const month = date.slice(0, 7);
    const lastDay = `${month}-${String(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()).padStart(2, "0")}`;
    type StaffRow = { id: string; full_name: string; position: string; phone?: string };
    let ab: { teacher_id: string }[], existing: Sub[], mc: { substitute_teacher_id: string | null; substitute_staff_id: string | null }[], st: StaffRow[], ex: SubExclusion[];
    try {
      [ab, existing, mc, st, ex] = await Promise.all([
        fetchAllRows<{ teacher_id: string }>((f, to) => supabase.from("teacher_absences").select("teacher_id").eq("absence_date", date).range(f, to) as never),
        fetchAllRows<Sub>((f, to) => supabase.from("substitutions").select("absent_teacher_id, period, substitute_teacher_id, substitute_staff_id, subject, grade, section").eq("sub_date", date).range(f, to) as never),
        fetchAllRows<{ substitute_teacher_id: string | null; substitute_staff_id: string | null }>((f, to) => supabase.from("substitutions").select("substitute_teacher_id, substitute_staff_id, sub_date").gte("sub_date", `${month}-01`).lte("sub_date", lastDay).neq("sub_date", date).range(f, to) as never),
        fetchAllRows<StaffRow>((f, to) => supabase.from("staff").select("id, full_name, position, phone").eq("is_active", true).range(f, to) as never),
        fetchAllRows<SubExclusion>((f, to) => supabase.from("substitution_exclusions").select("id, absent_teacher_id, period").eq("exclusion_date", date).range(f, to) as never),
      ]);
    } catch (e) {
      console.error("standby load failed", e);
      setMsg("تعذّر تحميل بيانات الانتظار لهذا اليوم؛ لا تحفظ قبل إعادة التحميل حتى لا تُفقد البيانات المحفوظة.");
      return;
    }
    setSubs(existing);
    setAbsent([...new Set([...ab.map((r) => r.teacher_id), ...existing.map((s) => s.absent_teacher_id)])]);
    const m = new Map<string, number>();
    mc.forEach((r) => r.substitute_teacher_id && m.set(r.substitute_teacher_id, (m.get(r.substitute_teacher_id) ?? 0) + 1));
    setMonthCount(m);
    const sm = new Map<string, number>();
    mc.forEach((r) => { if (r.substitute_staff_id) sm.set(r.substitute_staff_id, (sm.get(r.substitute_staff_id) ?? 0) + 1); });
    setStaffCounts(sm);
    setStaff([...st].sort((a, b) => coll.compare(a.full_name, b.full_name)));
    setExcluded(ex);
  }
  useEffect(() => { load(); }, [date]);

  // Classes of absent teachers that need cover today
  const needs = useMemo(() => day === null ? [] : slots.filter((s) => absent.includes(s.teacher_id) && s.day === day && !excluded.some((x) => x.absent_teacher_id === s.teacher_id && x.period === s.period)).sort((a, b) => a.period - b.period), [slots, absent, day, excluded]);
  const myList = useMemo(() => {
    const g = new Map<string, { id: string; name: string; phone: string; items: Sub[] }>();
    for (const n of needs) {
      const c = subs.find((s) => s.absent_teacher_id === n.teacher_id && s.period === n.period);
      const id = c?.substitute_teacher_id ?? c?.substitute_staff_id; if (!c || !id) continue;
      const phone = (teachers.find((t) => t.id === id)?.phone ?? staff.find((t) => t.id === id)?.phone ?? "").trim();
      if (!g.has(id)) g.set(id, { id, name: name(id), phone, items: [] });
      g.get(id)!.items.push({ ...c, subject: n.subject, grade: n.grade, section: n.section });
    }
    return [...g.values()].sort((a, b) => coll.compare(a.name, b.name));
  }, [needs, subs, teachers, staff]);
  const waLink = (phone: string, text: string) => {
    let p = phone.replace(/\D/g, ""); if (p.startsWith("05")) p = "966" + p.slice(1); else if (p.startsWith("5") && p.length === 9) p = "966" + p;
    return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
  };
  const teacherMsg = (g: { name: string; items: Sub[] }) => [
    `السلام عليكم أ. ${g.name} 🌷`,
    `لديك حصة انتظار اليوم *${day !== null ? DAYS[day] : ""}* ${hijri(date)}:`,
    ``,
    ...g.items.sort((a, b) => a.period - b.period).map((i) => `📌 الحصة ${ar(i.period)} — الصف ${classLabel(i.grade, i.section)} — ${i.subject}`),
    ``, `شاكرين تعاونكم 🌹`,
  ].join("\n");
  async function sharePdf() {
    const el = document.querySelector(".schedule-print-page .substitution-print-table") as HTMLElement | null; if (!el) return;
    setSharing(true);
    try {
      const [{ toPng }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
      const wrap = document.createElement("div");
      wrap.dir = "rtl"; wrap.style.cssText = "position:fixed;left:0;top:0;z-index:-9999;width:1000px;background:var(--print-paper);color:var(--print-ink);padding:24px;font-family:inherit";
      const st = (() => { try { return JSON.parse(localStorage.getItem("sultan-print-header-v1") || "{}") as { dept?: string; school?: string }; } catch { return {}; } })();
      wrap.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;gap:20px;padding:4px 0 8px;direction:rtl"><img src="${moeLogo}" style="height:92px;max-width:190px;object-fit:contain" alt="شعار وزارة التعليم" /><span style="width:2px;align-self:stretch;background:var(--royal-500);min-height:82px"></span><div style="font-size:13px;line-height:1.75;font-weight:800;color:var(--royal-700);text-align:right;direction:rtl"><div>المملكة العربية السعودية</div><div>وزارة التعليم</div><div>الإدارة العامة للتعليم ${escapeHtml(st.dept?.trim() || "بالمنطقة الشرقية")}</div><div>${escapeHtml(st.school?.trim() || "مدرسة طارق بن زياد")}</div></div></div><div style="text-align:center;font-weight:700;font-size:18px;color:var(--royal-700);margin:6px 0 4px">جدول الانتظار اليومي</div><div style="height:0;border-top:1.5px solid var(--accent-tech);margin:4px 0 10px"></div>`;
      const rows = needs.map((n) => { const c = subOf(n); const sb = c?.substitute_teacher_id ? name(c.substitute_teacher_id) : c?.substitute_staff_id ? name(c.substitute_staff_id) : "—"; return `<tr><td>${escapeHtml(ar(n.period))}</td><td>${escapeHtml(name(n.teacher_id))}</td><td>${escapeHtml(classLabel(n.grade, n.section))}</td><td>${escapeHtml(n.subject)}</td><td style="font-weight:700">${escapeHtml(sb)}</td></tr>`; }).join("");
      wrap.innerHTML += `<style>.wa-t td,.wa-t th{border:1px solid var(--print-rule);padding:8px}</style><table class="wa-t" style="width:100%;border-collapse:collapse;font-size:15px" border="1" cellpadding="8"><thead style="background:var(--royal-100)"><tr><th>الحصة</th><th>المعلم الغائب</th><th>الفصل</th><th>المادة</th><th>المعلم المنتظر</th></tr></thead><tbody style="text-align:center">${rows}</tbody></table>`;
      document.body.appendChild(wrap);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      const opts = { pixelRatio: 2, backgroundColor: getComputedStyle(document.documentElement).getPropertyValue("--print-paper").trim(), width: wrap.offsetWidth, height: wrap.offsetHeight, style: { position: "static", left: "0", top: "0", zIndex: "auto" }, skipFonts: true } as any;
      await toPng(wrap, opts); const img = await toPng(wrap, opts);
      const h = wrap.offsetHeight / wrap.offsetWidth; document.body.removeChild(wrap);
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const w = 190; pdf.addImage(img, "PNG", 10, 10, w, Math.min(277, w * h));
      const blob = pdf.output("blob"); const fname = `جدول-الانتظار-${date}.pdf`;
      const file = new File([blob], fname, { type: "application/pdf" });
      const nav = navigator as any;
      if (nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], title: "جدول الانتظار", text: `جدول الانتظار — ${hijri(date)}` }); }
      else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fname; a.click(); window.open(`https://wa.me/?text=${encodeURIComponent(`📋 جدول الانتظار — ${day !== null ? DAYS[day] : ""} ${hijri(date)}\n(الملف مرفق)`)}`, "_blank"); setMsg("نُزّل ملف PDF — أرفقه في محادثة واتساب التي فُتحت."); }
    } catch (e: any) { if (e?.name !== "AbortError") setMsg("تعذّر إنشاء PDF: " + (e?.message ?? "")); }
    setSharing(false);
  }
  const busyAt = (tid: string, p: number) => slots.some((s) => s.teacher_id === tid && s.day === day && s.period === p);
  const subOf = (n: Slot) => subs.find((s) => s.absent_teacher_id === n.teacher_id && s.period === n.period);
  const withSchedule = new Set(slots.map((s) => s.teacher_id));

  function candidates(p: number, ignoreFor?: Slot) {
    return teachers.filter((t) => withSchedule.has(t.id) && !t.no_substitution && !absent.includes(t.id) && !busyAt(t.id, p)
      && !subs.some((s) => s.period === p && s.substitute_teacher_id === t.id && !(ignoreFor && s.absent_teacher_id === ignoreFor.teacher_id)));
  }

  function generate() {
    if (dirty && subs.length && !window.confirm("لديك تعديلات انتظار غير محفوظة؛ سيستبدلها التوليد التلقائي. متابعة؟")) return;
    const next: Sub[] = [];
    const todayCount = new Map<string, number>();
    for (const n of needs) {
      const taken = new Set(next.filter((s) => s.period === n.period).map((s) => s.substitute_teacher_id));
      const pool = teachers.filter((t) => withSchedule.has(t.id) && !t.no_substitution && !absent.includes(t.id) && !busyAt(t.id, n.period) && !taken.has(t.id));
      const score = (t: Teacher) => {
        const today = todayCount.get(t.id) ?? 0;
        const load = slots.filter((s) => s.teacher_id === t.id && s.day === day).length;
        const adj = busyAt(t.id, n.period - 1) && busyAt(t.id, n.period + 1) ? 1 : 0; // avoid sandwiching
        return (monthCount.get(t.id) ?? 0) * 10 + today * 25 + load * 2 + adj * 3;
      };
      pool.sort((a, b) => score(a) - score(b) || coll.compare(a.full_name, b.full_name));
      const pick = pool[0]?.id ?? null;
      if (pick) todayCount.set(pick, (todayCount.get(pick) ?? 0) + 1);
      next.push({ absent_teacher_id: n.teacher_id, period: n.period, substitute_teacher_id: pick, subject: n.subject, grade: n.grade, section: n.section });
    }
    setSubs(next); setDirty(true); setMethod("fair");
    setMsg(next.some((s) => !s.substitute_teacher_id) ? "بعض الحصص لا يوجد لها معلم فارغ؛ اختر يدويًا." : "تم التوزيع بعدالة. راجع ثم احفظ.");
  }

  function setSub(n: Slot, tid: string) {
    const rest = subs.filter((s) => !(s.absent_teacher_id === n.teacher_id && s.period === n.period));
    setSubs([...rest, { absent_teacher_id: n.teacher_id, period: n.period, substitute_teacher_id: tid || null, substitute_staff_id: null, subject: n.subject, grade: n.grade, section: n.section }]);
    setDirty(true);
  }

  function setStaffSub(n: Slot, sid: string) {
    const rest = subs.filter((s) => !(s.absent_teacher_id === n.teacher_id && s.period === n.period));
    setSubs([...rest, { absent_teacher_id: n.teacher_id, period: n.period, substitute_teacher_id: null, substitute_staff_id: sid || null, subject: n.subject, grade: n.grade, section: n.section }]);
    setDirty(true);
  }

  function manualGenerate() {
    if (dirty && subs.length && !window.confirm("لديك تعديلات انتظار غير محفوظة؛ سيستبدلها التوزيع اليدوي. متابعة؟")) return;
    if (!needs.length) return setMsg("لا توجد حصص فارغة لهذا اليوم.");
    if (!staffSel.length) return setMsg("اختر من الهيئة الإدارية أولًا.");
    const next: Sub[] = [];
    const todayCount = new Map<string, number>();
    for (const n of needs) {
      const pool = staffSel.filter((sid) => !next.some((s) => s.period === n.period && s.substitute_staff_id === sid));
      pool.sort((a, b) => ((staffCounts.get(a) ?? 0) + (todayCount.get(a) ?? 0)) - ((staffCounts.get(b) ?? 0) + (todayCount.get(b) ?? 0)) || coll.compare(staff.find((s) => s.id === a)?.full_name ?? "", staff.find((s) => s.id === b)?.full_name ?? ""));
      const pick = pool[0] ?? null;
      if (pick) todayCount.set(pick, (todayCount.get(pick) ?? 0) + 1);
      next.push({ absent_teacher_id: n.teacher_id, period: n.period, substitute_teacher_id: null, substitute_staff_id: pick, subject: n.subject, grade: n.grade, section: n.section });
    }
    setSubs(next); setDirty(true); setMethod("staff");
    setMsg("تم التوزيع على المختارين من غير المعلمين (الأقل حصص انتظار أولًا). راجع ثم احفظ.");
  }

  async function save() {
    const rows0 = subs.filter((s) => absent.includes(s.absent_teacher_id));
    // منع الحفظ المتعارض: منتظر مكرر في نفس الحصة، أو مشغول بحصته، أو معفى، أو غائب
    const seen = new Set<string>();
    for (const r of rows0) {
      const subId = r.substitute_teacher_id ?? r.substitute_staff_id;
      if (!subId) continue;
      const key = `${subId}|${r.period}`;
      if (seen.has(key)) return setMsg(`تعارض: ${name(subId)} مسند إليه أكثر من انتظار في الحصة ${ar(r.period)}؛ صحّح الإسناد ثم احفظ.`);
      seen.add(key);
      if (r.substitute_teacher_id) {
        if (absent.includes(r.substitute_teacher_id)) return setMsg(`تعارض: ${name(r.substitute_teacher_id)} ضمن الغائبين ولا يمكن إسناد الانتظار إليه.`);
        if (teachers.find((t) => t.id === r.substitute_teacher_id)?.no_substitution) return setMsg(`تعارض: ${name(r.substitute_teacher_id)} معفى من الانتظار؛ اختر غيره.`);
        if (busyAt(r.substitute_teacher_id, r.period)) return setMsg(`تعارض: ${name(r.substitute_teacher_id)} لديه حصة أصلية في الحصة ${ar(r.period)}؛ اختر معلمًا فارغًا.`);
      }
    }
    const { data: u } = await supabase.auth.getUser();
    const by = u.user?.id ?? null, email = u.user?.email ?? "";
    const { error: delErr } = await supabase.from("substitutions").delete().eq("sub_date", date);
    if (delErr) return setMsg("تعذّر الحفظ: لم يُحذف الانتظار السابق (" + delErr.message + ")؛ لم يتغير شيء، أعد المحاولة.");
    const rows = rows0.map((s) => ({ ...s, sub_date: date, created_by: by, created_by_email: email, method }));
    if (rows.length) {
      const { error } = await supabase.from("substitutions").insert(rows);
      if (error) return setMsg("تنبيه: حُذف الانتظار السابق لكن تعذّر إدراج الجديد (" + error.message + ")؛ اضغط حفظ مرة أخرى فورًا لاستعادته من الشاشة.");
    }
    const staffRows = rows.filter((s) => s.substitute_staff_id);
    if (rows.length) {
      const label = method === "fair" ? "توليد انتظار بعدالة" : method === "staff" ? "توليد يدوي — غير المعلمين" : "إسناد انتظار يدوي";
      await supabase.from("admin_notifications").insert({
        kind: method === "fair" ? "subs_fair" : method === "staff" ? "staff_substitution" : "subs_manual",
        title: label,
        body: `${ar(rows.length)} حصة بتاريخ ${date}` + (staffRows.length ? ` منها ${ar(staffRows.length)} لغير المعلمين` : ""),
        created_by_email: email,
        details: rows.sort((a, b) => a.period - b.period).map((s) => ({
          period: s.period, absent: name(s.absent_teacher_id),
          substitute: s.substitute_staff_id ? name(s.substitute_staff_id) : s.substitute_teacher_id ? name(s.substitute_teacher_id) : "—",
          staff: !!s.substitute_staff_id, subject: s.subject, grade: s.grade, section: s.section,
        })),
      });
    }
    if (staffRows.length) {
      setStaffCounts(new Map([...staffCounts, ...staffRows.map((s) => [s.substitute_staff_id as string, (staffCounts.get(s.substitute_staff_id as string) ?? 0) + 1] as [string, number])]));
    }
    setDirty(false); setMethod("manual"); setMsg("تم حفظ جدول الانتظار" + (rows.length ? " وسُجّل إشعار بالتفاصيل في سجل الدوام." : "."));
  }

  async function toggleExempt(t: Teacher) {
    const { error } = await supabase.from("teachers").update({ no_substitution: !t.no_substitution }).eq("id", t.id);
    if (error) return setMsg("تعذّر التحديث: " + error.message);
    await reload();
    setMsg(t.no_substitution ? `أُعيد ${t.full_name} إلى قائمة الانتظار.` : `لن يُسند الانتظار إلى ${t.full_name}.`);
  }

  async function excludeNeed(n: Slot) {
    if (!window.confirm(`هل تريد حذف الحصة ${ar(n.period)} للمعلم ${name(n.teacher_id)} من انتظار هذا اليوم؟`)) return;
    const { data: u } = await supabase.auth.getUser();
    const { data, error } = await supabase.from("substitution_exclusions").insert({
      exclusion_date: date,
      absent_teacher_id: n.teacher_id,
      period: n.period,
      created_by: u.user?.id ?? null,
    }).select("id, absent_teacher_id, period").single();
    if (error) return setMsg("تعذّر حذف الحصة: " + error.message);
    setExcluded([...excluded, data as SubExclusion]);
    setSubs(subs.filter((s) => !(s.absent_teacher_id === n.teacher_id && s.period === n.period)));
    setDirty(true);
    setMsg("حُذفت الحصة من انتظار هذا اليوم فقط.");
  }

  async function restoreNeed(x: SubExclusion) {
    const { error } = await supabase.from("substitution_exclusions").delete().eq("id", x.id);
    if (error) return setMsg("تعذّرت استعادة الحصة: " + error.message);
    setExcluded(excluded.filter((e) => e.id !== x.id));
    setMsg("أُعيدت الحصة إلى جدول الانتظار.");
  }

  const fairness = teachers.filter((t) => withSchedule.has(t.id)).map((t) => ({ t, n: ((fairScope === "month" ? monthCount : semCount).get(t.id) ?? 0) + subs.filter((s) => s.substitute_teacher_id === t.id).length })).sort((a, b) => b.n - a.n);
  const maxN = Math.max(1, ...fairness.map((f) => f.n));

  return (
    <div className="schedule-print-layout grid gap-6 lg:grid-cols-[1fr_300px]">
      <section className="schedule-print-page">
        {(() => { const c = needs.length; const pad = c <= 12 ? 2 : c <= 20 ? 1.3 : c <= 28 ? 0.8 : 0.4; const fs = c <= 20 ? 9.5 : c <= 28 ? 8.5 : 7.5; const bd = c <= 12 ? 8 : c <= 20 ? 6.5 : 5; return (
          <style>{`@media print{
            @page{size:A4 portrait;margin:8mm}
            .schedule-print-page{padding:3mm!important;border:0!important}
            .substitution-print-table table{font-size:${fs}px!important}
            .substitution-print-table th,.substitution-print-table td{padding:${pad}mm 1.5mm!important;line-height:1.25!important}
            .substitution-print-table th:nth-child(1){width:22%!important}.substitution-print-table th:nth-child(2){width:15%!important}.substitution-print-table th:nth-child(3){width:9%!important}.substitution-print-table th:nth-child(4){width:16%!important}.substitution-print-table th:nth-child(5){width:24%!important}.substitution-print-table th:nth-child(6){width:14%!important}
            .substitution-print-table tr{break-inside:avoid!important;page-break-inside:avoid!important}
            .substitution-print-table .sub-period-badge{width:${bd}mm!important;height:${bd}mm!important;font-size:${fs}px!important;border-width:1px!important}
            .substitution-print-table .sub-staff-tag{display:none!important}
            .schedule-print-note{margin-top:3mm!important;font-size:9px!important;font-weight:700!important;color:var(--royal-700)!important}
          }`}</style>); })()}
        <PrintHead title="جدول الانتظار اليومي" sub={dayLine(date)} />
        <div className="no-print mb-4 grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[200px_1fr]">
          <label><span className="mb-1 block text-xs font-bold text-primary">التاريخ</span><input type="date" value={date} onChange={(e) => { if (dirty && !window.confirm("لديك تعديلات انتظار غير محفوظة ستضيع عند تغيير التاريخ. متابعة؟")) return; setDate(e.target.value); }} className={inputCls} /><span className="mt-1 block text-xs text-muted-foreground">{day !== null ? DAYS[day] : "عطلة نهاية الأسبوع"} · {hijri(date)}</span></label>
          <div className="col-span-full"><DayOffBanner date={date} note="لا يُسمح بالإدخال في أيام الإجازات حسب التقويم المدرسي." /></div>
          <div>
            <span className="mb-1 block text-xs font-bold text-primary">المعلمون الغائبون (يُجلب الغياب المسجّل تلقائيًا)</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {absent.map((id) => (
                <span key={id} className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/5 px-3 py-1 text-xs">{name(id)}<button onClick={() => { setAbsent(absent.filter((a) => a !== id)); setDirty(true); }} aria-label="إزالة"><X className="h-3 w-3" /></button></span>
              ))}
              <select value={addId} onChange={(e) => { const v = e.target.value; if (v && !absent.includes(v)) { setAbsent([...absent, v]); setDirty(true); } setAddId(""); }} className="h-8 rounded-full border border-border bg-background px-3 text-xs">
                <option value="">+ إضافة غائب</option>
                {teachers.filter((t) => !absent.includes(t.id)).map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
              </select>
            </div>
          </div>
        </div>
        <div className="no-print mb-3 flex flex-wrap gap-2">
          <button onClick={() => setStaffPanel(!staffPanel)} className="inline-flex h-10 items-center gap-2 rounded-lg border border-gold/60 bg-gold/10 px-4 text-sm font-bold text-primary transition hover:-translate-y-0.5"><UserCog className="h-4 w-4" />سند يدوي — غير المعلمين{staffSel.length ? ` (${ar(staffSel.length)})` : ""}</button>
          <button onClick={generate} disabled={!needs.length} className="inline-flex h-10 items-center gap-2 rounded-lg bg-gold px-4 text-sm font-bold text-primary-foreground transition hover:-translate-y-0.5 disabled:opacity-50"><Wand2 className="h-4 w-4" />توليد تلقائي بعدالة</button>
          <button onClick={save} disabled={!dirty} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50"><Save className="h-4 w-4" />حفظ</button>
          <button onClick={() => printPage()} disabled={dirty} title={dirty ? "احفظ الانتظار أولًا" : undefined} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-bold text-primary hover:border-gold disabled:opacity-50"><Printer className="h-4 w-4" />طباعة للتوقيع</button>
          <button onClick={sharePdf} disabled={sharing || !needs.length || dirty} title={dirty ? "احفظ الانتظار أولًا" : undefined} className="inline-flex h-10 items-center gap-2 rounded-lg bg-success px-4 text-sm font-bold text-primary-foreground disabled:opacity-50">{sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}إرسال PDF عبر واتساب</button>
          <button onClick={() => setNotifyPanel(!notifyPanel)} disabled={!myList.length || dirty} title={dirty ? "احفظ الانتظار أولًا" : undefined} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-bold text-primary hover:border-gold disabled:opacity-50"><MessageCircle className="h-4 w-4" />إبلاغ كل منتظر</button>
          {dirty && <span className="self-center text-xs font-bold text-gold">تغييرات غير محفوظة — احفظ قبل الطباعة أو الإرسال</span>}
        </div>
        {msg && <p className="no-print mb-3 text-sm text-primary">{msg}</p>}
        {excluded.length > 0 && (
          <div className="no-print mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 p-3 text-xs">
            <span className="font-bold text-primary">الحصص المحذوفة لهذا اليوم:</span>
            {excluded.map((x) => (
              <button key={x.id} onClick={() => restoreNeed(x)} className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 hover:border-gold" title="إعادة الحصة">
                {name(x.absent_teacher_id)} · الحصة {ar(x.period)} <span className="text-gold">إعادة</span>
              </button>
            ))}
          </div>
        )}
        {notifyPanel && (
          <div className="no-print mb-3 rounded-xl border border-border bg-card p-4">
            <h4 className="font-display text-sm font-bold">إبلاغ المنتظرين فرديًا عبر واتساب</h4>
            <p className="mt-1 text-xs text-muted-foreground">اضغط «إرسال» بجانب كل اسم لفتح محادثته والرسالة جاهزة.</p>
            <div className="mt-3 space-y-2">
              {myList.map((g) => (
                <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                  <div><span className="font-bold">{g.name}</span><span className="ms-2 text-xs text-muted-foreground">{g.items.map((i) => `الحصة ${ar(i.period)}`).join("، ")}</span>{!g.phone && <span className="ms-2 text-[10px] text-destructive">لا يوجد رقم جوال</span>}</div>
                  <a href={waLink(g.phone, teacherMsg(g))} target="_blank" rel="noreferrer" aria-disabled={dirty} onClick={(e) => { if (dirty) { e.preventDefault(); setMsg("احفظ جدول الانتظار أولًا قبل إبلاغ المنتظرين."); } }} className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-on-brand bg-success ${dirty ? "opacity-50" : ""}`}><Send className="h-3 w-3" />إرسال</a>
                </div>
              ))}
            </div>
          </div>
        )}
        {staffPanel && (
          <div className="no-print mb-3 rounded-xl border border-gold/40 bg-gold/5 p-4">
            <h4 className="font-display text-sm font-bold">اختر من الهيئة الإدارية ليُسند إليه الانتظار</h4>
            <p className="mt-1 text-xs leading-6 text-muted-foreground">تُوزَّع الحصص الفارغة على المختارين بدءًا من الأقل حصص انتظار هذا الشهر، ويمكن تعديل أي حصة يدويًا من الجدول. عند الحفظ يُسجَّل إشعار للإدارة ويربط السجل بسجل الدوام.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {staff.map((s) => {
                const on = staffSel.includes(s.id);
                return (
                  <button key={s.id} onClick={() => setStaffSel(on ? staffSel.filter((x) => x !== s.id) : [...staffSel, s.id])} className={`rounded-full border px-3 py-1.5 text-xs transition ${on ? "border-gold bg-gold font-bold text-primary-foreground" : "border-border bg-card text-muted-foreground hover:border-gold"}`}>{s.full_name}<span className="ms-1 opacity-70">{s.position}</span></button>
                );
              })}
              {!staff.length && <p className="text-xs text-muted-foreground">لا يوجد إداريون مسجّلون.</p>}
            </div>
            <button onClick={manualGenerate} disabled={!staffSel.length || !needs.length} className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg bg-gold px-4 text-sm font-bold text-primary-foreground disabled:opacity-50"><Wand2 className="h-4 w-4" />توزيع الحصص الفارغة على المختارين</button>
          </div>
        )}
        <div className="substitution-print-table overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>{["المعلم الغائب", "الفصل", "الحصة", "المادة", "المعلم المنتظر", "التوقيع"].map((h) => <th key={h} className="p-3 text-right">{h}</th>)}</tr></thead>
            <tbody>
              {day === null ? <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">اليوم المختار عطلة.</td></tr>
                : !absent.length ? <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">لا يوجد غياب مسجل لهذا اليوم. أضف الغائبين لتوليد الانتظار.</td></tr>
                : !needs.length ? <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">لا توجد حصص للغائبين في هذا اليوم (تأكد من إدخال جداولهم).</td></tr>
                : needs.map((n) => {
                  const cur = subOf(n);
                  const cands = candidates(n.period, n);
                  return (
                    <tr key={`${n.teacher_id}-${n.period}`} className="border-t border-border">
                      <td className="p-3">{name(n.teacher_id)}</td>
                      <td className="p-3">{classLabel(n.grade, n.section)}</td>
                      <td className="p-3"><span className="sub-period-badge inline-grid h-8 w-8 place-items-center rounded-full border border-gold/50 font-display text-gold">{ar(n.period)}</span></td>
                      <td className="p-3">{n.subject}</td>
                      <td className="p-3">
                        {cur?.substitute_staff_id ? (
                          <div className="no-print mb-1 flex flex-wrap items-center gap-1">
                            <span className="inline-flex items-center rounded-full border border-gold/50 bg-gold/10 px-3 py-1 text-xs font-bold text-primary">{name(cur.substitute_staff_id)}</span>
                            <span className="sub-staff-tag rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-bold text-gold">غير معلم</span>
                          </div>
                        ) : null}
                        <select value={cur?.substitute_teacher_id ?? ""} onChange={(e) => setSub(n, e.target.value)} className={`no-print ${inputCls} ${cur?.substitute_teacher_id || cur?.substitute_staff_id ? "" : "border-destructive/50"}`}>
                          <option value="">— اختر معلمًا —</option>
                          <optgroup label="متاحون (بدون حصة)">
                            {cands.map((t) => <option key={t.id} value={t.id}>{t.full_name} ({ar(monthCount.get(t.id) ?? 0)} هذا الشهر)</option>)}
                          </optgroup>
                          <optgroup label="اختيار يدوي — بقية المعلمين">
                            {teachers.filter((t) => !absent.includes(t.id) && !cands.some((c) => c.id === t.id)).map((t) => {
                              const busy = busyAt(t.id, n.period);
                              const dup = subs.some((s) => s.period === n.period && s.substitute_teacher_id === t.id && s.absent_teacher_id !== n.teacher_id);
                              const tags = [busy && "⚠ لديه حصة", dup && "مُسند لانتظار آخر", t.no_substitution && "مستثنى"].filter(Boolean).join(" · ");
                              return <option key={t.id} value={t.id}>{t.full_name} ({ar(monthCount.get(t.id) ?? 0)} هذا الشهر){tags ? ` — ${tags}` : ""}</option>;
                            })}
                          </optgroup>
                        </select>
                        {cur?.substitute_teacher_id && busyAt(cur.substitute_teacher_id, n.period) && (
                          <span className="no-print mt-1 inline-flex rounded-full border border-destructive/40 bg-destructive/5 px-2 py-0.5 text-[10px] font-bold text-destructive">لديه حصة في هذا الوقت</span>
                        )}
                        {staffSel.length > 0 && (
                          <select value={cur?.substitute_staff_id ?? ""} onChange={(e) => setStaffSub(n, e.target.value)} className={`no-print ${inputCls} mt-1`}>
                            <option value="">— أو سند إلى إداري —</option>
                            {staffSel.map((sid) => <option key={sid} value={sid}>{staff.find((s) => s.id === sid)?.full_name ?? "—"}</option>)}
                          </select>
                        )}
                        <span className="print-only hidden font-bold">{cur?.substitute_teacher_id ? name(cur.substitute_teacher_id) : cur?.substitute_staff_id ? `${name(cur.substitute_staff_id)} (غير معلم)` : ""}</span>
                      </td>
                      <td className="w-28 p-3"><button onClick={() => excludeNeed(n)} className="no-print grid h-8 w-8 place-items-center rounded-lg border border-destructive/30 text-destructive hover:bg-destructive/10" title="حذف الحصة من انتظار اليوم" aria-label="حذف الحصة من انتظار اليوم"><Trash2 className="h-4 w-4" /></button></td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>
      <aside className="no-print h-fit rounded-2xl border border-border bg-card p-4">
        <h3 className="mb-1 font-display text-lg">ميزان العدالة</h3>
        <div className="mb-2 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-xs">
          {([["month", "شهري"], ["semester", "الفصل كاملًا"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFairScope(k)} className={`rounded-md py-1.5 font-bold transition ${fairScope === k ? "bg-card text-primary shadow" : "text-muted-foreground"}`}>{l}</button>
          ))}
        </div>
        <p className="mb-3 text-xs text-muted-foreground">حصص الانتظار لكل معلم خلال {fairScope === "month" ? "الشهر" : semLabel}. اضغط علامة المنع بجانب المعلم لاستثنائه من الانتظار.</p>
        <div className="max-h-[60vh] space-y-2 overflow-y-auto">
          {!fairness.length && <p className="text-xs text-muted-foreground">أدخل جداول المعلمين أولًا.</p>}
          {fairness.map(({ t, n }) => (
            <div key={t.id} className={t.no_substitution ? "opacity-70" : ""}>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="line-clamp-1 flex-1">{t.full_name}</span>
                {t.no_substitution && <span className="shrink-0 rounded-full border border-destructive/40 bg-destructive/5 px-2 py-0.5 text-[10px] font-bold text-destructive">لا يُسند إليه</span>}
                <b className="text-gold">{ar(n)}</b>
                <button onClick={() => toggleExempt(t)} title={t.no_substitution ? "السماح بإسناد الانتظار" : "عدم إسناد انتظار لهذا المعلم"} aria-label={t.no_substitution ? "السماح بإسناد الانتظار" : "عدم إسناد انتظار"} className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border transition ${t.no_substitution ? "border-destructive bg-destructive text-destructive-foreground" : "border-border text-muted-foreground hover:border-destructive hover:text-destructive"}`}><Ban className="h-3 w-3" /></button>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-gradient-to-l from-gold to-primary transition-all" style={{ width: `${(n / maxN) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}

/* ---------------- Teacher self view ---------------- */
function TeacherSelfView({ teachers, slots }: { teachers: Teacher[]; slots: Slot[] }) {
  // teachers هنا مقيدة أصلًا بسجل المعلم الحالي (user_id = auth uid) في loadAll
  const me = teachers[0];
  const [mySubs, setMySubs] = useState<(Sub & { sub_date: string })[]>([]);
  const [periodTimes, setPeriodTimes] = useState<PeriodTime[]>([]);
  useEffect(() => {
    if (!me) return;
    void fetchAllRows<Sub & { sub_date: string }>((f, to) => supabase.from("substitutions").select("sub_date, period, absent_teacher_id, substitute_teacher_id, subject, grade, section").eq("substitute_teacher_id", me.id).gte("sub_date", today()).order("sub_date").range(f, to) as never)
      .then(setMySubs).catch((e) => { console.error("my substitutions load failed", e); toast.error("تعذّر تحميل حصص انتظارك"); });
    void Promise.all([
      supabase.from("school_periods").select("period_no, start_time, end_time, season").order("period_no"),
      supabase.from("attendance_settings").select("active_season, summer_from, winter_from").maybeSingle(),
    ]).then(([{ data, error }, { data: shift }]) => {
      if (error || !data?.length) return;
      // الموسم من إعدادات الحضور كما في «الحصص المباشرة»، لا تخمينًا من الشهر؛
      // فتخمين الشهر قد يختار موسمًا ناقص الحصص فتختفي الحصة السابعة من الجدول.
      const todayKey = today();
      const seasonFor = (sh: { active_season: string; summer_from: string | null; winter_from: string | null }) => {
        if (!sh.summer_from || !sh.winter_from) return sh.active_season;
        if (sh.summer_from < sh.winter_from) return todayKey >= sh.summer_from && todayKey < sh.winter_from ? "summer" : "winter";
        return todayKey >= sh.winter_from && todayKey < sh.summer_from ? "winter" : "summer";
      };
      const seasons = [...new Set(data.map((r) => r.season))];
      const active = shift ? seasonFor(shift as { active_season: string; summer_from: string | null; winter_from: string | null }) : null;
      const wanted = active === "winter" ? ["winter", "شتوي", "الشتوي"] : active === "summer" ? ["summer", "صيفي", "الصيفي"] : active ? [active] : [];
      const month = new Date().getMonth() + 1;
      wanted.push(...(month >= 10 || month <= 3 ? ["winter", "شتوي", "الشتوي"] : ["summer", "صيفي", "الصيفي"]));
      const season = seasons.find((x) => wanted.includes(x)) ?? seasons[0];
      const rows = data.filter((r) => r.season === season);
      setPeriodTimes(rows.length ? rows : data);
    });
  }, [me?.id]);
  const [fair, setFair] = useState<{ name: string; cnt: number }[]>([]);
  useEffect(() => {
    const d = new Date(); const from = new Date(d.getFullYear(), d.getMonth() - 3, d.getDate());
    const f = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
    void supabase.rpc("substitution_fairness", { _from: f(from), _to: f(d) }).then(({ data }) => setFair(((data ?? []) as { name: string; cnt: number }[]).map((r) => ({ name: r.name, cnt: Number(r.cnt) }))));
  }, []);
  if (!me) return <p className="text-muted-foreground">لم يُربط حسابك بسجل معلم بعد.</p>;
  const todaySubs = mySubs.filter((s) => s.sub_date === today());
  return (
    <div className="schedule-print-page space-y-6 print:space-y-0">
      <PrintHead title={`جدول المعلم: ${me.full_name}`} />
      <div className="no-print flex items-center justify-between"><h2 className="font-display text-2xl">جدولي الأسبوعي</h2><button onClick={() => printPage()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-bold text-primary"><Printer className="h-4 w-4" />طباعة</button></div>
      <WeekGrid slots={slots.filter((s) => s.teacher_id === me.id)} periodTimes={periodTimes} highlightNow />
      <PrintSign teacher={me.full_name} />
      <div className="no-print rounded-2xl border border-border bg-card p-4">
        <h3 className="mb-2 font-display text-lg">انتظاري اليوم</h3>
        {!todaySubs.length ? <p className="mb-4 text-sm text-muted-foreground">ليس لديك حصص انتظار اليوم.</p> : <ul className="mb-4 space-y-1 text-sm">{todaySubs.map((s, i) => <li key={i} className="flex justify-between rounded-lg border border-primary/30 bg-primary/5 px-3 py-2"><b>الحصة {ar(s.period)}</b><span>{s.subject} — {classLabel(s.grade, s.section)}</span></li>)}</ul>}
        <p className="mb-4 text-xs text-muted-foreground">{appreciation("standby_self")}</p>
        <h3 className="mb-2 font-display text-lg">حصص الانتظار القادمة</h3>
        {!mySubs.length ? <p className="text-sm text-muted-foreground">لا توجد حصص انتظار مسندة إليك.</p> : (
          <ul className="space-y-1 text-sm">{mySubs.map((s, i) => <li key={i} className="flex justify-between border-b border-border py-1.5"><span>{hijri(s.sub_date)} · الحصة {ar(s.period)}</span><span>{s.subject} — {classLabel(s.grade, s.section)}</span></li>)}</ul>
        )}
      </div>
      <div className="no-print rounded-2xl border border-border bg-card p-4">
        <h3 className="font-display text-lg">العدالة في توزيع الانتظار</h3>
        <p className="mb-3 text-xs text-muted-foreground">موقعك من توزيع الانتظار خلال آخر ثلاثة أشهر، دون عرض أسماء الزملاء</p>
        {!fair.length ? <p className="text-sm text-muted-foreground">لا توجد حصص انتظار مسجلة بعد.</p> : (() => {
          const mine = fair.find((r) => r.name === me.full_name)?.cnt ?? 0;
          const avg = fair.reduce((a, r) => a + r.cnt, 0) / fair.length;
          const avgShown = Math.round(avg * 10) / 10; // المقارنة بما يراه المعلم معروضًا، فلا يُقال «أقل» وعدده يساوي المتوسط المعروض
          const rank = [...fair].sort((a, b) => b.cnt - a.cnt).findIndex((r) => r.name === me.full_name) + 1;
          const max = Math.max(mine, avg, 1);
          return (
            <div className="space-y-3 text-sm">
              <div>
                <div className="mb-1 flex justify-between"><span className="font-bold text-primary">حصص انتظارك</span><span className="font-bold">{ar(mine)}</span></div>
                <div className="h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-gradient-to-l from-gold to-primary" style={{ width: `${(mine / max) * 100}%` }} /></div>
              </div>
              <div>
                <div className="mb-1 flex justify-between text-muted-foreground"><span>متوسط المعلمين</span><span>{ar(avgShown)}</span></div>
                <div className="h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-muted-foreground/50" style={{ width: `${(avg / max) * 100}%` }} /></div>
              </div>
              <p className="text-xs text-muted-foreground">{mine > avgShown ? "أنت أعلى من المتوسط؛ تُراعى العدالة في التوزيع القادم." : mine < avgShown ? "أنت أقل من المتوسط." : "أنت عند المتوسط تمامًا."}{rank > 0 && fair.length > 1 ? ` ترتيبك ${ar(rank)} من ${ar(fair.length)} معلمًا من حيث عدد حصص الانتظار.` : ""}</p>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
