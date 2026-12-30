import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Activity, ChevronLeft, NotebookPen, ArrowUpLeft, AlertTriangle, CalendarClock, CheckCircle2, ClipboardList, FileSignature, LogOut, RefreshCw, UserX } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ar } from "@/lib/schedule-utils";
import { Button } from "@/components/ui/button";
import { LatenessActions } from "@/components/lateness-followup";
import type { LatenessFollowupRow } from "@/lib/lateness-followup";
import { toast } from "sonner";
import "./daily-followup.css";
import { useSchoolDayOff } from '@/hooks/use-school-day-off';
import { PersonRow, RecordRow } from '@/components/record-presentation';

type Overview = {
  absences: { name: string; kind: string; excused: boolean; note: string }[];
  lateness: { name: string; kind: string; minutes: number; excused: boolean }[];
  substitutions: { period: number; teacher: string; grade: string; section: string; subject: string; substitute: string | null }[];
  circulars: { id: string; title: string; date: string; total: number; signed: number; pending: string[] }[];
  overdue_plan_items: { plan: string; text: string; due: string; owner: string | null }[];
  open_actions: { teacher: string; title: string; due: string | null; kind: string }[];
};
type Departure = { date: string | null; missing: { name: string; staff: boolean }[]; invalid: { name: string; staff: boolean; time: string }[] };
type Key = "abs" | "sub" | "late" | "dep" | "circ" | "actions" | "weekly";
const weekStart = (d: string) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() - x.getDay()); return iso(x); };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hij = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
const LATE_KIND: Record<string, string> = { morning: "تأخر صباحي", early_leave: "خروج قبل نهاية الدوام", late_entry: "تأخر عن دخول الحصة", early_exit: "خروج قبل نهاية الحصة", missed_standby: "عدم حضور الانتظار", missed_duty: "عدم تفعيل المناوبة" };

export function DailyFollowup({ isAdmin }: { isAdmin: boolean }) {
  const [date, setDate] = useState(() => iso(new Date()));
  const off = useSchoolDayOff(date);
  const [data, setData] = useState<Overview | null | undefined>(undefined);
  const [open, setOpen] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  const [year, setYear] = useState(1448);
  const [actions, setActions] = useState<{ rows: LatenessFollowupRow[]; from: string; to: string } | null>(null);
  const [weekly, setWeekly] = useState<{ plan: string[]; prep: string[] } | null>(null);
  const [departure, setDeparture] = useState<Departure | null>(null);
  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    const w = weekStart(date);
    void Promise.all([
      supabase.from("teachers").select("id, full_name"),
      supabase.from("teacher_work_records").select("teacher_id, value").eq("period_key", w).eq("item", "plan").eq("value", "not"),
      supabase.from("madrasati_records").select("teacher_id, status").eq("week_start", w).eq("category", "prep").eq("status", "missed"),
    ]).then(([t, p, m]) => {
      if (!active) return;
      if (t.error || p.error || m.error) { setWeekly(null); return; }
      const names = new Map((t.data ?? []).map((x) => [x.id, x.full_name]));
      const pick = (rows: { teacher_id: string }[]) => [...new Set(rows.map((r) => names.get(r.teacher_id)).filter((n): n is string => !!n))].sort((a, b) => a.localeCompare(b, "ar"));
      setWeekly({ plan: pick(p.data ?? []), prep: pick(m.data ?? []) });
    });
    return () => { active = false; };
  }, [date, isAdmin]);
  const requestId = useRef(0);
  const load = useCallback(async (silent = false) => {
    if (!isAdmin) return;
    const current = ++requestId.current;
    if (!silent) setBusy(true);
    try {
      const [overview, followup, dep] = await Promise.all([
        supabase.rpc("daily_followup_overview", { _date: date }),
        supabase.rpc("teacher_lateness_followup", { _year: year, _date: date }),
        supabase.rpc("departure_followup", { _date: date }),
      ]);
      if (current !== requestId.current) return;
      if (dep.error) console.error("departure_followup failed", dep.error.code, dep.error.message);
      setDeparture(dep.error ? null : dep.data as unknown as Departure | null);
      if (overview.error) console.error("daily_followup_overview failed", overview.error.code, overview.error.message);
      else setData(overview.data as unknown as Overview | null);
      if (followup.error) {
        console.error("teacher_lateness_followup failed", followup.error.code, followup.error.message);
        if (!silent) toast.error("تعذّر تحميل متابعة إجراءات التأخر؛ أعد التحديث");
      } else setActions(followup.data as unknown as { rows: LatenessFollowupRow[]; from: string; to: string });
    } catch (e) {
      console.error("daily followup load failed", e);
      if (current === requestId.current && !silent) toast.error("تعذّر تحديث المتابعة؛ أعد المحاولة");
    } finally {
      if (current === requestId.current) setBusy(false);
    }
  }, [date, year, isAdmin]);
  useEffect(() => {
    if (!isAdmin) return;
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(true); };
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      ++requestId.current;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load, isAdmin]);
  if (!isAdmin || !data) return null;

  const uncovered = data.substitutions.filter((s) => !s.substitute).length;
  const today = iso(new Date());
  const lateActions = data.open_actions.filter((a) => a.due && a.due < today);
  const pendingSign = data.circulars.reduce((n, c) => n + (c.total - c.signed), 0);
  const depCount = (departure?.missing.length ?? 0) + (departure?.invalid.length ?? 0);
  const tiles: { k: Key; icon: ReactNode; n: number; label: string; sub: string; alert: boolean }[] = [
    { k: "abs", icon: <UserX className="h-5 w-5" />, n: data.absences.length, label: "غياب اليوم", sub: `${ar(data.absences.filter((a) => !a.excused).length)} بدون عذر`, alert: data.absences.some((a) => !a.excused) },
    { k: "late", icon: <CalendarClock className="h-5 w-5" />, n: data.lateness.length, label: "تأخر وخروج مبكر", sub: `${ar(data.lateness.reduce((m, l) => m + (l.minutes || 0), 0))} دقيقة`, alert: false },
    { k: "dep", icon: <LogOut className="h-5 w-5" />, n: depCount, label: "لم يسجّل الانصراف", sub: !departure ? "تعذّر تحميل الانصراف" : !departure.date ? "لا يوجد كشف سابق" : `آخر كشف: ${hij(departure.date)}`, alert: !departure || depCount > 0 },
    { k: "sub", icon: <ClipboardList className="h-5 w-5" />, n: data.substitutions.length, label: "حصص الانتظار", sub: uncovered ? `${ar(uncovered)} بلا بديل` : "كلها مغطاة", alert: uncovered > 0 },
    { k: "circ", icon: <FileSignature className="h-5 w-5" />, n: pendingSign, label: "توقيعات تعاميم ناقصة", sub: `في ${ar(data.circulars.length)} تعميم`, alert: pendingSign > 0 },
    { k: "actions", icon: <CalendarClock className="h-5 w-5" />, n: actions?.rows.length ?? 0, label: "متابعة التأخر", sub: actions ? `إجراءات غير مستكملة · ${ar(year)}هـ` : "تعذّر تحميل المتابعة", alert: !actions || actions.rows.length > 0 },
    { k: "weekly", icon: <NotebookPen className="h-5 w-5" />, n: (weekly?.plan.length ?? 0) + (weekly?.prep.length ?? 0), label: "الخطة الأسبوعية والتحضير", sub: weekly ? `لم تُرسل الخطة ${ar(weekly.plan.length)} · لم يُحضّر ${ar(weekly.prep.length)}` : "تعذّر تحميل بيانات الأسبوع", alert: !weekly || weekly.plan.length + weekly.prep.length > 0 },
  ];
  const done = tiles.filter((t) => !t.alert).length;
  const go = (to: string, label: string) => isAdmin ? <Button asChild variant="link" size="sm"><Link to={to as never}>{label}<ArrowUpLeft /></Link></Button> : null;

  return (
    <section className="daily-followup ds-rise mt-8" aria-label="لوحة المتابعة اليومية">
      <div className="df-summary">
        <div className="df-summary-head">
          <span className="df-ico df-ico-royal"><Activity aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-extrabold sm:text-lg">لوحة المتابعة اليومية</h2>
            <p className="text-xs text-muted-foreground">{hij(date)}</p>
            {off && <p className="mt-1 text-xs font-bold text-info">{off}</p>}
          </div>
          <div className="flex items-center gap-2"><input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="min-w-0 rounded-xl border border-input bg-card px-3 py-2 text-sm" aria-label="تاريخ المتابعة" />
          <Button onClick={() => void load()} disabled={busy} variant="outline" size="icon" aria-label="تحديث" title="تحديث"><RefreshCw className={busy ? "animate-spin" : ""} /></Button></div>
        </div>
        <div className="df-summary-stats">
          <div><UserX aria-hidden="true" /><b>{ar(data.absences.length)}</b><span>غياب اليوم</span></div>
          <div><CalendarClock aria-hidden="true" /><b>{ar(data.lateness.length)}</b><span>حالات التأخر</span></div>
          <div className="df-ring-wrap"><span className="df-ring" style={{ ["--p" as string]: `${Math.round(done / tiles.length * 100)}` }}><b>{ar(Math.round(done / tiles.length * 100))}٪</b></span><span>بنود مكتملة<br />{ar(done)} من {ar(tiles.length)}</span></div>
        </div>
      </div>

      <div className="df-tiles mt-4">
        {tiles.map((t) => (
          <button key={t.k} type="button" className={`df-tile df-${t.k}${open === t.k ? " is-open" : ""}`} onClick={() => setOpen(open === t.k ? null : t.k)} aria-expanded={open === t.k} aria-controls="daily-followup-details">
            <span className="df-tile-top"><span className="df-tile-label">{t.label}</span><span className="df-ico">{t.icon}</span></span>
            <span className="df-tile-n">{t.n ? ar(t.n) : <CheckCircle2 className="size-6 text-success" />}</span>
            <span className="df-tile-foot"><span className={`df-badge ${t.alert ? "is-alert" : "is-ok"}`}>{t.alert ? <AlertTriangle className="size-3" /> : <CheckCircle2 className="size-3" />}{t.n || t.alert ? t.sub : "لا توجد حالات"}</span><span className="df-arrow"><ChevronLeft aria-hidden="true" /></span></span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">اضغط على أي بطاقة لعرض الأسماء والتفاصيل</p>

      {open && <div id="daily-followup-details" className="daily-details mt-4 text-sm">
        <h3 className="mb-3 flex items-center gap-2 font-bold text-primary">{tiles.find(t => t.k === open)?.icon}{tiles.find(t => t.k === open)?.label}</h3>
        {open === "actions" && (actions ? <LatenessActions rows={actions.rows} year={year} date={date} from={actions.from} to={actions.to} onYear={setYear} onComplete={load} /> : <p className="text-destructive">تعذّر تحميل متابعة التأخر. اضغط تحديث لإعادة المحاولة.</p>)}
        {open === "weekly" && (weekly ? <>
          <p className="mb-2 text-xs text-muted-foreground">بحسب رصد الأسبوع الذي يبدأ {hij(weekStart(date))}</p>
          <h4 className="mb-2 font-bold">لم يرسلوا الخطة الأسبوعية ({ar(weekly.plan.length)})</h4>
          <List empty="لا يوجد من رُصد عليه عدم إرسال الخطة." action={go("/teacher-work", "فتح متابعة الخطة الأسبوعية")}>{weekly.plan.map((n) => <li key={n}><RecordRow name={n} role="معلم" status="absent" statusLabel="لم تُرسل" /></li>)}</List>
          <h4 className="mb-2 mt-4 font-bold">لم يتم التحضير ({ar(weekly.prep.length)})</h4>
          <List empty="لا يوجد من رُصد عليه عدم التحضير." action={go("/madrasati", "فتح رصد منصة مدرستي")}>{weekly.prep.map((n) => <li key={n}><RecordRow name={n} role="معلم" status="absent" statusLabel="لم يُنفذ" /></li>)}</List>
        </> : <p className="text-destructive">تعذّر تحميل بيانات الخطة الأسبوعية والتحضير.</p>)}
        {open === "abs" && <List empty="لا يوجد غياب مسجل لهذا اليوم." action={go("/discipline/attendance", "فتح سجل الدوام")}>
          {data.absences.map((a, i) => <li key={i}><RecordRow name={a.name} role={a.kind === "staff" ? "إداري" : "معلم"} tone={a.kind === "staff" ? "gold" : "royal"} status="absent" statusLabel={a.excused ? `بعذر${a.note ? ` (${a.note})` : ""}` : "بدون عذر"} /></li>)}
        </List>}
        {open === "late" && <List empty="لا يوجد تأخر أو خروج مبكر مسجل." action={go("/discipline/attendance", "فتح سجل الدوام")}>
          {data.lateness.map((l, i) => <li key={i}><RecordRow name={l.name} role={LATE_KIND[l.kind] ?? l.kind} status="late" statusLabel={`${ar(l.minutes)} دقيقة${l.excused ? " · بعذر" : ""}`} /></li>)}
        </List>}
        {open === "dep" && (departure ? <>
          <p className="mb-2 text-xs text-muted-foreground">{departure.date ? `بحسب آخر كشف حضوري قبل التاريخ المختار: ${hij(departure.date)}` : "لا يوجد كشف حضوري سابق قُرئ فيه الانصراف."}</p>
          <List empty="الجميع سجّل انصرافًا صحيحًا." action={go("/discipline/attendance", "فتح سجل الدوام")}>
            {[...departure.missing.map((p) => <li key={`m${p.name}`}><RecordRow name={p.name} role={p.staff ? "إداري" : "معلم"} tone={p.staff ? "gold" : "royal"} status="absent" statusLabel="لم يسجّل الانصراف" /></li>),
              ...departure.invalid.map((p) => <li key={`i${p.name}`}><RecordRow name={p.name} role={p.staff ? "إداري" : "معلم"} tone={p.staff ? "gold" : "royal"} status="late" statusLabel={`انصراف غير صحيح ${p.time}`} /></li>)]}
          </List>
        </> : <p className="text-destructive">تعذّر تحميل بيانات الانصراف. اضغط تحديث لإعادة المحاولة.</p>)}
        {open === "sub" && <List empty="لا توجد حصص انتظار مطلوبة." action={go("/schedule", "توزيع الانتظار")}>
          {data.substitutions.map((s, i) => <Row key={i} a={`الحصة ${ar(s.period)} · ${s.grade} ${s.section} · ${s.subject}`} b={`الغائب: ${s.teacher} — ${s.substitute ? `البديل: ${s.substitute}` : "بلا بديل"}`} warn={!s.substitute} />)}
        </List>}
        {open === "circ" && <List empty="جميع التعاميم موقّعة." action={go("/circulars", "فتح التعاميم")}>
          {data.circulars.map((c) => <Row key={c.id} a={`${c.title} (${ar(c.signed)}/${ar(c.total)})`} b={`لم يوقّع: ${c.pending.join("، ")}`} warn />)}
        </List>}
      </div>}

      {(data.overdue_plan_items.length > 0 || data.open_actions.length > 0) && <div className="daily-attention mt-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold"><AlertTriangle className="h-4 w-4 text-destructive" /> المتأخر والمفتوح</h3>
        <ul className="space-y-1.5 text-xs">
          {data.overdue_plan_items.slice(0, 8).map((p, i) => <li key={`p${i}`} className="flex flex-wrap justify-between gap-2"><span><b>{p.plan}:</b> {p.text}</span><span className="text-destructive">متأخر منذ {p.due}{p.owner ? ` · ${p.owner}` : ""}</span></li>)}
          {data.overdue_plan_items.length > 8 && <li className="text-muted-foreground">و{ar(data.overdue_plan_items.length - 8)} بنود متأخرة أخرى {go("/plans", "فتح الخطط")}</li>}
          <li className="pt-1">إجراءات وخطط تطوير المعلمين المفتوحة: <b>{ar(data.open_actions.length)}</b>{lateActions.length ? <span className="text-destructive"> · منها {ar(lateActions.length)} متأخرة</span> : null} {go("/visits", "فتح إدارة الأداء الوظيفي")}</li>
          {lateActions.slice(0, 5).map((a, i) => <li key={`a${i}`} className="text-muted-foreground">• {a.teacher}: {a.title} (حتى {a.due})</li>)}
        </ul>
      </div>}
    </section>
  );
}
const List = ({ children, empty, action }: { children: ReactNode[]; empty: string; action: ReactNode }) => <>
  {children.length ? <ul className="person-list">{children}</ul> : <p className="text-muted-foreground">{empty}</p>}
  {action && <div className="mt-2">{action}</div>}
</>;
const Row = ({ a, b, warn }: { a: string; b: string; warn?: boolean }) => <li><PersonRow name={a} role={<span className={warn ? "text-destructive" : "text-muted-foreground"}>{b}</span>} /></li>;
