import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BookOpen, CalendarCheck, CheckCheck, ChevronLeft, ChevronRight, ClipboardList, Eye, EyeOff, Loader2, Printer, Search, Star } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { IconTeacher } from "@/components/sultan-icons";
import moeLogo from "@/assets/moe-official-logo.png";
import { ar } from "@/lib/schedule-utils";
import { DEFAULT_CALENDAR, semesterOf, weekInfo, weekOrdinal, type Holiday, type SchoolCalendar } from "@/lib/school-weeks";

export const Route = createFileRoute("/_authenticated/teacher-work")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "أعمال المعلم | منصة السلطان الذكية" },
      { name: "description", content: "متابعة الخطة الأسبوعية وتوزيع المنهج والكتب والدفاتر والمهام الأدائية بسلالم تقدير." },
      { property: "og:title", content: "أعمال المعلم | منصة السلطان الذكية" },
      { property: "og:description", content: "متابعة الممارسات التعليمية للمعلمين أسبوعيًا." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TeacherWorkPage,
});

type Teacher = { id: string; full_name: string; specialization: string };
type Tab = "plan" | "curriculum" | "rubric";

const RUBRIC_ITEMS = [
  { key: "books", label: "الكتب المدرسية" },
  { key: "notebooks", label: "دفاتر الطلاب" },
  { key: "tasks", label: "المهام الأدائية" },
  { key: "grades", label: "سجل المتابعة والدرجات" },
  { key: "strategies", label: "استراتيجيات التدريس" },
  { key: "tech", label: "توظيف التقنية والوسائل" },
] as const;
const RUBRIC: { v: string; label: string; cls: string; pts: number }[] = [
  { v: "excellent", label: "ممتاز", cls: "border-status/50 bg-status/15 text-status", pts: 3 },
  { v: "vgood", label: "جيد جدًا", cls: "border-primary/40 bg-primary/10 text-primary", pts: 2 },
  { v: "good", label: "جيد", cls: "border-gold/50 bg-gold/15 text-gold", pts: 1 },
  { v: "none", label: "لا يوجد متابعة", cls: "border-destructive/50 bg-destructive/10 text-destructive", pts: 0 },
];
const PLAN: Record<string, { label: string; cls: string }> = {
  sent: { label: "أُرسلت", cls: "border-status/50 bg-status/15 text-status" },
  late: { label: "متأخرة", cls: "border-gold/50 bg-gold/15 text-gold" },
  not: { label: "لم تُرسل", cls: "border-destructive/50 bg-destructive/10 text-destructive" },
};
const PLAN_CYCLE = ["", "sent", "late", "not"];
const CURR: Record<string, { label: string; cls: string }> = {
  done: { label: "سُلِّم", cls: "border-status/50 bg-status/15 text-status" },
  not: { label: "لم يُسلَّم", cls: "border-destructive/50 bg-destructive/10 text-destructive" },
};
const EMPTY = "border-dashed border-border text-muted-foreground hover:border-primary hover:text-primary";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const sunday = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - x.getDay()); return x; };
const parseISO = (s: string) => { const [y = 1970, m = 1, dd = 1] = s.split("-").map(Number); return new Date(y, m - 1, dd); };
const addDays = (s: string, n: number) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
const gDate = (s: string) => parseISO(s).toLocaleDateString("ar-SA-u-ca-gregory", { day: "numeric", month: "short", year: "numeric" });
const hDate = (s: string) => new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long" }).format(parseISO(s));

function TeacherWorkPage() {
  const [tab, setTab] = useState<Tab>("plan");
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [cal, setCal] = useState<SchoolCalendar>(DEFAULT_CALENDAR);
  const [week, setWeek] = useState(() => iso(sunday(new Date())));
  const [vals, setVals] = useState<Record<string, string>>({});
  const [disabled, setDisabled] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    void supabase.from("teachers").select("id, full_name, specialization").order("full_name").then(({ data }) => setTeachers(data ?? []));
    void supabase.from("teacher_work_settings").select("disabled_items").eq("id", 1).maybeSingle().then(({ data }) => setDisabled((data?.disabled_items as string[]) ?? []));
    void supabase.from("school_calendar").select("first_week_start,total_weeks,holidays,second_semester_start,week_overrides").eq("id", 1).maybeSingle().then(({ data }) => {
      if (data) setCal({ first_week_start: data.first_week_start, total_weeks: data.total_weeks, holidays: (data.holidays as Holiday[]) ?? [], second_semester_start: data.second_semester_start, week_overrides: (data.week_overrides as SchoolCalendar["week_overrides"]) ?? {} });
    });
  }, []);

  const semKey = `sem${semesterOf(cal, week)}-${cal.first_week_start}`;
  const periodKey = tab === "curriculum" ? semKey : week;
  const items: string[] = tab === "plan" ? ["plan"] : tab === "curriculum" ? ["curriculum"] : RUBRIC_ITEMS.map((i) => i.key);

  useEffect(() => {
    setLoading(true);
    void supabase.from("teacher_work_records").select("teacher_id, item, value").eq("period_key", periodKey).in("item", items).then(({ data }) => {
      const m: Record<string, string> = {};
      for (const r of data ?? []) m[`${r.teacher_id}|${r.item}`] = r.value;
      setVals(m);
      setLoading(false);
    });
  }, [periodKey, tab]);

  async function save(rows: { teacher_id: string; item: string; value: string }[]) {
    setVals((p) => { const n = { ...p }; for (const r of rows) n[`${r.teacher_id}|${r.item}`] = r.value; return n; });
    setSaving(true);
    const { data: u } = await supabase.auth.getUser();
    await supabase.from("teacher_work_records").upsert(rows.map((r) => ({ ...r, period_key: periodKey, updated_by: u.user?.id ?? null, updated_at: new Date().toISOString() })), { onConflict: "period_key,teacher_id,item" });
    setSaving(false);
  }

  async function toggleItem(key: string) {
    const next = disabled.includes(key) ? disabled.filter((k) => k !== key) : [...disabled, key];
    setDisabled(next);
    await supabase.from("teacher_work_settings").upsert({ id: 1, disabled_items: next, updated_at: new Date().toISOString() });
  }

  const list = useMemo(() => teachers.filter((t) => !q || t.full_name.includes(q) || t.specialization.includes(q)), [teachers, q]);
  const v = (tid: string, item: string) => vals[`${tid}|${item}`] ?? "";
  const activeRubric = RUBRIC_ITEMS.filter((i) => !disabled.includes(i.key));

  const stat = (item: string, val: string) => teachers.filter((t) => v(t.id, item) === val).length;
  const rubricScore = (tid: string) => {
    const got = activeRubric.map((i) => RUBRIC.find((r) => r.v === v(tid, i.key))).filter(Boolean) as typeof RUBRIC;
    return got.length ? Math.round((got.reduce((s, r) => s + r.pts, 0) / (got.length * 3)) * 100) : null;
  };

  const wInfo = weekInfo(cal, week);
  const weekTitle = wInfo?.number ? `الأسبوع ${weekOrdinal(wInfo.number)}` : wInfo?.holiday ? `إجازة: ${wInfo.holiday}` : "خارج التقويم الدراسي";
  const semTitle = `الفصل الدراسي ${semesterOf(cal, week) === 2 ? "الثاني" : "الأول"}`;
  const title = tab === "plan" ? "متابعة إرسال الخطة الأسبوعية" : tab === "curriculum" ? "متابعة تسليم توزيع المنهج" : "متابعة الكتب والدفاتر والمهام الأدائية";

  const tabBtn = (k: Tab, label: string, Icon: typeof BookOpen) => (
    <button onClick={() => setTab(k)} className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-all ${tab === k ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-primary"}`}>
      <Icon className="h-4 w-4" /> {label}
    </button>
  );
  const chip = (cls: string, label: string, onClick: () => void, title?: string) => (
    <button onClick={onClick} title={title} className={`min-w-24 rounded-full border px-3 py-1.5 text-xs font-bold transition-all duration-200 hover:-translate-y-0.5 ${cls}`}>{label}</button>
  );
  const navBtn = "grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition hover:border-gold hover:text-gold";

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <style>{`@media print{
        @page{size:A4 landscape;margin:8mm}
        body{color:#000!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .no-print{display:none!important}
        .print-only{display:block!important}
        .tw-print{border:none!important;box-shadow:none!important;padding:0!important;background:#fff!important}
        .tw-print table{width:100%!important;table-layout:fixed!important;border-collapse:collapse!important;font-size:9px!important}
        .tw-print th,.tw-print td{border:1px solid #999!important;padding:1.2mm 1mm!important;text-align:center!important;overflow-wrap:anywhere!important}
        .tw-print td button{border:none!important;background:none!important;padding:0!important;min-width:0!important;color:#000!important}
        .tw-print tr{break-inside:avoid}
      }`}</style>

      <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          <Link to="/dashboard" className={navBtn} aria-label="العودة إلى الرئيسية"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الرئيسية <span className="mx-1">/</span> <span className="font-medium text-foreground">أعمال المعلم</span></div>
          {saving && <span className="ms-auto flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> جارٍ الحفظ…</span>}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
        <div className="no-print ds-rise mb-6 flex items-center gap-4">
          <div className="ds-glyph"><IconTeacher className="h-6 w-6" /></div>
          <div>
            <h1 className="font-display text-3xl sm:text-4xl">أعمال المعلم</h1>
            <p className="mt-1 text-sm text-muted-foreground">متابعة الممارسات التعليمية أسبوعيًا</p>
          </div>
          <button onClick={() => window.print()} className={`${navBtn} ms-auto h-11 w-11`} aria-label="طباعة" title="طباعة"><Printer className="h-5 w-5" /></button>
        </div>

        <nav className="no-print ds-card mb-5 flex gap-1 p-1.5">
          {tabBtn("plan", "الخطة الأسبوعية", CalendarCheck)}
          {tabBtn("curriculum", "توزيع المنهج", BookOpen)}
          {tabBtn("rubric", "الكتب والدفاتر والمهام", ClipboardList)}
        </nav>

        {/* الفترة */}
        <section className="no-print ds-card mb-5 flex flex-wrap items-center gap-3 p-4">
          {tab === "curriculum" ? (
            <div><div className="font-display text-base font-bold text-gold">{semTitle}</div><div className="text-xs text-muted-foreground">يُتابع التسليم مرة لكل فصل دراسي</div></div>
          ) : (
            <>
              <button className={navBtn} onClick={() => setWeek(addDays(week, -7))} aria-label="الأسبوع السابق"><ChevronRight className="h-4 w-4" /></button>
              <div className="min-w-48 text-center">
                <div className="font-display text-base font-bold text-gold">{weekTitle}</div>
                <div className="text-xs text-muted-foreground">{gDate(week)} – {gDate(addDays(week, 4))} · {hDate(week)}هـ</div>
              </div>
              <button className={navBtn} onClick={() => setWeek(addDays(week, 7))} aria-label="الأسبوع التالي"><ChevronLeft className="h-4 w-4" /></button>
              <button onClick={() => setWeek(iso(sunday(new Date())))} className="rounded-lg border border-border px-3 py-2 text-xs text-primary hover:border-gold">الأسبوع الحالي</button>
            </>
          )}
          <label className="relative ms-auto">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث عن معلم" className="w-48 rounded-lg border border-border bg-background py-2 pe-3 ps-9 text-sm" />
          </label>
        </section>

        {/* أدوات سريعة وإحصاء */}
        <section className="no-print mb-5 flex flex-wrap items-center gap-2">
          {tab === "plan" && (
            <>
              <button onClick={() => save(teachers.map((t) => ({ teacher_id: t.id, item: "plan", value: "sent" })))} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:-translate-y-0.5 transition"><CheckCheck className="h-4 w-4" /> تأشير الكل: أُرسلت</button>
              <span className="text-xs text-muted-foreground">ثم اضغط على من لم يُرسل لتغيير حالته</span>
              <span className="ms-auto flex gap-2 text-xs">
                {Object.entries(PLAN).map(([k, p]) => <span key={k} className={`rounded-full border px-3 py-1 ${p.cls}`}>{p.label}: {ar(stat("plan", k))}</span>)}
              </span>
            </>
          )}
          {tab === "curriculum" && (
            <>
              <button onClick={() => save(teachers.map((t) => ({ teacher_id: t.id, item: "curriculum", value: "done" })))} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:-translate-y-0.5 transition"><CheckCheck className="h-4 w-4" /> تأشير الكل: سُلِّم</button>
              <span className="text-xs text-muted-foreground">ثم اضغط على من لم يُسلّم</span>
              <span className="ms-auto flex gap-2 text-xs">
                {Object.entries(CURR).map(([k, p]) => <span key={k} className={`rounded-full border px-3 py-1 ${p.cls}`}>{p.label}: {ar(stat("curriculum", k))}</span>)}
              </span>
            </>
          )}
          {tab === "rubric" && (
            <div className="ds-card w-full p-4">
              <div className="mb-2 text-xs text-muted-foreground">البنود المفعّلة (اضغط لتعطيل أو تفعيل بند)، ثم اضغط على الخانة لاختيار التقدير:</div>
              <div className="flex flex-wrap gap-2">
                {RUBRIC_ITEMS.map((i) => {
                  const off = disabled.includes(i.key);
                  return (
                    <button key={i.key} onClick={() => toggleItem(i.key)} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition ${off ? "border-dashed border-border text-muted-foreground line-through" : "border-primary/40 bg-primary/10 text-primary"}`}>
                      {off ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />} {i.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <section className="tw-print ds-card overflow-hidden p-0">
          <div className="hidden p-0 text-center print-only">
            <img src={moeLogo} alt="وزارة التعليم" className="mx-auto h-12 w-auto" />
            <h2 className="mt-1 text-base font-bold">{title}</h2>
            <p className="mb-2 text-xs">{tab === "curriculum" ? semTitle : `${weekTitle} · ${gDate(week)} – ${gDate(addDays(week, 4))}`}</p>
          </div>
          {loading ? (
            <div className="flex h-40 items-center justify-center text-muted-foreground"><Loader2 className="me-2 h-5 w-5 animate-spin" /> جارٍ التحميل…</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" style={{ minWidth: tab === "rubric" ? 760 : 480 }}>
                <thead>
                  <tr className="bg-muted/50 text-muted-foreground">
                    <th className="w-10 p-3">م</th>
                    <th className="p-3 text-start">المعلم</th>
                    {tab === "plan" && <th className="p-3">حالة الخطة</th>}
                    {tab === "curriculum" && <th className="p-3">توزيع المنهج</th>}
                    {tab === "rubric" && activeRubric.map((i) => <th key={i.key} className="p-3">{i.label}</th>)}
                    {tab === "rubric" && <th className="p-3">النسبة</th>}
                  </tr>
                </thead>
                <tbody>
                  {list.map((t, idx) => (
                    <tr key={t.id} className="border-t border-border transition hover:bg-muted/30">
                      <td className="p-3 text-center text-muted-foreground">{ar(idx + 1)}</td>
                      <td className="p-3"><div className="font-medium">{t.full_name}</div><div className="text-xs text-muted-foreground no-print">{t.specialization}</div></td>
                      {tab === "plan" && (() => {
                        const cur = v(t.id, "plan");
                        const next = PLAN_CYCLE[(PLAN_CYCLE.indexOf(cur) + 1) % PLAN_CYCLE.length]!;
                        return <td className="p-3 text-center">{chip(PLAN[cur]?.cls ?? EMPTY, PLAN[cur]?.label ?? "لم يُرصد", () => save([{ teacher_id: t.id, item: "plan", value: next }]))}</td>;
                      })()}
                      {tab === "curriculum" && (() => {
                        const cur = v(t.id, "curriculum");
                        const next = cur === "done" ? "not" : cur === "not" ? "" : "done";
                        return <td className="p-3 text-center">{chip(CURR[cur]?.cls ?? EMPTY, CURR[cur]?.label ?? "لم يُرصد", () => save([{ teacher_id: t.id, item: "curriculum", value: next }]))}</td>;
                      })()}
                      {tab === "rubric" && activeRubric.map((i) => {
                        const cur = v(t.id, i.key);
                        const r = RUBRIC.find((x) => x.v === cur);
                        return (
                          <td key={i.key} className="p-2 text-center">
                            <select value={cur} onChange={(e) => save([{ teacher_id: t.id, item: i.key, value: e.target.value }])} className={`no-print w-full max-w-32 cursor-pointer rounded-full border px-2 py-1.5 text-center text-xs font-bold ${r?.cls ?? EMPTY}`}>
                              <option value="">—</option>
                              {RUBRIC.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}
                            </select>
                            <span className="hidden print-only">{r?.label ?? "—"}</span>
                          </td>
                        );
                      })}
                      {tab === "rubric" && (() => {
                        const s = rubricScore(t.id);
                        return (
                          <td className="p-3 text-center">
                            {s === null ? <span className="text-muted-foreground">—</span> : (
                              <span className={`inline-flex items-center gap-1 font-bold ${s >= 85 ? "text-status" : s >= 60 ? "text-primary" : "text-destructive"}`}>{s >= 85 && <Star className="h-3.5 w-3.5 fill-current no-print" />}{ar(s)}٪</span>
                            )}
                          </td>
                        );
                      })()}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="hidden print-only">
            <div className="mt-6 flex justify-between px-4 text-xs" style={{ display: "flex" }}>
              <span>وكيل الشؤون التعليمية: ....................</span>
              <span>مدير المدرسة: ....................</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
