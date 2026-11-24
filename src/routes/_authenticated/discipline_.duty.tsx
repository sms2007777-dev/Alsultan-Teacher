import { mergeDual } from "@/lib/people";
import { DayOffBanner } from "@/hooks/use-school-day-off";
import { printPage } from "@/lib/print";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { createPortal } from "react-dom";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Printer, Save, Sparkles, Repeat, ClipboardList, CalendarDays, Check, X, Wand2, Moon, Eraser, BarChart3, UserX, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { dayOffMap, type SchoolCalendar } from "@/lib/school-weeks";
import { DutySemester } from "@/components/duty-semester";
import { dutySemesterQuery } from "@/lib/duty-semester-data";
import { missedDutyMinutes } from "@/lib/missed-duty";

export const Route = createFileRoute("/_authenticated/discipline_/duty")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher && !context.isStaff) throw redirect({ to: "/dashboard" });
  },
  loader: ({ context }) => context.isAdmin ? context.queryClient.ensureQueryData(dutySemesterQuery(context.user.id)) : null,
  head: () => ({
    meta: [
      { title: "مناوبة نهاية الدوام | منصة السلطان المدرسية" },
      { name: "description", content: "مناوبة الفصل الثاني حسب التقويم وجدول الحصة السادسة، بأعداد فردية وتوزيع يدوي وتلقائي عادل وتقارير المناوبين." },
      { property: "og:title", content: "مناوبة نهاية الدوام | منصة السلطان المدرسية" },
      { property: "og:description", content: "توزيع المناوبة وفق الأعداد والجداول مع الحفاظ على الإسناد اليدوي والمتابعة الشهرية." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DutyPage,
});

type Person = { id: string; full_name: string; staff: boolean; role: string };
type Duty = { duty_date: string; person_id: string; person_name: string; is_staff: boolean; status?: string };
type Swap = { id: string; from_date: string; from_name: string; to_date: string; to_name: string; reason: string; created_at: string };

const HMONTHS = ["محرم", "صفر", "ربيع الأول", "ربيع الآخر", "جمادى الأولى", "جمادى الآخرة", "رجب", "شعبان", "رمضان", "شوال", "ذو القعدة", "ذو الحجة"];
const WD = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const HYEAR = 1448;
const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const coll = new Intl.Collator("ar-SA");
const hParts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });
const hFull = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const hShort = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", timeZone: "UTC" });
const gFmt = new Intl.DateTimeFormat("ar-SA-u-ca-gregory", { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });
const iso = (d: Date) => d.toISOString().slice(0, 10);
const asDate = (s: string) => new Date(s + "T00:00:00Z");

// All school days (Sun–Thu) grouped by Hijri month of 1448
const MONTH_DAYS: Record<number, string[]> = (() => {
  const out: Record<number, string[]> = {};
  for (let t = Date.UTC(2026, 4, 1); t < Date.UTC(2027, 7, 1); t += 86400000) {
    const d = new Date(t);
    const p = Object.fromEntries(hParts.formatToParts(d).map((x) => [x.type, x.value]));
    if (Number(p["year"]) !== HYEAR) continue;
    if (d.getUTCDay() > 4) continue;
    (out[Number(p["month"])] ??= []).push(iso(d));
  }
  return out;
})();

const CHECKS = [
  "التأكد من انصراف جميع الطلاب",
  "متابعة الطلاب المتأخر أولياء أمورهم",
  "تنظيم خروج الطلاب من البوابة",
  "متابعة الحافلات والنقل المدرسي",
  "التأكد من إغلاق الفصول والمعامل",
  "إطفاء الأجهزة والإنارة والمكيفات",
  "خلو الساحات والممرات من الطلاب",
  "إبلاغ الإدارة بأي ملاحظة طارئة",
];

function DutyPage() {
  const { isAdmin, user } = Route.useRouteContext();
  const [tab, setTab] = useState<"roster" | "swap" | "report" | "monthly" | "semester">("roster");
  const [people, setPeople] = useState<Person[]>([]);
  const [roster, setRoster] = useState<Record<string, Duty>>({});
  const [swaps, setSwaps] = useState<Swap[]>([]);
  const [myName, setMyName] = useState("");
  const todayMonth = Number(Object.fromEntries(hParts.formatToParts(new Date()).map((x) => [x.type, x.value]))["month"]);
  const [month, setMonth] = useState(MONTH_DAYS[todayMonth] ? todayMonth : 3);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState("");
  const [printDoc, setPrintDoc] = useState<"roster" | "swap" | "report" | "monthly" | null>(null);
  const [lastSwap, setLastSwap] = useState<Swap | null>(null);
  const [countSort, setCountSort] = useState<"alpha" | "most">("alpha");
  const [off, setOff] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    supabase.from("school_calendar").select("holidays").eq("id", 1).maybeSingle().then(({ data }) => {
      const hol = ((data?.holidays ?? []) as unknown) as SchoolCalendar["holidays"];
      const m = dayOffMap({ first_week_start: "", total_weeks: 0, holidays: hol });
      for (const h of hol) if (!h.end) for (let i = 0; i < 5; i++) { const d = asDate(h.start); d.setUTCDate(d.getUTCDate() + i); const k = iso(d); if (!m.has(k)) m.set(k, h.label || "إجازة"); }
      setOff(m);
    });
  }, []);

  useEffect(() => {
    (async () => {
      const [t, s, r, sw, me] = await Promise.all([
        supabase.from("teachers").select("id,full_name"),
        supabase.from("staff").select("id,full_name,position").eq("is_active", true),
        supabase.from("duty_roster").select("duty_date,person_id,person_name,is_staff,status"),
        supabase.from("duty_swaps").select("*").order("created_at", { ascending: false }),
        supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
      ]);
      setPeople(mergeDual([
        ...(t.data ?? []).map((x: any) => ({ id: x.id, full_name: x.full_name, staff: false, role: "معلم" })),
        ...(s.data ?? []).map((x: any) => ({ id: x.id, full_name: x.full_name, staff: true, role: x.position || "إداري" })),
      ]).sort((a, b) => coll.compare(a.full_name, b.full_name)));
      setRoster(Object.fromEntries((r.data ?? []).map((x: any) => [x.duty_date, x])));
      setSwaps((sw.data ?? []) as Swap[]);
      setMyName(me.data?.display_name ?? "");
    })();
  }, []);

  const allDays = MONTH_DAYS[month] ?? [];
  const days = allDays.filter((d) => !off.has(d));
  const months = Object.keys(MONTH_DAYS).map(Number).sort((a, b) => a - b);
  const filled = days.filter((d) => roster[d]).length;

  const loadCount = useMemo(() => {
    const m = new Map<string, number>();
    Object.values(roster).forEach((d) => m.set(d.person_id, (m.get(d.person_id) ?? 0) + 1));
    return m;
  }, [roster]);

  const monthCount = useMemo(() => {
    const m = new Map<string, number>();
    days.forEach((d) => { const r = roster[d]; if (r) m.set(r.person_id, (m.get(r.person_id) ?? 0) + 1); });
    return m;
  }, [roster, days]);

  const countList = useMemo(() => {
    const list = people.map((p) => ({ p, total: loadCount.get(p.id) ?? 0, month: monthCount.get(p.id) ?? 0 }));
    return countSort === "alpha"
      ? list.sort((a, b) => coll.compare(a.p.full_name, b.p.full_name))
      : list.sort((a, b) => (b.total - a.total) || coll.compare(a.p.full_name, b.p.full_name));
  }, [people, loadCount, monthCount, countSort]);

  const assign = (date: string, id: string) => {
    const n = { ...roster };
    const p = people.find((x) => x.id === id);
    if (!p) delete n[date];
    else n[date] = { duty_date: date, person_id: p.id, person_name: p.full_name, is_staff: p.staff, status: "done" };
    setRoster(n); setDirty(true); setMsg("");
  };

  function autoFill() {
    if (!people.length) return;
    const cnt = new Map(people.map((p) => [p.id, loadCount.get(p.id) ?? 0]));
    days.forEach((d) => { if (roster[d]) cnt.set(roster[d]!.person_id, (cnt.get(roster[d]!.person_id) ?? 1) - 1); });
    const n = { ...roster };
    let prev = "";
    for (const d of days) {
      const pick = [...people].filter((p) => p.id !== prev).sort((a, b) => (cnt.get(a.id)! - cnt.get(b.id)!) || coll.compare(a.full_name, b.full_name))[0]!;
      cnt.set(pick.id, cnt.get(pick.id)! + 1);
      n[d] = { duty_date: d, person_id: pick.id, person_name: pick.full_name, is_staff: pick.staff, status: "done" };
      prev = pick.id;
    }
    setRoster(n); setDirty(true); setMsg("تم التوزيع بعدالة — راجع ثم احفظ");
  }

  function clearMonth() {
    if (!filled) return;
    if (!window.confirm(`تفريغ مناوبة شهر ${HMONTHS[month - 1]} بالكامل؟ لن يُحذف شيء نهائيًا حتى تضغط «حفظ الشهر».`)) return;
    const n = { ...roster };
    days.forEach((d) => { delete n[d]; });
    setRoster(n); setDirty(true); setMsg(`تم تفريغ شهر ${HMONTHS[month - 1]} — اضغط «حفظ الشهر» للتثبيت`);
  }

  async function saveMonth() {
    const { error: e0 } = await supabase.from("duty_roster").delete().in("duty_date", allDays);
    const rows = days.filter((d) => roster[d]).map((d) => roster[d]!);
    const { error } = rows.length ? await supabase.from("duty_roster").insert(rows) : { error: null };
    const err = e0 || error;
    setMsg(err ? "تعذّر الحفظ: " + err.message : `تم حفظ مناوبة شهر ${HMONTHS[month - 1]} ✓`);
    if (!err) setDirty(false);
  }

  async function setStatus(date: string, status: string) {
    const r = roster[date]; if (!r) return;
    const prev = r.status ?? "done"; if (prev === status) status = "done";
    const NOTE = "مناوبة نهاية الدوام";
    const ab = r.is_staff ? "staff_absences" : "teacher_absences";
    if (status === "inactive") {
      const entered = window.prompt("عدد دقائق عدم حضور المناوبة لهذه الحالة:");
      if (entered === null) return;
      const minutes = missedDutyMinutes(entered);
      if (minutes === null) { setMsg("أدخل دقائق صحيحة من ١ إلى ١٤٤٠"); return; }
      const { error } = await supabase.rpc("record_missed_duty", { _date: date, _minutes: minutes, _note: NOTE });
      if (error) { setMsg(error.message); return; }
      setRoster({ ...roster, [date]: { ...r, status } });
      setMsg(`سُجل عدم حضور ${r.person_name} وأضيفت ${ar(minutes)} دقيقة إلى التأخر`);
      return;
    }
    // remove previous auto records
    if (prev === "inactive") {
      const { error } = await supabase.rpc("record_missed_duty", { _date: date, _minutes: 0, _remove: true });
      if (error) { setMsg(error.message); return; }
    }
    if (prev === "absent") await supabase.from(ab as any).delete().eq("teacher_id", r.person_id).eq("absence_date", date);
    let err: any = null;
    if (status === "absent") {
      const ex = await supabase.from(ab as any).select("id").eq("teacher_id", r.person_id).eq("absence_date", date).maybeSingle();
      if (!ex.data) ({ error: err } = await supabase.from(ab as any).insert({ teacher_id: r.person_id, absence_date: date }));
    }
    const { error: e2 } = await supabase.from("duty_roster").update({ status }).eq("duty_date", date);
    const e = err || e2;
    if (e) { setMsg("تعذّر التحديث: " + e.message); return; }
    setRoster({ ...roster, [date]: { ...r, status } });
    setMsg(status === "absent" ? `سُجّل ${r.person_name} غائبًا — أُضيف تلقائيًا إلى سجل الغياب` : "أُعيدت الحالة: ناوب");
  }

  const doPrint = (d: "roster" | "swap" | "report" | "monthly") => { setPrintDoc(d); setTimeout(() => printPage(), 150); };

  return (
    <div className="min-h-screen bg-background pb-28" dir="rtl">
      <style>{`.duty-doc{display:none}@media print{@page{size:A4 portrait;margin:10mm 12mm} html,body{height:auto!important;min-height:0!important;overflow:visible!important;background:var(--print-paper)!important} body > *:not(.duty-doc){display:none!important} .duty-doc{display:block;position:static;background:var(--print-paper);color:var(--print-ink)} .no-print{display:none!important} .duty-doc td,.duty-doc th{border:1px solid var(--print-ink);padding:5px 6px} .duty-doc thead{display:table-header-group} .duty-doc tr{break-inside:avoid;page-break-inside:avoid} .duty-doc.fit td,.duty-doc.fit th{padding:4.5px 5px;line-height:1.3} .duty-doc.fit{font-size:10pt} .duty-doc .duty-roster td,.duty-doc .duty-roster th{padding:0 5px;line-height:1.2;vertical-align:middle}}`}</style>

      {printDoc === "roster" && (
        <Doc fit title={`جدول مناوبة نهاية الدوام — شهر ${HMONTHS[month - 1]} ${ar(HYEAR)}هـ`}>
          {(() => { const rowH = Math.min(11, 200 / (allDays.length + 1)); let seq = 0; return (
          <table className="duty-roster" style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "9.5pt" }}>
            <colgroup>{["6%", "11%", "17%", "14%", "28%", "11%", "13%"].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
            <thead><tr style={{ background: "var(--border)", height: `${rowH}mm` }}>{["م", "اليوم", "التاريخ الهجري", "الميلادي", "اسم المناوب", "الصفة", "التوقيع"].map((h) => <th key={h} style={{ textAlign: "center", whiteSpace: "nowrap" }}>{h}</th>)}</tr></thead>
            <tbody>
              {allDays.map((d, i) => { const r = roster[d]; const h = off.get(d); return (
                <tr key={d} style={{ breakInside: "avoid", height: `${rowH}mm`, background: h ? "var(--royal-100)" : i % 2 ? "var(--royal-100)" : "var(--print-paper)" }}>
                  <td style={{ textAlign: "center" }}>{h ? "" : ar(++seq)}</td>
                  <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>{WD[asDate(d).getUTCDay()]}</td>
                  <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>{hShort.format(asDate(d))}</td>
                  <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>{gFmt.format(asDate(d))}</td>
                  {h ? <td colSpan={3} style={{ textAlign: "center", fontWeight: 700 }}>إجازة — {h}</td> : (<>
                  <td style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden" }}>{r?.person_name ?? ""}</td>
                  <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>{r ? (r.is_staff ? people.find((p) => p.id === r.person_id)?.role ?? "إداري" : "معلم") : ""}</td>
                  <td></td></>)}
                </tr>); })}
            </tbody>
          </table>); })()}
          <Sigs />
        </Doc>
      )}
      {printDoc === "monthly" && (
        <Doc fit title={`التقرير الشهري لمناوبة نهاية الدوام — ${HMONTHS[month - 1]} ${ar(HYEAR)}هـ`}>
          <MonthlyTable rows={monthlyRows(people, roster, days)} />
          <Sigs />
        </Doc>
      )}
      {printDoc === "swap" && lastSwap && <SwapDoc s={lastSwap} />}
      {printDoc === "report" && <div id="report-print-slot" />}

      <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Link to="/discipline" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div className="ds-glyph h-10 w-10"><Moon className="h-5 w-5" /></div>
          <div className="flex-1">
            <h1 className="font-display text-lg">مناوبة نهاية الدوام</h1>
            <p className="text-xs text-muted-foreground">العام الدراسي {ar(HYEAR)}هـ · مناوب واحد لكل يوم</p>
          </div>
        </div>
        <div className="mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 pb-3">
          {isAdmin && <button onClick={() => { if (!dirty || confirm("لديك تعديلات شهرية غير محفوظة؛ متابعة؟")) setTab("semester"); }} className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2 text-sm ${tab === "semester" ? "border-gold bg-primary text-primary-foreground" : "border-border bg-card"}`}><Wand2 className="h-4 w-4" />مناوبة الفصل الثاني</button>}
          {([["roster", "الجدول الشهري", CalendarDays], ["swap", "تغيير المناوبة", Repeat], ["report", "تقرير المناوبة", ClipboardList], ["monthly", "التقرير الشهري", BarChart3]] as const).map(([k, l, I]) => (
            <button key={k} onClick={() => setTab(k)} className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2 text-sm transition ${tab === k ? "border-gold bg-primary text-primary-foreground shadow" : "border-border bg-card hover:border-gold"}`}><I className="h-4 w-4" />{l}</button>
          ))}
        </div>
      </header>

      <main className="no-print mx-auto max-w-6xl space-y-5 px-4 py-6">
        {tab === "semester" && isAdmin && <DutySemester userId={user.id} onSaved={() => { void supabase.from("duty_roster").select("duty_date,person_id,person_name,is_staff,status").then(({ data }) => { if (data) { setRoster(Object.fromEntries(data.map(r => [r.duty_date, r]))); setDirty(false); } }); }} />}
        {tab === "roster" && (
          <>
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
              <button disabled={month === months[0]} onClick={() => setMonth(months[months.indexOf(month) - 1]!)} className="grid h-10 w-10 place-items-center rounded-lg border border-border hover:border-gold disabled:opacity-30" aria-label="الشهر السابق"><ChevronRight className="h-5 w-5" /></button>
              <div className="text-center">
                <div className="font-display text-2xl text-primary">{HMONTHS[month - 1]}</div>
                <div className="text-xs text-muted-foreground">{ar(HYEAR)}هـ · {ar(filled)} من {ar(days.length)} يوم مُعبّأ</div>
                <div className="mx-auto mt-2 h-1.5 w-40 overflow-hidden rounded-full bg-muted"><div className="h-full bg-gold transition-all" style={{ width: `${days.length ? (filled / days.length) * 100 : 0}%` }} /></div>
              </div>
              <button disabled={month === months[months.length - 1]} onClick={() => setMonth(months[months.indexOf(month) + 1]!)} className="grid h-10 w-10 place-items-center rounded-lg border border-border hover:border-gold disabled:opacity-30" aria-label="الشهر التالي"><ChevronLeft className="h-5 w-5" /></button>
            </div>
            <div className="flex flex-wrap gap-2">
              {months.map((m) => <button key={m} onClick={() => setMonth(m)} className={`rounded-full border px-3 py-1 text-xs ${m === month ? "border-gold bg-gold/15 text-foreground" : "border-border bg-card text-muted-foreground hover:border-gold"}`}>{HMONTHS[m - 1]}</button>)}
            </div>
            <div className="flex flex-wrap gap-2">
              {isAdmin && <button onClick={autoFill} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm text-primary-foreground shadow transition hover:-translate-y-0.5"><Sparkles className="h-4 w-4" />تعبئة الشهر تلقائيًا بعدالة</button>}
              {isAdmin && <button onClick={clearMonth} disabled={!filled} className="inline-flex items-center gap-2 rounded-xl border border-destructive/40 bg-card px-4 py-2.5 text-sm text-destructive transition hover:bg-destructive/10 disabled:opacity-40"><Eraser className="h-4 w-4" />تفريغ الشهر</button>}
              <button onClick={() => doPrint("roster")} className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm hover:border-gold"><Printer className="h-4 w-4" />طباعة الشهر</button>
            </div>
            {people.length > 0 && (
              <div className="rounded-2xl border border-border bg-card p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg">عدد المناوبات</h2>
                    <p className="text-xs text-muted-foreground">إجمالي المناوبات المحفوظة لكل معلم وإداري خلال العام</p>
                  </div>
                  <div className="flex gap-1.5">
                    <button onClick={() => setCountSort("alpha")} className={`rounded-full border px-3 py-1 text-xs transition ${countSort === "alpha" ? "border-gold bg-gold/15 text-foreground" : "border-border text-muted-foreground hover:border-gold"}`}>أبجديًا</button>
                    <button onClick={() => setCountSort("most")} className={`rounded-full border px-3 py-1 text-xs transition ${countSort === "most" ? "border-gold bg-gold/15 text-foreground" : "border-border text-muted-foreground hover:border-gold"}`}>الأكثر مناوبة</button>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {countList.map(({ p, total, month }) => (
                    <div key={p.id} className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm transition ${total > 0 ? "border-gold/40 bg-gold/5" : "border-border"}`}>
                      <div className="min-w-0">
                        <div className="truncate">{p.full_name}</div>
                        <div className="text-[11px] text-muted-foreground">{p.staff ? p.role : "معلم"}</div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {month > 0 && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">{ar(month)} هذا الشهر</span>}
                        <span className={`grid h-7 min-w-7 place-items-center rounded-full px-1.5 text-xs font-bold ${total > 0 ? "bg-gold text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{ar(total)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {allDays.map((d) => {
                const h = off.get(d);
                if (h) return (
                  <div key={d} className="rounded-2xl border border-dashed border-border bg-muted/40 p-4 opacity-80">
                    <div className="mb-3">
                      <div className="font-display text-muted-foreground">{WD[asDate(d).getUTCDay()]}</div>
                      <div className="text-xs text-muted-foreground">{hFull.format(asDate(d))} · {gFmt.format(asDate(d))}</div>
                    </div>
                    <div className="rounded-xl bg-muted px-3 py-2.5 text-center text-sm text-muted-foreground">🔒 إجازة — {h}</div>
                  </div>
                );
                const r = roster[d]; const mine = r && myName && r.person_name === myName; const isToday = d === iso(new Date());
                return (
                  <div key={d} className={`rounded-2xl border bg-card p-4 transition hover:-translate-y-0.5 hover:shadow ${mine ? "border-gold ring-2 ring-gold/30" : isToday ? "border-primary" : "border-border"}`}>
                    <div className="mb-3 flex items-center justify-between">
                      <div>
                        <div className="font-display">{WD[asDate(d).getUTCDay()]}</div>
                        <div className="text-xs text-muted-foreground">{hFull.format(asDate(d))} · {gFmt.format(asDate(d))}</div>
                      </div>
                      {isToday && <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] text-primary-foreground">اليوم</span>}
                    </div>
                    {isAdmin ? (
                      <select value={r?.person_id ?? ""} onChange={(e) => assign(d, e.target.value)} className={`w-full rounded-xl border px-3 py-2.5 text-sm ${r ? "border-gold/50 bg-gold/5" : "border-dashed border-border bg-background"}`}>
                        <option value="">— اختر المناوب —</option>
                        <optgroup label="المعلمون">{people.filter((p) => !p.staff).map((p) => <option key={p.id} value={p.id}>{p.full_name} ({ar(loadCount.get(p.id) ?? 0)})</option>)}</optgroup>
                        <optgroup label="الهيئة الإدارية">{people.filter((p) => p.staff).map((p) => <option key={p.id} value={p.id}>{p.full_name} · {p.role} ({ar(loadCount.get(p.id) ?? 0)})</option>)}</optgroup>
                      </select>
                    ) : (
                      <div className="rounded-xl bg-muted/50 px-3 py-2.5 text-sm">{r?.person_name ?? "لم يُحدد"}</div>
                    )}
                    {r && d <= iso(new Date()) && (
                      <div className="mt-2 flex gap-1.5">
                        {isAdmin && !dirty ? (<>
                          <button onClick={() => setStatus(d, "inactive")} className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs transition ${r.status === "inactive" ? "border-gold bg-gold/20" : "border-border hover:border-gold"}`}><AlertTriangle className="h-3.5 w-3.5" />غير فعّال</button>
                          <button onClick={() => setStatus(d, "absent")} className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs transition ${r.status === "absent" ? "border-destructive bg-destructive/15 text-destructive" : "border-border hover:border-destructive"}`}><UserX className="h-3.5 w-3.5" />غائب</button>
                        </>) : r.status && r.status !== "done" ? (
                          <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] text-destructive">{r.status === "absent" ? "غائب" : "غير فعّال"}</span>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {isAdmin && (dirty || msg) && (
              <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 p-3 backdrop-blur">
                <div className="mx-auto flex max-w-6xl items-center gap-3">
                  <span className="flex-1 text-sm text-muted-foreground">{msg || "لديك تغييرات غير محفوظة"}</span>
                  {dirty && <button onClick={saveMonth} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm text-primary-foreground"><Save className="h-4 w-4" />حفظ الشهر</button>}
                </div>
              </div>
            )}
          </>
        )}

        {tab === "swap" && (
          <SwapTab isAdmin={isAdmin} roster={roster} swaps={swaps} onDone={(s, r) => { setSwaps([s, ...swaps]); setRoster(r); setLastSwap(s); }} onPrint={(s) => { setLastSwap(s); doPrint("swap"); }} />
        )}
        {tab === "monthly" && <MonthlyTab people={people} roster={roster} month={month} setMonth={setMonth} months={months} onPrint={() => doPrint("monthly")} />}
        {tab === "report" && <ReportTab roster={roster} userId={user.id} myName={myName} onPrint={() => doPrint("report")} printing={printDoc === "report"} />}
      </main>
    </div>
  );
}

function Doc(props: { title: string; children: React.ReactNode; fit?: boolean }) {
  if (typeof document === "undefined") return null;
  return createPortal(<DocInner {...props} />, document.body);
}
function DocInner({ title, children, fit }: { title: string; children: React.ReactNode; fit?: boolean }) {
  return (
    <div className={`duty-doc ${fit ? "fit" : ""}`} dir="rtl" style={{ fontSize: "10.5pt" }}>
      <PrintHeader />
      <h2 style={{ textAlign: "center", fontSize: "14pt", fontWeight: 700, margin: "4px 0 10px" }}>{title}</h2>
      {children}
    </div>
  );
}
const Sigs = () => (
  <div style={{ marginTop: 26, fontSize: "10pt", fontWeight: 700 }}>مدير المدرسة: ....................</div>
);

function SwapDoc({ s }: { s: Swap }) {
  return (
    <Doc title="نموذج تغيير مناوبة نهاية الدوام">
      <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 14 }}>
        <thead><tr style={{ background: "var(--royal-100)" }}><th></th><th>المناوب الأول (صاحب الطلب)</th><th>المناوب الثاني (البديل)</th></tr></thead>
        <tbody>
          <tr><td style={{ fontWeight: 700 }}>الاسم</td><td>{s.from_name}</td><td>{s.to_name}</td></tr>
          <tr><td style={{ fontWeight: 700 }}>يوم المناوبة الأصلي</td><td>{WD[asDate(s.from_date).getUTCDay()]} {hFull.format(asDate(s.from_date))}</td><td>{WD[asDate(s.to_date).getUTCDay()]} {hFull.format(asDate(s.to_date))}</td></tr>
          <tr><td style={{ fontWeight: 700 }}>يصبح بعد التغيير</td><td>{WD[asDate(s.to_date).getUTCDay()]} {hFull.format(asDate(s.to_date))}</td><td>{WD[asDate(s.from_date).getUTCDay()]} {hFull.format(asDate(s.from_date))}</td></tr>
          <tr><td style={{ fontWeight: 700, height: 44 }}>التوقيع</td><td></td><td></td></tr>
        </tbody>
      </table>
      <div style={{ border: "1px solid var(--print-ink)", padding: 10, minHeight: 70 }}><b>سبب التغيير:</b> {s.reason}</div>
      <p style={{ marginTop: 10, fontSize: "9.5pt" }}>أقرّ المناوبان أعلاه بالموافقة على تبادل المناوبة، ويتحمل كل منهما مسؤولية المناوبة في اليوم الجديد.</p>
      <Sigs />
    </Doc>
  );
}

function SwapTab({ isAdmin, roster, swaps, onDone, onPrint }: { isAdmin: boolean; roster: Record<string, Duty>; swaps: Swap[]; onDone: (s: Swap, r: Record<string, Duty>) => void; onPrint: (s: Swap) => void }) {
  const [a, setA] = useState(""); const [b, setB] = useState(""); const [reason, setReason] = useState(""); const [msg, setMsg] = useState("");
  const dates = Object.keys(roster).sort();
  const label = (d: string) => `${WD[asDate(d).getUTCDay()]} ${hFull.format(asDate(d))} — ${roster[d]!.person_name}`;
  const REASONS = ["ظرف صحي", "ظرف عائلي طارئ", "موعد رسمي", "مهمة عمل خارج المدرسة"];
  async function submit() {
    if (!a || !b || a === b) return setMsg("اختر يومين مختلفين");
    if (!reason.trim()) return setMsg("اكتب سبب التغيير");
    const A = roster[a]!, B = roster[b]!;
    const [u1, u2] = await Promise.all([
      supabase.from("duty_roster").update({ person_id: B.person_id, person_name: B.person_name, is_staff: B.is_staff }).eq("duty_date", a),
      supabase.from("duty_roster").update({ person_id: A.person_id, person_name: A.person_name, is_staff: A.is_staff }).eq("duty_date", b),
    ]);
    const ins = await supabase.from("duty_swaps").insert({ from_date: a, from_name: A.person_name, to_date: b, to_name: B.person_name, reason }).select().single();
    const err = u1.error || u2.error || ins.error;
    if (err) return setMsg("تعذّر التغيير: " + err.message);
    onDone(ins.data as Swap, { ...roster, [a]: { ...B, duty_date: a }, [b]: { ...A, duty_date: b } });
    setA(""); setB(""); setReason(""); setMsg("تم تبادل المناوبة ✓ — يمكنك طباعة النموذج للتوقيع");
  }
  return (
    <div className="grid gap-5 lg:grid-cols-5">
      {isAdmin && (
        <div className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:col-span-3">
          <h2 className="font-display text-lg">نموذج تغيير المناوبة</h2>
          <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <label className="text-sm">المناوب الأول<select value={a} onChange={(e) => setA(e.target.value)} className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm"><option value="">— اختر اليوم —</option>{dates.map((d) => <option key={d} value={d}>{label(d)}</option>)}</select></label>
            <div className="grid h-10 w-10 place-items-center self-center rounded-full bg-gold/15 text-gold"><Repeat className="h-5 w-5" /></div>
            <label className="text-sm">المناوب البديل<select value={b} onChange={(e) => setB(e.target.value)} className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm"><option value="">— اختر اليوم —</option>{dates.filter((d) => d !== a).map((d) => <option key={d} value={d}>{label(d)}</option>)}</select></label>
          </div>
          {a && b && <div className="rounded-xl bg-muted/50 p-3 text-sm">بعد التغيير: <b>{roster[b]!.person_name}</b> يناوب {WD[asDate(a).getUTCDay()]} {hFull.format(asDate(a))}، و<b>{roster[a]!.person_name}</b> يناوب {WD[asDate(b).getUTCDay()]} {hFull.format(asDate(b))}.</div>}
          <div>
            <div className="mb-1 text-sm">سبب التغيير</div>
            <div className="mb-2 flex flex-wrap gap-2">{REASONS.map((r) => <button key={r} onClick={() => setReason(r)} className={`rounded-full border px-3 py-1 text-xs ${reason === r ? "border-gold bg-gold/15" : "border-border hover:border-gold"}`}>{r}</button>)}</div>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className="w-full rounded-xl border border-border bg-background p-3 text-sm" placeholder="اكتب السبب..." />
          </div>
          <div className="flex items-center gap-3"><button onClick={submit} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm text-primary-foreground"><Check className="h-4 w-4" />اعتماد التغيير</button><span className="text-sm text-muted-foreground">{msg}</span></div>
        </div>
      )}
      <div className="space-y-3 rounded-2xl border border-border bg-card p-5 lg:col-span-2">
        <h2 className="font-display text-lg">سجل التغييرات</h2>
        {!swaps.length && <p className="text-sm text-muted-foreground">لا توجد تغييرات بعد.</p>}
        {swaps.map((s) => (
          <div key={s.id} className="rounded-xl border border-border p-3 text-sm">
            <div className="flex items-center justify-between gap-2"><b>{s.from_name}</b><Repeat className="h-4 w-4 text-gold" /><b>{s.to_name}</b></div>
            <div className="mt-1 text-xs text-muted-foreground">{hFull.format(asDate(s.from_date))} ⇄ {hFull.format(asDate(s.to_date))}</div>
            <div className="mt-1 text-xs">السبب: {s.reason}</div>
            <button onClick={() => onPrint(s)} className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:text-gold"><Printer className="h-3.5 w-3.5" />طباعة للتوقيع</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function ReportTab({ roster, userId, myName, onPrint, printing }: { roster: Record<string, Duty>; userId: string; myName: string; onPrint: () => void; printing: boolean }) {
  const [date, setDate] = useState(iso(new Date()));
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState(""); const [sugg, setSugg] = useState(""); const [msg, setMsg] = useState("");
  const [list, setList] = useState<any[]>([]);
  const duty = roster[date]?.person_name || myName;
  useEffect(() => { supabase.from("duty_reports").select("*").order("duty_date", { ascending: false }).limit(30).then(({ data }) => setList(data ?? [])); }, []);
  useEffect(() => {
    const ex = list.find((x) => x.duty_date === date);
    setChecks(ex?.checks ?? {}); setNotes(ex?.notes ?? ""); setSugg(ex?.suggestions ?? "");
  }, [date, list]);
  const auto = () => { setChecks(Object.fromEntries(CHECKS.map((c) => [c, true]))); if (!notes) setNotes("انصرف جميع الطلاب بانتظام ولم تُسجّل ملاحظات طارئة، وتم التأكد من إغلاق المرافق."); };
  const done = CHECKS.filter((c) => checks[c]).length;
  async function save() {
    const ex = list.find((x) => x.duty_date === date);
    const row = { duty_date: date, person_name: duty, checks, notes, suggestions: sugg };
    const res = ex ? await supabase.from("duty_reports").update(row).eq("id", ex.id).select().single() : await supabase.from("duty_reports").insert({ ...row, created_by: userId }).select().single();
    if (res.error) return setMsg("تعذّر الحفظ: " + res.error.message);
    setList([res.data, ...list.filter((x) => x.id !== res.data.id)]); setMsg("تم حفظ التقرير ✓");
  }
  return (
    <div className="grid gap-5 lg:grid-cols-5">
      {printing && (
        <Doc title="تقرير مناوبة نهاية الدوام">
          <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 10 }}><tbody>
            <tr><td style={{ fontWeight: 700, width: "20%" }}>المناوب</td><td>{duty}</td><td style={{ fontWeight: 700, width: "14%" }}>اليوم</td><td>{WD[asDate(date).getUTCDay()]} {hFull.format(asDate(date))}</td></tr>
          </tbody></table>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr style={{ background: "var(--royal-100)" }}><th>م</th><th>البند</th><th>تم</th><th>لم يتم</th></tr></thead>
            <tbody>{CHECKS.map((c, i) => <tr key={c}><td style={{ textAlign: "center", width: "6%" }}>{ar(i + 1)}</td><td>{c}</td><td style={{ textAlign: "center", width: "10%" }}>{checks[c] ? "✓" : ""}</td><td style={{ textAlign: "center", width: "10%" }}>{checks[c] ? "" : "✗"}</td></tr>)}</tbody>
          </table>
          <div style={{ border: "1px solid var(--print-ink)", padding: 8, minHeight: 60, marginTop: 10 }}><b>الملاحظات:</b> {notes}</div>
          <div style={{ border: "1px solid var(--print-ink)", padding: 8, minHeight: 60, marginTop: 8 }}><b>المقترحات:</b> {sugg}</div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 24 }}><div>توقيع المناوب: ....................</div><div>مدير المدرسة: ....................</div></div>
        </Doc>
      )}
      <div className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:col-span-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">تاريخ المناوبة<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 block rounded-xl border border-border bg-background px-3 py-2 text-sm" /></label>
          <div className="basis-full"><DayOffBanner date={date} note="لا يُسمح بالإدخال في أيام الإجازات حسب التقويم المدرسي." /></div>
          <div className="flex-1 text-sm"><div className="text-xs text-muted-foreground">{hFull.format(asDate(date))}</div>المناوب: <b>{duty || "—"}</b></div>
          <button onClick={auto} className="inline-flex items-center gap-2 rounded-xl border border-gold bg-gold/10 px-4 py-2 text-sm hover:bg-gold/20"><Wand2 className="h-4 w-4" />توليد تلقائي</button>
        </div>
        <div className="flex items-center justify-between text-sm"><span className="font-display">بنود المناوبة</span><span className="text-muted-foreground">{ar(done)} / {ar(CHECKS.length)}</span></div>
        <div className="space-y-2">
          {CHECKS.map((c) => (
            <button key={c} onClick={() => setChecks({ ...checks, [c]: !checks[c] })} className={`flex w-full items-center gap-3 rounded-xl border p-3 text-right text-sm transition ${checks[c] ? "border-gold bg-gold/10" : "border-border hover:border-gold/50"}`}>
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-md border ${checks[c] ? "border-gold bg-gold text-primary-foreground" : "border-border"}`}>{checks[c] ? <Check className="h-4 w-4" /> : <X className="h-3 w-3 opacity-30" />}</span>{c}
            </button>
          ))}
        </div>
        <label className="block text-sm">الملاحظات<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className="mt-1 w-full rounded-xl border border-border bg-background p-3" /></label>
        <label className="block text-sm">المقترحات<textarea value={sugg} onChange={(e) => setSugg(e.target.value)} rows={3} className="mt-1 w-full rounded-xl border border-border bg-background p-3" /></label>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={save} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm text-primary-foreground"><Save className="h-4 w-4" />حفظ التقرير</button>
          <button onClick={onPrint} className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm hover:border-gold"><Printer className="h-4 w-4" />طباعة</button>
          <span className="text-sm text-muted-foreground">{msg}</span>
        </div>
      </div>
      <div className="space-y-2 rounded-2xl border border-border bg-card p-5 lg:col-span-2">
        <h2 className="font-display text-lg">التقارير السابقة</h2>
        {!list.length && <p className="text-sm text-muted-foreground">لا توجد تقارير بعد.</p>}
        {list.map((r) => (
          <button key={r.id} onClick={() => setDate(r.duty_date)} className="flex w-full items-center justify-between rounded-xl border border-border p-3 text-right text-sm hover:border-gold">
            <span><b>{r.person_name}</b><span className="block text-xs text-muted-foreground">{hFull.format(asDate(r.duty_date))}</span></span>
            <span className="rounded-full bg-gold/15 px-2 py-0.5 text-xs">{ar(CHECKS.filter((c) => r.checks?.[c]).length)}/{ar(CHECKS.length)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

type MRow = { p: Person; days: string[]; missed: { d: string; st: string }[] };
function monthlyRows(people: Person[], roster: Record<string, Duty>, days: string[]): MRow[] {
  const m = new Map<string, MRow>();
  people.forEach((p) => m.set(p.id, { p, days: [], missed: [] }));
  days.forEach((d) => {
    const r = roster[d]; if (!r) return;
    let row = m.get(r.person_id);
    if (!row) { row = { p: { id: r.person_id, full_name: r.person_name, staff: r.is_staff, role: r.is_staff ? "إداري" : "معلم" }, days: [], missed: [] }; m.set(r.person_id, row); }
    row.days.push(d);
    if (r.status && r.status !== "done") row.missed.push({ d, st: r.status });
  });
  return [...m.values()].sort((a, b) => (b.days.length - a.days.length) || coll.compare(a.p.full_name, b.p.full_name));
}
const dayLabel = (d: string) => `${WD[asDate(d).getUTCDay()]} ${hFull.format(asDate(d)).split(" ")[0]}`;

function MonthlyTable({ rows }: { rows: MRow[] }) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "10pt" }}>
      <thead><tr style={{ background: "var(--royal-100)" }}>{["م", "الاسم", "الصفة", "المناوبات", "الأيام", "المفقودة"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.filter((r) => r.days.length).map((r, i) => (
          <tr key={r.p.id}>
            <td style={{ textAlign: "center" }}>{ar(i + 1)}</td><td>{r.p.full_name}</td><td>{r.p.staff ? r.p.role : "معلم"}</td>
            <td style={{ textAlign: "center" }}>{ar(r.days.length)}</td>
            <td>{r.days.map(dayLabel).join("، ")}</td>
            <td style={{ textAlign: "center" }}>{ar(r.missed.length)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MonthlyTab({ people, roster, month, setMonth, months, onPrint }: { people: Person[]; roster: Record<string, Duty>; month: number; setMonth: (m: number) => void; months: number[]; onPrint: () => void }) {
  const days = MONTH_DAYS[month] ?? [];
  const rows = useMemo(() => monthlyRows(people, roster, days), [people, roster, days]);
  const filled = days.filter((d) => roster[d]).length;
  const missed = rows.reduce((s, r) => s + r.missed.length, 0);
  const done = filled - missed;
  const [showAll, setShowAll] = useState(false);
  const list = showAll ? rows : rows.filter((r) => r.days.length);
  const stats = [["أيام الشهر", days.length], ["أيام مُعبّأة", filled], ["مناوبات منفّذة", done], ["مناوبات مفقودة", missed], ["أيام بلا مناوب", days.length - filled]] as const;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {months.map((m) => <button key={m} onClick={() => setMonth(m)} className={`rounded-full border px-3 py-1 text-xs ${m === month ? "border-gold bg-gold/15 text-foreground" : "border-border bg-card text-muted-foreground hover:border-gold"}`}>{HMONTHS[m - 1]}</button>)}
        <button onClick={onPrint} className="ms-auto inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm hover:border-gold"><Printer className="h-4 w-4" />طباعة التقرير</button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {stats.map(([l, v], i) => (
          <div key={l} className={`rounded-2xl border bg-card p-4 text-center ${i === 3 && v ? "border-destructive/40" : "border-border"}`}>
            <div className={`font-display text-2xl ${i === 3 && v ? "text-destructive" : "text-primary"}`}>{ar(v)}</div>
            <div className="text-xs text-muted-foreground">{l}</div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-display text-lg">مناوبات شهر {HMONTHS[month - 1]}</h2>
          <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />إظهار من ليس له مناوبة</label>
        </div>
        {!list.length ? <p className="py-6 text-center text-sm text-muted-foreground">لا توجد مناوبات محفوظة لهذا الشهر.</p> : (
          <div className="space-y-2">
            {list.map((r) => (
              <div key={r.p.id} className={`rounded-xl border p-3 ${r.missed.length ? "border-destructive/40" : "border-border"}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0"><div className="truncate text-sm">{r.p.full_name}</div><div className="text-[11px] text-muted-foreground">{r.p.staff ? r.p.role : "معلم"}</div></div>
                  <div className="flex shrink-0 gap-1.5 text-xs">
                    <span className="rounded-full bg-gold px-2 py-0.5 font-bold text-primary-foreground">{ar(r.days.length)} مناوبة</span>
                    {r.missed.length > 0 && <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-destructive">{ar(r.missed.length)} مفقودة</span>}
                  </div>
                </div>
                {r.days.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {r.days.map((d) => { const ms = r.missed.find((x) => x.d === d); return (
                      <span key={d} className={`rounded-full border px-2 py-0.5 text-[11px] ${ms ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-gold/40 bg-gold/5"}`}>{dayLabel(d)}{ms ? (ms.st === "absent" ? " · غائب" : " · غير فعّال") : ""}</span>
                    ); })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
