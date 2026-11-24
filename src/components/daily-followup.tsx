import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Activity, ArrowUpLeft, AlertTriangle, CalendarClock, CheckCircle2, ChevronDown, ClipboardList, FileSignature, RefreshCw, UserX } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ar } from "@/lib/schedule-utils";
import { PrincipalWeekly } from "@/components/principal-weekly";
import { Button } from "@/components/ui/button";
import { LatenessActions } from "@/components/lateness-followup";
import type { LatenessFollowupRow } from "@/lib/lateness-followup";
import { toast } from "sonner";
import "./daily-followup.css";
import { DashboardAttendance } from '@/components/dashboard-attendance';
import { useSchoolDayOff } from '@/hooks/use-school-day-off';
import { dailyMetrics, metricChange } from '@/lib/dashboard-metrics';
import { MetricTrend } from '@/components/metric-trend';

type Overview = {
  absences: { name: string; kind: string; excused: boolean; note: string }[];
  lateness: { name: string; kind: string; minutes: number; excused: boolean }[];
  substitutions: { period: number; teacher: string; grade: string; section: string; subject: string; substitute: string | null }[];
  circulars: { id: string; title: string; date: string; total: number; signed: number; pending: string[] }[];
  overdue_plan_items: { plan: string; text: string; due: string; owner: string | null }[];
  open_actions: { teacher: string; title: string; due: string | null; kind: string }[];
};
type Key = "abs" | "sub" | "late" | "circ" | "actions";
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hij = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
const LATE_KIND: Record<string, string> = { morning: "تأخر صباحي", early_leave: "خروج قبل نهاية الدوام", late_entry: "تأخر عن دخول الحصة", early_exit: "خروج قبل نهاية الحصة", missed_standby: "عدم حضور الانتظار", missed_duty: "عدم تفعيل المناوبة" };

export function DailyFollowup({ isAdmin }: { isAdmin: boolean }) {
  const [date, setDate] = useState(() => iso(new Date()));
  const off = useSchoolDayOff(date);
  const [data, setData] = useState<Overview | null | undefined>(undefined);
  const [open, setOpen] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<ReturnType<typeof dailyMetrics>[]>([]);
  useEffect(() => {
    let active = true;
    setHistory([]);
    const dates = Array.from({ length: 5 }, (_, i) => { const day = new Date(date + 'T12:00:00'); day.setDate(day.getDate() - (5 - i)); return iso(day); });
    void Promise.all(dates.map(d => supabase.rpc('daily_followup_overview', { _date: d }))).then(results => {
      if (!active || results.some(r => r.error || !r.data)) return;
      setHistory(results.map(r => dailyMetrics(r.data as unknown as Overview)));
    });
    return () => { active = false; };
  }, [date]);
  const [year, setYear] = useState(1448);
  const [actions, setActions] = useState<{ rows: LatenessFollowupRow[]; from: string; to: string } | null>(null);
  const requestId = useRef(0);
  const load = useCallback(async (silent = false) => {
    const current = ++requestId.current;
    if (!silent) setBusy(true);
    try {
      const [overview, followup] = await Promise.all([
        supabase.rpc("daily_followup_overview", { _date: date }),
        supabase.rpc("teacher_lateness_followup", { _year: year, _date: date }),
      ]);
      if (current !== requestId.current) return;
      if (!overview.error) setData(overview.data as unknown as Overview | null);
      if (followup.error) {
        if (!silent) toast.error("تعذّر تحميل متابعة إجراءات التأخر؛ أعد التحديث");
      } else setActions(followup.data as unknown as { rows: LatenessFollowupRow[]; from: string; to: string });
    } catch {
      if (current === requestId.current && !silent) toast.error("تعذّر تحديث المتابعة؛ أعد المحاولة");
    } finally {
      if (current === requestId.current) setBusy(false);
    }
  }, [date, year]);
  useEffect(() => {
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
  }, [load]);
  if (!data) return null;

  const uncovered = data.substitutions.filter((s) => !s.substitute).length;
  const today = iso(new Date());
  const lateActions = data.open_actions.filter((a) => a.due && a.due < today);
  const pendingSign = data.circulars.reduce((n, c) => n + (c.total - c.signed), 0);
  const tiles: { k: Key; icon: ReactNode; n: number; label: string; sub: string; alert: boolean }[] = [
    { k: "abs", icon: <UserX className="h-5 w-5" />, n: data.absences.length, label: "غياب اليوم", sub: `${ar(data.absences.filter((a) => !a.excused).length)} بدون عذر`, alert: data.absences.some((a) => !a.excused) },
    { k: "late", icon: <CalendarClock className="h-5 w-5" />, n: data.lateness.length, label: "تأخر وخروج مبكر", sub: `${ar(data.lateness.reduce((m, l) => m + (l.minutes || 0), 0))} دقيقة`, alert: false },
    { k: "sub", icon: <ClipboardList className="h-5 w-5" />, n: data.substitutions.length, label: "حصص الانتظار", sub: uncovered ? `${ar(uncovered)} بلا بديل` : "كلها مغطاة", alert: uncovered > 0 },
    { k: "circ", icon: <FileSignature className="h-5 w-5" />, n: pendingSign, label: "توقيعات تعاميم ناقصة", sub: `في ${ar(data.circulars.length)} تعميم`, alert: pendingSign > 0 },
    { k: "actions", icon: <CalendarClock className="h-5 w-5" />, n: actions?.rows.length ?? 0, label: "متابعة التأخر", sub: actions ? `إجراءات غير مستكملة · ${ar(year)}هـ` : "تعذّر تحميل المتابعة", alert: !actions || actions.rows.length > 0 },
  ];
  const go = (to: string, label: string) => isAdmin ? <Button asChild variant="link" size="sm"><Link to={to as never}>{label}<ArrowUpLeft /></Link></Button> : null;

  return (
    <section className="daily-followup ds-rise mt-8" aria-label="لوحة المتابعة اليومية">
      <div className="daily-heading flex flex-wrap items-center gap-3">
        <span className="daily-heading-icon"><Activity aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-extrabold sm:text-xl">لوحة المتابعة اليومية</h2>
          <p className="mt-1 text-xs text-muted-foreground">{hij(date)}</p>
          {off && <p className="mt-1 text-xs font-bold text-info">{off}</p>}
        </div>
        <div className="daily-date flex items-center gap-2"><input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="min-w-0 rounded-md border border-input bg-card px-3 py-2 text-sm" aria-label="تاريخ المتابعة" />
        <Button onClick={() => void load()} disabled={busy} variant="outline" size="icon" aria-label="تحديث" title="تحديث"><RefreshCw className={busy ? "animate-spin" : ""} /></Button></div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {tiles.filter(t => t.k !== "actions").map((t) => {
          const key = t.k === 'actions' ? 'late' : t.k;
          const previous = history.at(-1)?.[key];
          const change = previous == null ? null : metricChange(t.n, previous);
          return (
          <Button variant="ghost" key={t.k} onClick={() => setOpen(open === t.k ? null : t.k)} aria-expanded={open === t.k} aria-controls="daily-followup-details"
            data-tone={t.k} data-active={open === t.k} className="daily-metric">
            <div className="flex w-full items-center justify-between"><span className="daily-metric-icon">{t.icon}</span><ChevronDown className={`text-muted-foreground transition-transform ${open === t.k ? "rotate-180" : ""}`} /></div>
            <div className="daily-metric-number">{ar(t.n)}</div>
            <div className="text-sm font-bold leading-relaxed">{t.label}</div>
            <div className={`mt-2 flex items-center gap-1.5 text-xs ${t.alert ? "text-destructive" : "text-muted-foreground"}`}>{t.alert ? <AlertTriangle /> : <CheckCircle2 />}{t.sub}</div>
            {change !== null && <div className={`mt-2 text-xs ${change > 0 ? 'text-warning' : change < 0 ? 'text-success' : 'text-muted-foreground'}`}>{change > 0 ? '+' : ''}{ar(change)}٪ عن اليوم السابق</div>}
            <div className="mt-auto w-full pt-3"><MetricTrend values={[...history.map(h => h[key]), t.n]} /></div>
          </Button>
        ); })}
      </div>

      <Button variant="outline" className="mt-4 h-auto w-full justify-between whitespace-normal p-5 text-start" onClick={() => setOpen(open === "actions" ? null : "actions")} aria-expanded={open === "actions"} aria-controls="daily-followup-details"><span className="flex items-center gap-3"><CalendarClock /><span>متابعة التأخر</span></span><span className="text-destructive">{actions ? ar(actions.rows.length) : "—"}</span><ChevronDown /></Button>
      {isAdmin && <DashboardAttendance date={date} />}

      {open && <div id="daily-followup-details" className="daily-details mt-4 text-sm">
        <h3 className="mb-3 flex items-center gap-2 font-bold text-primary">{tiles.find(t => t.k === open)?.icon}{tiles.find(t => t.k === open)?.label}</h3>
        {open === "actions" && (actions ? <LatenessActions rows={actions.rows} year={year} date={date} from={actions.from} to={actions.to} onYear={setYear} onComplete={load} /> : <p className="text-destructive">تعذّر تحميل متابعة التأخر. اضغط تحديث لإعادة المحاولة.</p>)}
        {open === "abs" && <List empty="لا يوجد غياب مسجل لهذا اليوم." action={go("/discipline/attendance", "فتح سجل الدوام")}>
          {data.absences.map((a, i) => <Row key={i} a={a.name} b={`${a.kind === "staff" ? "إداري" : "معلم"} · ${a.excused ? `بعذر${a.note ? ` (${a.note})` : ""}` : "بدون عذر"}`} warn={!a.excused} />)}
        </List>}
        {open === "late" && <List empty="لا يوجد تأخر أو خروج مبكر مسجل." action={go("/discipline/attendance", "فتح سجل الدوام")}>
          {data.lateness.map((l, i) => <Row key={i} a={l.name} b={`${LATE_KIND[l.kind] ?? l.kind} · ${ar(l.minutes)} دقيقة${l.excused ? " · بعذر" : ""}`} />)}
        </List>}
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
      {isAdmin && <PrincipalWeekly />}
    </section>
  );
}
const List = ({ children, empty, action }: { children: ReactNode[]; empty: string; action: ReactNode }) => <>
  {children.length ? <ul className="divide-y divide-border">{children}</ul> : <p className="text-muted-foreground">{empty}</p>}
  {action && <div className="mt-2">{action}</div>}
</>;
const Row = ({ a, b, warn }: { a: string; b: string; warn?: boolean }) => <li className="flex flex-wrap items-center justify-between gap-2 py-3"><span className="font-medium">{a}</span><span className={`text-xs leading-relaxed ${warn ? "text-destructive" : "text-muted-foreground"}`}>{b}</span></li>;
