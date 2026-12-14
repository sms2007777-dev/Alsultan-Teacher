import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { ServiceTile, ServiceTileContent } from "@/components/record-presentation";
import { AxisIcon } from "@/components/axis-icon";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { Sparkles, ArrowRight, FileCheck, ClipboardCheck, Eye, FileDown, FileUp, Loader2, Pencil, Plus, Printer, Save, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { IconVisits } from "@/components/sultan-icons";
import { PrintHeader } from "@/components/print-header";
import { VisitPlan } from "@/components/visit-plan";
import { MyVisits } from "@/components/self-views";
import { SchoolPerformanceHub } from "@/components/school-performance";
import { schoolPerformanceQuery } from "@/lib/school-performance-data";
import { safePrint, printPage } from "@/lib/print";
import { ar, classLabel, pdfToImages } from "@/lib/schedule-utils";
import { compareGradeLabels } from "@/lib/grade-order";
import { analyzeVisit, extractVisitTemplate, generateVisitNotes, type VisitAnalysis, type VisitTemplate } from "@/lib/visits-ai.functions";

export const Route = createFileRoute("/_authenticated/visits")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher && !context.isStaff) throw redirect({ to: "/dashboard" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(schoolPerformanceQuery(context.user.id)),
  head: () => ({
    meta: [
      { title: "إدارة الأداء الوظيفي | منصة السلطان المدرسية" },
      { name: "description", content: "إدارة تقييم أداء المعلم والوكيل والموجه الطلابي ومنسوبي المدرسة وفق نماذج وزارة التعليم، مع حفظ واعتماد ومتابعة الزيارات الصفية." },
      { property: "og:title", content: "إدارة الأداء الوظيفي | منصة السلطان المدرسية" },
      { property: "og:description", content: "نماذج أداء مستقلة حسب الوظيفة بأوزان موثقة، وتقييمات محفوظة ومراجعة واعتماد واطلاع خاص لكل منسوب." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (Route.useRouteContext().isAdmin ? <VisitsPage /> : <TeacherHub />),
});

function PerformanceEvidenceCard() {
  return <ServiceTile asChild><Link to="/performance" aria-label="شواهد الأداء الوظيفي"><ServiceTileContent icon={<AxisIcon icon={FileCheck} axis="الجودة" />} title="شواهد الأداء الوظيفي" description="تنظيم الشواهد وملف الإنجاز" /></Link></ServiceTile>;
}

function TeacherHub() {
  const { user, isTeacher } = Route.useRouteContext();
  const [view, setView] = useState<"perf" | "visits">("perf");
  return <div className="min-h-screen bg-background text-foreground" dir="rtl">
    <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-8">
        <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary" aria-label="العودة إلى الرئيسية"><ArrowRight className="h-5 w-5" /></Link>
        <div className="text-sm text-muted-foreground">الرئيسية <span className="mx-1">/</span> <span className="font-medium text-foreground">إدارة الأداء الوظيفي</span></div>
      </div>
    </header>
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-8">
      <div className="mb-6 flex items-center gap-4">
        <div className="ds-glyph"><IconVisits className="h-6 w-6" /></div>
        <div className="min-w-0">
          <h1 className="font-display text-3xl sm:text-4xl">إدارة الأداء الوظيفي</h1>
          <p className="mt-1 text-sm text-muted-foreground">شواهدك وتقييمك الوظيفي{isTeacher ? " وزياراتك الصفية" : ""} في مكان واحد</p>
        </div>
      </div>
      <FunctionGrid label="وظائف الأداء والزيارات" className="mb-6">
        <PerformanceEvidenceCard />
        <FunctionCard axis="الجودة" icon={ClipboardCheck} onClick={() => setView("perf")} active={view === "perf"}>أدائي الوظيفي</FunctionCard>
        {isTeacher && <FunctionCard axis="الجودة" icon={Eye} onClick={() => setView("visits")} active={view === "visits"}>زياراتي الصفية</FunctionCard>}
      </FunctionGrid>
      <section aria-label={view === "visits" ? "زياراتي الصفية" : "أدائي الوظيفي"}>
        {view === "visits" ? <MyVisits embedded /> : <SchoolPerformanceHub userId={user.id} isTeacher={isTeacher} />}
      </section>
    </main>
  </div>;
}

type Tpl = VisitTemplate & { id: string; file_name: string; is_active: boolean };
type Teacher = { id: string; full_name: string };
type Visit = {
  id: string; template_id: string | null; template_snapshot: VisitTemplate; teacher_id: string; grade: string; section: string; visit_date: string;
  subject: string; topic: string; students_total: number | null; students_present: number | null; students_absent: number | null;
  info: Record<string, string>; scores: Record<string, number>; total: number; max_total: number; notes: string; created_at: string; analysis?: VisitAnalysis | null;
};
type Draft = Omit<Visit, "id" | "created_at" | "total" | "max_total" | "analysis"> & { id?: string };
type Tab = "new" | "records" | "plan" | "form";

const BASIC = /^(المادة|الموضوع|موضوع الدرس|عنوان الدرس|عدد الطلاب( الكلي)?|الحاضرون|الحاضرين|الغائبون|الغائبين|الحضور|الغياب|اسم المعلم|المعلم|الصف|الفصل|التاريخ|اليوم)$/;
const toN = (x: unknown) => {
  const s = String(x ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  return /\d/.test(s) ? Number(s.replace(/[^\d.]/g, "")) : null;
};
const key = (s: number, i: number) => `${s}-${i}`;
const gDate = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("ar-SA-u-ca-gregory", { year: "numeric", month: "long", day: "numeric" });
const hDate = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { year: "numeric", month: "long", day: "numeric" });
const today = () => new Date().toISOString().slice(0, 10);
const optsFor = (t: VisitTemplate, max: number) => t.scale.filter((o) => o.value <= max);
const optionText = (label: string, value: number) => {
  const normalized = label.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim();
  return normalized === String(value) ? ar(value) : `${ar(value)} ${label}`;
};
function calc(t: VisitTemplate, scores: Record<string, number>) {
  let total = 0, max = 0;
  t.sections.forEach((s, si) => s.items.forEach((it, ii) => { max += it.max; total += scores[key(si, ii)] ?? 0; }));
  return { total, max, pct: max ? Math.round((total / max) * 100) : 0 };
}
const grade = (pct: number) => pct >= 90 ? "ممتاز" : pct >= 80 ? "جيد جدًا" : pct >= 70 ? "جيد" : pct >= 60 ? "مقبول" : "يحتاج إلى دعم";

function VisitsPage() {
  const { user, isTeacher } = Route.useRouteContext();
  const [section, setSection] = useState<"perf" | "visits">("perf");
  const [tab, setTab] = useState<Tab>("new");
  const [tpl, setTpl] = useState<Tpl | null>(null);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classes, setClasses] = useState<{ grade: string; section: string }[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [printV, setPrintV] = useState<Visit | null>(null);
  const [busy, setBusy] = useState("");
  const [q, setQ] = useState("");
  const [fT, setFT] = useState("");
  const [fFrom, setFFrom] = useState("");
  const [fTo, setFTo] = useState("");
  const [tplDraft, setTplDraft] = useState<(VisitTemplate & { file_name: string }) | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const extract = useServerFn(extractVisitTemplate);
  const analyze = useServerFn(analyzeVisit);
  const genNotes = useServerFn(generateVisitNotes);
  const [idea, setIdea] = useState("");
  async function generateNotes() {
    if (!draft) return;
    if (!idea.trim()) { toast.error("اكتب فكرتك أو ما تريد التركيز عليه أولًا ثم اضغط توليد"); return; }
    const t = draft.template_snapshot;
    const items = t.sections.flatMap((s, si) => s.items.map((it, ii) => ({ section: s.title || `المجال ${si + 1}`, text: it.text, max: it.max, score: draft.scores[key(si, ii)] ?? null })));
    if (draft.notes.trim() && !confirm("سيُستبدل النص الحالي في خانة الملاحظات بالنص المولّد. متابعة؟")) return;
    setBusy("notes");
    try {
      const r = await genNotes({ data: { teacherId: draft.teacher_id || null, subject: draft.subject, topic: draft.topic, grade: draft.grade, section: draft.section, existing: draft.notes, idea: idea.trim(), items } });
      const block = (title: string, xs: string[]) => (xs.length ? `${title}:\n${xs.map((x) => `- ${x}`).join("\n")}` : "");
      setDraft({ ...draft, notes: [block("مواطن القوة", r.strengths), block("التوصيات", r.recommendations)].filter(Boolean).join("\n\n") });
      toast.success("تم توليد الملاحظات والتوصيات، راجعها وعدّلها قبل الحفظ");
    } catch (e) { toast.error((e as Error).message); }
    setBusy("");
  }
  const [openA, setOpenA] = useState<string | null>(null);
  const [editingA, setEditingA] = useState<string | null>(null);
  const [analysisDrafts, setAnalysisDrafts] = useState<Record<string, VisitAnalysis>>({});
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [newItems, setNewItems] = useState<Record<number, { text: string; max: string }>>({});
  async function runAnalysis(v: Visit) {
    setBusy(`a-${v.id}`);
    try { const a = await analyze({ data: { visitId: v.id } }); setVisits((xs) => xs.map((x) => (x.id === v.id ? { ...x, analysis: a } : x))); setOpenA(v.id); toast.success("اكتمل التحليل الذكي"); }
    catch (e) { toast.error((e as Error).message); }
    setBusy("");
  }
  async function saveAnalysis(v: Visit) {
    const analysis = analysisDrafts[v.id];
    if (!analysis) return;
    setBusy(`ae-${v.id}`);
    const { error } = await supabase.from("class_visits").update({ analysis: analysis as never }).eq("id", v.id);
    setBusy("");
    if (error) { toast.error("تعذّر حفظ تعديلات التحليل"); return; }
    setVisits((xs) => xs.map((x) => x.id === v.id ? { ...x, analysis } : x));
    setEditingA(null);
    toast.success("حُفظت تعديلات التحليل");
  }

  async function load() {
    const [t, te, c, sch, v] = await Promise.all([
      supabase.from("visit_templates").select("*").eq("is_active", true).order("created_at", { ascending: false }).limit(1),
      supabase.from("teachers").select("id, full_name").order("full_name"),
      supabase.from("classes").select("grade, section"),
      supabase.from("teacher_schedule").select("grade, section"),
      supabase.from("class_visits").select("*").order("visit_date", { ascending: false }),
    ]);
    setTpl(((t.data ?? [])[0] as unknown as Tpl) ?? null);
    setTeachers(te.data ?? []);
    const seen = new Map<string, { grade: string; section: string }>();
    [...(c.data ?? []), ...(sch.data ?? [])].forEach((x) => { if (x.grade && x.section) seen.set(classLabel(x.grade, x.section), x); });
    setClasses([...seen.values()]);
    setVisits((v.data ?? []) as unknown as Visit[]);
  }
  useEffect(() => { void load(); }, []);

  // طباعة تلقائية عند الفتح من المعاينة المضمّنة
  const [autoDone, setAutoDone] = useState(false);
  useEffect(() => {
    if (autoDone) return;
    const ap = new URLSearchParams(window.location.search).get("autoprint");
    if (ap?.startsWith("visit-plan:")) { setTab("plan"); setAutoDone(true); return; }
    if (!ap?.startsWith("visit:")) { setAutoDone(true); return; }
    const v = visits.find((x) => x.id === ap.slice(6));
    if (!v) return;
    setAutoDone(true); setPrintV(v); setTimeout(() => printPage(), 900);
  }, [visits, autoDone]);

  const tName = (id: string) => teachers.find((t) => t.id === id)?.full_name ?? "—";
  const grades = useMemo(() => [...new Set(classes.map((c) => classLabel(c.grade, "").trim()))].sort(compareGradeLabels), [classes]);
  const sectionsOf = (g: string) => [...new Set(classes.filter((c) => classLabel(c.grade, "").trim() === g).map((c) => classLabel(c.grade, c.section).replace(g, "").trim()))].sort(compareGradeLabels);

  function startNew() {
    if (!tpl) { setTab("form"); toast.info("ارفع استمارة الزيارة أولًا"); return; }
    setDraft({ template_id: tpl.id, template_snapshot: { title: tpl.title, scale: tpl.scale, sections: tpl.sections, info_fields: tpl.info_fields }, teacher_id: "", grade: "", section: "", visit_date: today(), subject: "", topic: "", students_total: null, students_present: null, students_absent: null, info: {}, scores: {}, notes: "" });
    setTab("new");
  }
  useEffect(() => { if (tpl && !draft && tab === "new") startNew(); }, [tpl]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveVisit() {
    if (!draft) return;
    if (!draft.teacher_id || !draft.grade || !draft.section || !draft.visit_date) { toast.error("اختر المعلم والصف والفصل والتاريخ"); return; }
    const t = draft.template_snapshot;
    const c = calc(t, draft.scores);
    const missing = t.sections.reduce((n, s, si) => n + s.items.filter((_, ii) => draft.scores[key(si, ii)] === undefined).length, 0);
    if (missing && !confirm(`لم تُقيَّم ${ar(missing)} من البنود. حفظ الزيارة على أي حال؟`)) return;
    setBusy("save");
    const { data: u } = await supabase.auth.getUser();
    const { analysis: _a, ...clean } = draft as Draft & { analysis?: unknown };
    const row = { ...clean, total: c.total, max_total: c.max, template_snapshot: t as never, info: draft.info as never, scores: draft.scores as never };
    const { id, ...rest } = row;
    const res = id ? await supabase.from("class_visits").update(rest).eq("id", id).select("*").single()
      : await supabase.from("class_visits").insert({ ...rest, created_by: u.user?.id ?? null }).select("*").single();
    setBusy("");
    if (res.error) { toast.error("تعذّر حفظ الزيارة"); return; }
    toast.success(id ? "حُدّثت الزيارة" : "حُفظت الزيارة");
    await load();
    setDraft(null); setTab("records");
  }
  async function del(v: Visit) {
    if (!confirm(`حذف زيارة ${tName(v.teacher_id)} بتاريخ ${gDate(v.visit_date)}؟`)) return;
    await supabase.from("class_visits").delete().eq("id", v.id);
    toast.success("حُذفت الزيارة"); void load();
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setBusy("file");
    try {
      let payload: { text?: string; images?: string[] };
      if (/\.pdf$/i.test(f.name)) payload = { images: await pdfToImages(f, 6) };
      else { const wb = XLSX.read(await f.arrayBuffer()); payload = { text: wb.SheetNames.map((n) => `### ${n}\n${XLSX.utils.sheet_to_csv(wb.Sheets[n]!)}`).join("\n\n") }; }
      const r = await extract({ data: payload });
      setTplDraft({ ...r, file_name: f.name });
      toast.success("حُوّلت الاستمارة — راجعها ثم اعتمدها");
    } catch (x) { toast.error((x as Error).message || "تعذّر قراءة الملف"); }
    setBusy("");
  }
  async function approveTpl() {
    if (!tplDraft) return;
    setBusy("tpl");
    await supabase.from("visit_templates").update({ is_active: false }).eq("is_active", true);
    const { error } = await supabase.from("visit_templates").insert({ title: tplDraft.title, file_name: tplDraft.file_name, scale: tplDraft.scale as never, sections: tplDraft.sections as never, info_fields: tplDraft.info_fields as never, is_active: true });
    setBusy("");
    if (error) { toast.error("تعذّر اعتماد الاستمارة"); return; }
    toast.success("اعتُمدت الاستمارة"); setTplDraft(null); setDraft(null); await load(); setTab("new");
  }

  const filtered = visits.filter((v) => (!fT || v.teacher_id === fT) && (!fFrom || v.visit_date >= fFrom) && (!fTo || v.visit_date <= fTo)
    && (!q.trim() || `${tName(v.teacher_id)} ${v.subject} ${v.topic} ${classLabel(v.grade, v.section)}`.includes(q.trim())));

  const btn = "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition hover:-translate-y-0.5 disabled:opacity-50";
  const primary = `${btn} bg-primary text-primary-foreground`;
  const gold = `${btn} bg-gold text-primary-foreground`;
  const ghost = `${btn} border border-border bg-card text-primary hover:border-gold`;
  const input = "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm focus:border-gold focus:outline-none";
  const label = "mb-1.5 block text-xs font-bold text-muted-foreground";

  /* ---------- الطباعة ---------- */
  if (printV) return <PrintView v={printV} teacher={tName(printV.teacher_id)} onClose={() => setPrintV(null)} />;

  return (
    <div className="min-h-screen bg-background font-sans text-foreground" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-8">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="العودة إلى الرئيسية"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الرئيسية <span className="mx-1">/</span> <span className="font-medium text-foreground">إدارة الأداء الوظيفي</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-8">
        <div className="ds-rise mb-6 flex flex-wrap items-center gap-4">
          <div className="ds-glyph"><IconVisits className="h-6 w-6" /></div>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-3xl sm:text-4xl">إدارة الأداء الوظيفي</h1>
            <p className="mt-1 text-sm text-muted-foreground">{section === "visits" ? (tpl ? `الاستمارة المعتمدة: ${tpl.title}` : "الزيارات الصفية") : "تقييم أداء منسوبي المدرسة حسب العمل المسند"}</p>
          </div>
          {section === "visits" && <button onClick={() => { setDraft(null); setTimeout(startNew); }} className={gold}><Plus className="h-4 w-4" /> زيارة جديدة</button>}
        </div>

        <FunctionGrid label="وظائف الأداء والزيارات" className="mb-4">
          <PerformanceEvidenceCard />
          {([["perf", "الأداء الوظيفي"], ["visits", "الزيارات الصفية"]] as const).map(([k, l]) => <FunctionCard key={k} axis="الجودة" icon={k === "perf" ? ClipboardCheck : Eye} onClick={() => setSection(k)} active={section === k}>{l}</FunctionCard>)}
        </FunctionGrid>
        {section === "perf" ? <SchoolPerformanceHub userId={user.id} isTeacher={isTeacher} teachers={teachers} /> : <>
        <FunctionGrid label="وظائف الأداء والزيارات" className="mb-6">
          {([["new", "نموذج الزيارة"], ["records", `سجلات الزيارات (${ar(visits.length)})`], ["plan", "خطة الزيارات"], ["form", "الاستمارة"]] as [Tab, string][]).map(([k, l]) => (
            <FunctionCard key={k} onClick={() => setTab(k)} active={tab === k}>{l}</FunctionCard>
          ))}
        </FunctionGrid>

        {tab === "plan" && <VisitPlan teachers={teachers} />}

        {/* ---------- الاستمارة ---------- */}
        {tab === "form" && (
          <section className="space-y-5">
            <div className="rounded-2xl border border-dashed border-gold/60 bg-gold/5 p-6 text-center">
              <FileUp className="mx-auto h-10 w-10 text-gold" />
              <h2 className="mt-3 font-display text-xl">رفع استمارة الزيارة الصفية</h2>
              <p className="mx-auto mt-1 max-w-xl text-sm text-muted-foreground">تُحوَّل بنود الاستمارة ودرجات التقييم إلى نموذج إلكتروني مطابق للملف دون تغيير في النصوص أو الدرجات. راجع النتيجة ثم اعتمدها.</p>
              <input ref={fileRef} type="file" accept=".pdf,.xlsx,.xls,.csv" hidden onChange={onFile} />
              <button onClick={() => fileRef.current?.click()} disabled={!!busy} className={`${primary} mt-4`}>
                {busy === "file" ? <><Loader2 className="h-4 w-4 animate-spin" /> جارٍ قراءة الاستمارة…</> : <><FileUp className="h-4 w-4" /> اختر ملف PDF أو Excel</>}
              </button>
            </div>
            {(tplDraft ?? tpl) && (
              <div className="rounded-2xl border border-border bg-card p-5">
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <h3 className="font-display text-lg">{tplDraft ? "مراجعة الاستمارة المحوّلة" : "الاستمارة المعتمدة حاليًا"}</h3>
                  <span className="text-xs text-muted-foreground">{(tplDraft ?? tpl)!.file_name}</span>
                  {tplDraft && <div className="ms-auto flex gap-2">
                    <button onClick={() => setTplDraft(null)} className={ghost}><X className="h-4 w-4" /> إلغاء</button>
                    <button onClick={approveTpl} disabled={busy === "tpl"} className={primary}><Save className="h-4 w-4" /> اعتماد الاستمارة</button>
                  </div>}
                </div>
                <TemplatePreview t={(tplDraft ?? tpl)!} />
              </div>
            )}
          </section>
        )}

        {/* ---------- نموذج الزيارة ---------- */}
        {tab === "new" && (!draft ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center text-muted-foreground">
            {tpl ? <button onClick={startNew} className={gold}><Plus className="h-4 w-4" /> بدء زيارة جديدة</button> : <>لا توجد استمارة معتمدة. <button onClick={() => setTab("form")} className="font-bold text-primary underline">ارفع الاستمارة</button></>}
          </div>
        ) : (() => {
          const t = draft.template_snapshot;
          const c = calc(t, draft.scores);
          const set = (p: Partial<Draft>) => setDraft({ ...draft, ...p });
          const setAll = (v: number) => {
            const s: Record<string, number> = { ...draft.scores };
            t.sections.forEach((sec, si) => sec.items.forEach((it, ii) => { if (optsFor(t, it.max).some((o) => o.value === v)) s[key(si, ii)] = v; }));
            set({ scores: s });
          };
          const updateItemText = (si: number, ii: number, text: string) => {
            const sections = t.sections.map((section, sectionIndex) => sectionIndex !== si ? section : {
              ...section,
              items: section.items.map((item, itemIndex) => itemIndex === ii ? { ...item, text } : item),
            });
            set({ template_snapshot: { ...t, sections } });
          };
          const addItem = (si: number) => {
            const item = newItems[si];
            const text = item?.text.trim() ?? "";
            const max = Math.max(1, Number(item?.max) || t.scale[0]?.value || 5);
            if (!text) { toast.error("اكتب نص البند الجديد"); return; }
            const sections = t.sections.map((section, sectionIndex) => sectionIndex !== si ? section : {
              ...section,
              items: [...section.items, { text, max }],
            });
            set({ template_snapshot: { ...t, sections } });
            setNewItems((items) => ({ ...items, [si]: { text: "", max: String(t.scale[0]?.value || 5) } }));
            toast.success("أُضيف البند");
          };
          const extra = t.info_fields.filter((f) => !BASIC.test(f.trim()));
          const n = (v: string) => (v === "" ? null : Math.max(0, Number(v) || 0));
          return (
            <div className="space-y-5">
              {draft.id && <div className="rounded-lg border border-gold/50 bg-gold/10 px-4 py-2 text-sm font-bold text-gold">تعديل زيارة محفوظة</div>}
              <section className="rounded-2xl border border-border bg-card p-5">
                <h2 className="mb-4 font-display text-lg">البيانات الأساسية</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="sm:col-span-2"><label className={label}>المعلم</label>
                    <select className={input} value={draft.teacher_id} onChange={(e) => set({ teacher_id: e.target.value })}>
                      <option value="">— اختر المعلم —</option>{teachers.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
                    </select></div>
                  <div><label className={label}>الصف</label>
                    <select className={input} value={draft.grade} onChange={(e) => set({ grade: e.target.value, section: "" })}>
                      <option value="">— الصف —</option>{grades.map((g) => <option key={g}>{g}</option>)}
                    </select></div>
                  <div><label className={label}>الفصل</label>
                    <select className={input} value={draft.section} disabled={!draft.grade} onChange={(e) => set({ section: e.target.value })}>
                      <option value="">— الفصل —</option>{sectionsOf(draft.grade).map((s) => <option key={s}>{s}</option>)}
                    </select></div>
                  <div><label className={label}>التاريخ</label><input type="date" className={input} value={draft.visit_date} onChange={(e) => set({ visit_date: e.target.value })} />
                    {draft.visit_date && <p className="mt-1 text-[11px] text-muted-foreground">{hDate(draft.visit_date)}</p>}</div>
                  <div><label className={label}>المادة</label><input className={input} value={draft.subject} onChange={(e) => set({ subject: e.target.value })} /></div>
                  <div className="sm:col-span-2"><label className={label}>الموضوع</label><input className={input} value={draft.topic} onChange={(e) => set({ topic: e.target.value })} /></div>
                  <div><label className={label}>عدد الطلاب</label><input type="number" min={0} className={input} value={draft.students_total ?? ""} onChange={(e) => set({ students_total: n(e.target.value) })} /></div>
                  <div><label className={label}>عدد الطلاب الحاضرين</label><input type="number" min={0} className={input} value={draft.students_present ?? ""} onChange={(e) => set({ students_present: n(e.target.value) })} /></div>
                  <div><label className={label}>عدد الطلاب الغائبين</label><input type="number" min={0} className={input} value={draft.students_absent ?? ""} onChange={(e) => set({ students_absent: n(e.target.value) })} /></div>
                  {extra.map((f) => <div key={f}><label className={label}>{f}</label><input className={input} value={draft.info[f] ?? ""} onChange={(e) => set({ info: { ...draft.info, [f]: e.target.value } })} /></div>)}
                </div>
              </section>

              <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-gold/40 bg-card/95 p-3 shadow-sm backdrop-blur">
                <button onClick={() => setAll(5)} className={gold}>تحديد الكل للدرجة ٥</button>
                <button onClick={() => setAll(4)} className={ghost}>تحديد الكل للدرجة ٤</button>
                <button onClick={() => set({ scores: {} })} className={`${btn} text-muted-foreground hover:text-destructive`}>مسح التقييم</button>
                <div className="ms-auto flex items-center gap-3 text-sm">
                  <span className="font-bold">الإجمالي: <span className="text-gold">{ar(c.total)}</span> / {ar(c.max)}</span>
                  <span className="rounded-full bg-primary px-3 py-1 text-xs font-bold text-primary-foreground">{ar(c.pct)}٪ · {grade(c.pct)}</span>
                </div>
              </div>

              {t.sections.map((s, si) => {
                const st = s.items.reduce((a, it, ii) => ({ t: a.t + (draft.scores[key(si, ii)] ?? 0), m: a.m + it.max }), { t: 0, m: 0 });
                return (
                  <section key={si} className="overflow-hidden rounded-2xl border border-border bg-card">
                    <div className="flex items-center gap-3 bg-primary px-5 py-3 text-primary-foreground">
                      <h3 className="font-display text-base">{s.title || `المجال ${ar(si + 1)}`}</h3>
                      <span className="ms-auto rounded-full bg-gold px-3 py-0.5 text-xs font-bold">{ar(st.t)} / {ar(st.m)}</span>
                    </div>
                    <ol className="divide-y divide-border">
                      {s.items.map((it, ii) => {
                        const k = key(si, ii); const cur = draft.scores[k];
                        const isEditing = editingItem === k;
                        return (
                          <li key={ii} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
                            <div className="flex min-w-0 flex-1 gap-3">
                              <span className="pt-1 font-bold text-gold">{ar(ii + 1)}</span>
                              <div className="min-w-0 flex-1">
                                {isEditing ? (
                                  <textarea
                                    rows={2}
                                    autoFocus
                                    className="w-full rounded-lg border border-gold bg-background p-2 text-sm leading-6 outline-none"
                                    value={it.text}
                                    onChange={(e) => updateItemText(si, ii, e.target.value)}
                                  />
                                ) : <p className="text-sm leading-7">{it.text}</p>}
                                <button
                                  type="button"
                                  onClick={() => setEditingItem(isEditing ? null : k)}
                                  className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-primary hover:text-gold"
                                >
                                  <Pencil className="h-3 w-3" /> {isEditing ? "تم التعديل" : "تعديل البند"}
                                </button>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={it.text}>
                              {optsFor(t, it.max).map((o) => (
                                <button key={o.value} role="radio" aria-checked={cur === o.value} onClick={() => set({ scores: { ...draft.scores, [k]: o.value } })}
                                  className={`min-w-11 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${cur === o.value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:border-gold"}`}>
                                  {optionText(o.label, o.value)}
                                </button>
                              ))}
                              <label className="ms-1 inline-flex h-9 items-center gap-1.5 rounded-lg border border-gold/60 bg-gold/5 px-2 text-xs font-bold text-foreground">
                                تعديل يدوي
                                <input
                                  type="number"
                                  min={0}
                                  max={it.max}
                                  step="any"
                                  inputMode="decimal"
                                  aria-label={`تعديل درجة بند ${it.text} يدويًا`}
                                  className="h-7 w-14 rounded-md border border-border bg-background px-1 text-center text-sm font-bold text-primary outline-none focus:border-gold"
                                  value={cur ?? ""}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const next = { ...draft.scores };
                                    if (raw === "") delete next[k];
                                    else next[k] = Math.min(it.max, Math.max(0, Number(raw) || 0));
                                    set({ scores: next });
                                  }}
                                />
                                <span className="text-muted-foreground">/ {ar(it.max)}</span>
                              </label>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                    <div className="border-t border-border bg-muted/20 p-4">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto]">
                        <input
                          className={input}
                          placeholder="اكتب نص البند الجديد"
                          value={newItems[si]?.text ?? ""}
                          onChange={(e) => setNewItems((items) => ({ ...items, [si]: { text: e.target.value, max: items[si]?.max ?? String(t.scale[0]?.value || 5) } }))}
                        />
                        <label className="flex h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-bold">
                          الدرجة العظمى
                          <input
                            type="number"
                            min={1}
                            step="any"
                            className="min-w-0 flex-1 bg-transparent text-center text-sm outline-none"
                            value={newItems[si]?.max ?? String(t.scale[0]?.value || 5)}
                            onChange={(e) => setNewItems((items) => ({ ...items, [si]: { text: items[si]?.text ?? "", max: e.target.value } }))}
                          />
                        </label>
                        <button type="button" onClick={() => addItem(si)} className={ghost}><Plus className="h-4 w-4" /> إضافة بند</button>
                      </div>
                      <p className="mt-2 text-[11px] text-muted-foreground">يُحفظ البند الجديد في هذه الزيارة فقط، ولا يغيّر الاستمارة الأصلية.</p>
                    </div>
                  </section>
                );
              })}

              <section className="rounded-2xl border border-border bg-card p-5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-muted-foreground">ملاحظات وتوصيات الزائر</label>
                  <button type="button" onClick={generateNotes} disabled={busy === "notes"} className={`${gold} px-3 py-1.5 text-xs`}>
                    {busy === "notes" ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> جارٍ التوليد…</> : <><Sparkles className="h-3.5 w-3.5" /> توليد بالذكاء الاصطناعي</>}
                  </button>
                </div>
                <textarea rows={2} className="mb-2 w-full rounded-lg border border-border bg-background p-3 text-sm focus:border-gold focus:outline-none" placeholder="اكتب فكرتك أو ما تريد التركيز عليه ثم اضغط توليد" value={idea} onChange={(e) => setIdea(e.target.value)} />
                <textarea rows={4} className="w-full rounded-lg border border-border bg-background p-3 text-sm focus:border-gold focus:outline-none" value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
              </section>
              <div className="flex flex-wrap justify-end gap-2">
                <button onClick={() => { setDraft(null); setTab("records"); }} className={ghost}><X className="h-4 w-4" /> إلغاء</button>
                <button onClick={saveVisit} disabled={busy === "save"} className={primary}>{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ الزيارة</button>
              </div>
            </div>
          );
        })())}

        {/* ---------- السجلات ---------- */}
        {tab === "records" && (
          <section className="space-y-4">
            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-4">
              <div className="relative sm:col-span-1"><Search className="pointer-events-none absolute right-3 top-3.5 h-4 w-4 text-muted-foreground" /><input className={`${input} pr-9`} placeholder="بحث: معلم، مادة، موضوع، فصل" value={q} onChange={(e) => setQ(e.target.value)} /></div>
              <select className={input} value={fT} onChange={(e) => setFT(e.target.value)}><option value="">كل المعلمين</option>{teachers.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select>
              <input type="date" className={input} value={fFrom} onChange={(e) => setFFrom(e.target.value)} aria-label="من تاريخ" />
              <input type="date" className={input} value={fTo} onChange={(e) => setFTo(e.target.value)} aria-label="إلى تاريخ" />
            </div>
            {!filtered.length ? <div className="rounded-2xl border border-border bg-card p-10 text-center text-muted-foreground">لا توجد زيارات مطابقة.</div> : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {filtered.map((v) => {
                  const pct = v.max_total ? Math.round((Number(v.total) / Number(v.max_total)) * 100) : 0;
                  return (
                    <article key={v.id} className="rounded-2xl border border-border bg-card p-4 transition hover:border-gold">
                      <div className="flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate font-display text-base">{tName(v.teacher_id)}</h3>
                          <p className="mt-0.5 text-xs text-muted-foreground">{classLabel(v.grade, v.section)} · {v.subject || "—"} · {gDate(v.visit_date)}</p>
                          {v.topic && <p className="mt-1 truncate text-xs">الموضوع: {v.topic}</p>}
                        </div>
                        <div className="text-center"><div className="font-display text-2xl text-gold">{ar(pct)}٪</div><div className="text-[10px] text-muted-foreground">{ar(Number(v.total))}/{ar(Number(v.max_total))}</div></div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button onClick={() => { setDraft({ ...v }); setTab("new"); }} className={`${ghost} px-3 py-1.5 text-xs`}><Pencil className="h-3.5 w-3.5" /> فتح وتعديل</button>
                        <button onClick={() => setPrintV(v)} className={`${ghost} px-3 py-1.5 text-xs`}><Printer className="h-3.5 w-3.5" /> طباعة / PDF</button>
                        <button onClick={() => (v.analysis && busy !== `a-${v.id}` ? setOpenA(openA === v.id ? null : v.id) : runAnalysis(v))} disabled={busy === `a-${v.id}`} className={`${gold} px-3 py-1.5 text-xs`}>{busy === `a-${v.id}` ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> جارٍ التحليل…</> : <><Sparkles className="h-3.5 w-3.5" /> {v.analysis ? (openA === v.id ? "إخفاء التحليل" : "عرض التحليل") : "تحليل ذكي"}</>}</button>
                        <button onClick={() => del(v)} className={`${btn} px-3 py-1.5 text-xs text-destructive`}><Trash2 className="h-3.5 w-3.5" /> حذف</button>
                      </div>
                      {openA === v.id && v.analysis && (
                        <div className="mt-4 border-t border-border pt-4">
                          {editingA === v.id ? (
                            <AnalysisEditor
                              value={analysisDrafts[v.id] ?? v.analysis}
                              onChange={(analysis) => setAnalysisDrafts((all) => ({ ...all, [v.id]: analysis }))}
                            />
                          ) : <AnalysisBlock a={v.analysis} />}
                          <div className="mt-3 flex flex-wrap gap-2">
                            {editingA === v.id ? <>
                              <button onClick={() => saveAnalysis(v)} disabled={busy === `ae-${v.id}`} className={`${primary} px-3 py-1.5 text-xs`}>
                                {busy === `ae-${v.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} حفظ التعديلات
                              </button>
                              <button onClick={() => setEditingA(null)} className={`${ghost} px-3 py-1.5 text-xs`}><X className="h-3.5 w-3.5" /> إلغاء</button>
                            </> : (
                              <button onClick={() => { setAnalysisDrafts((all) => ({ ...all, [v.id]: v.analysis as VisitAnalysis })); setEditingA(v.id); }} className={`${ghost} px-3 py-1.5 text-xs`}><Pencil className="h-3.5 w-3.5" /> تعديل التحليل يدويًا</button>
                            )}
                            <button onClick={() => runAnalysis(v)} disabled={!!busy} className="px-2 text-xs font-bold text-primary underline">إعادة التحليل</button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
        </>}
      </main>
    </div>
  );
}

function AnalysisBlock({ a }: { a: VisitAnalysis }) {
  const groups: [string, string[], string][] = [
    ["مواطن القوة", a.strengths, "border-status/40 bg-status/10"],
    ["جوانب التميز", a.distinctions, "border-gold/50 bg-gold/10"],
    ["التوصيات", a.recommendations, "border-primary/30 bg-primary/5"],
  ];
  return (
    <div className="space-y-3 text-sm">
      {a.summary && <p className="leading-7 text-muted-foreground">{a.summary}</p>}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {groups.map(([t, xs, c]) => (
          <div key={t} className={`rounded-xl border p-3 ${c}`}>
            <h4 className="mb-2 font-display text-sm">{t}</h4>
            <ul className="list-disc space-y-1 pr-4 text-xs leading-6">{xs.length ? xs.map((x, i) => <li key={i}>{x}</li>) : <li>—</li>}</ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function AnalysisEditor({ value, onChange }: { value: VisitAnalysis; onChange: (value: VisitAnalysis) => void }) {
  const field = "w-full rounded-lg border border-border bg-background p-2 text-xs leading-6 outline-none focus:border-gold";
  const updateList = (name: "strengths" | "distinctions" | "recommendations", text: string) => onChange({
    ...value,
    [name]: text.split("\n").map((x) => x.trim()).filter(Boolean),
  });
  return (
    <div className="space-y-3 rounded-xl border border-gold/50 bg-gold/5 p-3">
      <div><label className="mb-1 block text-xs font-bold">الملخص</label><textarea rows={2} className={field} value={value.summary} onChange={(e) => onChange({ ...value, summary: e.target.value })} /></div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {([['strengths', 'مواطن القوة'], ['distinctions', 'جوانب التميز'], ['recommendations', 'التوصيات']] as const).map(([name, title]) => (
          <div key={name}><label className="mb-1 block text-xs font-bold">{title}</label><textarea rows={7} className={field} value={value[name].join("\n")} onChange={(e) => updateList(name, e.target.value)} /><p className="mt-1 text-[10px] text-muted-foreground">اكتب كل نقطة في سطر مستقل.</p></div>
        ))}
      </div>
    </div>
  );
}

function TemplatePreview({ t }: { t: VisitTemplate }) {
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap gap-2"><span className="font-bold">التقييم:</span>{t.scale.map((o) => <span key={o.value} className="rounded-full border border-border px-2.5 py-0.5 text-xs">{optionText(o.label, o.value)}</span>)}</div>
      {!!t.info_fields.length && <p className="text-xs text-muted-foreground">خانات البيانات: {t.info_fields.join("، ")}</p>}
      {t.sections.map((s, si) => (
        <div key={si} className="rounded-xl border border-border">
          <div className="border-b border-border bg-muted/40 px-4 py-2 font-bold">{s.title || `المجال ${ar(si + 1)}`} <span className="text-xs font-normal text-muted-foreground">({ar(s.items.length)} بنود)</span></div>
          <ol className="divide-y divide-border">{s.items.map((it, ii) => <li key={ii} className="flex gap-3 px-4 py-2"><span className="text-gold">{ar(ii + 1)}</span><span className="flex-1">{it.text}</span><span className="text-xs text-muted-foreground">من {ar(it.max)}</span></li>)}</ol>
        </div>
      ))}
    </div>
  );
}

function PrintView({ v, teacher, onClose }: { v: Visit; teacher: string; onClose: () => void }) {
  const t = v.template_snapshot;
  const c = calc(t, v.scores);
  const cell = { border: "1px solid var(--print-rule)", padding: "2px 4px" } as const;
  const info = v.info ?? {};
  const extra = Object.entries(info).filter(([k, x]) => x && !BASIC.test(k.trim()));
  const total = v.students_total ?? toN(info["عدد الطلاب الكلي"]);
  const present = v.students_present ?? toN(info["الحضور"]);
  const absent = v.students_absent ?? toN(info["الغياب"]);
  const rows = t.sections.flatMap((section, si) => section.items.map((item, ii) => ({ section: section.title || `المجال ${si + 1}`, si, ii, item })));
  const pageRef = useRef<HTMLElement>(null);
  const [fs, setFs] = useState(8.5);
  useLayoutEffect(() => {
    const el = pageRef.current; if (!el) return;
    // الصفحة بارتفاع ثابت يناسب كل المتصفحات (ومنها سفاري الآيفون)؛ صغّر الخط حتى لا يتجاوز المحتوى
    if (el.scrollHeight > el.clientHeight + 1 && fs > 6) setFs((f) => Math.round((f - 0.25) * 100) / 100);
  }, [fs, rows.length]);
  const ScoreTable = ({ pageRows }: { pageRows: typeof rows }) => {
    let lastSection = "";
    return <table className="vp-scores">
      <thead><tr><th style={{ ...cell, width: "7%" }}>م</th><th style={cell}>البند</th><th style={{ ...cell, width: "13%" }}>العظمى</th><th style={{ ...cell, width: "13%" }}>الدرجة</th></tr></thead>
      <tbody>
        {pageRows.flatMap((row) => {
          const heading = row.section !== lastSection;
          lastSection = row.section;
          return [
            heading && <tr key={`h-${row.si}-${row.ii}`}><td style={{ ...cell, background: "var(--royal-100)", fontWeight: 700 }} colSpan={4}>{row.section}{row.ii > 0 ? " (تابع)" : ""}</td></tr>,
            <tr key={`r-${row.si}-${row.ii}`}><td style={{ ...cell, textAlign: "center" }}>{row.ii + 1}</td><td style={cell}>{row.item.text}</td><td style={{ ...cell, textAlign: "center" }}>{row.item.max}</td><td style={{ ...cell, textAlign: "center", fontWeight: 700 }}>{v.scores[key(row.si, row.ii)] ?? "—"}</td></tr>,
          ];
        })}
      </tbody>
    </table>;
  };
  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <style>{`
        .vp{box-sizing:border-box;width:210mm;margin-inline:auto;color:var(--print-ink);font-size:8.5pt;background:var(--print-paper);padding:8mm}
        .vp-page{box-sizing:border-box;width:194mm;height:258mm;background:var(--print-paper);position:relative;display:flex;flex-direction:column;overflow:hidden}
        .vp-growth{flex:1 0 auto;display:flex;flex-direction:column}
        .vp-growth>.vp-scores{flex:1 0 auto}
        .vp table{width:100%;border-collapse:collapse;table-layout:fixed}
        .vp th{background:var(--royal-100);color:var(--royal-700);font-weight:800}
        .vp-scores td,.vp-scores th{line-height:1.25;padding:2px 5px!important}
        .vp-scores tbody tr:nth-child(even) td{background:var(--royal-100)}
        .vp-line{border-bottom:1px dotted var(--border);height:5mm}
        .vp-sig{flex:0 0 auto;margin-top:6mm!important;padding-top:3mm;border-top:1px solid var(--royal-500);color:var(--royal-700)}
        @media print{@page{size:A4 portrait;margin:10mm}
          html,body,.min-h-screen{background:var(--print-paper)!important}
          body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
          .no-print{display:none!important}
          .vp{width:auto!important;margin:0!important;padding:0!important;box-shadow:none!important}
          .p-3,.sm\\:p-6{padding:0!important}
          .vp-page{width:100%;break-after:avoid;page-break-after:avoid}
          .vp tr{break-inside:avoid}}
      `}</style>
      <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-2 px-4">
          <button onClick={onClose} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary" aria-label="إغلاق"><X className="h-5 w-5" /></button>
          <span className="text-sm font-medium">معاينة الزيارة</span>
          <button onClick={() => safePrint(`visit:${v.id}`)} className="ms-auto inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-primary"><FileDown className="h-4 w-4" /> تصدير PDF</button>
          <button onClick={() => safePrint(`visit:${v.id}`)} className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"><Printer className="h-4 w-4" /> طباعة</button>
        </div>
      </header>
      <p className="no-print mx-auto max-w-3xl px-4 pt-3 text-center text-xs text-muted-foreground">للتصدير PDF اختر «حفظ بتنسيق PDF» في نافذة الطباعة.</p>
      <div className="p-3 sm:p-6 overflow-x-auto">
        <div className="vp shadow-sm">
          <section ref={pageRef} className="vp-page" style={{ fontSize: `${fs}pt` }}>
            <PrintHeader title={t.title || "استمارة الزيارة الصفية"} />
            <table style={{ marginBottom: 5 }}>
            <tbody>
              <tr><td style={cell}><b>المعلم:</b> {teacher}</td><td style={cell}><b>الصف والفصل:</b> {classLabel(v.grade, v.section)}</td><td style={cell}><b>التاريخ:</b> {hDate(v.visit_date)} — {gDate(v.visit_date)}</td></tr>
              <tr><td style={cell}><b>المادة:</b> {v.subject || "—"}</td><td style={cell} colSpan={2}><b>الموضوع:</b> {v.topic || "—"}</td></tr>
              <tr><td style={cell}><b>عدد الطلاب:</b> {total ?? "—"}</td><td style={cell}><b>الحاضرون:</b> {present ?? "—"}</td><td style={cell}><b>الغائبون:</b> {absent ?? "—"}</td></tr>
              {extra.length > 0 && <tr><td style={cell} colSpan={3}>{extra.map(([k, x]) => <span key={k} style={{ marginInlineEnd: 16 }}><b>{k}:</b> {x}</span>)}</td></tr>}
            </tbody>
            </table>
            <div className="vp-growth"><ScoreTable pageRows={rows} /></div>
            <table style={{ marginTop: 5 }}><tbody><tr><td style={{ ...cell, fontWeight: 800, background: "var(--royal-100)" }} colSpan={2}>الإجمالي</td><td style={{ ...cell, textAlign: "center", fontWeight: 800 }}>{c.max}</td><td style={{ ...cell, textAlign: "center", fontWeight: 800 }}>{c.total} ({c.pct}٪ — {grade(c.pct)})</td></tr></tbody></table>
          {(() => {
            const text = (v.notes ?? "").trim();
            return <table style={{ marginTop: 5 }}>
              <tbody>
                <tr><td style={{ ...cell, padding: "2px 5px", fontWeight: 800, background: "var(--royal-100)", color: "var(--royal-700)" }}>الملاحظات والتوصيات</td></tr>
                <tr><td style={{ ...cell, padding: "4px 6px" }}>
                  {text ? <div style={{ whiteSpace: "pre-wrap" }}>{text}</div> : null}
                  {Array.from({ length: text ? 2 : 8 }, (_, i) => <div key={i} className="vp-line" />)}
                </td></tr>
              </tbody>
            </table>;
          })()}
          <div className="vp-sig" style={{ display: "flex", justifyContent: "space-between", marginTop: 18, fontWeight: 700 }}>
            <span>توقيع المعلم: ....................</span><span>مدير المدرسة: ....................</span>
          </div>
          </section>
        </div>
      </div>
    </div>
  );
}
