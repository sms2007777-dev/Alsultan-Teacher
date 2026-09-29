import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Plus, Search, Sparkles, Trash2, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { analyzeLateness, type LatenessInsights } from "@/lib/lateness-insights.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/discipline_/attendance")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "سجل الدوام | منصة السلطان الذكية" },
      { name: "description", content: "تسجيل غياب المعلمين وتأخرهم وساعات الهدر مع احتساب الأعذار." },
      { property: "og:title", content: "سجل الدوام | منصة السلطان الذكية" },
      { property: "og:description", content: "غياب المعلمين وتأخرهم وساعات الهدر." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AttendanceGate,
});

const KINDS = {
  morning: { label: "التأخر الصباحي", group: "تأخر" },
  early_leave: { label: "الخروج قبل نهاية الدوام", group: "تأخر" },
  late_entry: { label: "التأخر عن دخول الحصة", group: "هدر" },
  early_exit: { label: "الخروج قبل نهاية الحصة", group: "هدر" },
  missed_standby: { label: "عدم حضور حصة الانتظار", group: "هدر" },
} as const;
type Kind = keyof typeof KINDS;

const ar = (n: number) => n.toLocaleString("ar-SA");
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const fmtMin = (m: number) => {
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${ar(h)} س ${r ? `${ar(r)} د` : ""}` : `${ar(r)} د`;
};
const hijri = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00")); } catch { return ""; } };
const Hj = ({ d }: { d: string }) => <span className="mt-1 block text-[11px] text-gold">{hijri(d)}</span>;
const inputCls = "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

type Teacher = { id: string; full_name: string; specialization: string };
type Late = { id: string; teacher_id: string; late_date: string; kind: Kind; minutes: number; excused: boolean; note: string };

function AttendanceGate() {
  const { isAdmin } = Route.useRouteContext();
  return isAdmin ? <AttendancePage /> : <MyAttendance />;
}

function MyAttendance() {
  const [me, setMe] = useState<Teacher | null | undefined>(undefined);
  const [absences, setAbsences] = useState<string[]>([]);
  const [lates, setLates] = useState<Late[]>([]);
  const [aDate, setADate] = useState(today());
  const [form, setForm] = useState<{ late_date: string; kind: Kind; minutes: number; excused: boolean; note: string }>({ late_date: today(), kind: "morning", minutes: 0, excused: false, note: "" });
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");

  async function load(id: string) {
    const [a, l] = await Promise.all([
      supabase.from("teacher_absences").select("absence_date").eq("teacher_id", id).order("absence_date", { ascending: false }),
      supabase.from("teacher_lateness").select("*").eq("teacher_id", id).order("late_date", { ascending: false }),
    ]);
    setAbsences((a.data ?? []).map((r) => r.absence_date));
    setLates((l.data ?? []) as Late[]);
  }
  useEffect(() => {
    supabase.from("teachers").select("id, full_name, specialization").limit(1).then(({ data }) => {
      const t = data?.[0] ?? null;
      setMe(t);
      if (t) load(t.id);
    });
  }, []);

  async function addAbsence() {
    if (!me) return;
    setMsg(""); setOk("");
    if (absences.includes(aDate)) return setMsg("هذا اليوم مسجّل غيابًا مسبقًا");
    const { error } = await supabase.from("teacher_absences").insert({ teacher_id: me.id, absence_date: aDate });
    if (error) return setMsg("تعذّر تسجيل الغياب");
    setOk("تم تسجيل الغياب"); load(me.id);
  }
  async function addLate() {
    if (!me) return;
    setMsg(""); setOk("");
    if (!(form.minutes > 0)) return setMsg("أدخل عدد الدقائق");
    const { error } = await supabase.from("teacher_lateness").insert({ teacher_id: me.id, ...form });
    if (error) return setMsg("تعذّر تسجيل التأخر");
    setOk("تم تسجيل التأخر"); setForm({ ...form, minutes: 0, note: "" }); load(me.id);
  }

  const netUnexcused = lates.filter((r) => !r.excused).reduce((n, r) => n + r.minutes, 0);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center gap-3 px-5 sm:px-8">
          <Link to="/discipline" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div className="truncate text-sm text-muted-foreground">الانضباط المدرسي <span className="mx-1">/</span> <span className="font-medium text-foreground">سجل دوامي</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-6 px-5 pb-16 pt-8 sm:px-8">
        {me === undefined && <p className="text-sm text-muted-foreground">جارٍ التحميل…</p>}
        {me === null && <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">حسابك غير مرتبط ببيانات معلم. تواصل مع الإدارة.</p>}
        {me && (<>
          <div className="ds-rise rounded-2xl border border-border bg-card p-5">
            <div className="text-xs text-muted-foreground">المعلم (تلقائي من حسابك)</div>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl">{me.full_name}</h1>
            <div className="mt-1 text-xs text-muted-foreground">{me.specialization}</div>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-destructive/10 px-3 py-1.5 text-destructive">أيام الغياب: {ar(absences.length)}</span>
              <span className="rounded-full bg-primary/10 px-3 py-1.5 text-primary">التأخر بدون عذر: {fmtMin(netUnexcused)}</span>
            </div>
          </div>
          {msg && <p className="text-sm text-destructive">{msg}</p>}
          {ok && <p role="status" className="text-sm text-primary">{ok}</p>}

          <section className="rounded-2xl border border-border bg-card p-5">
            <h2 className="font-display text-lg">تسجيل غياب</h2>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-xs text-muted-foreground">التاريخ<input type="date" value={aDate} onChange={(e) => setADate(e.target.value)} className={`${inputCls} mt-1 w-44`} /><Hj d={aDate} /></label>
              <button onClick={addAbsence} className="h-11 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition hover:-translate-y-0.5">تسجيل الغياب</button>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-5">
            <h2 className="font-display text-lg">تسجيل تأخر</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-muted-foreground">نوع التأخر
                <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Kind })} className={`${inputCls} mt-1`}>
                  <option value="morning">التأخر الصباحي</option>
                  <option value="early_leave">الخروج قبل نهاية الدوام</option>
                  <optgroup label="ساعات الهدر">
                    <option value="late_entry">التأخر عن دخول الحصة</option>
                    <option value="early_exit">الخروج قبل نهاية الحصة</option>
                    <option value="missed_standby">عدم حضور حصة الانتظار</option>
                  </optgroup>
                </select>
              </label>
              <label className="text-xs text-muted-foreground">الدقائق<input type="number" min={1} value={form.minutes || ""} onChange={(e) => setForm({ ...form, minutes: Number(e.target.value) })} className={`${inputCls} mt-1`} /></label>
              <label className="text-xs text-muted-foreground">التاريخ<input type="date" value={form.late_date} onChange={(e) => setForm({ ...form, late_date: e.target.value })} className={`${inputCls} mt-1`} /><Hj d={form.late_date} /></label>
              <div className="flex items-end gap-2">
                {[false, true].map((v) => (
                  <button key={String(v)} onClick={() => setForm({ ...form, excused: v })} className={`h-11 flex-1 rounded-lg border px-3 text-sm transition ${form.excused === v ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}>{v ? "بعذر" : "بدون عذر"}</button>
                ))}
              </div>
              {form.excused && <input placeholder="سبب العذر (اختياري)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={`${inputCls} sm:col-span-2`} />}
            </div>
            <button onClick={addLate} className="mt-4 h-11 w-full rounded-lg bg-primary text-sm font-medium text-primary-foreground sm:w-auto sm:px-8">حفظ التأخر</button>
          </section>

          <section>
            <h2 className="mb-2 font-display text-lg">سجلاتي</h2>
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>{["التاريخ", "النوع", "الدقائق", "العذر"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-3 text-right font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {absences.length + lates.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-muted-foreground">لا توجد سجلات</td></tr>}
                  {absences.map((d) => <tr key={"a" + d} className="border-t border-border"><td className="px-3 py-3 text-xs">{d}<Hj d={d} /></td><td className="px-3 py-3 text-destructive">غياب</td><td className="px-3 py-3">—</td><td className="px-3 py-3">—</td></tr>)}
                  {lates.map((r) => <tr key={r.id} className="border-t border-border"><td className="px-3 py-3 text-xs">{r.late_date}<Hj d={r.late_date} /></td><td className="whitespace-nowrap px-3 py-3">{KINDS[r.kind].label}</td><td className="px-3 py-3">{ar(r.minutes)}</td><td className="px-3 py-3 text-xs">{r.excused ? "بعذر" : "بدون عذر"}</td></tr>)}
                </tbody>
              </table>
            </div>
          </section>
        </>)}
      </main>
    </div>
  );
}

function AttendancePage() {
  const [tab, setTab] = useState<"absence" | "late" | "reports" | "insights">("absence");
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  useEffect(() => {
    supabase.from("teachers").select("id, full_name, specialization").order("full_name").then(({ data }) => setTeachers(data ?? []));
  }, []);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          <Link to="/discipline" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="رجوع">
            <ArrowRight className="h-5 w-5" />
          </Link>
          <div className="truncate text-sm text-muted-foreground">الانضباط المدرسي <span className="mx-1">/</span> <span className="font-medium text-foreground">سجل الدوام</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
        <h1 className="ds-rise font-display text-3xl sm:text-4xl">سجل الدوام</h1>
        <div className="mt-6 flex w-fit max-w-full overflow-x-auto rounded-xl border border-border bg-card p-1">
          {([["absence", "الغياب"], ["late", "التأخر"], ["reports", "التقارير"], ["insights", "التحليل الذكي"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition sm:px-6 ${tab === k ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
          ))}
        </div>
        <div className="mt-6">{tab === "absence" ? <Absence teachers={teachers} /> : tab === "late" ? <Lateness teachers={teachers} /> : tab === "reports" ? <Reports teachers={teachers} /> : <Insights goToLate={() => setTab("late")} />}</div>
      </main>
    </div>
  );
}

function Absence({ teachers }: { teachers: Teacher[] }) {
  const [date, setDate] = useState(today());
  const [absent, setAbsent] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setMsg(""); setOk("");
    supabase.from("teacher_absences").select("teacher_id").eq("absence_date", date)
      .then(({ data }) => {
        const ids = new Set((data ?? []).map((r) => r.teacher_id));
        setSaved(ids); setAbsent(new Set(ids));
      });
  }, [date]);

  function toggle(id: string) {
    setMsg(""); setOk("");
    const next = new Set(absent);
    if (next.has(id)) next.delete(id); else next.add(id);
    setAbsent(next);
  }

  const toAdd = [...absent].filter((id) => !saved.has(id));
  const toRemove = [...saved].filter((id) => !absent.has(id));
  const dirty = toAdd.length + toRemove.length > 0;

  async function save() {
    setMsg(""); setOk(""); setSaving(true);
    if (toRemove.length) {
      const { error } = await supabase.from("teacher_absences").delete().eq("absence_date", date).in("teacher_id", toRemove);
      if (error) { setSaving(false); return setMsg("تعذّر الحفظ"); }
    }
    if (toAdd.length) {
      const { error } = await supabase.from("teacher_absences").insert(toAdd.map((teacher_id) => ({ teacher_id, absence_date: date })));
      if (error) { setSaving(false); return setMsg("تعذّر الحفظ"); }
    }
    setSaved(new Set(absent)); setSaving(false);
    setOk(`تم حفظ الغياب بنجاح (${ar(absent.size)} غائب، ${ar(teachers.length - absent.size)} حاضر)`);
  }

  const list = teachers.filter((t) => t.full_name.includes(q.trim()));
  return (
    <section className="ds-rise">
      <div className="flex flex-wrap items-start gap-3">
        <label className="text-xs text-muted-foreground">التاريخ<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} mt-1 w-44`} /><Hj d={date} /></label>
        <div className="relative min-w-52 flex-1"><Search className="absolute right-3 top-3.5 h-4 w-4 text-muted-foreground" /><input placeholder="بحث باسم المعلم" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputCls} pr-9`} /></div>
        <div className="flex gap-2 text-xs">
          <span className="rounded-full bg-primary/10 px-3 py-1.5 text-primary">حاضر: {ar(teachers.length - absent.size)}</span>
          <span className="rounded-full bg-destructive/10 px-3 py-1.5 text-destructive">غائب: {ar(absent.size)}</span>
        </div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">أشّر على المعلم لتحويله إلى غائب، ومن لم يُؤشَّر عليه يُعدّ حاضرًا في هذا اليوم.</p>
      {msg && <p className="mt-2 text-sm text-destructive">{msg}</p>}
      {ok && !dirty && <p role="status" className="mt-2 text-sm text-primary">{ok}</p>}
      <div className="mt-4 overflow-hidden rounded-xl border border-border bg-card">
        {list.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">لا يوجد معلمون</p>}
        {list.map((t, i) => {
          const a = absent.has(t.id);
          return (
            <label key={t.id} className={`flex cursor-pointer items-center gap-3 border-b border-border px-4 py-3 last:border-0 transition ${a ? "bg-destructive/5" : "hover:bg-muted/50"}`}>
              <input type="checkbox" checked={a} onChange={() => toggle(t.id)} className="h-5 w-5 accent-[var(--destructive)]" />
              <span className="w-6 text-xs text-gold">{ar(i + 1)}</span>
              <span className="flex-1 text-sm font-medium">{t.full_name}<span className="mr-2 text-xs font-normal text-muted-foreground">{t.specialization}</span></span>
              <span className={`rounded-full px-3 py-1 text-xs ${a ? "bg-destructive text-destructive-foreground" : "bg-primary/10 text-primary"}`}>{a ? "غائب" : "حاضر"}</span>
            </label>
          );
        })}
      </div>
      <div className="sticky bottom-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur">
        <span className="text-xs text-muted-foreground">{dirty ? "لديك تغييرات غير محفوظة" : "لا توجد تغييرات"}</span>
        <button onClick={save} disabled={!dirty || saving} className="rounded-lg bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground shadow transition hover:opacity-90 disabled:opacity-50">{saving ? "جارٍ الحفظ…" : "حفظ الغياب"}</button>
      </div>
    </section>
  );
}

function Lateness({ teachers }: { teachers: Teacher[] }) {
  const [rows, setRows] = useState<Late[]>([]);
  const [from, setFrom] = useState(today().slice(0, 8) + "01");
  const [to, setTo] = useState(today());
  const [form, setForm] = useState<Omit<Late, "id"> | null>(null);
  const [msg, setMsg] = useState("");
  const names = useMemo(() => Object.fromEntries(teachers.map((t) => [t.id, t.full_name])), [teachers]);

  async function load() {
    const { data } = await supabase.from("teacher_lateness").select("*").gte("late_date", from).lte("late_date", to).order("late_date", { ascending: false });
    setRows((data ?? []) as Late[]);
  }
  useEffect(() => { load(); }, [from, to]);

  async function save() {
    if (!form) return;
    if (!form.teacher_id) return setMsg("اختر المعلم");
    if (!(form.minutes > 0)) return setMsg("أدخل عدد الدقائق");
    const { error } = await supabase.from("teacher_lateness").insert(form);
    if (error) return setMsg("تعذّر الحفظ");
    setForm(null); setMsg(""); load();
  }
  async function remove(id: string) {
    if (!confirm("حذف هذا السجل؟")) return;
    await supabase.from("teacher_lateness").delete().eq("id", id); load();
  }

  const summary = useMemo(() => {
    const m: Record<string, { morning: number; early: number; waste: number; excused: number }> = {};
    for (const r of rows) {
      const s = (m[r.teacher_id] ??= { morning: 0, early: 0, waste: 0, excused: 0 });
      if (r.kind === "morning") s.morning += r.minutes; else if (r.kind === "early_leave") s.early += r.minutes; else s.waste += r.minutes;
      if (r.excused) s.excused += r.minutes;
    }
    return Object.entries(m).map(([id, s]) => ({ id, ...s, total: s.morning + s.early + s.waste, net: s.morning + s.early + s.waste - s.excused })).sort((a, b) => b.net - a.net);
  }, [rows]);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start gap-3">
        <label className="text-xs text-muted-foreground">من<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} mt-1 w-44`} /><Hj d={from} /></label>
        <label className="text-xs text-muted-foreground">إلى<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} mt-1 w-44`} /><Hj d={to} /></label>
        <button onClick={() => { setMsg(""); setForm({ teacher_id: "", late_date: today(), kind: "morning", minutes: 0, excused: false, note: "" }); }} className="mr-auto inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition hover:-translate-y-0.5"><Plus className="h-4 w-4" />تسجيل تأخر</button>
      </div>

      <div>
        <h2 className="mb-1 font-display text-lg">الإجمالي لكل معلم</h2>
        <p className="mb-3 text-[11px] text-muted-foreground sm:hidden">اسحب الجدول جانبيًا لعرض باقي الأعمدة</p>
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
              {["المعلم", "التأخر الصباحي", "الخروج قبل نهاية الدوام", "ساعات الهدر", "الإجمالي", "بعذر (يُخصم)", "الصافي المحتسب"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-3 text-right font-medium sm:px-4">{h}</th>)}
            </tr></thead>
            <tbody>
              {summary.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">لا توجد سجلات في هذه الفترة</td></tr>}
              {summary.map((s) => (
                <tr key={s.id} className="border-t border-border">
                  <td className="sticky right-0 bg-card px-3 py-3 font-medium sm:px-4">{names[s.id] ?? "—"}</td>
                  <td className="whitespace-nowrap px-3 py-3 sm:px-4">{fmtMin(s.morning)}</td>
                  <td className="whitespace-nowrap px-3 py-3 sm:px-4">{fmtMin(s.early)}</td>
                  <td className="whitespace-nowrap px-3 py-3 sm:px-4">{fmtMin(s.waste)}</td>
                  <td className="whitespace-nowrap px-3 py-3 sm:px-4">{fmtMin(s.total)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-primary sm:px-4">{fmtMin(s.excused)}</td>
                  <td className="whitespace-nowrap px-3 py-3 font-semibold text-destructive sm:px-4">{fmtMin(s.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h2 className="mb-1 font-display text-lg">السجلات</h2>
        <p className="mb-3 text-[11px] text-muted-foreground sm:hidden">اسحب الجدول جانبيًا لعرض باقي الأعمدة</p>
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
              {["التاريخ", "المعلم", "النوع", "الدقائق", "العذر", ""].map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-3 text-right font-medium sm:px-4">{h}</th>)}
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-3 py-3 sm:px-4 text-xs">{r.late_date}<Hj d={r.late_date} /></td>
                  <td className="px-3 py-3 sm:px-4 font-medium">{names[r.teacher_id] ?? "—"}</td>
                  <td className="whitespace-nowrap px-3 py-3 sm:px-4">{KINDS[r.kind].label}{KINDS[r.kind].group === "هدر" && <span className="mr-1 text-[10px] text-gold">هدر</span>}</td>
                  <td className="px-3 py-3 sm:px-4">{ar(r.minutes)}</td>
                  <td className="px-3 py-3 sm:px-4">{r.excused ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">بعذر</span> : <span className="text-xs text-muted-foreground">بدون عذر</span>}{r.note && <div className="text-[11px] text-muted-foreground">{r.note}</div>}</td>
                  <td className="px-3 py-3 sm:px-4"><button onClick={() => remove(r.id)} aria-label="حذف" className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {form && createPortal(
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4" onClick={() => setForm(null)}>
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="font-display text-xl">تسجيل تأخر</h3><button onClick={() => setForm(null)} aria-label="إغلاق"><X className="h-5 w-5" /></button></div>
            <label className="block text-xs text-muted-foreground">المعلم
              <select value={form.teacher_id} onChange={(e) => setForm({ ...form, teacher_id: e.target.value })} className={`${inputCls} mt-1`}>
                <option value="">اختر المعلم</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
              </select>
            </label>
            <label className="block text-xs text-muted-foreground">نوع التأخر
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Kind })} className={`${inputCls} mt-1`}>
                <option value="morning">التأخر الصباحي</option>
                <option value="early_leave">الخروج قبل نهاية الدوام</option>
                <optgroup label="ساعات الهدر">
                  <option value="late_entry">التأخر عن دخول الحصة</option>
                  <option value="early_exit">الخروج قبل نهاية الحصة</option>
                  <option value="missed_standby">عدم حضور حصة الانتظار</option>
                </optgroup>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs text-muted-foreground">التاريخ<input type="date" value={form.late_date} onChange={(e) => setForm({ ...form, late_date: e.target.value })} className={`${inputCls} mt-1`} /><Hj d={form.late_date} /></label>
              <label className="block text-xs text-muted-foreground">الدقائق<input type="number" min={1} value={form.minutes || ""} onChange={(e) => setForm({ ...form, minutes: Number(e.target.value) })} className={`${inputCls} mt-1`} /></label>
            </div>
            <div className="flex gap-2">
              {[false, true].map((v) => (
                <button key={String(v)} onClick={() => setForm({ ...form, excused: v })} className={`flex-1 rounded-lg border px-3 py-2 text-sm transition ${form.excused === v ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}>{v ? "بعذر" : "بدون عذر"}</button>
              ))}
            </div>
            {form.excused && <input placeholder="سبب العذر (اختياري)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} />}
            {msg && <p className="text-sm text-destructive">{msg}</p>}
            <button onClick={save} className="h-11 w-full rounded-lg bg-primary text-sm font-medium text-primary-foreground">حفظ</button>
          </div>
        </div>, document.body
      )}
    </section>
  );
}


const weekday = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA", { weekday: "long" }).format(new Date(d + "T12:00:00")); } catch { return ""; } };

function Reports({ teachers }: { teachers: Teacher[] }) {
  const [report, setReport] = useState<"absence" | "late">("absence");
  const [teacherId, setTeacherId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [absences, setAbsences] = useState<string[]>([]);
  const [lates, setLates] = useState<Late[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!teacherId) { setAbsences([]); setLates([]); return; }
    let live = true;
    setLoading(true);
    if (report === "absence") {
      let q = supabase.from("teacher_absences").select("absence_date").eq("teacher_id", teacherId).order("absence_date", { ascending: false });
      if (from) q = q.gte("absence_date", from);
      if (to) q = q.lte("absence_date", to);
      q.then(({ data }) => { if (live) { setAbsences((data ?? []).map((r) => r.absence_date)); setLoading(false); } });
    } else {
      let q = supabase.from("teacher_lateness").select("*").eq("teacher_id", teacherId).order("late_date", { ascending: false });
      if (from) q = q.gte("late_date", from);
      if (to) q = q.lte("late_date", to);
      q.then(({ data }) => { if (live) { setLates((data ?? []) as Late[]); setLoading(false); } });
    }
    return () => { live = false; };
  }, [report, teacherId, from, to]);

  const teacher = teachers.find((t) => t.id === teacherId);
  const unexcused = lates.filter((r) => !r.excused);
  const unexcusedTotal = unexcused.reduce((a, r) => a + r.minutes, 0);
  const excusedTotal = lates.filter((r) => r.excused).reduce((a, r) => a + r.minutes, 0);
  const byKind = (Object.keys(KINDS) as Kind[]).map((k) => ({ k, m: unexcused.filter((r) => r.kind === k).reduce((a, r) => a + r.minutes, 0) })).filter((x) => x.m > 0 || x.k === "morning" || x.k === "early_leave");

  return (
    <section className="ds-rise space-y-6">
      <div className="inline-flex rounded-xl border border-border bg-card p-1">
        {([["absence", "تقرير الغياب"], ["late", "تقرير التأخر"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setReport(k)} className={`rounded-lg px-5 py-2 text-sm font-medium transition ${report === k ? "bg-gold/20 text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
        ))}
      </div>

      <div className="flex flex-wrap items-start gap-3">
        <label className="min-w-56 flex-1 text-xs text-muted-foreground">المعلم
          <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className={`${inputCls} mt-1`}>
            <option value="">اختر المعلم</option>
            {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">من (اختياري)<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} mt-1 w-44`} />{from && <Hj d={from} />}</label>
        <label className="text-xs text-muted-foreground">إلى (اختياري)<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} mt-1 w-44`} />{to && <Hj d={to} />}</label>
      </div>

      {!teacherId && <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">اختر المعلم لعرض التقرير</p>}

      {teacherId && report === "absence" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-lg">غيابات {teacher?.full_name}</h2>
            <span className="rounded-full bg-destructive/10 px-3 py-1.5 text-xs text-destructive">إجمالي أيام الغياب: {ar(absences.length)}</span>
          </div>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {loading && <p className="p-6 text-center text-sm text-muted-foreground">جارٍ التحميل…</p>}
            {!loading && absences.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">لا توجد غيابات مسجلة لهذا المعلم</p>}
            {absences.map((d, i) => (
              <div key={d} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-0">
                <span className="w-6 text-xs text-gold">{ar(i + 1)}</span>
                <span className="w-20 text-sm font-medium">{weekday(d)}</span>
                <span className="flex-1 text-sm">{d}<Hj d={d} /></span>
                <span className="rounded-full bg-destructive px-3 py-1 text-xs text-destructive-foreground">غائب</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {teacherId && report === "late" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 sm:col-span-1">
              <div className="text-xs text-muted-foreground">إجمالي التأخر بدون عذر</div>
              <div className="mt-2 font-display text-3xl text-destructive">{fmtMin(unexcusedTotal)}</div>
              <div className="mt-1 text-xs text-muted-foreground">{ar(Math.round((unexcusedTotal / 60) * 100) / 100)} ساعة · {ar(unexcusedTotal)} دقيقة</div>
            </div>
            <div className="rounded-xl border border-border bg-card p-5">
              <div className="text-xs text-muted-foreground">تأخر بعذر (غير محتسب)</div>
              <div className="mt-2 font-display text-2xl text-primary">{fmtMin(excusedTotal)}</div>
            </div>
            <div className="rounded-xl border border-border bg-card p-5">
              <div className="text-xs text-muted-foreground">عدد المرات بدون عذر</div>
              <div className="mt-2 font-display text-2xl">{ar(unexcused.length)}</div>
            </div>
          </div>

          {byKind.length > 0 && (
            <div className="flex flex-wrap gap-2 text-xs">
              {byKind.map(({ k, m }) => <span key={k} className="rounded-full bg-muted px-3 py-1.5">{KINDS[k].label}: {fmtMin(m)}</span>)}
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
                {["التاريخ", "النوع", "الدقائق", "العذر"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-3 text-right font-medium sm:px-4">{h}</th>)}
              </tr></thead>
              <tbody>
                {!loading && lates.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-muted-foreground">لا توجد سجلات تأخر لهذا المعلم</td></tr>}
                {lates.map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="px-3 py-3 sm:px-4 text-xs">{r.late_date}<Hj d={r.late_date} /></td>
                    <td className="whitespace-nowrap px-3 py-3 sm:px-4">{KINDS[r.kind].label}</td>
                    <td className="px-3 py-3 sm:px-4">{ar(r.minutes)}</td>
                    <td className="px-3 py-3 sm:px-4">{r.excused ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">بعذر</span> : <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">بدون عذر</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}


const SEV = {
  high: { label: "متابعة عاجلة", cls: "border-destructive/40 bg-destructive/5 text-destructive" },
  medium: { label: "تستحق المتابعة", cls: "border-gold/50 bg-gold/10 text-foreground" },
  low: { label: "للعلم", cls: "border-border bg-muted/40 text-muted-foreground" },
} as const;

function Insights({ goToLate }: { goToLate: () => void }) {
  const run = useServerFn(analyzeLateness);
  const [from, setFrom] = useState(today().slice(0, 8) + "01");
  const [to, setTo] = useState(today());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<LatenessInsights | null>(null);

  async function analyze() {
    setBusy(true); setErr(""); setRes(null);
    try {
      setRes(await run({ data: { from: from || undefined, to: to || undefined } }));
    } catch (e: any) {
      setErr(e?.message || "تعذّر إجراء التحليل الآن");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ds-rise space-y-6">
      <div className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-gold/15 text-gold"><Sparkles className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 className="font-display text-lg">تحليل أنماط التأخر بالذكاء الاصطناعي</h2>
            <p className="mt-1 text-xs leading-6 text-muted-foreground">
              يقرأ سجلات التأخر التي أدخلتها في الفترة المحددة، ويلخّص الأنماط المتكررة ويبرز الحالات التي تستحق المتابعة. تُرسل السجلات بدون أسماء المعلمين.
              لإضافة سجل جديد استخدم تبويب <button onClick={goToLate} className="text-primary underline underline-offset-2">التأخر</button>.
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-xs text-muted-foreground">من<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} mt-1 w-44`} />{from && <Hj d={from} />}</label>
          <label className="text-xs text-muted-foreground">إلى<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} mt-1 w-44`} />{to && <Hj d={to} />}</label>
          <button onClick={analyze} disabled={busy} className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground shadow transition hover:opacity-90 disabled:opacity-60">
            <Sparkles className="h-4 w-4" />{busy ? "جارٍ التحليل…" : "حلّل السجلات"}
          </button>
        </div>
      </div>

      {err && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{err}</p>}
      {busy && <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">يجري تحليل السجلات، قد يستغرق ذلك عدة ثوانٍ…</p>}

      {res && (
        <div className="space-y-6">
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-5">
            <div className="text-xs text-muted-foreground">الملخص · بناءً على {ar(res.recordCount)} سجل</div>
            <p className="mt-2 text-sm leading-7">{res.summary}</p>
          </div>

          {res.patterns.length > 0 && (
            <div>
              <h3 className="mb-3 font-display text-base">الأنماط المتكررة</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {res.patterns.map((p, i) => (
                  <div key={i} className="rounded-xl border border-border bg-card p-4">
                    <div className="text-sm font-medium"><span className="ml-2 text-gold">{ar(i + 1)}</span>{p.title}</div>
                    <p className="mt-1.5 text-xs leading-6 text-muted-foreground">{p.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <h3 className="mb-3 font-display text-base">حالات تستحق المتابعة</h3>
            {res.followUp.length === 0 && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لا توجد حالات تستدعي المتابعة في هذه الفترة</p>}
            <div className="space-y-3">
              {res.followUp.map((f, i) => (
                <div key={i} className={`flex flex-wrap items-start gap-3 rounded-xl border p-4 ${SEV[f.severity].cls}`}>
                  <span className="rounded-full border border-current px-3 py-1 text-[11px] font-medium">{SEV[f.severity].label}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-foreground">{f.name}</div>
                    <p className="mt-1 text-xs leading-6 text-muted-foreground">{f.reason}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">التحليل مساعد آلي مبني على السجلات المدخلة فقط؛ راجع الحالات قبل اتخاذ أي إجراء.</p>
        </div>
      )}
    </section>
  );
}
