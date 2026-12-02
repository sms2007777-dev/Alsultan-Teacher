import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, Eye, EyeOff, Loader2, Plus, Printer, Save, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { BrandPrintHeader } from '@/components/brand-print-header';
import { printPage } from "@/lib/print";
import { ar } from "@/lib/schedule-utils";
import {
  PERF_ELEMENTS, PERIODS, SCALE, TIERS, completedCount, overallRating, schoolElementAverages, supportPriorities, tierOf, weightedAverage,
  type Period, type PerfScores, type Tier,
} from "@/lib/teacher-performance";
import { MyResultLinks, TeacherResultLink } from "@/components/teacher-result-link";
import { GradingTeacherSummary } from "@/components/grading-followup";
import { FunctionGrid, FunctionCard } from "@/components/function-navigation";

type Teacher = { id: string; full_name: string };
type Review = {
  id: string; teacher_id: string; academic_year: string; period: Period; scores: PerfScores; element_notes: Record<string, string>;
  strengths: string; improvements: string; feedback: string; status: "draft" | "approved"; approved_at: string | null;
  acknowledged_at: string | null; teacher_comment: string; updated_at: string;
};
type Note = {
  id: string; teacher_id: string; academic_year: string; kind: "observation" | "action" | "plan"; element_id: string; note_date: string;
  polarity: "positive" | "needs"; title: string; details: string; due_date: string | null; status: "open" | "done"; outcome: string; shared: boolean;
};

const YEARS = ["1448", "1447", "1446"];
const btn = "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition hover:-translate-y-0.5 disabled:opacity-50";
const primary = `${btn} bg-primary text-primary-foreground`;
const gold = `${btn} bg-gold text-primary-foreground`;
const ghost = `${btn} border border-border bg-card text-primary hover:border-gold`;
const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const hij = (d: string) => new Date(d.length === 10 ? d + "T00:00:00" : d).toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { year: "numeric", month: "long", day: "numeric" });
const fmt = (n: number | null) => (n == null ? "—" : n.toLocaleString("ar-SA", { maximumFractionDigits: 2 }));
const elName = (id: string) => PERF_ELEMENTS.find((e) => e.id === id)?.name ?? "عام";
const today = () => new Date().toISOString().slice(0, 10);

const Card = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-lg">{title}</h2>{action}</div>{children}
  </section>
);
const Stat = ({ n, l }: { n: string; l: string }) => (
  <div className="rounded-xl border border-border bg-card p-4 text-center transition hover:-translate-y-0.5 hover:border-gold"><div className="font-display text-2xl text-primary">{n}</div><div className="mt-1 text-xs text-muted-foreground">{l}</div></div>
);

type ATab = "dash" | "eval" | "follow" | "analysis" | "results";

export function PerformanceManager({ teachers }: { teachers: Teacher[] }) {
  const [tab, setTab] = useState<ATab>("dash");
  const [year, setYear] = useState("1448");
  const [period, setPeriod] = useState<Period>("midterm");
  const [reviews, setReviews] = useState<Review[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [visits, setVisits] = useState<{ teacher_id: string; total: number; max_total: number; visit_date: string }[]>([]);
  const [evalTeacher, setEvalTeacher] = useState("");
  const [print, setPrint] = useState<null | { kind: "school" } | { kind: "review"; review: Review }>(null);

  const load = async () => {
    const [r, n, v] = await Promise.all([
      supabase.from("teacher_performance_reviews").select("*").eq("academic_year", year),
      supabase.from("teacher_performance_notes").select("*").eq("academic_year", year).order("note_date", { ascending: false }),
      supabase.from("class_visits").select("teacher_id, total, max_total, visit_date").order("visit_date", { ascending: false }),
    ]);
    if (r.error || n.error) toast.error("تعذر تحميل بيانات الأداء");
    setReviews((r.data ?? []) as unknown as Review[]); setNotes((n.data ?? []) as unknown as Note[]); setVisits((v.data ?? []) as never);
  };
  useEffect(() => { void load(); }, [year]); // eslint-disable-line react-hooks/exhaustive-deps

  const periodReviews = reviews.filter((r) => r.period === period);
  const name = (id: string) => teachers.find((t) => t.id === id)?.full_name ?? "—";

  if (print) return <PrintSheet onClose={() => setPrint(null)}>
    {print.kind === "school" ? <SchoolSheet year={year} period={period} reviews={periodReviews} name={name} /> : <ReviewSheet review={print.review} teacher={name(print.review.teacher_id)} />}
  </PrintSheet>;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-2">
      <select value={year} onChange={(e) => setYear(e.target.value)} className={`${inp} w-auto`} aria-label="العام الدراسي">{YEARS.map((y) => <option key={y} value={y}>العام {y}هـ</option>)}</select>
      <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} className={`${inp} w-auto`} aria-label="الفترة">{Object.entries(PERIODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    </div>
    <FunctionGrid label="وظائف تقييم الأداء الوظيفي">
      {([["dash", "لوحة المؤشرات"], ["eval", "التقييم"], ["follow", "الرصد السريع والمتابعة"], ["analysis", "التحليل وخطط التطوير"], ["results", "الأداء ونتائج الطلاب"]] as [ATab, string][]).map(([k, l]) => (
        <FunctionCard key={k} active={tab === k} onClick={() => setTab(k)}>{l}</FunctionCard>
      ))}
    </FunctionGrid>
    {tab === "dash" && <Dashboard teachers={teachers} reviews={periodReviews} notes={notes} onPrint={() => setPrint({ kind: "school" })} onOpen={(id) => { setEvalTeacher(id); setTab("eval"); }} />}
    {tab === "eval" && <Evaluate key={`${evalTeacher}-${period}-${year}`} teachers={teachers} teacherId={evalTeacher} setTeacherId={setEvalTeacher} year={year} period={period}
      review={periodReviews.find((r) => r.teacher_id === evalTeacher)} notes={notes.filter((n) => n.teacher_id === evalTeacher)} visits={visits.filter((v) => v.teacher_id === evalTeacher)}
      onSaved={load} onPrint={(review) => setPrint({ kind: "review", review })} />}
    {tab === "follow" && <FollowUp teachers={teachers} year={year} notes={notes} onChanged={load} />}
    {tab === "analysis" && <Analysis teachers={teachers} year={year} reviews={periodReviews} notes={notes} onChanged={load} onOpen={(id) => { setEvalTeacher(id); setTab("eval"); }} />}
    {tab === "results" && <TeacherResultLink teachers={teachers} year={year} />}
  </div>;
}

function Dashboard({ teachers, reviews, notes, onPrint, onOpen }: { teachers: Teacher[]; reviews: Review[]; notes: Note[]; onPrint: () => void; onOpen: (id: string) => void }) {
  const complete = reviews.filter((r) => weightedAverage(r.scores) != null);
  const avgs = complete.map((r) => weightedAverage(r.scores) as number);
  const mean = avgs.length ? Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 100) / 100 : null;
  const dist = ["ممتاز", "جيد جدًا", "جيد", "مرضي", "غير مرضي"].map((l) => ({ l, n: avgs.filter((a) => overallRating(a) === l).length }));
  const els = schoolElementAverages(complete.map((r) => r.scores));
  const pending = teachers.filter((t) => !reviews.some((r) => r.teacher_id === t.id && weightedAverage(r.scores) != null));
  return <div className="space-y-5">
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      <Stat n={ar(teachers.length)} l="عدد المعلمين" />
      <Stat n={ar(complete.length)} l="تقييمات مكتملة" />
      <Stat n={ar(reviews.filter((r) => r.status === "approved").length)} l="تقييمات معتمدة" />
      <Stat n={fmt(mean)} l="متوسط التقدير الموزون (من ٥)" />
      <Stat n={ar(reviews.filter((r) => r.acknowledged_at).length)} l="وقّعوا بالاطلاع" />
      <Stat n={ar(notes.filter((n) => n.kind !== "observation" && n.status === "open").length)} l="إجراءات متابعة مفتوحة" />
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="توزيع التقديرات العامة">
        {!avgs.length ? <p className="text-sm text-muted-foreground">لا توجد تقييمات مكتملة في هذه الفترة بعد.</p> :
          <div className="space-y-2">{dist.map((d) => <div key={d.l} className="flex items-center gap-3 text-sm"><span className="w-20 shrink-0">{d.l}</span>
            <div className="h-3 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(d.n / avgs.length) * 100}%` }} /></div><b className="w-8 text-center">{ar(d.n)}</b></div>)}</div>}
      </Card>
      <Card title="متوسط عناصر التقييم على مستوى المدرسة" action={<button onClick={onPrint} className={ghost}><Printer className="h-4 w-4" /> طباعة كشف المدرسة</button>}>
        {!avgs.length ? <p className="text-sm text-muted-foreground">ابدأ بالتقييم لتظهر المتوسطات.</p> :
          <div className="space-y-1.5">{els.map((e) => <div key={e.id} className="flex items-center gap-2 text-xs"><span className="min-w-0 flex-1 truncate" title={e.name}>{e.name}</span>
            <div className="h-2 w-28 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${(e.avg ?? 0) < 3.5 ? "bg-destructive" : "bg-gold"}`} style={{ width: `${((e.avg ?? 0) / 5) * 100}%` }} /></div><b className="w-10 text-center">{fmt(e.avg)}</b></div>)}</div>}
      </Card>
    </div>
    <Card title={`لم يكتمل تقييمهم (${ar(pending.length)})`}>
      {!pending.length ? <p className="text-sm text-muted-foreground">اكتمل تقييم جميع المعلمين لهذه الفترة.</p> :
        <div className="flex flex-wrap gap-2">{pending.map((t) => <button key={t.id} onClick={() => onOpen(t.id)} className="rounded-full border border-border px-3 py-1.5 text-xs hover:border-gold hover:text-primary">{t.full_name}</button>)}</div>}
    </Card>
  </div>;
}

function Evaluate({ teachers, teacherId, setTeacherId, year, period, review, notes, visits, onSaved, onPrint }: {
  teachers: Teacher[]; teacherId: string; setTeacherId: (id: string) => void; year: string; period: Period; review?: Review | undefined; notes: Note[];
  visits: { total: number; max_total: number; visit_date: string }[]; onSaved: () => Promise<void>; onPrint: (r: Review) => void;
}) {
  const [scores, setScores] = useState<PerfScores>(review?.scores ?? {});
  const [elNotes, setElNotes] = useState<Record<string, string>>(review?.element_notes ?? {});
  const [txt, setTxt] = useState({ strengths: review?.strengths ?? "", improvements: review?.improvements ?? "", feedback: review?.feedback ?? "" });
  const [busy, setBusy] = useState(false);
  const avg = weightedAverage(scores);
  const lastVisit = visits[0];
  const save = async (approve: boolean | null) => {
    if (!teacherId) return;
    if (approve && avg == null) { toast.error("أكمل رصد جميع العناصر قبل الاعتماد"); return; }
    setBusy(true);
    const row = {
      teacher_id: teacherId, academic_year: year, period, scores: scores as never, element_notes: elNotes as never, ...txt,
      ...(approve === true ? { status: "approved", approved_at: new Date().toISOString() } : approve === false ? { status: "draft", approved_at: null, acknowledged_at: null } : {}),
    };
    const { error } = review
      ? await supabase.from("teacher_performance_reviews").update(row).eq("id", review.id)
      : await supabase.from("teacher_performance_reviews").insert(row);
    setBusy(false);
    if (error) { toast.error("تعذر الحفظ"); return; }
    toast.success(approve === true ? "اعتُمد التقييم وأصبح ظاهرًا للمعلم" : approve === false ? "أُعيد التقييم إلى مسودة وأُخفي عن المعلم" : "حُفظ التقييم");
    await onSaved();
  };
  // اقتراح تلقائي لنص مواطن القوة وفرص التحسين من الدرجات، يملأ الحقول الفارغة فقط
  const suggest = () => {
    const strong = PERF_ELEMENTS.filter((e) => (scores[e.id] ?? 0) >= 4).map((e) => `• ${e.name}`).join("\n");
    const weak = supportPriorities(scores, 4).map((e) => `• ${e.name}: ${e.evidence}`).join("\n");
    setTxt((t) => ({ ...t, strengths: t.strengths || strong, improvements: t.improvements || weak }));
  };
  return <div className="space-y-5">
    <Card title="اختيار المعلم">
      <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className={inp} aria-label="المعلم"><option value="">— اختر المعلم —</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>
      {teacherId && <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-muted px-3 py-1">{PERIODS[period]} · {year}هـ</span>
        <span className={`rounded-full px-3 py-1 ${review?.status === "approved" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{review?.status === "approved" ? "معتمد وظاهر للمعلم" : "مسودة — لا يراها المعلم"}</span>
        {review?.acknowledged_at && <span className="rounded-full bg-gold px-3 py-1 text-primary-foreground">وقّع بالاطلاع {hij(review.acknowledged_at)}</span>}
        {lastVisit && <span className="rounded-full border border-border px-3 py-1">آخر زيارة صفية: {ar(Math.round((lastVisit.total / (lastVisit.max_total || 1)) * 100))}٪ · {hij(lastVisit.visit_date)}</span>}
      </div>}
    </Card>
    {teacherId && <>
      <GradingTeacherSummary teacherId={teacherId} />
      <Card title={`عناصر التقييم (${ar(completedCount(scores))} / ${ar(PERF_ELEMENTS.length)})`} action={<div className="text-sm">المتوسط الموزون: <b className="text-primary">{fmt(avg)}</b> من ٥ · <b>{overallRating(avg)}</b></div>}>
        <div className="space-y-3">{PERF_ELEMENTS.map((e, i) => {
          const obs = notes.filter((n) => n.kind === "observation" && n.element_id === e.id);
          return <div key={e.id} className="rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0"><b className="text-sm">{ar(i + 1)}. {e.name}</b> <span className="text-xs text-muted-foreground">(الوزن {ar(e.weight)}٪)</span>
                <p className="text-xs text-muted-foreground">الشواهد: {e.evidence}</p>
                {obs.length > 0 && <p className="mt-1 text-xs text-primary">رصد سريع: {ar(obs.filter((o) => o.polarity === "positive").length)} إيجابي · {ar(obs.filter((o) => o.polarity === "needs").length)} يحتاج تحسين</p>}
              </div>
              <div className="flex gap-1" role="radiogroup" aria-label={e.name}>{SCALE.slice().reverse().map((s) => (
                <button key={s.value} title={s.label} role="radio" aria-checked={scores[e.id] === s.value} onClick={() => setScores((x) => ({ ...x, [e.id]: s.value }))}
                  className={`h-9 w-9 rounded-lg border text-sm font-bold transition ${scores[e.id] === s.value ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-gold"}`}>{ar(s.value)}</button>
              ))}</div>
            </div>
            <input value={elNotes[e.id] ?? ""} onChange={(ev) => setElNotes((x) => ({ ...x, [e.id]: ev.target.value }))} placeholder="ملاحظة أو شاهد (اختياري)" className={`${inp} mt-2 text-xs`} />
          </div>;
        })}</div>
        <p className="mt-3 text-xs text-muted-foreground">سُلّم التقدير: {SCALE.map((s) => `${ar(s.value)} ${s.label}`).join(" · ")}</p>
      </Card>
      <Card title="التغذية الراجعة" action={<button onClick={suggest} className={ghost}>اقتراح من الدرجات للحقول الفارغة</button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">مواطن القوة<textarea rows={4} value={txt.strengths} onChange={(e) => setTxt({ ...txt, strengths: e.target.value })} className={`${inp} mt-1`} /></label>
          <label className="text-sm">فرص التحسين<textarea rows={4} value={txt.improvements} onChange={(e) => setTxt({ ...txt, improvements: e.target.value })} className={`${inp} mt-1`} /></label>
        </div>
        <label className="mt-3 block text-sm">رسالة التغذية الراجعة للمعلم<textarea rows={3} value={txt.feedback} onChange={(e) => setTxt({ ...txt, feedback: e.target.value })} placeholder="شكرًا لجهودك… نتطلع في الفترة القادمة إلى…" className={`${inp} mt-1`} /></label>
        {review?.teacher_comment && <p className="mt-3 rounded-lg bg-muted/50 p-3 text-sm"><b>تعليق المعلم:</b> {review.teacher_comment}</p>}
      </Card>
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => save(null)} className={primary}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ</button>
        {review?.status !== "approved" ? <button disabled={busy} onClick={() => save(true)} className={gold}><Send className="h-4 w-4" /> اعتماد وإظهار للمعلم</button>
          : <button disabled={busy} onClick={() => save(false)} className={ghost}><EyeOff className="h-4 w-4" /> إلغاء الاعتماد</button>}
        {review && <button onClick={() => onPrint({ ...review, scores, element_notes: elNotes, ...txt })} className={ghost}><Printer className="h-4 w-4" /> طباعة التقييم</button>}
      </div>
    </>}
  </div>;
}

function NoteForm({ teachers, year, kind, onDone, preset }: { teachers: Teacher[]; year: string; kind: Note["kind"]; onDone: () => Promise<void>; preset?: Partial<Note> }) {
  const [f, setF] = useState({ teacher_id: preset?.teacher_id ?? "", element_id: preset?.element_id ?? "", polarity: "positive" as Note["polarity"], title: preset?.title ?? "", details: preset?.details ?? "", due_date: "", note_date: today(), shared: false });
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!f.teacher_id || !(f.title.trim() || f.details.trim())) { toast.error("اختر المعلم واكتب الملاحظة"); return; }
    setBusy(true);
    const { error } = await supabase.from("teacher_performance_notes").insert({ ...f, kind, academic_year: year, due_date: f.due_date || null });
    setBusy(false);
    if (error) { toast.error("تعذر الحفظ"); return; }
    toast.success("حُفظ"); setF({ ...f, title: "", details: "", due_date: "" }); await onDone();
  };
  return <div className="grid gap-2 sm:grid-cols-2">
    <select value={f.teacher_id} onChange={(e) => setF({ ...f, teacher_id: e.target.value })} className={inp} aria-label="المعلم"><option value="">— المعلم —</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>
    <select value={f.element_id} onChange={(e) => setF({ ...f, element_id: e.target.value })} className={inp} aria-label="العنصر"><option value="">عام</option>{PERF_ELEMENTS.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
    {kind === "observation" ? <div className="flex gap-2 sm:col-span-2">{(["positive", "needs"] as const).map((p) => <button key={p} onClick={() => setF({ ...f, polarity: p })} className={`flex-1 rounded-lg border px-3 py-2 text-sm ${f.polarity === p ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{p === "positive" ? "ممارسة إيجابية" : "تحتاج تحسين"}</button>)}<input type="date" value={f.note_date} onChange={(e) => setF({ ...f, note_date: e.target.value })} className={`${inp} w-auto`} aria-label="التاريخ" /></div>
      : <><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={kind === "plan" ? "هدف التطوير" : "الإجراء المطلوب"} className={inp} /><label className="flex items-center gap-2 text-xs text-muted-foreground">موعد الإنجاز<input type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} className={inp} /></label></>}
    <textarea rows={2} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} placeholder={kind === "observation" ? "ماذا لاحظت؟" : "الأنشطة والدعم المقدّم"} className={`${inp} sm:col-span-2`} />
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.shared} onChange={(e) => setF({ ...f, shared: e.target.checked })} /> إظهار للمعلم كتغذية راجعة</label>
    <button disabled={busy} onClick={submit} className={`${primary} sm:justify-self-end`}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} إضافة</button>
  </div>;
}

function NoteList({ items, name, onChanged }: { items: Note[]; name: (id: string) => string; onChanged: () => Promise<void> }) {
  const upd = async (id: string, patch: Partial<Note>) => { const { error } = await supabase.from("teacher_performance_notes").update(patch).eq("id", id); if (error) toast.error("تعذر التحديث"); await onChanged(); };
  const del = async (id: string) => { if (!confirm("حذف هذا السجل؟")) return; await supabase.from("teacher_performance_notes").delete().eq("id", id); await onChanged(); };
  if (!items.length) return <p className="text-sm text-muted-foreground">لا توجد سجلات بعد.</p>;
  return <ul className="space-y-2">{items.map((n) => <li key={n.id} className="rounded-xl border border-border p-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span><b>{name(n.teacher_id)}</b> <span className="text-xs text-muted-foreground">· {elName(n.element_id)} · {hij(n.note_date)}</span></span>
      <div className="flex items-center gap-1">
        {n.kind === "observation" ? <span className={`rounded-full px-2 py-0.5 text-[11px] ${n.polarity === "positive" ? "bg-primary text-primary-foreground" : "bg-destructive text-destructive-foreground"}`}>{n.polarity === "positive" ? "إيجابية" : "تحتاج تحسين"}</span>
          : <button onClick={() => upd(n.id, { status: n.status === "open" ? "done" : "open" })} className={`rounded-full px-2 py-0.5 text-[11px] ${n.status === "done" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{n.status === "done" ? "منجز" : "مفتوح"}{n.due_date && n.status === "open" && n.due_date < today() ? " · متأخر" : ""}</button>}
        <button onClick={() => upd(n.id, { shared: !n.shared })} title={n.shared ? "ظاهر للمعلم" : "مخفي عن المعلم"} className="grid h-7 w-7 place-items-center rounded-md border border-border">{n.shared ? <Eye className="h-3.5 w-3.5 text-primary" /> : <EyeOff className="h-3.5 w-3.5" />}</button>
        <button onClick={() => del(n.id)} aria-label="حذف" className="grid h-7 w-7 place-items-center rounded-md border border-border text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
    </div>
    {n.title && <p className="mt-1 font-medium">{n.title}{n.due_date ? <span className="text-xs text-muted-foreground"> — حتى {hij(n.due_date)}</span> : null}</p>}
    {n.details && <p className="mt-1 whitespace-pre-line text-muted-foreground">{n.details}</p>}
    {n.kind !== "observation" && <input defaultValue={n.outcome} onBlur={(e) => e.target.value !== n.outcome && upd(n.id, { outcome: e.target.value })} placeholder="الأثر / النتيجة بعد التنفيذ" className={`${inp} mt-2 text-xs`} />}
  </li>)}</ul>;
}

function FollowUp({ teachers, year, notes, onChanged }: { teachers: Teacher[]; year: string; notes: Note[]; onChanged: () => Promise<void> }) {
  const [fT, setFT] = useState("");
  const name = (id: string) => teachers.find((t) => t.id === id)?.full_name ?? "—";
  const f = (k: Note["kind"]) => notes.filter((n) => n.kind === k && (!fT || n.teacher_id === fT));
  return <div className="space-y-5">
    <Card title="الرصد السريع"><p className="mb-3 text-xs text-muted-foreground">سجّل ملاحظة قصيرة أثناء جولتك أو بعد الزيارة؛ تُحتسب شاهدًا عند التقييم.</p><NoteForm teachers={teachers} year={year} kind="observation" onDone={onChanged} /></Card>
    <Card title="إجراءات المتابعة"><NoteForm teachers={teachers} year={year} kind="action" onDone={onChanged} /></Card>
    <select value={fT} onChange={(e) => setFT(e.target.value)} className={inp} aria-label="تصفية حسب المعلم"><option value="">كل المعلمين</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>
    <Card title={`سجل الرصد (${ar(f("observation").length)})`}><NoteList items={f("observation")} name={name} onChanged={onChanged} /></Card>
    <Card title={`سجل الإجراءات (${ar(f("action").length)})`}><NoteList items={f("action")} name={name} onChanged={onChanged} /></Card>
  </div>;
}

function Analysis({ teachers, year, reviews, notes, onChanged, onOpen }: { teachers: Teacher[]; year: string; reviews: Review[]; notes: Note[]; onChanged: () => Promise<void>; onOpen: (id: string) => void }) {
  const [busy, setBusy] = useState("");
  const name = (id: string) => teachers.find((t) => t.id === id)?.full_name ?? "—";
  const rows = useMemo(() => reviews.map((r) => ({ r, avg: weightedAverage(r.scores) })).filter((x): x is { r: Review; avg: number } => x.avg != null), [reviews]);
  const plans = notes.filter((n) => n.kind === "plan");
  const buildPlan = async (r: Review) => {
    const pr = supportPriorities(r.scores).filter((e) => !plans.some((p) => p.teacher_id === r.teacher_id && p.element_id === e.id && p.status === "open"));
    if (!pr.length) { toast.info("لا توجد عناصر جديدة تحتاج خطة"); return; }
    setBusy(r.teacher_id);
    const { error } = await supabase.from("teacher_performance_notes").insert(pr.map((e) => ({
      teacher_id: r.teacher_id, academic_year: year, kind: "plan" as const, element_id: e.id, title: `تحسين: ${e.name}`,
      details: `الشواهد المستهدفة: ${e.evidence}`, due_date: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
    })));
    setBusy("");
    if (error) toast.error("تعذر إنشاء الخطة"); else { toast.success(`أُنشئت خطة تطوير بـ${ar(pr.length)} عنصر — راجعها وعدّلها`); await onChanged(); }
  };
  return <div className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{(Object.keys(TIERS) as Tier[]).map((t) => {
      const list = rows.filter((x) => tierOf(x.avg) === t);
      return <Card key={t} title={`${TIERS[t].label} (${ar(list.length)})`}>
        <p className="mb-2 text-xs text-muted-foreground">{TIERS[t].hint}</p>
        <ul className="space-y-1.5">{list.map(({ r, avg }) => <li key={r.id} className="text-sm">
          <button onClick={() => onOpen(r.teacher_id)} className="font-medium hover:text-primary">{name(r.teacher_id)}</button> <span className="text-xs text-muted-foreground">{fmt(avg)}</span>
          {supportPriorities(r.scores, 2).length > 0 && <div className="text-[11px] text-muted-foreground">أولوية: {supportPriorities(r.scores, 2).map((e) => e.name).join("، ")}</div>}
          {(t === "guided" || t === "urgent") && <button disabled={busy === r.teacher_id} onClick={() => buildPlan(r)} className="mt-1 text-[11px] font-bold text-primary underline">إنشاء خطة تطوير</button>}
        </li>)}</ul>
      </Card>;
    })}</div>
    {!rows.length && <p className="text-sm text-muted-foreground">لا توجد تقييمات مكتملة في هذه الفترة؛ يظهر التصنيف بعد اكتمال الرصد.</p>}
    <Card title="إضافة هدف تطوير يدويًا"><NoteForm teachers={teachers} year={year} kind="plan" onDone={onChanged} /></Card>
    <Card title={`خطط التطوير الفردية (${ar(plans.length)})`}><NoteList items={plans} name={name} onChanged={onChanged} /></Card>
  </div>;
}

/* ------------------ الطباعة ------------------ */
function PrintSheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return <div className="fixed inset-0 z-50 overflow-auto bg-background" dir="rtl">
    <style>{`.tp-doc{box-sizing:border-box;width:210mm;margin:0 auto;background:var(--print-paper);color:var(--print-ink);padding:10mm;font-size:10pt}
      .tp-doc table{width:100%;border-collapse:collapse}.tp-doc td,.tp-doc th{border:1px solid var(--print-rule);padding:3px 5px}.tp-doc th{background:var(--royal-100);color:var(--royal-700)}
      @media print{@page{size:A4 portrait;margin:10mm}body *{visibility:hidden}.tp-doc,.tp-doc *{visibility:visible}.tp-doc{position:absolute;inset:0 auto auto 0;width:100%;padding:0}.no-print{display:none!important}}`}</style>
    <div className="no-print sticky top-0 flex gap-2 border-b border-border bg-background p-3">
      <button onClick={onClose} className={ghost}><X className="h-4 w-4" /> إغلاق</button>
      <button onClick={() => printPage()} className={primary}><Printer className="h-4 w-4" /> طباعة</button>
    </div>
    <div className="tp-doc"><BrandPrintHeader />{children}</div>
  </div>;
}
function SchoolSheet({ year, period, reviews, name }: { year: string; period: Period; reviews: Review[]; name: (id: string) => string }) {
  const rows = reviews.map((r) => ({ r, avg: weightedAverage(r.scores) })).sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0));
  return <>
    <PrintHeader title={`كشف تقويم أداء المعلمين — ${PERIODS[period]}`} sub={`العام الدراسي ${year}هـ`} />
    <table><thead><tr><th>م</th><th>المعلم</th>{PERF_ELEMENTS.map((e, i) => <th key={e.id} title={e.name}>{ar(i + 1)}</th>)}<th>الموزون</th><th>التقدير</th><th>الاطلاع</th></tr></thead>
      <tbody>{rows.map(({ r, avg }, i) => <tr key={r.id}><td>{ar(i + 1)}</td><td>{name(r.teacher_id)}</td>{PERF_ELEMENTS.map((e) => <td key={e.id} style={{ textAlign: "center" }}>{r.scores[e.id] ?? "—"}</td>)}<td style={{ textAlign: "center" }}>{fmt(avg)}</td><td>{overallRating(avg)}</td><td>{r.acknowledged_at ? "✓" : ""}</td></tr>)}</tbody></table>
    <p style={{ marginTop: 6, fontSize: "8pt" }}>{PERF_ELEMENTS.map((e, i) => `${ar(i + 1)}- ${e.name}`).join(" · ")}</p>
    <div style={{ marginTop: "12mm", display: "flex", justifyContent: "space-between" }}><span>مدير المدرسة: ............................</span><span>التوقيع: ............................</span></div>
  </>;
}
function ReviewSheet({ review, teacher }: { review: Review; teacher: string }) {
  const avg = weightedAverage(review.scores);
  return <>
    <PrintHeader title={`تقويم الأداء الوظيفي — ${PERIODS[review.period]}`} sub={`العام الدراسي ${review.academic_year}هـ`} />
    <p><b>اسم المعلم:</b> {teacher}</p>
    <GradingTeacherSummary teacherId={review.teacher_id} framed={false} />
    <table style={{ marginTop: 6 }}><thead><tr><th>م</th><th>العنصر</th><th>الوزن</th><th>الدرجة (من ٥)</th><th>ملاحظات</th></tr></thead>
      <tbody>{PERF_ELEMENTS.map((e, i) => <tr key={e.id}><td>{ar(i + 1)}</td><td>{e.name}</td><td style={{ textAlign: "center" }}>{ar(e.weight)}٪</td><td style={{ textAlign: "center" }}>{review.scores[e.id] ?? "—"}</td><td>{review.element_notes[e.id] ?? ""}</td></tr>)}
        <tr><td colSpan={3}><b>المتوسط الموزون والتقدير العام</b></td><td style={{ textAlign: "center" }}><b>{fmt(avg)}</b></td><td><b>{overallRating(avg)}</b></td></tr></tbody></table>
    {[["مواطن القوة", review.strengths], ["فرص التحسين", review.improvements], ["التغذية الراجعة", review.feedback], ["تعليق المعلم", review.teacher_comment]].map(([l, v]) => v ? <div key={l} style={{ marginTop: 8 }}><b>{l}:</b><div style={{ whiteSpace: "pre-line", border: "1px solid var(--border)", padding: 6, minHeight: 30 }}>{v}</div></div> : null)}
    <div style={{ marginTop: "12mm", display: "flex", justifyContent: "space-between" }}>
      <span>المعلم: {teacher}<br />الاطلاع: {review.acknowledged_at ? hij(review.acknowledged_at) : "............"}</span><span>مدير المدرسة<br />التوقيع: ............................</span>
    </div>
  </>;
}

/* ------------------ واجهة المعلم ------------------ */
export function MyPerformance() {
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [comment, setComment] = useState<Record<string, string>>({});
  const load = async () => {
    const [r, n] = await Promise.all([
      supabase.from("teacher_performance_reviews").select("*").eq("status", "approved").order("academic_year", { ascending: false }),
      supabase.from("teacher_performance_notes").select("*").eq("shared", true).order("note_date", { ascending: false }),
    ]);
    setReviews((r.data ?? []) as unknown as Review[]); setNotes((n.data ?? []) as unknown as Note[]);
  };
  useEffect(() => { void load(); }, []);
  const ack = async (r: Review) => {
    const { error } = await supabase.rpc("acknowledge_performance_review", { _id: r.id, _comment: comment[r.id] ?? r.teacher_comment });
    if (error) toast.error("تعذر التوقيع"); else { toast.success("تم التوقيع بالاطلاع"); await load(); }
  };
  if (!reviews) return <p className="text-sm text-muted-foreground">جارٍ التحميل…</p>;
  return <div className="space-y-5">
    {!reviews.length && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لا يوجد تقييم أداء معتمد لك بعد.</p>}
    {reviews.map((r) => { const avg = weightedAverage(r.scores); return <Card key={r.id} title={`${PERIODS[r.period]} — ${r.academic_year}هـ`} action={<span className="text-sm">التقدير: <b className="text-primary">{overallRating(avg)}</b> ({fmt(avg)} من ٥)</span>}>
      <div className="space-y-1">{PERF_ELEMENTS.map((e) => <div key={e.id} className="flex items-center gap-2 text-xs"><span className="min-w-0 flex-1">{e.name}</span>
        <div className="h-2 w-24 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-gold" style={{ width: `${((r.scores[e.id] ?? 0) / 5) * 100}%` }} /></div><b className="w-6 text-center">{r.scores[e.id] ?? "—"}</b></div>)}</div>
      {[["مواطن القوة", r.strengths], ["فرص التحسين", r.improvements], ["رسالة التغذية الراجعة", r.feedback]].map(([l, v]) => v ? <div key={l} className="mt-3 rounded-lg bg-muted/40 p-3 text-sm"><b>{l}</b><p className="mt-1 whitespace-pre-line">{v}</p></div> : null)}
      {r.acknowledged_at ? <p className="mt-3 flex items-center gap-2 text-sm text-primary"><CheckCircle2 className="h-4 w-4" /> وقّعت بالاطلاع في {hij(r.acknowledged_at)}{r.teacher_comment ? ` — تعليقك: ${r.teacher_comment}` : ""}</p>
        : <div className="mt-3 space-y-2"><textarea rows={2} value={comment[r.id] ?? ""} onChange={(e) => setComment({ ...comment, [r.id]: e.target.value })} placeholder="تعليقك (اختياري)" className={inp} />
          <button onClick={() => ack(r)} className={gold}><CheckCircle2 className="h-4 w-4" /> التوقيع بالاطلاع</button></div>}
    </Card>; })}
    <MyResultLinks />
    {notes.length > 0 && <Card title="التغذية الراجعة الدورية وخطط التطوير">
      <ul className="space-y-2">{notes.map((n) => <li key={n.id} className="rounded-xl border border-border p-3 text-sm">
        <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground"><span>{n.kind === "plan" ? "خطة تطوير" : n.kind === "action" ? "إجراء متابعة" : n.polarity === "positive" ? "ممارسة إيجابية" : "فرصة تحسين"} · {elName(n.element_id)}</span><span>{hij(n.note_date)}</span></div>
        {n.title && <p className="mt-1 font-medium">{n.title}</p>}{n.details && <p className="mt-1 whitespace-pre-line">{n.details}</p>}
        {n.kind !== "observation" && <p className="mt-1 text-xs">{n.status === "done" ? "✓ منجز" : n.due_date ? `حتى ${hij(n.due_date)}` : ""}</p>}
      </li>)}</ul>
    </Card>}
  </div>;
}
