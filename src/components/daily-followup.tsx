import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, CalendarClock, ChevronDown, ClipboardList, FileSignature, RefreshCw, UserX } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ar } from "@/lib/schedule-utils";
import { PrincipalWeekly } from "@/components/principal-weekly";

type Overview = {
  absences: { name: string; kind: string; excused: boolean; note: string }[];
  lateness: { name: string; kind: string; minutes: number; excused: boolean }[];
  substitutions: { period: number; teacher: string; grade: string; section: string; subject: string; substitute: string | null }[];
  circulars: { id: string; title: string; date: string; total: number; signed: number; pending: string[] }[];
  overdue_plan_items: { plan: string; text: string; due: string; owner: string | null }[];
  open_actions: { teacher: string; title: string; due: string | null; kind: string }[];
};
type Key = "abs" | "sub" | "late" | "circ";
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hij = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
const LATE_KIND: Record<string, string> = { morning: "تأخر صباحي", early_leave: "خروج قبل نهاية الدوام", late_entry: "تأخر عن دخول الحصة", early_exit: "خروج قبل نهاية الحصة", missed_standby: "عدم حضور الانتظار", missed_duty: "عدم تفعيل المناوبة" };

export function DailyFollowup({ isAdmin }: { isAdmin: boolean }) {
  const [date, setDate] = useState(() => iso(new Date()));
  const [data, setData] = useState<Overview | null | undefined>(undefined);
  const [open, setOpen] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true);
    const { data: d, error } = await supabase.rpc("daily_followup_overview", { _date: date });
    setBusy(false);
    setData(error ? null : (d as unknown as Overview | null));
  };
  useEffect(() => { void load(); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps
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
  ];
  const go = (to: string, label: string) => isAdmin ? <Link to={to as never} className="text-xs font-bold text-primary underline">{label}</Link> : null;

  return (
    <section className="ds-rise mt-6 rounded-2xl border border-gold/40 bg-card p-5 shadow-sm" aria-label="لوحة المتابعة اليومية">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-extrabold">لوحة المتابعة اليومية</h2>
          <p className="text-xs text-muted-foreground">{hij(date)}</p>
        </div>
        <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm" aria-label="تاريخ المتابعة" />
        <button onClick={load} className="grid h-9 w-9 place-items-center rounded-lg border border-border text-primary hover:border-gold" aria-label="تحديث"><RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /></button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <button key={t.k} onClick={() => setOpen(open === t.k ? null : t.k)} aria-expanded={open === t.k}
            className={`rounded-xl border p-3 text-start transition hover:-translate-y-0.5 ${open === t.k ? "border-primary bg-primary/5" : t.alert ? "border-destructive/50" : "border-border hover:border-gold"}`}>
            <div className="flex items-center justify-between"><span className={t.alert ? "text-destructive" : "text-primary"}>{t.icon}</span><ChevronDown className={`h-4 w-4 text-muted-foreground transition ${open === t.k ? "rotate-180" : ""}`} /></div>
            <div className="mt-2 font-display text-2xl">{ar(t.n)}</div>
            <div className="text-sm font-bold">{t.label}</div>
            <div className={`text-xs ${t.alert ? "text-destructive" : "text-muted-foreground"}`}>{t.sub}</div>
          </button>
        ))}
      </div>

      {open && <div className="mt-4 rounded-xl border border-border p-3 text-sm">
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

      {(data.overdue_plan_items.length > 0 || data.open_actions.length > 0) && <div className="mt-4 rounded-xl bg-muted/40 p-3">
        <h3 className="mb-2 flex items-center gap-2 text-sm font-bold"><AlertTriangle className="h-4 w-4 text-destructive" /> المتأخر والمفتوح</h3>
        <ul className="space-y-1.5 text-xs">
          {data.overdue_plan_items.slice(0, 8).map((p, i) => <li key={`p${i}`} className="flex flex-wrap justify-between gap-2"><span><b>{p.plan}:</b> {p.text}</span><span className="text-destructive">متأخر منذ {p.due}{p.owner ? ` · ${p.owner}` : ""}</span></li>)}
          {data.overdue_plan_items.length > 8 && <li className="text-muted-foreground">و{ar(data.overdue_plan_items.length - 8)} بنود متأخرة أخرى {go("/plans", "فتح الخطط")}</li>}
          <li className="pt-1">إجراءات وخطط تطوير المعلمين المفتوحة: <b>{ar(data.open_actions.length)}</b>{lateActions.length ? <span className="text-destructive"> · منها {ar(lateActions.length)} متأخرة</span> : null} {go("/visits", "فتح إدارة أداء المعلم")}</li>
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
const Row = ({ a, b, warn }: { a: string; b: string; warn?: boolean }) => <li className="flex flex-wrap justify-between gap-2 py-1.5"><span className="font-medium">{a}</span><span className={`text-xs ${warn ? "text-destructive" : "text-muted-foreground"}`}>{b}</span></li>;
