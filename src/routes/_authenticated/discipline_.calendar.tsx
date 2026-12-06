import { countedAbsences } from "@/lib/absence-accountability";
import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, CalendarClock, Check, Pencil, Plus, Settings2, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SchoolCalendarBoard } from "@/components/school-calendar-board";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/discipline_/calendar")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "التقويم المدرسي | منصة السلطان المدرسية" },
      { name: "description", content: "توزيع الأسابيع الدراسية والإجازات وملف التقويم المدرسي مع جدول الحصص اليومية." },
      { property: "og:title", content: "التقويم المدرسي | منصة السلطان المدرسية" },
      { property: "og:description", content: "أسابيع العام الدراسي وإجازاته وتوزيع الفصلين وملف التقويم الرسمي." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CalendarPage,
});

type Season = "summer" | "winter";
type Period = { id?: string; season: Season; period_no: number; label: string; start_time: string; end_time: string };
type Late = { id: string; teacher_id: string; late_date: string; kind: string; minutes: number; excused: boolean; event_time: string | null; period_no: number | null };
type Cfg = { active_season: Season; summer_from?: string | null; winter_from?: string | null };
type Teacher = { id: string; full_name: string };

const SEASON = { summer: "الدوام الصيفي", winter: "الدوام الشتوي" } as const;
const KIND_LABEL: Record<string, string> = {
  morning: "تأخر صباحي", early_leave: "خروج قبل نهاية الدوام", late_entry: "تأخر عن دخول الحصة",
  early_exit: "خروج قبل نهاية الحصة", missed_standby: "عدم حضور حصة الانتظار",
};
const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const pad = (n: number) => String(n).padStart(2, "0");
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const fmtTime = (t: string) => { const [h = 0, m = 0] = t.split(":").map(Number); return `${ar(h % 12 || 12)}:${pad(m).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(+d))} ${h < 12 ? "ص" : "م"}`; };
const hijri = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00")); } catch { return ""; } };
const inputCls = "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

function CalendarPage() {
  const { isAdmin, user } = Route.useRouteContext();
  const [tab, setTab] = useState<"weeks" | "periods">("weeks");
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [teacherId, setTeacherId] = useState("");
  const [date, setDate] = useState(today());
  const [cfg, setCfg] = useState<Cfg>({ active_season: "winter" });
  const [override, setOverride] = useState<Season | null>(null);
  const autoSeason: Season = !cfg.summer_from || !cfg.winter_from ? cfg.active_season : cfg.summer_from < cfg.winter_from ? (date >= cfg.summer_from && date < cfg.winter_from ? "summer" : "winter") : (date >= cfg.winter_from && date < cfg.summer_from ? "winter" : "summer");
  const season = override ?? autoSeason;
  const setSeason = (s: Season) => setOverride(s === autoSeason ? null : s);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [lates, setLates] = useState<Late[]>([]);
  const [absent, setAbsent] = useState(false);
  const [edit, setEdit] = useState<Period[] | null>(null);
  const [editSeason, setEditSeason] = useState<Season>("winter");
  const [row, setRow] = useState<{ id: string; label: string; start_time: string; end_time: string } | null>(null);
  const [rowBusy, setRowBusy] = useState(false);

  async function loadPeriods() {
    const { data } = await supabase.from("school_periods").select("*").order("period_no");
    setPeriods((data ?? []) as Period[]);
  }
  useEffect(() => {
    loadPeriods();
    supabase.from("attendance_settings").select("active_season,summer_from,winter_from").eq("id", 1).maybeSingle().then(({ data }) => { if (data) setCfg(data as Cfg); });
    if (isAdmin) supabase.from("teachers").select("id,full_name").order("full_name").then(({ data }) => setTeachers(data ?? []));
    else supabase.from("teachers").select("id,full_name").eq("user_id", user.id).maybeSingle().then(({ data }) => { if (data) { setTeachers([data]); setTeacherId(data.id); } });
  }, []);

  useEffect(() => {
    if (!teacherId) { setLates([]); setAbsent(false); return; }
    supabase.from("teacher_lateness").select("*").eq("teacher_id", teacherId).eq("late_date", date).then(({ data }) => setLates((data ?? []) as Late[]));
    supabase.from("teacher_absences").select("id,excused,excuse_note").eq("teacher_id", teacherId).eq("absence_date", date).then(({ data }) => setAbsent(countedAbsences(data ?? []).length > 0));
  }, [teacherId, date]);

  const dayPeriods = periods.filter((p) => p.season === season);
  const first = dayPeriods[0]?.period_no, last = dayPeriods[dayPeriods.length - 1]?.period_no;
  const byPeriod = useMemo(() => {
    const m: Record<number, Late[]> = {};
    for (const r of lates) {
      const no = r.period_no ?? (r.kind === "morning" ? first : r.kind === "early_leave" ? last : undefined);
      if (no != null) (m[no] ??= []).push(r);
    }
    return m;
  }, [lates, first, last]);
  const unassigned = lates.filter((r) => r.period_no == null && r.kind !== "morning" && r.kind !== "early_leave");
  const dayMissing = lates.filter((r) => !r.excused).reduce((a, r) => a + r.minutes, 0);
  const isWeekend = [5, 6].includes(new Date(date + "T12:00:00").getDay());

  function openEdit(s: Season) {
    setEditSeason(s);
    const cur = periods.filter((p) => p.season === s);
    setEdit(cur.length ? cur.map((p) => ({ ...p })) : Array.from({ length: 7 }, (_, i) => ({ season: s, period_no: i + 1, label: "", start_time: `${pad(7 + i)}:00`, end_time: `${pad(7 + i)}:45` })));
  }
  async function saveEdit() {
    if (!edit) return;
    await supabase.from("school_periods").delete().eq("season", editSeason);
    const rows = edit.map((p, i) => ({ season: editSeason, period_no: i + 1, label: p.label, start_time: p.start_time, end_time: p.end_time }));
    if (rows.length) { const { error } = await supabase.from("school_periods").insert(rows); if (error) return alert("تعذّر حفظ جدول الحصص"); }
    setEdit(null); loadPeriods();
  }

  async function saveRow() {
    if (!row) return;
    if (!row.start_time || !row.end_time || row.end_time <= row.start_time) return alert("وقت الخروج يجب أن يكون بعد وقت الدخول");
    setRowBusy(true);
    const { error } = await supabase.from("school_periods").update({ label: row.label, start_time: row.start_time, end_time: row.end_time }).eq("id", row.id);
    setRowBusy(false);
    if (error) return alert("تعذّر حفظ توقيت الحصة");
    setRow(null); loadPeriods();
  }

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5 sm:px-8">
          <Link to="/discipline" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الانضباط المدرسي <span className="mx-1">/</span> <span className="font-medium text-foreground">التقويم المدرسي</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-5 pb-16 pt-8 sm:px-8">
        <div className="flex items-center gap-4">
          <div className="ds-glyph"><CalendarClock className="h-6 w-6" /></div>
          <div><h1 className="font-display text-3xl">التقويم المدرسي</h1><p className="mt-1 text-sm text-muted-foreground">الأسابيع الدراسية والإجازات والحصص اليومية</p></div>
        </div>
        <FunctionGrid label="وظائف التقويم المدرسي" className=""><FunctionCard onClick={() => setTab("weeks")} active={tab === "weeks"}>توزيع الأسابيع والإجازات</FunctionCard><FunctionCard onClick={() => setTab("periods")} active={tab === "periods"}>الحصص اليومية</FunctionCard></FunctionGrid>
        {tab === "weeks" ? <SchoolCalendarBoard isAdmin={isAdmin} /> : <>
        <div className="flex flex-wrap items-start gap-3">
          {isAdmin ? (
            <label className="text-xs text-muted-foreground">المعلم
              <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className={`${inputCls} mt-1 w-60`}>
                <option value="">اختر المعلم</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
              </select>
            </label>
          ) : <div className="text-sm"><span className="text-xs text-muted-foreground">المعلم</span><div className="mt-2 font-medium">{teachers[0]?.full_name ?? "—"}</div></div>}
          <label className="text-xs text-muted-foreground">اليوم<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} mt-1 w-44`} /><span className="mt-1 block text-[11px] text-gold">{hijri(date)}</span></label>
          <div className="text-xs text-muted-foreground">الدوام
            <div className="mt-1 flex gap-1">{(["winter", "summer"] as const).map((s) => <button key={s} onClick={() => setSeason(s)} className={`h-11 rounded-lg border px-3 text-sm ${season === s ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>{SEASON[s]}</button>)}</div>
          </div>
          {isAdmin && <button onClick={() => openEdit(season)} className="mr-auto mt-5 inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm hover:border-primary"><Settings2 className="h-4 w-4 text-gold" />جدول الحصص</button>}
        </div>

        {teacherId && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-4"><div className="text-xs text-muted-foreground">حصص اليوم</div><div className="mt-1 font-display text-2xl">{ar(dayPeriods.length)}</div></div>
            <div className="rounded-xl border border-border bg-card p-4"><div className="text-xs text-muted-foreground">ما ينقصك اليوم (بدون عذر)</div><div className="mt-1 font-display text-2xl text-destructive">{ar(dayMissing)} د</div></div>
            <div className="col-span-2 rounded-xl border border-border bg-card p-4 sm:col-span-1"><div className="text-xs text-muted-foreground">الحالة</div><div className={`mt-1 font-display text-xl ${absent ? "text-destructive" : "text-primary"}`}>{absent ? "غائب" : dayMissing ? "حاضر مع نقص" : "حاضر مكتمل"}</div></div>
          </div>
        )}

        {isWeekend && <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">هذا اليوم عطلة نهاية الأسبوع.</p>}
        {dayPeriods.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">لم يُحدد جدول الحصص لـ{SEASON[season]} بعد{isAdmin ? " — اضغط «جدول الحصص» لإضافته" : ""}.</p>
        ) : (
          <div className="space-y-3">
            {dayPeriods.map((p) => {
              const recs = byPeriod[p.period_no] ?? [];
              const miss = recs.filter((r) => !r.excused).reduce((a, r) => a + r.minutes, 0);
              const state = !teacherId ? "none" : absent ? "absent" : miss ? "miss" : recs.length ? "excused" : "ok";
              return (
                <div key={p.period_no} className={`flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4 ${state === "absent" || state === "miss" ? "border-destructive/40" : "border-border"}`}>
                  <div className="grid h-12 w-12 place-items-center rounded-lg bg-primary/10 font-display text-lg text-primary">{ar(p.period_no)}</div>
                  <div className="min-w-[140px] flex-1">
                    {row && p.id === row.id ? (
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="text-[11px] text-muted-foreground">الاسم<input value={row.label} onChange={(e) => setRow({ ...row, label: e.target.value })} placeholder={`الحصة ${ar(p.period_no)}`} className={`${inputCls} mt-1 w-32`} /></label>
                        <label className="text-[11px] text-muted-foreground">الدخول<input type="time" value={row.start_time} onChange={(e) => setRow({ ...row, start_time: e.target.value })} className={`${inputCls} mt-1 w-32`} /></label>
                        <label className="text-[11px] text-muted-foreground">الخروج<input type="time" value={row.end_time} onChange={(e) => setRow({ ...row, end_time: e.target.value })} className={`${inputCls} mt-1 w-32`} /></label>
                        <button onClick={saveRow} disabled={rowBusy} aria-label="حفظ" className="grid h-11 w-11 place-items-center rounded-lg bg-primary text-primary-foreground disabled:opacity-50"><Check className="h-4 w-4" /></button>
                        <button onClick={() => setRow(null)} aria-label="إلغاء" className="grid h-11 w-11 place-items-center rounded-lg border border-border bg-card"><X className="h-4 w-4" /></button>
                      </div>
                    ) : (<>
                      <div className="font-medium">{p.label || `الحصة ${ar(p.period_no)}`}</div>
                      <div className="mt-1 text-xs text-muted-foreground">الدخول {fmtTime(p.start_time)} · الخروج {fmtTime(p.end_time)}</div>
                    </>)}
                    {recs.map((r) => <div key={r.id} className="mt-1 text-[11px] text-muted-foreground">{KIND_LABEL[r.kind]}: {ar(r.minutes)} د {r.excused ? "(بعذر)" : ""}{r.event_time ? ` · ${fmtTime(r.event_time)}` : ""}</div>)}
                  </div>
                  <div className="flex items-center gap-2 text-left">
                    {isAdmin && p.id && !(row && p.id === row.id) && <button onClick={() => { if (p.id) setRow({ id: p.id, label: p.label, start_time: p.start_time.slice(0, 5), end_time: p.end_time.slice(0, 5) }); }} aria-label="تعديل توقيت الحصة" className="grid h-9 w-9 place-items-center rounded-lg border border-border bg-card text-muted-foreground hover:border-primary hover:text-primary"><Pencil className="h-4 w-4" /></button>}
                    {state === "absent" && <span className="rounded-full bg-destructive/10 px-3 py-1 text-xs text-destructive">غائب</span>}
                    {state === "miss" && <span className="rounded-full bg-destructive/10 px-3 py-1 text-xs text-destructive">ينقص {ar(miss)} د</span>}
                    {state === "excused" && <span className="rounded-full bg-primary/10 px-3 py-1 text-xs text-primary">بعذر</span>}
                    {state === "ok" && <span className="rounded-full bg-gold/15 px-3 py-1 text-xs text-foreground">مكتملة</span>}
                  </div>
                </div>
              );
            })}
            {unassigned.length > 0 && <p className="text-xs text-muted-foreground">سجلات هدر بدون تحديد حصة: {unassigned.map((r) => `${KIND_LABEL[r.kind]} ${ar(r.minutes)} د`).join("، ")}</p>}
          </div>
        )}
        </>}
      </main>

      {edit && createPortal(
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4" onClick={() => setEdit(null)}>
          <div className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="font-display text-xl">جدول الحصص — {SEASON[editSeason]}</h3><button onClick={() => setEdit(null)} aria-label="إغلاق"><X className="h-5 w-5" /></button></div>
            {edit.map((p, i) => (
              <div key={i} className="grid grid-cols-[auto_1fr_1fr_auto] items-end gap-2">
                <div className="pb-3 text-sm font-medium">{ar(i + 1)}</div>
                <label className="text-[11px] text-muted-foreground">الدخول<input type="time" value={p.start_time} onChange={(e) => setEdit(edit.map((x, j) => j === i ? { ...x, start_time: e.target.value } : x))} className={`${inputCls} mt-1`} /></label>
                <label className="text-[11px] text-muted-foreground">الخروج<input type="time" value={p.end_time} onChange={(e) => setEdit(edit.map((x, j) => j === i ? { ...x, end_time: e.target.value } : x))} className={`${inputCls} mt-1`} /></label>
                <button onClick={() => setEdit(edit.filter((_, j) => j !== i))} aria-label="حذف الحصة" className="pb-3 text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            <button onClick={() => { const l = edit[edit.length - 1]; setEdit([...edit, { season: editSeason, period_no: edit.length + 1, label: "", start_time: l?.end_time ?? "07:00", end_time: l?.end_time ?? "07:45" }]); }} className="inline-flex items-center gap-1 text-sm text-primary"><Plus className="h-4 w-4" />إضافة حصة</button>
            <button onClick={saveEdit} className="h-11 w-full rounded-lg bg-primary text-sm font-medium text-primary-foreground">حفظ الجدول</button>
          </div>
        </div>, document.body
      )}
    </div>
  );
}
