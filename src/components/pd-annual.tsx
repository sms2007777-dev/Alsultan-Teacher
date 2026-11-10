import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Award, RefreshCw, Search, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ar } from "@/lib/schedule-utils";
import { PD_ANNUAL_TARGET, PD_POINTS, inYear, participates, pdPoints } from "@/lib/pd-points";
import { getPdAnnualOverview } from "@/lib/pd-annual.functions";
import { PdAnnualReport } from "@/components/pd-annual-report";
import type { AnnualProgram, AnnualTeacher } from "@/lib/pd-annual-report";

type Prog = { teacher_id: string; duration: number; duration_unit: string; year: number };
type Meet = { id: string; title: string; leader_id: string | null; member_ids: string[]; meeting_date: string | null; completed_at: string | null; status: string };
type Person = { id: string; full_name: string; national_id: string; position?: string };
const hrs = (p: Prog) => Number(p.duration || 0) * (p.duration_unit === "days" ? 5 : 1);

/** شاشة المتابعة السنوية: ساعات السنة الميلادية + حالة الإنجاز + المجتمعات المهنية + النقاط، بتحديث تلقائي. */
export function PdAnnualTracker() {
  const year = new Date().getFullYear();
  const [people, setPeople] = useState<{ id: string; full_name: string }[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [progs, setProgs] = useState<Prog[]>([]);
  const [meets, setMeets] = useState<Meet[]>([]);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "done" | "not">("all");
  const [open, setOpen] = useState<string | null>(null);
  const [at, setAt] = useState<Date | null>(null);
  const [reportTeachers, setReportTeachers] = useState<AnnualTeacher[]>([]);
  const [reportPrograms, setReportPrograms] = useState<AnnualProgram[]>([]);
  const [principal, setPrincipal] = useState("");
  const fetchOverview = useServerFn(getPdAnnualOverview);

  async function load() {
    const overview = await fetchOverview();
    const teachers = overview.teachers as Person[];
    setReportTeachers(overview.teachers);
    setReportPrograms(overview.programs);
    const school = await supabase.from("school_profile").select("principal_name").eq("id", 1).maybeSingle();
    setPrincipal(school.data?.principal_name ?? "");
    const teacherIds = new Set(teachers.map((x) => x.national_id));
    const teacherNames = new Set(teachers.map((x) => x.full_name.trim()));
    const staff = (overview.staff as Person[])
      .filter((x) => !teacherIds.has(x.national_id) && !teacherNames.has(x.full_name.trim()))
      .map((x) => ({ id: x.id, full_name: `${x.full_name} (${x.position || "إداري"})` }));
    setPeople([
      ...teachers.map((x) => ({ id: x.id, full_name: x.full_name })),
      ...staff,
    ].sort((a, b) => a.full_name.localeCompare(b.full_name, "ar")));
    setNames(new Map([...(overview.staff as Person[]), ...teachers].map((x) => [x.id, x.full_name])));
    setProgs((overview.programs as Prog[]).filter((x) => x.year === year));
    setMeets((overview.meetings as Meet[]).filter((x) => inYear(x, year)));
    setAt(new Date());
  }
  useEffect(() => {
    void load();
    const ch = supabase.channel("pd-annual")
      .on("postgres_changes", { event: "*", schema: "public", table: "pd_programs" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "plc_meetings" }, () => void load())
      .subscribe();
    const iv = setInterval(() => void load(), 30000);
    const onPd = () => void load();
    window.addEventListener("pd-programs-changed", onPd);
    window.addEventListener("focus", onPd);
    return () => { void supabase.removeChannel(ch); clearInterval(iv); window.removeEventListener("pd-programs-changed", onPd); window.removeEventListener("focus", onPd); };
  }, []);

  const rows = useMemo(() => people.map((t) => {
    const hours = progs.filter((p) => p.teacher_id === t.id).reduce((s, p) => s + hrs(p), 0);
    const mine = meets.filter((m) => participates(m, t.id));
    const partners = [...new Set(mine.flatMap((m) => [m.leader_id, ...(m.member_ids ?? [])]).filter((x): x is string => !!x && x !== t.id))].map((id) => names.get(id) ?? "—");
    return { ...t, hours, done: hours >= PD_ANNUAL_TARGET, mine, partners, points: pdPoints(hours, mine.length) };
  }).sort((a, b) => b.points - a.points), [people, progs, meets, names]);

  const shown = rows.filter((r) => (!q || r.full_name.includes(q.trim())) && (filter === "all" || (filter === "done" ? r.done : !r.done)));
  const doneN = rows.filter((r) => r.done).length;
  const Stat = ({ l, v, cls }: { l: string; v: string; cls: string }) => <div className={`rounded-xl border p-3 ${cls}`}><div className="text-xs opacity-80">{l}</div><div className="font-display text-2xl font-bold">{v}</div></div>;

  return (
    <>
    <PdAnnualReport teachers={reportTeachers} programs={reportPrograms} principal={principal} />
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><div className="font-display text-lg font-bold">متابعة الإنجاز السنوي — {ar(year)} م</div>
          <div className="text-xs text-muted-foreground">الهدف {ar(PD_ANNUAL_TARGET)} ساعة · النقاط: {ar(PD_POINTS.perHour)} لكل ساعة + {ar(PD_POINTS.achievedBonus)} عند تحقيق الهدف + {ar(PD_POINTS.perCommunity)} لكل مجتمع مهني</div></div>
        <button onClick={() => void load()} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs"><RefreshCw className="h-3.5 w-3.5" />تحديث{at ? ` · ${at.toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" })}` : ""}</button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat l="عدد المنسوبين" v={ar(rows.length)} cls="border-border" />
        <Stat l="منجز" v={ar(doneN)} cls="border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200" />
        <Stat l="لم ينجز" v={ar(rows.length - doneN)} cls="border-destructive/40 bg-destructive/10 text-destructive" />
        <Stat l="مجتمعات منجزة هذا العام" v={ar(meets.length)} cls="border-gold/50 bg-gold/10" />
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[180px] flex-1"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن منسوب" className="w-full rounded-lg border border-border bg-background px-3 py-2 pr-9 text-sm" /></div>
        {(["all", "done", "not"] as const).map((f) => <button key={f} onClick={() => setFilter(f)} className={`rounded-lg px-3 py-2 text-sm ${filter === f ? "bg-primary text-primary-foreground" : "border border-border"}`}>{f === "all" ? "الكل" : f === "done" ? "منجز" : "لم ينجز"}</button>)}
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        {shown.map((r) => (
          <div key={r.id} className={`rounded-xl border p-3 transition ${r.done ? "border-sky-300 bg-sky-50 dark:bg-sky-950/30" : "border-destructive/40 bg-destructive/5"}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="font-bold leading-snug">{r.full_name}</div>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${r.done ? "bg-sky-500 text-white" : "bg-destructive text-destructive-foreground"}`}>{r.done ? "منجز" : "لم ينجز"}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className={`h-full ${r.done ? "bg-sky-500" : "bg-destructive"}`} style={{ width: `${Math.min(100, (r.hours / PD_ANNUAL_TARGET) * 100)}%` }} /></div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-background/70 p-1.5"><div className="text-muted-foreground">الساعات</div><b className="text-sm">{ar(+r.hours.toFixed(1))} / {ar(PD_ANNUAL_TARGET)}</b></div>
              <button onClick={() => setOpen(open === r.id ? null : r.id)} className="rounded-lg bg-background/70 p-1.5 hover:ring-1 hover:ring-primary/40"><div className="flex items-center justify-center gap-1 text-muted-foreground"><Users className="h-3 w-3" />المجتمعات</div><b className="text-sm">{ar(r.mine.length)}</b></button>
              <div className="rounded-lg bg-gold/15 p-1.5"><div className="flex items-center justify-center gap-1 text-muted-foreground"><Award className="h-3 w-3" />النقاط</div><b className="text-sm">{ar(r.points)}</b></div>
            </div>
            {open === r.id && (
              <div className="mt-2 rounded-lg bg-background/80 p-2 text-xs leading-6">
                {!r.mine.length ? "لم يشارك في مجتمعات منجزة هذا العام." : <>
                  <ul className="list-disc pr-4">{r.mine.map((m) => <li key={m.id}>{m.title}{m.leader_id === r.id ? " (قائد)" : ""}</li>)}</ul>
                  <div className="mt-1"><b>شارك معه:</b> {r.partners.join("، ") || "—"}</div>
                </>}
              </div>
            )}
          </div>
        ))}
        {!shown.length && <p className="text-sm text-muted-foreground">لا يوجد منسوبون مطابقون.</p>}
      </div>
    </div>
    </>
  );
}
