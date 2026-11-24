import { mergeDual } from "@/lib/people";
import { DayOffBanner } from "@/hooks/use-school-day-off";
import { printPage } from "@/lib/print";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Flag, Search, UserX, ZapOff, Check, RotateCcw, Save, Printer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { projectAssembly, type LinkedAbsence, type MorningLate } from "@/lib/attendance-links";

export const Route = createFileRoute("/_authenticated/discipline_/assembly")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "الطابور الصباحي | منصة السلطان المدرسية" },
      { name: "description", content: "تسجيل حضور المعلمين وفاعليتهم في الطابور الصباحي بضغطة واحدة." },
      { property: "og:title", content: "الطابور الصباحي | منصة السلطان المدرسية" },
      { property: "og:description", content: "حضور وفاعلية المعلمين في الطابور الصباحي." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AssemblyPage,
});

type Teacher = { id: string; full_name: string; staff?: boolean; role?: string };
type Rec = { teacher_id: string; assembly_date: string; absent: boolean; inactive: boolean; excused?: boolean };
const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const hijri = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00")); } catch { return ""; } };
const coll = new Intl.Collator("ar-SA");
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const weekStart = (value: string) => { const d = new Date(value + "T12:00:00"); d.setDate(d.getDate() - d.getDay()); return d; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return iso(x); };
const shortDate = (d: string) => new Intl.DateTimeFormat("ar-SA-u-ca-gregory", { day: "numeric", month: "numeric" }).format(new Date(d + "T12:00:00"));
const dayLabel = (d: string) => new Intl.DateTimeFormat("ar-SA", { weekday: "long" }).format(new Date(d + "T12:00:00"));

function AssemblyPage() {
  const { isAdmin, user } = Route.useRouteContext();
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [date, setDate] = useState(today());
  const [absent, setAbsent] = useState<Set<string>>(new Set());
  const [inactive, setInactive] = useState<Set<string>>(new Set());
  const [assemblyYear, setAssemblyYear] = useState<Rec[]>([]);
  const [schoolAbsences, setSchoolAbsences] = useState<{ teacher_id: string; absence_date: string }[]>([]);
  const [morningLates, setMorningLates] = useState<MorningLate[]>([]);
  const [printNote, setPrintNote] = useState("");
  const [q, setQ] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState<"day" | "week" | "report">("day");
  const y = date.slice(0, 4);

  useEffect(() => {
    const qy = supabase.from("teachers").select("id,full_name");
    Promise.all([
      isAdmin ? qy : qy.eq("user_id", user.id),
      isAdmin ? supabase.from("staff").select("id,full_name,position").eq("is_active", true) : Promise.resolve({ data: [] as { id: string; full_name: string; position: string }[] }),
    ]).then(([t, s]) => {
      const staff: Teacher[] = (s.data ?? []).map((r) => ({ id: r.id, full_name: r.full_name, staff: true, role: r.position }));
      setTeachers(mergeDual([...((t.data ?? []) as Teacher[]), ...staff]).sort((a, b) => coll.compare(a.full_name, b.full_name)));
    });
  }, []);

  async function loadYear() {
    const read = async (table: "morning_assembly" | "staff_assembly" | "teacher_absences" | "staff_absences", school: boolean) => {
      const rows: unknown[] = [];
      for (let offset = 0; ; offset += 1000) {
        const column = school ? "absence_date" : "assembly_date";
        const result = await supabase.from(table).select(school ? "teacher_id,absence_date" : "teacher_id,assembly_date,absent,inactive")
          .gte(column, `${y}-01-01`).lte(column, `${y}-12-31`).order("id").range(offset, offset + 999);
        if (result.error) throw result.error;
        const batch = result.data ?? [];
        rows.push(...batch);
        if (batch.length < 1000) return rows;
      }
    };
    try {
      const readLates = async (table: "teacher_lateness" | "staff_lateness") => {
        const rows: MorningLate[] = [];
        for (let offset = 0; ; offset += 1000) {
          const result = await supabase.from(table).select("teacher_id,late_date,kind,excused").eq("kind", "morning").gte("late_date", `${y}-01-01`).lte("late_date", `${y}-12-31`).order("id").range(offset, offset + 999);
          if (result.error) throw result.error;
          rows.push(...(result.data ?? []));
          if ((result.data ?? []).length < 1000) return rows;
        }
      };
      const [a, b, ta, sa, tl, sl] = await Promise.all([
        read("morning_assembly", false), isAdmin ? read("staff_assembly", false) : [],
        read("teacher_absences", true), isAdmin ? read("staff_absences", true) : [],
        readLates("teacher_lateness"), isAdmin ? readLates("staff_lateness") : [],
      ]);
      setAssemblyYear([...a, ...b] as Rec[]);
      setSchoolAbsences([...ta, ...sa] as { teacher_id: string; absence_date: string }[]);
      setMorningLates([...tl, ...sl]);
    } catch { setMsg("تعذّر تحميل سجل الطابور والغياب؛ أعد فتح الصفحة."); }
  }
  useEffect(() => { loadYear(); }, [y]);
  const year = useMemo(() => {
    return projectAssembly(assemblyYear, morningLates, schoolAbsences as LinkedAbsence[]);
  }, [assemblyYear, schoolAbsences, morningLates]);
  const schoolAbsentToday = useMemo(() => new Set(schoolAbsences.filter((r) => r.absence_date === date).map((r) => r.teacher_id)), [schoolAbsences, date]);
  const lateToday = useMemo(() => new Set(morningLates.filter(l => l.late_date === date).map(l => l.teacher_id)), [morningLates, date]);
  const effectiveAbsent = useMemo(() => new Set([...absent, ...schoolAbsentToday, ...lateToday]), [absent, schoolAbsentToday, lateToday]);
  useEffect(() => {
    const day = assemblyYear.filter((r) => r.assembly_date === date);
    setAbsent(new Set(day.filter((r) => r.absent).map((r) => r.teacher_id)));
    setInactive(new Set(day.filter((r) => r.inactive).map((r) => r.teacher_id)));
    setDirty(false);
  }, [date, assemblyYear]);

  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, id: string, other?: [Set<string>, (s: Set<string>) => void]) => {
    const n = new Set(set); n.has(id) ? n.delete(id) : n.add(id); setter(n);
    if (other && n.has(id)) { const o = new Set(other[0]); o.delete(id); other[1](o); }
    setDirty(true); setMsg("");
  };

  async function save() {
    setSaving(true);
    await Promise.all([supabase.from("morning_assembly").delete().eq("assembly_date", date), supabase.from("staff_assembly").delete().eq("assembly_date", date)]);
    const rows = teachers.filter((t) => absent.has(t.id) || inactive.has(t.id)).map((t) => ({ staff: t.staff, teacher_id: t.id, assembly_date: date, absent: absent.has(t.id), inactive: inactive.has(t.id) }));
    const strip = (r: (typeof rows)[number]) => ({ teacher_id: r.teacher_id, assembly_date: r.assembly_date, absent: r.absent, inactive: r.inactive });
    const tr = rows.filter((r) => !r.staff).map(strip), sr = rows.filter((r) => r.staff).map(strip);
    const [e1, e2] = await Promise.all([tr.length ? supabase.from("morning_assembly").insert(tr) : { error: null }, sr.length ? supabase.from("staff_assembly").insert(sr) : { error: null }]);
    const error = e1.error || e2.error;
    setSaving(false);
    if (error) return setMsg("تعذّر الحفظ");
    setMsg("تم حفظ الطابور ✓"); await loadYear();
  }

  const shown = teachers.filter((t) => t.full_name.includes(q.trim()));
  const total = teachers.length, nAbs = teachers.filter((t) => effectiveAbsent.has(t.id)).length, nIn = teachers.filter((t) => inactive.has(t.id) && !effectiveAbsent.has(t.id)).length, nPres = total - nAbs, nAct = nPres - nIn;
  const rate = total ? Math.round((nPres / total) * 100) : 0;
  const isWeekend = [5, 6].includes(new Date(date + "T12:00:00").getDay());

  const report = useMemo(() => {
    const days = new Set(year.map((r) => r.assembly_date)).size;
    return teachers.map((t) => {
      const rs = year.filter((r) => r.teacher_id === t.id);
      return { t, abs: rs.filter((r) => r.absent).length, ina: rs.filter((r) => r.inactive).length, days };
    }).sort((a, b) => b.abs + b.ina - (a.abs + a.ina) || coll.compare(a.t.full_name, b.t.full_name));
  }, [year, teachers]);
  const weekDates = useMemo(() => {
    const start = weekStart(date);
    return Array.from({ length: 5 }, (_, i) => addDays(start, i));
  }, [date]);
  const noteKey = `sultan-assembly-print-note:${user.id}:${weekDates[0]}`;
  useEffect(() => {
    try { setPrintNote(localStorage.getItem(noteKey) ?? ""); } catch { setPrintNote(""); }
  }, [noteKey]);
  const updatePrintNote = (value: string) => {
    setPrintNote(value);
    try { localStorage.setItem(noteKey, value); } catch { /* printing remains available */ }
  };
  const weekStatus = (teacherId: string, day: string) => {
    if (schoolAbsences.some((r) => r.teacher_id === teacherId && r.absence_date === day)) return "غائب";
    const rec = year.find((r) => r.teacher_id === teacherId && r.assembly_date === day);
    return rec?.absent ? rec.excused ? "لم يحضر ( يوجد عذر )" : "لم يحضر الطابور" : rec?.inactive ? "غير فعّال" : "حاضر";
  };
  const weeklySummary = (teacherId: string, status: string) => weekDates.filter((d) => weekStatus(teacherId, d) === status).length;
  const weekAbsentCount = (teacherId: string) => weeklySummary(teacherId, "لم يحضر الطابور") + weeklySummary(teacherId, "لم يحضر ( يوجد عذر )") + weeklySummary(teacherId, "غائب");

  const btn = (on: boolean, tone: "d" | "g") => `inline-flex h-10 min-w-[92px] items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition active:scale-95 ${on ? (tone === "d" ? "border-destructive bg-destructive text-destructive-foreground" : "border-gold bg-gold text-foreground") : "border-border bg-background text-muted-foreground hover:border-primary"}`;

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <style>{`@media print{@page{size:A4 landscape;margin:5mm}html,body{background:var(--print-paper)!important}.assembly-screen{display:none!important}.assembly-week-print{display:block!important;background:var(--print-paper)!important;color:var(--print-ink)!important}.assembly-week-print table{width:100%!important;border-collapse:collapse!important;table-layout:fixed!important}.assembly-week-print th,.assembly-week-print td{border:1px solid var(--print-rule)!important;padding:.55mm .8mm!important;text-align:center!important;font-size:7pt!important;line-height:1!important}.assembly-week-print thead{display:table-header-group}.assembly-week-print tr{break-inside:avoid}.assembly-week-print .ph-logo{height:54px!important;max-width:130px!important}.assembly-week-print .ph-title{margin-top:1mm!important}.assembly-week-sign{margin-top:2.5mm!important;padding-inline:8mm!important;font-size:7.5pt!important;break-inside:avoid!important}}`}</style>
      <section className="assembly-week-print hidden bg-print-paper text-print-ink">
        <PrintHeader title="تقرير حضور الطابور الصباحي الأسبوعي" sub={`${shortDate(weekDates[0] ?? date)} – ${shortDate(weekDates[4] ?? date)}`} />
        <table>
          <thead><tr><th style={{ width: 34 }}>م</th><th style={{ width: 190, textAlign: "right" }}>الاسم</th>{weekDates.map((d) => <th key={d}>{dayLabel(d)}<span style={{ display: "block", fontSize: "8pt", fontWeight: 400 }}>{shortDate(d)}</span></th>)}<th>حضور</th><th>غياب</th><th>التوقيع</th></tr></thead>
          <tbody>{teachers.map((t, i) => <tr key={t.id}><td>{ar(i + 1)}</td><td style={{ textAlign: "right", fontWeight: 700 }}>{t.full_name}</td>{weekDates.map((d) => { const s = weekStatus(t.id, d); return <td key={d}>{s}</td>; })}<td>{ar(weeklySummary(t.id, "حاضر"))}</td><td>{ar(weekAbsentCount(t.id))}</td><td aria-label={`توقيع ${t.full_name}`}></td></tr>)}</tbody>
        </table>
        {printNote.trim() && <p className="mt-3 whitespace-pre-wrap break-words text-sm" dir="rtl">{printNote}</p>}
        <div className="assembly-week-sign" style={{ display: "flex", justifyContent: "space-between", marginTop: "10mm", paddingInline: "10mm", fontSize: "9pt", fontWeight: 700 }}><span>المتابع: ....................</span><span>مدير المدرسة: ....................</span></div>
      </section>
      <div className="assembly-screen">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5 sm:px-8">
          <Link to="/discipline" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الانضباط المدرسي <span className="mx-1">/</span> <span className="font-medium text-foreground">الطابور الصباحي</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-5 pb-28 pt-8 sm:px-8">
        <div className="flex items-center gap-4">
          <div className="ds-glyph"><Flag className="h-6 w-6" /></div>
          <div><h1 className="font-display text-3xl">الطابور الصباحي</h1><p className="mt-1 text-sm text-muted-foreground">{isAdmin ? "اضغط «لم يحضر» أو «غير فعّال» فقط — البقية حاضرون وفاعلون تلقائيًا" : "سجلي في الطابور الصباحي"}</p></div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-muted-foreground">اليوم<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 block h-11 w-44 rounded-lg border border-border bg-background px-3 text-sm" /><span className="mt-1 block text-[11px] text-gold">{hijri(date)}</span></label>
          <div className="basis-full"><DayOffBanner date={date} note="لا يُسمح بالإدخال في أيام الإجازات حسب التقويم المدرسي." /></div>
          <div className="mr-auto flex gap-1 rounded-lg border border-border bg-card p-1">
            {([["day", "تسجيل اليوم"], ["week", "التقرير الأسبوعي"], ["report", `تقرير ${ar(+y)}م`]] as const).map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`h-9 rounded-md px-4 text-sm ${tab === k ? "bg-primary text-primary-foreground" : ""}`}>{l}</button>)}
          </div>
        </div>

        {tab === "day" && <>
          {isWeekend && <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">هذا اليوم عطلة نهاية الأسبوع.</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4">
              <div className="grid h-14 w-14 place-items-center rounded-full font-display text-sm" style={{ background: `conic-gradient(var(--primary) ${rate * 3.6}deg, var(--muted) 0)` }}><span className="grid h-11 w-11 place-items-center rounded-full bg-card">{ar(rate)}٪</span></div>
              <div className="text-xs text-muted-foreground">نسبة الحضور</div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4"><div className="text-xs text-muted-foreground">حاضر</div><div className="mt-1 font-display text-2xl text-primary">{ar(nPres)}</div></div>
            <div className="rounded-xl border border-border bg-card p-4"><div className="text-xs text-muted-foreground">لم يحضر</div><div className="mt-1 font-display text-2xl text-destructive">{ar(nAbs)}</div></div>
            <div className="rounded-xl border border-border bg-card p-4"><div className="text-xs text-muted-foreground">فاعل / غير فعّال</div><div className="mt-1 font-display text-2xl">{ar(nAct)} <span className="text-base text-gold">/ {ar(nIn)}</span></div></div>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[200px]"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم" className="h-10 w-full rounded-lg border border-border bg-background pr-9 text-sm" /></div>
              <button onClick={() => { setAbsent(new Set()); setInactive(new Set()); setDirty(true); }} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm"><RotateCcw className="h-4 w-4" />الكل حاضر وفاعل</button>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {shown.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">لا يوجد معلمون أو إداريون</p>}
            {shown.map((t, i) => {
              const a = effectiveAbsent.has(t.id), n = inactive.has(t.id) && !a, schoolAbsent = schoolAbsentToday.has(t.id);
              return (
                <div key={t.id} className={`flex flex-wrap items-center gap-3 border-t border-border p-3 first:border-t-0 transition ${a ? "bg-destructive/5" : n ? "bg-gold/10" : ""}`}>
                  <span className="w-6 text-center text-xs text-muted-foreground">{ar(i + 1)}</span>
                  <div className="min-w-[140px] flex-1">
                    <div className="text-sm font-medium">{t.full_name}{t.staff && <span className="mr-2 rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-normal text-gold">{t.role || "إداري"}</span>}</div>
                    <div className={`text-[11px] ${a ? "text-destructive" : n ? "text-gold" : "text-primary"}`}>{schoolAbsent ? "غائب" : a ? morningLates.some(l => l.teacher_id === t.id && l.late_date === date && l.excused) ? "لم يحضر ( يوجد عذر )" : "لم يحضر الطابور" : n ? "حاضر · غير فعّال" : "حاضر · فعّال"}</div>
                  </div>
                  {isAdmin ? <>
                    <Button disabled={schoolAbsent || lateToday.has(t.id)} title={schoolAbsent ? "غياب مسجل في سجل الدوام" : lateToday.has(t.id) ? "تأخر صباحي مسجل في سجل الدوام" : undefined} onClick={() => toggle(absent, setAbsent, t.id, [inactive, setInactive])} className={btn(a, "d")}><UserX className="h-4 w-4" />{schoolAbsent ? "غائب" : "لم يحضر"}</Button>
                    <button disabled={a} onClick={() => toggle(inactive, setInactive, t.id)} className={`${btn(n, "g")} disabled:opacity-40`}><ZapOff className="h-4 w-4" />غير فعّال</button>
                  </> : !a && !n && <Check className="h-5 w-5 text-primary" />}
                </div>
              );
            })}
          </div>
        </>}

        {tab === "report" && (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>{["الاسم", "أيام مسجلة", "لم يحضر", "غير فعّال", "مؤشر الالتزام"].map((h) => <th key={h} className="px-4 py-3 text-right font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {report.map(({ t, abs, ina, days }) => {
                  const score = days ? Math.max(0, Math.round(100 - ((abs + ina * 0.5) / days) * 100)) : 100;
                  return (
                    <tr key={t.id} className="border-t border-border">
                      <td className="px-4 py-3 font-medium">{t.full_name}{t.staff && <span className="mr-2 text-[10px] text-gold">{t.role || "إداري"}</span>}</td>
                      <td className="px-4 py-3">{ar(days)}</td>
                      <td className="px-4 py-3 text-destructive">{ar(abs)}</td>
                      <td className="px-4 py-3 text-gold">{ar(ina)}</td>
                      <td className="px-4 py-3"><div className="flex items-center gap-2"><div className="h-2 w-24 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${score}%` }} /></div><span className="text-xs">{ar(score)}٪</span></div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {tab === "week" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center gap-3"><div><h2 className="font-display text-xl font-bold">تقرير الحضور الأسبوعي</h2><p className="text-xs text-muted-foreground">من {shortDate(weekDates[0] ?? date)} إلى {shortDate(weekDates[4] ?? date)}</p></div><Button className="ms-auto" onClick={() => printPage()}><Printer />طباعة التقرير الأسبوعي</Button></div>
            <label className="block space-y-2 text-sm font-medium">عبارة أسفل الجدول (اختياري)<Textarea value={printNote} onChange={(e) => updatePrintNote(e.target.value)} placeholder="اكتب العبارة" className="mt-2" /></label>
            <div className="overflow-x-auto rounded-xl border border-border bg-card"><table className="w-full min-w-[820px] text-sm"><thead className="bg-muted/50"><tr><th className="px-3 py-3 text-right">الاسم</th>{weekDates.map((d) => <th key={d} className="px-2 py-3 text-center">{dayLabel(d)}<span className="block text-[10px] font-normal text-muted-foreground">{shortDate(d)}</span></th>)}<th className="px-2 py-3 text-center">حضور</th><th className="px-2 py-3 text-center">لم يحضر الطابور</th><th className="px-2 py-3 text-center">غير فعّال</th></tr></thead><tbody>{teachers.map((t) => <tr key={t.id} className="border-t border-border"><td className="px-3 py-3 font-medium">{t.full_name}</td>{weekDates.map((d) => { const s = weekStatus(t.id, d); return <td key={d} className={`px-2 py-3 text-center text-xs font-medium ${s === "غائب" || s === "لم يحضر الطابور" ? "text-destructive" : s === "غير فعّال" ? "text-gold" : "text-primary"}`}>{s}</td>; })}<td className="px-2 py-3 text-center">{ar(weeklySummary(t.id, "حاضر"))}</td><td className="px-2 py-3 text-center text-destructive">{ar(weekAbsentCount(t.id))}</td><td className="px-2 py-3 text-center text-gold">{ar(weeklySummary(t.id, "غير فعّال"))}</td></tr>)}</tbody></table></div>
          </section>
        )}
      </main>

      {isAdmin && tab === "day" && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-3 sm:px-8">
            <span className="flex-1 text-xs text-muted-foreground">{msg || (dirty ? "تغييرات غير محفوظة" : "محفوظ")}</span>
            <button onClick={save} disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground disabled:opacity-60"><Save className="h-4 w-4" />{saving ? "جارٍ الحفظ…" : "حفظ الطابور"}</button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
