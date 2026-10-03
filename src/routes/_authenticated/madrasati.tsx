import { printPage } from "@/lib/print";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight, BookCheck, CalendarDays, Check, ChevronLeft, ChevronRight, ClipboardCheck,
  Loader2, Minus, NotebookPen, Printer, Search, Sparkles, StickyNote, X,
} from "lucide-react";
import { MyMadrasati } from "@/components/self-views";
import { supabase } from "@/integrations/supabase/client";
import { IconMadrasati } from "@/components/sultan-icons";
import moeLogo from "@/assets/moe-official-logo.png";
import { ar } from "@/lib/schedule-utils";
import { DEFAULT_CALENDAR, semesterOf, weekInfo, weekOrdinal, type Holiday, type SchoolCalendar } from "@/lib/school-weeks";

export const Route = createFileRoute("/_authenticated/madrasati")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "منصة مدرستي | منصة السلطان الذكية" },
      { name: "description", content: "رصد سريع لأعمال المعلمين: التحضير والواجبات والإثراءات والاختبارات وأعمال المنصة." },
      { property: "og:title", content: "منصة مدرستي | منصة السلطان الذكية" },
      { property: "og:description", content: "متابعة أسبوعية سريعة لأعمال المعلمين في مكان واحد." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (Route.useRouteContext().isAdmin ? <MadrasatiPage /> : <MyMadrasati />),
});

type Teacher = { id: string; full_name: string; specialization: string };
type Status = "" | "done" | "partial" | "missed";
type RecordRow = { teacher_id: string; category: string; status: string; note: string };

const CATS = [
  { key: "prep", label: "التحضير", icon: NotebookPen },
  { key: "homework", label: "الواجبات", icon: BookCheck },
  { key: "enrichment", label: "الإثراءات", icon: Sparkles },
  { key: "exams", label: "الاختبارات", icon: ClipboardCheck },
  { key: "other", label: "أعمال المنصة", icon: CalendarDays },
] as const;
const CYCLE: Status[] = ["", "done", "partial", "missed"];
const STATUS_LABEL: Record<Status, string> = { "": "لم يُرصد", done: "منجز", partial: "جزئي", missed: "لم يُنفذ" };
const STATUS_ICON: Record<Status, typeof Check> = { "": Minus, done: Check, partial: Minus, missed: X };
const DAY_CHIPS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

const hijri = (d: Date, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }) =>
  new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", opts).format(d);
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const sunday = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - x.getDay()); return x; };
const parseISO = (s: string) => { const [y = 1970, m = 1, dd = 1] = s.split("-").map(Number); return new Date(y, m - 1, dd); };

const STATUS_CLASS: Record<Status, string> = {
  "": "border-dashed border-border bg-background text-muted-foreground hover:border-primary hover:text-primary",
  done: "border-solid border-status/50 bg-status/15 text-status hover:bg-status/25",
  partial: "border-solid border-gold/50 bg-gold/15 text-gold hover:bg-gold/25",
  missed: "border-solid border-destructive/50 bg-destructive/10 text-destructive hover:bg-destructive/20",
};

function score(s: Status): number { return s === "done" ? 1 : s === "partial" ? 0.5 : 0; }

function MadrasatiPage() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [records, setRecords] = useState<Record<string, RecordRow>>({});
  const [week, setWeek] = useState(() => iso(sunday(new Date())));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [spec, setSpec] = useState("");
  const [byName, setByName] = useState(true);
  const [noteFor, setNoteFor] = useState<Teacher | null>(null);
  const [noteText, setNoteText] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [cal, setCal] = useState<SchoolCalendar>(DEFAULT_CALENDAR);
  useEffect(() => {
    void supabase.from("school_calendar").select("first_week_start,total_weeks,holidays,second_semester_start,week_overrides").eq("id", 1).maybeSingle().then(({ data }) => {
      if (data) setCal({ first_week_start: data.first_week_start, total_weeks: data.total_weeks, holidays: (data.holidays as Holiday[]) ?? [], second_semester_start: data.second_semester_start, week_overrides: (data.week_overrides as SchoolCalendar["week_overrides"]) ?? {} });
    });
  }, []);

  const load = async (w: string) => {
    setLoading(true);
    const [{ data: ts }, { data: rs }] = await Promise.all([
      supabase.from("teachers").select("id, full_name, specialization"),
      supabase.from("madrasati_records").select("teacher_id, category, status, note").eq("week_start", w),
    ]);
    setTeachers(((ts ?? []) as Teacher[]).sort((a, b) => a.full_name.localeCompare(b.full_name, "ar")));
    const map: Record<string, RecordRow> = {};
    for (const r of (rs ?? []) as RecordRow[]) map[`${r.teacher_id}|${r.category}`] = r;
    setRecords(map);
    setLoading(false);
  };
  useEffect(() => { void load(week); }, [week]);

  const get = (tid: string, cat: string): Status => (records[`${tid}|${cat}`]?.status as Status) ?? "";
  const getNote = (tid: string) => records[`${tid}|note`]?.note ?? "";

  const specs = useMemo(() => [...new Set(teachers.map((t) => t.specialization).filter(Boolean))], [teachers]);

  const filtered = useMemo(() => {
    const q = query.trim();
    const list = teachers.filter((t) => (!spec || t.specialization === spec) && (!q || t.full_name.includes(q) || t.specialization.includes(q)));
    if (byName) return list;
    const total = (t: Teacher) => CATS.reduce((acc, c) => acc + score(get(t.id, c.key)), 0);
    return [...list].sort((a, b) => total(b) - total(a));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teachers, query, spec, byName, records]);

  const catStats = useMemo(() => CATS.map((c) => {
    const done = teachers.filter((t) => get(t.id, c.key) === "done").length;
    const partial = teachers.filter((t) => get(t.id, c.key) === "partial").length;
    const missed = teachers.filter((t) => get(t.id, c.key) === "missed").length;
    const pct = teachers.length ? Math.round(((done + partial * 0.5) / teachers.length) * 100) : 0;
    return { ...c, done, partial, missed, pct };
  }), [teachers, records]);

  const overall = useMemo(() => {
    const cells = teachers.length * CATS.length;
    if (!cells) return 0;
    let s = 0;
    for (const t of teachers) for (const c of CATS) s += score(get(t.id, c.key));
    return Math.round((s / cells) * 100);
  }, [teachers, records]);

  const teacherPct = (tid: string) => Math.round((CATS.reduce((acc, c) => acc + score(get(tid, c.key)), 0) / CATS.length) * 100);

  async function markAllDone(cat?: string) {
    const list = filtered;
    const cats = cat ? [cat] : CATS.map((c) => c.key as string);
    if (!list.length) return;
    if (!window.confirm(cat ? `وضع «منجز» لجميع المعلمين الظاهرين في «${CATS.find((c) => c.key === cat)?.label}»؟` : "وضع «منجز» لجميع المعلمين الظاهرين في كل الفئات؟")) return;
    const prev = records;
    const next = { ...records };
    const rows = list.flatMap((t) => cats.map((c) => {
      next[`${t.id}|${c}`] = { teacher_id: t.id, category: c, status: "done", note: records[`${t.id}|${c}`]?.note ?? "" };
      return { week_start: week, teacher_id: t.id, category: c, status: "done" };
    }));
    setRecords(next);
    setSaving(true);
    const { error } = await supabase.from("madrasati_records").upsert(rows, { onConflict: "week_start,teacher_id,category" });
    setSaving(false);
    if (error) setRecords(prev);
  }

  async function cycle(tid: string, cat: string) {
    const next = CYCLE[(CYCLE.indexOf(get(tid, cat)) + 1) % CYCLE.length] ?? "";
    const key = `${tid}|${cat}`;
    const prev = records[key];
    if (next) setRecords((r) => ({ ...r, [key]: { teacher_id: tid, category: cat, status: next, note: prev?.note ?? "" } }));
    else setRecords((r) => { const c = { ...r }; delete c[key]; return c; });
    setSaving(true);
    const { error } = await supabase.from("madrasati_records").upsert(
      { week_start: week, teacher_id: tid, category: cat, status: next },
      { onConflict: "week_start,teacher_id,category" },
    );
    setSaving(false);
    if (error) { setRecords((r) => (prev ? { ...r, [key]: prev } : (() => { const c = { ...r }; delete c[key]; return c; })())); }
  }

  async function saveNote() {
    if (!noteFor) return;
    setNoteBusy(true);
    const { error } = await supabase.from("madrasati_records").upsert(
      { week_start: week, teacher_id: noteFor.id, category: "note", status: "done", note: noteText },
      { onConflict: "week_start,teacher_id,category" },
    );
    setNoteBusy(false);
    if (!error) {
      const key = `${noteFor.id}|note`;
      setRecords((r) => ({ ...r, [key]: { teacher_id: noteFor.id, category: "note", status: "done", note: noteText } }));
      setNoteFor(null);
    }
  }

  const weekDate = parseISO(week);
  const weekEnd = new Date(weekDate); weekEnd.setDate(weekEnd.getDate() + 6);
  const wInfo = weekInfo(cal, week);
  const todayIdx = new Date().getDay();

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <style>{`@media print{
        @page{size:A4 landscape;margin:8mm}
        html,body{width:100%!important;height:auto!important;min-height:0!important;background:#fff!important;overflow:visible!important}
        body{font-size:9px;color:#000!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .no-print{display:none!important}
        .print-only{display:block!important}
        main{display:block!important;width:100%!important;max-width:none!important;margin:0!important;padding:0!important}
        .md-print{display:block!important;width:100%!important;max-width:100%!important;border:1px solid #777!important;background:#fff!important;color:#000!important;padding:5mm!important;box-sizing:border-box!important}
        .md-print-head{margin:0 0 3mm!important;padding-bottom:2mm!important;border-bottom:1px solid #777!important}
        .md-print-head img{height:34px!important;width:auto!important}
        .md-print-head h2{margin:1mm 0 0!important;font-size:13px!important;line-height:16px!important}
        .md-print-head p{margin:0!important;font-size:8px!important;line-height:11px!important}
        .md-print table{width:100%!important;max-width:100%!important;table-layout:fixed!important;border-collapse:collapse!important;font-size:8px!important}
        .md-print th,.md-print td{border:1px solid #999!important;padding:1.5mm 1mm!important;overflow:hidden!important;overflow-wrap:anywhere!important;vertical-align:middle!important;text-align:center!important}
        .md-sign{margin-top:5mm!important;font-size:8.5px!important}
        .md-sign .signature-line{margin-top:7mm!important;width:42mm!important;border-top:1px dashed #555!important}
      }`}</style>

      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5 sm:px-8">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="العودة إلى الرئيسية" title="الرئيسية">
            <ArrowRight className="h-5 w-5" />
          </Link>
          <div className="text-sm text-muted-foreground">الرئيسية <span className="mx-1">/</span> <span className="font-medium text-foreground">منصة مدرستي</span></div>
          {saving && <span className="ms-auto flex items-center gap-1.5 text-xs text-muted-foreground no-print"><Loader2 className="h-3.5 w-3.5 animate-spin" /> جارٍ الحفظ…</span>}
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-16 pt-10 sm:px-8">
        <div className="ds-rise mb-8 flex items-center gap-4">
          <div className="ds-glyph"><IconMadrasati className="h-6 w-6" /></div>
          <div>
            <h1 className="font-display text-3xl sm:text-4xl">منصة مدرستي</h1>
            <p className="mt-2 text-sm text-muted-foreground">رصد سريع لأعمال المعلمين الأسبوعية</p>
          </div>
          <Link to="/madrasati/analysis" className="no-print ms-auto inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-all duration-300 hover:-translate-y-0.5"><Sparkles className="h-4 w-4 text-gold" /> التحليل الذكي</Link>
          <button onClick={() => printPage()} className="no-print grid h-11 w-11 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="طباعة التقرير الأسبوعي" title="طباعة التقرير"><Printer className="h-5 w-5" /></button>
        </div>

        {/* شريط الأسبوع وإيقاع الأيام */}
        <section className="ds-card ds-rise mb-6 p-5 sm:p-6 no-print" style={{ animationDelay: "60ms" }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button onClick={() => { const d = parseISO(week); d.setDate(d.getDate() - 7); setWeek(iso(d)); }} className="grid h-9 w-9 place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-gold hover:text-gold" aria-label="الأسبوع السابق"><ChevronRight className="h-4 w-4" /></button>
              <div className="rounded-xl bg-muted px-4 py-2 text-center">
                <div className="font-display text-base font-bold text-gold">{wInfo?.number ? `الأسبوع ${weekOrdinal(wInfo.number)}${cal.second_semester_start ? ` · الفصل ${semesterOf(cal, week) === 2 ? "الثاني" : "الأول"}` : ""}` : wInfo?.holiday ? `إجازة: ${wInfo.holiday}` : "خارج التقويم الدراسي"}</div>
                {wInfo?.offDays && !wInfo.holiday && <div className="text-[11px] text-muted-foreground">يتخلله: {wInfo.offDays.map((o) => o.label).filter((v, i, a) => a.indexOf(v) === i).join("، ")}</div>}
                <div className="mt-0.5 text-[11px] text-muted-foreground">{hijri(weekDate)} — {hijri(weekEnd)}</div>
              </div>
              <button onClick={() => { const d = parseISO(week); d.setDate(d.getDate() + 7); setWeek(iso(d)); }} className="grid h-9 w-9 place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-gold hover:text-gold" aria-label="الأسبوع التالي"><ChevronLeft className="h-4 w-4" /></button>
              {week !== iso(sunday(new Date())) && (
                <button onClick={() => setWeek(iso(sunday(new Date())))} className="rounded-lg border border-gold/50 bg-gold/10 px-3 py-1.5 text-xs font-bold text-gold transition-colors hover:bg-gold/20">الأسبوع الحالي</button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {DAY_CHIPS.map((d, i) => (
                <span key={d} className={`grid h-8 w-8 place-items-center rounded-full text-[11px] font-bold sm:w-auto sm:px-3 ${i === todayIdx ? "bg-gold text-primary-foreground" : "border border-border text-muted-foreground"}`} title={d}>{d.slice(0, 2)}</span>
              ))}
            </div>
          </div>
        </section>

        {/* حلقة الإنجاز + ملخص الفئات */}
        <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-[auto_1fr]">
          <div className="ds-card ds-rise flex items-center gap-5 p-5 sm:p-6" style={{ animationDelay: "120ms" }}>
            <div className="relative grid h-24 w-24 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(var(--gold) ${overall * 3.6}deg, color-mix(in oklab, var(--border) 55%, transparent) 0deg)` }} role="img" aria-label={`نسبة الإنجاز ${ar(overall)} بالمئة`}>
              <div className="grid h-[78%] w-[78%] place-items-center rounded-full bg-card text-center">
                <div>
                  <div className="font-display text-2xl font-black text-gold">{ar(overall)}٪</div>
                  <div className="text-[10px] text-muted-foreground">الإنجاز</div>
                </div>
              </div>
            </div>
            <div>
              <h2 className="font-display text-lg">إيقاع الأسبوع</h2>
              <p className="mt-1 max-w-44 text-xs leading-5 text-muted-foreground">متوسط إنجاز {ar(teachers.length)} معلمًا في {ar(CATS.length)} مجالات</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {catStats.map((c, i) => {
              const Icon = c.icon;
              return (
                <div key={c.key} className="ds-card ds-rise flex-col items-start gap-3 p-4" style={{ animationDelay: `${160 + i * 45}ms` }}>
                  <div className="flex w-full items-center justify-between">
                    <div className="ds-glyph h-9 w-9"><Icon className="h-4.5 w-4.5" /></div>
                    <span className="font-display text-lg font-black text-primary">{ar(c.pct)}٪</span>
                  </div>
                  <div className="w-full">
                    <div className="text-xs font-bold">{c.label}</div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-gradient-to-l from-gold to-gold-soft transition-all duration-500" style={{ width: `${c.pct}%` }} />
                    </div>
                    <div className="mt-1.5 flex gap-2 text-[10px] text-muted-foreground">
                      <span className="text-status">منجز {ar(c.done)}</span>
                      <span className="text-gold">جزئي {ar(c.partial)}</span>
                      <span className="text-destructive">لم يُنفذ {ar(c.missed)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* أدوات البحث */}
        <section className="no-print mb-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث عن معلم…" className="h-10 w-full rounded-lg border border-border bg-card pe-3 ps-9 text-sm outline-none transition-colors focus:border-gold" />
          </div>
          <select value={spec} onChange={(e) => setSpec(e.target.value)} className="h-10 rounded-lg border border-border bg-card px-3 text-sm outline-none focus:border-gold" aria-label="تصفية بالتخصص">
            <option value="">كل التخصصات</option>
            {specs.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button onClick={() => setByName(!byName)} aria-pressed={byName} className={`h-10 rounded-lg border px-3 text-xs font-bold transition-colors ${byName ? "border-gold/50 bg-gold/10 text-gold" : "border-border bg-card text-muted-foreground hover:text-primary"}`}>
            {byName ? "الترتيب: أبجدي" : "الترتيب: الأعلى إنجازًا"}
          </button>
        </section>

        {/* لوحة الرصد السريع */}
        {loading ? (
          <div className="flex h-40 items-center justify-center text-muted-foreground no-print"><Loader2 className="me-2 h-5 w-5 animate-spin" /> جارٍ تحميل البيانات…</div>
        ) : !filtered.length ? (
          <div className="ds-card no-print p-10 text-center text-sm text-muted-foreground">لا يوجد معلمون مطابقون</div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card no-print" style={{ animationDelay: "200ms" }}>
            <table className="w-full min-w-[760px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/60 text-[11px]">
                  <th className="sticky start-0 z-10 bg-muted/95 px-3 py-2.5 text-start font-bold">
                    <div>المعلم</div>
                    <button onClick={() => void markAllDone()} className="mt-1 inline-flex items-center gap-1 rounded-md border border-status/50 bg-status/10 px-2 py-0.5 text-[10px] font-bold text-status hover:bg-status/20"><Check className="h-3 w-3" /> تحديد الكل منجز</button>
                  </th>
                  {CATS.map((c) => (
                    <th key={c.key} className="px-2 py-2.5 font-bold">
                      <div>{c.label}</div>
                      <button onClick={() => void markAllDone(c.key)} className="mt-1 inline-flex items-center gap-1 rounded-md border border-status/40 px-1.5 py-0.5 text-[10px] text-status hover:bg-status/15" title={`تحديد الكل منجز في ${c.label}`}><Check className="h-3 w-3" /> الكل</button>
                    </th>
                  ))}
                  <th className="px-2 py-2.5 font-bold">الإنجاز</th>
                  <th className="no-print px-2 py-2.5 font-bold">ملاحظة</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((t) => {
                  const pct = teacherPct(t.id);
                  return (
                    <tr key={t.id} className="border-b border-border/60 transition-colors last:border-0 hover:bg-muted/40">
                      <td className="sticky start-0 z-10 bg-card px-3 py-2">
                        <div className="font-bold">{t.full_name}</div>
                        <div className="text-[11px] text-muted-foreground">{t.specialization}</div>
                      </td>
                      {CATS.map((c) => {
                        const st = get(t.id, c.key);
                        const Icon = STATUS_ICON[st];
                        return (
                          <td key={c.key} className="p-1.5">
                            <button onClick={() => void cycle(t.id, c.key)} className={`flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border text-[11px] font-bold transition-all duration-200 hover:scale-[1.06] active:scale-95 ${STATUS_CLASS[st]}`} aria-label={`${t.full_name} — ${c.label}: ${STATUS_LABEL[st]} (اضغط للتغيير)`} title={STATUS_LABEL[st]}>
                              <Icon className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">{STATUS_LABEL[st]}</span>
                            </button>
                          </td>
                        );
                      })}
                      <td className="px-2">
                        <div className="mx-auto w-20">
                          <div className="text-center font-display text-xs font-black text-gold">{ar(pct)}٪</div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-gradient-to-l from-gold to-gold-soft transition-all duration-500" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      </td>
                      <td className="no-print p-1.5">
                        <button onClick={() => { setNoteFor(t); setNoteText(getNote(t.id)); }} className={`grid h-9 w-9 place-items-center rounded-lg border transition-colors ${getNote(t.id) ? "border-gold/50 bg-gold/10 text-gold" : "border-border text-muted-foreground hover:border-gold hover:text-gold"}`} aria-label={`ملاحظة الأسبوع للمعلم ${t.full_name}`} title="ملاحظة الأسبوع">
                          <StickyNote className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* دليل الرصد */}
        <div className="no-print mt-4 flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
          <span>اضغط خانة المعلم لتبديل الحالة بضغطة واحدة:</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-md border border-status/50 bg-status/15" /> منجز</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-md border border-gold/50 bg-gold/15" /> جزئي</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-md border border-destructive/50 bg-destructive/10" /> لم يُنفذ</span>
        </div>
      </main>

      {/* نافذة ملاحظة الأسبوع */}
      {noteFor && (
        <div className="no-print fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-overlay px-5 py-8" role="dialog" aria-modal="true">
          <section className="ds-rise w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h2 className="font-display text-xl">ملاحظة الأسبوع</h2>
                <p className="mt-1 text-xs text-muted-foreground">{noteFor.full_name} · {hijri(weekDate)}</p>
              </div>
              <button onClick={() => setNoteFor(null)} className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-muted" aria-label="إغلاق"><X className="h-4 w-4" /></button>
            </div>
            <textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} rows={4} maxLength={500} placeholder="ملاحظات الوكيل عن أداء المعلم هذا الأسبوع…" className="w-full rounded-lg border border-border bg-background p-3 text-sm outline-none transition-colors focus:border-gold" />
            <div className="mt-4 flex gap-3">
              <button onClick={() => void saveNote()} disabled={noteBusy} className="flex-1 rounded-lg bg-primary py-2.5 text-sm font-bold text-primary-foreground transition-all hover:-translate-y-0.5 disabled:opacity-60">{noteBusy ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "حفظ الملاحظة"}</button>
              <button onClick={() => setNoteFor(null)} className="rounded-lg border border-border px-4 text-sm">إلغاء</button>
            </div>
          </section>
        </div>
      )}

      {/* نسخة الطباعة: A4 أفقي */}
      <section className="md-print hidden" aria-hidden="true">
        <div className="md-print-head text-center">
          <img src={moeLogo} alt="وزارة التعليم" className="mx-auto" />
          <h2>متابعة أعمال المعلمين الأسبوعية — منصة مدرستي</h2>
          <p>{hijri(weekDate)} — {hijri(weekEnd)} · نسبة الإنجاز العام: {ar(overall)}٪ · عدد المعلمين: {ar(teachers.length)}</p>
        </div>
        <table>
          <thead>
            <tr>
              <th style={{ width: "16%" }}>المعلم</th>
              <th style={{ width: "8%" }}>التخصص</th>
              {CATS.map((c) => <th key={c.key} style={{ width: "11%" }}>{c.label}</th>)}
              <th style={{ width: "8%" }}>الإنجاز</th>
              <th style={{ width: "18%" }}>ملاحظات</th>
            </tr>
          </thead>
          <tbody>
            {teachers.map((t) => (
              <tr key={t.id}>
                <td>{t.full_name}</td>
                <td>{t.specialization}</td>
                {CATS.map((c) => <td key={c.key}>{STATUS_LABEL[get(t.id, c.key)]}</td>)}
                <td>{ar(teacherPct(t.id))}٪</td>
                <td style={{ textAlign: "start" }}>{getNote(t.id) || "—"}</td>
              </tr>
            ))}
            {!teachers.length && <tr><td colSpan={8}>لا توجد بيانات</td></tr>}
          </tbody>
        </table>
        <div className="md-sign flex items-end justify-between">
          <div><div className="font-bold">مدير المدرسة</div><div className="signature-line" /></div>
          <div className="text-center"><div className="font-bold">وكيل الشؤون التعليمية</div><div className="signature-line mx-auto" /></div>
        </div>
      </section>
    </div>
  );
}
