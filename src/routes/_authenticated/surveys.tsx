import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, BarChart3, Copy, Lightbulb, Loader2, Lock, Plus, Printer, Save, Sparkles, Trash2, Unlock, User, Wand2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPageWithOptions } from "@/lib/print";
import { ar } from "@/lib/schedule-utils";
import { fetchAllRows, IDEA_LIBRARY, LIKERT, likertScore, QUALITY_TEMPLATES, STANDARD_AXES, TEACHER_SEMESTER_SURVEY, axisStats, impactLabel, interpret, type QIndividual, type QOverall, type QPlanItem, type QQuestion } from "@/lib/quality-surveys";
import { analyzeQualityResponse, analyzeQualitySurvey, generateImprovementIdeas, generateQualityQuestions } from "@/lib/quality-surveys.functions";
import { SurveyPdfImport } from "@/components/survey-pdf-import";
import { SURVEY_AUDIENCES, toggleSurveyAudience } from "@/lib/survey-pdf";

export const Route = createFileRoute("/_authenticated/surveys")({
  beforeLoad: ({ context }) => { if (!context.isAdmin) throw redirect({ to: "/dashboard" }); },
  head: () => ({
    meta: [
      { title: "الاستبانات | منصة السلطان المدرسية" },
      { name: "description", content: "استبانات الجودة المدرسية: بناء البنود بالذكاء الاصطناعي ونشرها وتحليل نتائجها." },
      { property: "og:title", content: "الاستبانات — منصة السلطان المدرسية" },
      { property: "og:description", content: "قياس الرضا والأثر وتحليل النتائج باحترافية." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SurveysPage,
});

type Survey = { id: string; template_key: string; title: string; idea: string; audience: string; intro: string; questions: QQuestion[]; token: string; is_open: boolean; overall_analysis: QOverall | null; created_at: string };
type Resp = { id: string; survey_id: string; respondent_name: string; answers: Record<string, unknown>; analysis: QIndividual | null; created_at: string };

const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";

export function SurveysPage({ embedded = false }: { embedded?: boolean }) {
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [resps, setResps] = useState<Resp[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [tab, setTab] = useState<"edit" | "results">("edit");
  const load = async () => {
    const [{ data: s }, r] = await Promise.all([
      supabase.from("quality_surveys").select("*").order("created_at", { ascending: false }),
      fetchAllRows((a, b) => supabase.from("quality_responses").select("*").order("created_at", { ascending: false }).order("id").range(a, b)),
    ]);
    setSurveys((s ?? []) as unknown as Survey[]); setResps((r ?? []) as unknown as Resp[]);
  };
  useEffect(() => { void load(); }, []);

  async function create(tpl?: { key: string; title: string; audience: string }) {
    const preset = tpl?.key === "teachers_semester_impact" ? TEACHER_SEMESTER_SURVEY : null;
    const { data, error } = await supabase.from("quality_surveys").insert({
      template_key: tpl?.key ?? "custom",
      title: tpl?.title ?? "استبانة جديدة",
      audience: tpl?.audience ?? "",
      ...(preset ? { intro: preset.intro, idea: preset.idea, questions: preset.questions } : {}),
    }).select("id").single();
    if (error) { toast.error("تعذر الإنشاء"); return; }
    await load(); setSel(data.id); setTab("edit");
  }
  const cur = surveys.find((s) => s.id === sel) ?? null;
  const navBtn = "grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition hover:border-gold hover:text-gold";

  return (
    <div className={embedded ? "" : "min-h-screen bg-background"} dir="rtl">
      {!embedded && <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          {cur ? <button onClick={() => setSel(null)} className={navBtn} aria-label="رجوع"><ArrowRight className="h-5 w-5" /></button>
            : <Link to="/dashboard" className={navBtn} aria-label="العودة إلى الرئيسية"><ArrowRight className="h-5 w-5" /></Link>}
          <div className="text-sm text-muted-foreground">الرئيسية <span className="mx-1">/</span> <span className="font-medium text-foreground">الاستبانات</span></div>
        </div>
      </header>}
      {embedded && cur && <button onClick={() => setSel(null)} className="mb-4 inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-bold text-primary hover:border-gold" aria-label="رجوع"><ArrowRight className="h-4 w-4" /> رجوع لقائمة الاستبانات</button>}
      <main className={embedded ? "" : "mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8"}>
        {!cur ? (
          <>
            {!embedded && <h1 className="mb-1 font-display text-3xl">الاستبانات</h1>}
            <p className="mb-6 text-sm text-muted-foreground">اختر استبانة لإنشاء نسخة منها، أو أضف استبانة جديدة.</p>
            <button onClick={() => void create()} className="mb-4 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground"><Plus className="h-4 w-4" />إنشاء استبانة من ملف PDF</button>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {QUALITY_TEMPLATES.map((t) => {
                const mine = surveys.filter((s) => s.template_key === t.key);
                return (
                  <div key={t.key} className="flex flex-col rounded-2xl border border-border bg-card p-4">
                    <div className="font-bold leading-7">{t.title}</div>
                    <div className="mt-1 text-xs text-muted-foreground">الفئة: {t.audience}</div>
                    <div className="mt-3 space-y-1">{mine.map((s) => <SurveyChip key={s.id} s={s} n={resps.filter((r) => r.survey_id === s.id).length} onOpen={() => { setSel(s.id); setTab("edit"); }} />)}</div>
                    <button onClick={() => void create(t)} className="mt-auto pt-3 text-right text-sm font-medium text-primary"><Plus className="inline h-4 w-4" /> إنشاء نسخة</button>
                  </div>
                );
              })}
              <div className="flex flex-col rounded-2xl border border-dashed border-primary/50 bg-card p-4">
                <div className="font-bold">استبانات أخرى</div>
                <div className="mt-3 space-y-1">{surveys.filter((s) => s.template_key === "custom").map((s) => <SurveyChip key={s.id} s={s} n={resps.filter((r) => r.survey_id === s.id).length} onOpen={() => { setSel(s.id); setTab("edit"); }} />)}</div>
                <button onClick={() => void create()} className="mt-auto pt-3 text-right text-sm font-medium text-primary"><Plus className="inline h-4 w-4" /> إضافة استبانة جديدة</button>
              </div>
            </div>
          </>
        ) : (
          <>
            <FunctionGrid label="وظائف الاستبانات" className="mb-4">
              {(["edit", "results"] as const).map((k) => <FunctionCard key={k} onClick={() => setTab(k)} active={tab === k}>{k === "edit" ? "البنود والنشر" : `النتائج والتحليل (${ar(resps.filter((r) => r.survey_id === cur.id).length)})`}</FunctionCard>)}
            </FunctionGrid>
            {tab === "edit" ? <Editor key={cur.id} s={cur} onSaved={load} onDeleted={() => { setSel(null); void load(); }} />
              : <Results s={cur} all={surveys} resps={resps.filter((r) => r.survey_id === cur.id)} reload={load} />}
          </>
        )}
      </main>
    </div>
  );
}

function SurveyChip({ s, n, onOpen }: { s: Survey; n: number; onOpen: () => void }) {
  return <button data-testid={`survey-${s.id}`} onClick={onOpen} className="flex w-full items-center justify-between gap-2 rounded-lg bg-muted/60 px-2.5 py-1.5 text-right text-xs hover:bg-muted">
    <span className="truncate">{s.title}</span>
    <span className={`shrink-0 rounded-full px-2 py-0.5 ${s.is_open ? "bg-primary text-primary-foreground" : "bg-background"}`}>{s.is_open ? "مفتوحة" : "مغلقة"} · {ar(n)}</span>
  </button>;
}

function Editor({ s, onSaved, onDeleted }: { s: Survey; onSaved: () => Promise<void>; onDeleted: () => void }) {
  const gen = useServerFn(generateQualityQuestions);
  const [f, setF] = useState({ title: s.title, audience: s.audience, idea: s.idea, intro: s.intro });
  const [qs, setQs] = useState<QQuestion[]>(s.questions ?? []);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const link = typeof window !== "undefined" ? `${window.location.origin}/q/${s.token}` : "";

  async function generate() {
    if (f.idea.trim().length < 5) { toast.error("اكتب فكرة الاستبانة أولًا"); return; }
    if (qs.length && !confirm("سيتم استبدال البنود الحالية بالبنود المولدة. متابعة؟")) return;
    setBusy(true);
    try { const r = await gen({ data: { title: f.title, audience: f.audience, idea: f.idea } }); setQs(r.questions); if (!f.intro) setF((x) => ({ ...x, intro: r.intro })); toast.success("وُلّدت البنود — راجعها ثم احفظ"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "تعذر التوليد"); }
    setBusy(false);
  }
  async function save(extra: Partial<Survey> = {}) {
    if (!f.title.trim()) { toast.error("اكتب عنوان الاستبانة قبل الحفظ"); return false; }
    if (qs.some(q => !q.text.trim())) { toast.error("عدّل البنود الفارغة أو احذفها قبل الحفظ"); return false; }
    setSaving(true);
    const { error } = await supabase.from("quality_surveys").update({ ...f, questions: qs as never, updated_at: new Date().toISOString(), ...(extra as object) }).eq("id", s.id);
    setSaving(false);
    if (error) { toast.error("تعذر الحفظ"); return false; }
    toast.success("تم الحفظ"); await onSaved(); return true;
  }
  const upd = (i: number, p: Partial<QQuestion>) => setQs(qs.map((q, j) => (j === i ? { ...q, ...p } : q)));

  return (
    <div className="space-y-4">
      <SurveyPdfImport onApply={(draft, replace) => {
        setQs(current => replace ? draft.questions : [...current, ...draft.questions]);
        setF(current => ({ ...current, title: draft.title || current.title, intro: draft.intro || current.intro }));
        toast.success("أُدرجت البنود في المحرر؛ اختر المستهدفين ثم احفظ");
      }} />
      <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
        <label className="text-xs sm:col-span-2">عنوان الاستبانة<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={`${inp} mt-1`} /></label>
        <div className="space-y-2"><label className="text-xs">الفئة المستهدفة<input value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })} placeholder="اختر الفئات أو اكتب فئة أخرى" className={`${inp} mt-1`} /></label><div className="flex flex-wrap gap-2">{SURVEY_AUDIENCES.map(audience => <label key={audience} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs"><input type="checkbox" checked={f.audience.split("،").map(x => x.trim()).includes(audience)} onChange={() => setF(current => ({ ...current, audience: toggleSurveyAudience(current.audience, audience) }))} />{audience}</label>)}</div></div>
        <label className="text-xs">مقدمة للمستجيب<input value={f.intro} onChange={(e) => setF({ ...f, intro: e.target.value })} className={`${inp} mt-1`} /></label>
        <label className="text-xs sm:col-span-2">فكرة الاستبانة (يُبنى عليها التوليد)<textarea value={f.idea} onChange={(e) => setF({ ...f, idea: e.target.value })} rows={3} placeholder="مثال: قياس رضا المعلمين عن بيئة العمل والقيادة والتواصل والتطوير المهني..." className={`${inp} mt-1`} /></label>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button onClick={() => void generate()} disabled={busy} className="inline-flex items-center gap-1 rounded-lg bg-gold px-4 py-2 text-sm font-bold text-primary disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}توليد البنود بالذكاء الاصطناعي</button>
          <button onClick={() => void save()} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground"><Save className="h-4 w-4" />حفظ</button>
          <button onClick={() => void save({ is_open: !s.is_open })} className="inline-flex items-center gap-1 rounded-lg border border-border px-4 py-2 text-sm">{s.is_open ? <><Lock className="h-4 w-4" />إغلاق الاستبانة</> : <><Unlock className="h-4 w-4" />نشر الاستبانة</>}</button>
          <button onClick={async () => { if (!confirm("حذف الاستبانة وجميع استجاباتها؟")) return; await supabase.from("quality_surveys").delete().eq("id", s.id); onDeleted(); }} className="inline-flex items-center gap-1 rounded-lg border border-destructive/40 px-4 py-2 text-sm text-destructive"><Trash2 className="h-4 w-4" />حذف</button>
        </div>
        {s.is_open && <div className="flex items-center gap-2 rounded-lg bg-primary/10 p-2 text-xs sm:col-span-2"><span className="truncate" dir="ltr">{link}</span><button onClick={() => { void navigator.clipboard.writeText(link); toast.success("نُسخ الرابط"); }} className="mr-auto inline-flex shrink-0 items-center gap-1 font-bold text-primary"><Copy className="h-3.5 w-3.5" />نسخ الرابط</button></div>}
      </div>

      <div className="space-y-2">
        {qs.map((q, i) => (
          <div key={q.id} className="flex items-start gap-2 rounded-xl border border-border bg-card p-3">
            <span className="mt-2 text-sm font-bold text-primary">{ar(i + 1)}</span>
            <div className="flex-1 space-y-2">
              <textarea aria-label={`نص البند ${i + 1}`} value={q.text} onChange={(e) => upd(i, { text: e.target.value })} rows={2} className={inp} />
              <div className="flex flex-wrap items-center gap-1">
                <input value={q.axis ?? ""} onChange={(e) => upd(i, { axis: e.target.value })} placeholder="المحور (مثال: بيئة العمل)" className="w-48 rounded-lg border border-border bg-background px-2 py-1 text-xs" />
                {STANDARD_AXES.filter((a) => (q.axis ?? "") !== a).map((a) => (
                  <button key={a} onClick={() => upd(i, { axis: a })} className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:border-primary hover:text-primary">{a}</button>
                ))}
              </div>
              <select value={q.type} onChange={(e) => { const t = e.target.value as QQuestion["type"]; upd(i, { type: t, options: t === "scale" ? LIKERT : t === "text" ? [] : q.options ?? ["نعم", "لا"] }); }} className="rounded-lg border border-border bg-background px-2 py-1 text-xs">
                <option value="scale">مقياس خماسي</option><option value="choice">اختيار واحد</option><option value="multi">اختيار متعدد</option><option value="text">إجابة مفتوحة</option>
              </select>
              {(q.type === "choice" || q.type === "multi") && <input value={(q.options ?? []).join("، ")} onChange={(e) => upd(i, { options: e.target.value.split(/[،,]/).map((x) => x.trim()).filter(Boolean) })} placeholder="الخيارات مفصولة بفاصلة" className={inp} />}
            </div>
            <button onClick={() => setQs(qs.filter((_, j) => j !== i))} className="mt-2 text-destructive" aria-label="حذف البند"><X className="h-4 w-4" /></button>
          </div>
        ))}
        <button onClick={() => setQs([...qs, { id: crypto.randomUUID(), text: "", type: "scale", options: LIKERT }])} className="inline-flex items-center gap-1 rounded-lg border border-dashed border-primary px-4 py-2 text-sm text-primary"><Plus className="h-4 w-4" />إضافة بند</button>
      </div>
    </div>
  );
}

function Results({ s, all, resps, reload }: { s: Survey; all: Survey[]; resps: Resp[]; reload: () => Promise<void> }) {
  const one = useServerFn(analyzeQualityResponse);
  const many = useServerFn(analyzeQualitySurvey);
  const [busy, setBusy] = useState<string | null>(null);
  const [cmp, setCmp] = useState<string>("");
  const [openR, setOpenR] = useState<string | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const others = all.filter((x) => x.id !== s.id);

  async function printReport() {
    try {
      await printPageWithOptions({ source: reportRef.current ?? undefined });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذرت الطباعة؛ أعد المحاولة.");
    }
  }

  const stats = useMemo(() => s.questions.filter((q) => q.type !== "text").map((q) => {
    const vals = resps.flatMap((r) => {
      const answer = r.answers?.[q.id];
      return (Array.isArray(answer) ? answer : answer == null || answer === "" ? [] : [answer]).map(String);
    });
    const counts: Record<string, number> = {}; vals.forEach((v) => { counts[v] = (counts[v] ?? 0) + 1; });
    const sc = vals.map(likertScore).filter((x): x is number => x !== undefined);
    return { q, counts, total: q.type === "scale" ? sc.length : vals.length, mean: sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : null };
  }), [s, resps]);

  const [cmpResps, setCmpResps] = useState<Resp[]>([]);
  useEffect(() => {
    if (!cmp) { setCmpResps([]); return; }
    void fetchAllRows((a, b) => supabase.from("quality_responses").select("*").eq("survey_id", cmp).order("id").range(a, b)).then((data) => setCmpResps(data as unknown as Resp[]));
  }, [cmp]);
  const axes = useMemo(() => axisStats(s.questions, resps), [s, resps]);
  const cmpSurvey = all.find((x) => x.id === cmp);
  const cmpAxes = useMemo(() => (cmpSurvey ? axisStats(cmpSurvey.questions, cmpResps) : []), [cmpSurvey, cmpResps]);
  const overallMean = (xs: { mean: number | null }[]) => { const v = xs.filter((x) => x.mean != null) as { mean: number }[]; return v.length ? v.reduce((a, b) => a + b.mean, 0) / v.length : null; };
  const allMean = overallMean(axes);
  const satisfaction = useMemo(() => { const v = axes.filter((a) => a.agree != null) as { agree: number }[]; return v.length ? Math.round(v.reduce((x, y) => x + y.agree, 0) / v.length) : null; }, [axes]);
  const [sending, setSending] = useState(false);
  async function toPlan() {
    const plan = s.overall_analysis?.plan ?? [];
    if (!plan.length) return;
    setSending(true);
    const items = plan.map((p) => ({ id: crypto.randomUUID(), text: `${p.action} — المسؤول: ${p.owner} — الموعد: ${p.due} — المؤشر: ${p.indicator}`, status: null }));
    const { error } = await supabase.from("school_plans").insert({ category: "improvement", title: `خطة تحسين — ${s.title}`, items: items as never });
    setSending(false);
    if (error) toast.error("تعذر الترحيل"); else toast.success("رُحّلت الخطة إلى «الخطط والمتابعة والتقارير» ضمن خطط التحسين");
  }

  async function runAll() {
    setBusy("all");
    try { await many({ data: { surveyId: s.id, compareId: cmp || null } }); await reload(); toast.success("اكتمل التحليل الجماعي"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "تعذر التحليل"); }
    setBusy(null);
  }
  async function runOne(id: string) {
    setBusy(id);
    try { await one({ data: { responseId: id } }); await reload(); setOpenR(id); }
    catch (e) { toast.error(e instanceof Error ? e.message : "تعذر التحليل"); }
    setBusy(null);
  }
  const a = s.overall_analysis;
  const List = ({ t, xs }: { t: string; xs: string[] }) => xs.length ? <div className="avoid"><h3 className="mt-3 font-bold text-primary">{t}</h3><ul className="list-disc pr-5 text-sm leading-7">{xs.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-3 print:hidden">
        <select value={cmp} onChange={(e) => setCmp(e.target.value)} className="rounded-lg border border-border bg-background px-2 py-2 text-xs">
          <option value="">بدون مقارنة</option>
          {others.map((o) => <option key={o.id} value={o.id}>مقارنة مع: {o.title}</option>)}
        </select>
        <button onClick={() => void runAll()} disabled={!!busy || !resps.length} className="inline-flex items-center gap-1 rounded-lg bg-gold px-4 py-2 text-sm font-bold text-primary disabled:opacity-50">{busy === "all" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}تحليل جماعي</button>
        <button type="button" onClick={() => void printReport()} className="inline-flex items-center gap-1 rounded-lg border border-border px-4 py-2 text-sm"><Printer className="h-4 w-4" />طباعة التقرير</button>
      </div>

      <div ref={reportRef} className="space-y-4 rounded-2xl border border-border bg-card p-4 print:border-0 print:p-0">
        <div className="hidden print:block"><PrintHeader /></div>
        <div className="text-center"><h2 className="font-display text-xl font-bold">تقرير نتائج: {s.title}</h2><p className="text-xs text-muted-foreground">الفئة: {s.audience || "—"} · عدد المستجيبين: {ar(resps.length)}</p></div>
        {!resps.length ? <p className="text-center text-sm text-muted-foreground">لا توجد استجابات بعد.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead><tr className="bg-muted"><th className="border border-border p-1.5">م</th><th className="border border-border p-1.5 text-right">البند</th>
                {LIKERT.map((l) => <th key={l} className="border border-border p-1.5">{l}</th>)}<th className="border border-border p-1.5">المتوسط</th></tr></thead>
              <tbody>{stats.map(({ q, counts, total, mean }, i) => (
                <tr key={q.id} className="avoid"><td className="border border-border p-1.5 text-center">{ar(i + 1)}</td><td className="border border-border p-1.5">{q.text}{q.type !== "scale" && <div className="text-muted-foreground">{Object.entries(counts).map(([k, v]) => `${k}: ${ar(v)}`).join(" · ")}</div>}</td>
                  {LIKERT.map((l) => <td key={l} className="border border-border p-1.5 text-center">{total && counts[l] ? `${ar(Math.round((counts[l] / total) * 100))}٪` : "—"}</td>)}
                  <td className={`border border-border p-1.5 text-center font-bold ${mean == null ? "" : mean >= 4 ? "text-primary" : mean < 3 ? "text-destructive" : ""}`}>{mean == null ? "—" : ar(+mean.toFixed(2))}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {!!resps.length && (
          <div className="avoid grid gap-4 md:grid-cols-[180px_1fr]">
            <div className="flex flex-col items-center justify-center gap-2">
              <div className="grid h-32 w-32 place-items-center rounded-full" style={{ background: `conic-gradient(var(--primary) ${(satisfaction ?? 0) * 3.6}deg, var(--muted) 0)` }}>
                <div className="grid h-24 w-24 place-items-center rounded-full bg-card text-center"><div><div className="font-display text-2xl font-bold text-primary">{ar(satisfaction ?? 0)}٪</div><div className="text-[10px] text-muted-foreground">نسبة الموافقة</div></div></div>
              </div>
              <div className="text-xs">المتوسط العام: <b>{allMean == null ? "—" : ar(+allMean.toFixed(2))}</b> <span className={interpret(allMean).tone}>({interpret(allMean).label})</span></div>
            </div>
            <div className="space-y-2">
              <div className="text-sm font-bold">نتائج المحاور</div>
              {axes.map((x) => { const it = interpret(x.mean); return (
                <div key={x.axis} className="text-xs">
                  <div className="mb-0.5 flex justify-between"><span className="font-medium">{x.axis}</span><span><b>{x.mean == null ? "—" : ar(+x.mean.toFixed(2))}</b> · <span className={it.tone}>{it.label}</span></span></div>
                  <div className="h-3 overflow-hidden rounded-full bg-muted print:border print:border-border"><div className={`h-full ${x.mean != null && x.mean < 2.6 ? "bg-destructive" : x.mean != null && x.mean < 3.4 ? "bg-gold" : "bg-primary"}`} style={{ width: `${x.pct ?? 0}%`, printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }} /></div>
                </div>); })}
              <p className="text-[10px] text-muted-foreground">سلّم التفسير: ٤٫٢ فأكثر مرتفع جدًا · ٣٫٤ مرتفع · ٢٫٦ متوسط · ١٫٨ منخفض · أقل منخفض جدًا</p>
            </div>
          </div>
        )}
        {cmpSurvey && cmpResps.length > 0 && (
          <div className="avoid">
            <h3 className="mb-2 font-bold text-primary">قياس الأثر: مقارنة مع «{cmpSurvey.title}»</h3>
            <table className="w-full border-collapse text-xs">
              <thead><tr className="bg-muted"><th className="border border-border p-1.5 text-right">المحور</th><th className="border border-border p-1.5">قبلي</th><th className="border border-border p-1.5">بعدي</th><th className="border border-border p-1.5">نسبة التحسن</th><th className="border border-border p-1.5">الحكم</th></tr></thead>
              <tbody>{[...axes.map((x) => ({ axis: x.axis, post: x.mean, pre: cmpAxes.find((c) => c.axis === x.axis)?.mean ?? null })), { axis: "المتوسط العام", post: allMean, pre: overallMean(cmpAxes) }].map((r) => {
                const pct = r.pre && r.post != null ? Math.round(((r.post - r.pre) / r.pre) * 100) : null;
                return <tr key={r.axis}><td className="border border-border p-1.5 font-medium">{r.axis}</td><td className="border border-border p-1.5 text-center">{r.pre == null ? "—" : ar(+r.pre.toFixed(2))}</td><td className="border border-border p-1.5 text-center">{r.post == null ? "—" : ar(+r.post.toFixed(2))}</td><td className={`border border-border p-1.5 text-center font-bold ${pct != null && pct > 0 ? "text-primary" : "text-destructive"}`}>{pct == null ? "—" : `${ar(pct)}٪`}</td><td className="border border-border p-1.5 text-center">{pct == null ? "—" : impactLabel(pct)}</td></tr>;
              })}</tbody>
            </table>
          </div>
        )}
        {a && (
          <div>
            {a.satisfaction_pct != null && <div className="mt-2 inline-block rounded-lg bg-primary/10 px-3 py-1 text-sm font-bold text-primary">نسبة الموافقة العامة: {ar(a.satisfaction_pct)}٪</div>}
            <h3 className="mt-3 font-bold text-primary">الملخص التنفيذي</h3><p className="text-sm leading-7">{a.summary}</p>
            {a.pre_post && <><h3 className="mt-3 font-bold text-primary">مقارنة القبلي والبعدي (الأثر)</h3><p className="text-sm leading-7">{a.pre_post}</p></>}
            <List t="نقاط القوة" xs={a.strengths} /><List t="جوانب تحتاج إلى تحسين" xs={a.weaknesses} /><List t="محاور الإجابات المفتوحة" xs={a.themes} /><List t="التوصيات" xs={a.recommendations} />
            {!!a.plan?.length && (
              <div className="avoid mt-3">
                <div className="flex items-center justify-between gap-2"><h3 className="font-bold text-primary">خطة التحسين المقترحة</h3>
                  <button onClick={() => void toPlan()} disabled={sending} className="rounded-lg bg-primary px-3 py-1.5 text-xs text-primary-foreground print:hidden">{sending ? "جارٍ الترحيل…" : "ترحيل إلى الخطط والمتابعة والتقارير"}</button></div>
                <table className="mt-2 w-full border-collapse text-xs">
                  <thead><tr className="bg-muted"><th className="border border-border p-1.5">م</th><th className="border border-border p-1.5 text-right">الجانب المستهدف</th><th className="border border-border p-1.5 text-right">الإجراء</th><th className="border border-border p-1.5">المسؤول</th><th className="border border-border p-1.5">الموعد</th><th className="border border-border p-1.5 text-right">مؤشر النجاح</th></tr></thead>
                  <tbody>{a.plan.map((p, i) => <tr key={i}><td className="border border-border p-1.5 text-center">{ar(i + 1)}</td><td className="border border-border p-1.5">{p.weakness}</td><td className="border border-border p-1.5">{p.action}</td><td className="border border-border p-1.5 text-center">{p.owner}</td><td className="border border-border p-1.5 text-center">{p.due}</td><td className="border border-border p-1.5">{p.indicator}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>


      <div className="space-y-2 print:hidden">
        <h3 className="font-bold">الاستجابات الفردية</h3>
        {resps.map((r) => (
          <div key={r.id} className="rounded-xl border border-border bg-card p-3">
            <div className="flex flex-wrap items-center gap-2">
              <User className="h-4 w-4 text-muted-foreground" /><b className="text-sm">{r.respondent_name || "مستجيب بدون اسم"}</b>
              <span className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleDateString("ar-SA")}</span>
              <div className="mr-auto flex gap-2">
                <button onClick={() => setOpenR(openR === r.id ? null : r.id)} className="rounded-lg border border-border px-3 py-1 text-xs">عرض</button>
                <button onClick={() => void runOne(r.id)} disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1 text-xs text-primary-foreground">{busy === r.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <BarChart3 className="h-3 w-3" />}تحليل فردي</button>
              </div>
            </div>
            {openR === r.id && (
              <div className="mt-2 space-y-1 text-xs leading-6">
                {s.questions.map((q, i) => <div key={q.id}><b>{ar(i + 1)}. {q.text}</b> — {Array.isArray(r.answers?.[q.id]) ? (r.answers[q.id] as string[]).join("، ") : String(r.answers?.[q.id] ?? "—")}</div>)}
                {r.analysis && <div className="mt-2 rounded-lg bg-primary/5 p-2 text-sm"><p>{r.analysis.summary}</p><List t="جوانب الرضا" xs={r.analysis.strengths} /><List t="جوانب الاحتياج" xs={r.analysis.concerns} /><List t="التوصيات" xs={r.analysis.recommendations} /></div>}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function PlanEditor({ s, reload }: { s: Survey; reload: () => Promise<void> }) {
  const suggest = useServerFn(generateImprovementIdeas);
  const [plan, setPlan] = useState<QPlanItem[]>(s.overall_analysis?.plan ?? []);
  const [ideas, setIdeas] = useState<QPlanItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [libOpen, setLibOpen] = useState(false);
  useEffect(() => { setPlan(s.overall_analysis?.plan ?? []); setIdeas(null); setLibOpen(false); }, [s.id, s.overall_analysis]);

  async function savePlan(next: QPlanItem[]) {
    setSaving(true);
    const base: QOverall = s.overall_analysis ?? { summary: "", satisfaction_pct: null, strengths: [], weaknesses: [], themes: [], recommendations: [] };
    const { error } = await supabase.from("quality_surveys").update({ overall_analysis: { ...base, plan: next } as never }).eq("id", s.id);
    setSaving(false);
    if (error) { toast.error("تعذر حفظ خطة التحسين"); return; }
    setPlan(next);
    await reload();
  }
  const upd = (i: number, p: Partial<QPlanItem>) => setPlan(plan.map((x, j) => (j === i ? { ...x, ...p } : x)));
  async function addIdea(it: QPlanItem) { setLibOpen(false); await savePlan([...plan, it]); }
  async function insertFromLib(axis: string, it: { action: string; owner: string; indicator: string }) {
    await savePlan([...plan, { weakness: axis, action: it.action, owner: it.owner, due: "", indicator: it.indicator }]);
  }
  async function generate() {
    setBusy(true);
    try { setIdeas(await suggest({ data: { surveyId: s.id } })); }
    catch (e) { toast.error(e instanceof Error ? e.message : "تعذر توليد الأفكار"); }
    setBusy(false);
  }
  const small = "w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs";

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold text-primary">محرر خطة التحسين</h3>
        <span className="text-xs text-muted-foreground">{ar(plan.length)} إجراء</span>
        <div className="mr-auto flex flex-wrap gap-2">
          <button onClick={() => void generate()} disabled={busy} className="inline-flex items-center gap-1 rounded-lg bg-gold px-3 py-2 text-xs font-bold text-primary disabled:opacity-60">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}اقتراح أفكار بالذكاء الاصطناعي</button>
          <button onClick={() => setLibOpen(!libOpen)} className={`inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs ${libOpen ? "border-gold text-gold" : "border-border"}`}><Lightbulb className="h-3.5 w-3.5" />مكتبة الأفكار</button>
          <button onClick={() => void savePlan([...plan, { weakness: "", action: "", owner: "", due: "", indicator: "" }])} className="inline-flex items-center gap-1 rounded-lg border border-dashed border-primary px-3 py-2 text-xs text-primary"><Plus className="h-3.5 w-3.5" />إضافة إجراء</button>
          {saving && <span className="self-center text-xs text-muted-foreground">جارٍ الحفظ…</span>}
        </div>
      </div>
      {libOpen && (
        <div className="max-h-96 space-y-3 overflow-y-auto rounded-xl border border-border bg-background p-3">
          <p className="text-xs text-muted-foreground">أفكار إجرائية جاهزة حسب المحاور — أضف ما يناسب ثم عدّله ليناسب نتائج استبانتك.</p>
          {Object.entries(IDEA_LIBRARY).map(([axis, list]) => (
            <div key={axis}>
              <div className="mb-1 text-sm font-bold text-primary">{axis}</div>
              {list.map((it, i) => (
                <div key={i} className="mb-1 flex items-start gap-2 rounded-lg bg-muted/50 p-2 text-xs">
                  <span className="flex-1">{it.action}<span className="text-muted-foreground"> — المسؤول: {it.owner} · المؤشر: {it.indicator}</span></span>
                  <button onClick={() => void insertFromLib(axis, it)} className="shrink-0 rounded-lg bg-primary px-2.5 py-1 text-[11px] text-primary-foreground">إضافة</button>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {ideas && ideas.length > 0 && (
        <div className="space-y-2 rounded-xl border border-gold/50 bg-gold/5 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-primary">أفكار مقترحة للمراجعة ({ar(ideas.length)})</span>
            <div className="flex gap-2">
              <button onClick={() => { const next = [...plan, ...ideas]; setIdeas([]); void savePlan(next); }} className="rounded-lg bg-primary px-3 py-1.5 text-xs text-primary-foreground">إضافة الكل</button>
              <button onClick={() => setIdeas(null)} className="rounded-lg border border-border px-3 py-1.5 text-xs">إغلاق</button>
            </div>
          </div>
          {ideas.map((it, i) => (
            <div key={i} className="flex items-start gap-2 rounded-lg bg-card p-2 text-xs">
              <div className="flex-1"><b>{it.action}</b><div className="text-muted-foreground">{it.weakness} — المسؤول: {it.owner} · الموعد: {it.due} · المؤشر: {it.indicator}</div></div>
              <button onClick={() => void addIdea(it)} className="shrink-0 rounded-lg bg-primary px-2.5 py-1 text-[11px] text-primary-foreground">إضافة</button>
              <button onClick={() => setIdeas((ideas ?? []).filter((_, j) => j !== i))} aria-label="تجاهل" className="shrink-0 rounded-lg border border-border px-2 py-1"><X className="h-3 w-3" /></button>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-2">
        {plan.map((p, i) => (
          <div key={i} className="grid gap-1.5 rounded-xl border border-border bg-background p-2.5 sm:grid-cols-2 lg:grid-cols-[160px_1fr_110px_110px_1fr_auto]">
            <input value={p.weakness} onChange={(e) => upd(i, { weakness: e.target.value })} onBlur={() => void savePlan(plan)} placeholder="الجانب المستهدف" className={small} />
            <input value={p.action} onChange={(e) => upd(i, { action: e.target.value })} onBlur={() => void savePlan(plan)} placeholder="الإجراء" className={small} />
            <input value={p.owner} onChange={(e) => upd(i, { owner: e.target.value })} onBlur={() => void savePlan(plan)} placeholder="المسؤول" className={small} />
            <input value={p.due} onChange={(e) => upd(i, { due: e.target.value })} onBlur={() => void savePlan(plan)} placeholder="الموعد" className={small} />
            <input value={p.indicator} onChange={(e) => upd(i, { indicator: e.target.value })} onBlur={() => void savePlan(plan)} placeholder="مؤشر النجاح" className={small} />
            <button onClick={() => void savePlan(plan.filter((_, j) => j !== i))} aria-label="حذف الإجراء" className="self-center justify-self-center text-destructive"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        {!plan.length && <p className="text-xs text-muted-foreground">لا توجد إجراءات بعد — استخدم «اقتراح أفكار بالذكاء الاصطناعي» أو «مكتبة الأفكار» أو أضف إجراءً يدويًا.</p>}
      </div>
    </div>
  );
}
