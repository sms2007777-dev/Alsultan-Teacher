import { ServiceTile } from "@/components/record-presentation";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { SchoolPlanPdf } from "@/components/school-plan-pdf";
import { MyPlanExecution, PlanEvidence } from "@/components/plan-execution";
import { assignPlanItem, planPersonKey, planSelectedPerson, usesUploadedEditor, type PlanPerson, type PlanTask } from "@/lib/plan-execution";
import type { SchoolPlanItem } from "@/lib/school-plan-import";
import { Button } from "@/components/ui/button";
import { ArrowRight, Check, CheckCircle2, ClipboardList, FileText, Printer, ChevronLeft, Eye, FileUp, Loader2, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { IconPlans } from "@/components/sultan-icons";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { AcademicWeeklyPlan, type WeeklyData } from "@/components/academic-weekly-plan";
import { ResultImprovementPlan, blankResultData } from "@/components/result-improvement-plan";
import { ReportsCenterPage } from "./reports-center";
import { useServerFn } from "@tanstack/react-start";
import { canManagePerformanceTools } from "@/lib/performance-access.functions";
import { PerformanceReports } from "@/components/performance-reports";

export const Route = createFileRoute("/_authenticated/plans")({
  beforeLoad: async ({ context }) => {
    if (context.isAdmin) return { myCats: null as string[] | null, hasAdminFollowup: true };
    const { data } = await supabase.rpc("my_plan_categories");
    const myCats = (data as string[] | null) ?? [];
    const { data: tasks } = await supabase.rpc("my_plan_execution_tasks");
    const { data: codes } = await supabase.rpc("my_followup_codes");
    const hasAdminFollowup = Array.isArray(codes) && codes.length > 0;
    return { myCats, hasAdminFollowup };
  },
  head: () => ({
    meta: [
      { title: "الخطط والمتابعة والتقارير | منصة السلطان المدرسية" },
      { name: "description", content: "خطط المدرسة وبنودها ومتابعة إنجازها ومركز التقارير المدرسية الموثقة." },
      { property: "og:title", content: "الخطط والمتابعة والتقارير | منصة السلطان المدرسية" },
      { property: "og:description", content: "رفع الخطط ومتابعة إنجاز بنودها وإنشاء تقارير موثقة بالصور والإحصاءات." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PlansPage,
});

type Status = "done" | "progress" | "not";
type Item = SchoolPlanItem;
type Plan = { id: string; category: string; title: string; file_path: string | null; file_name: string; items: Item[]; created_at: string; updated_at: string; uploaded_plan?: boolean; weekly_data?: unknown; result_data?: unknown };

const CATS: { code: string; name: string; multi?: boolean; hint?: string }[] = [
  { code: "principal", name: "خطة مدير المدرسة" },
  { code: "improvement", name: "خطط التحسين", multi: true, hint: "خطة التحسين وخطة تحسين نواتج التعلم (نافس)" },
  { code: "operational", name: "الخطة التشغيلية", multi: true, hint: "الخطة التشغيلية للمدرسة: الأهداف والمبادرات ونواتج التعلم" },
  { code: "academic", name: "خطة وكيل الشؤون التعليمية" },
  { code: "students", name: "خطة وكيل شؤون الطلاب" },
  { code: "school", name: "خطة وكيل الشؤون المدرسية" },
  { code: "counselor", name: "خطة الموجه الطلابي" },
  { code: "activity", name: "خطة رائد النشاط" },
  { code: "health", name: "خطة الموجه الصحي" },
  { code: "safety", name: "خطة الأمن والسلامة" },
  { code: "other", name: "خطط أخرى", multi: true, hint: "عدد غير محدود مع عنوان قابل للتعديل" },
];
const ST: Record<Status, { label: string; dot: string; on: string }> = {
  done: { label: "منجز", dot: "bg-success", on: "border-success bg-success/15 text-success" },
  progress: { label: "جاري المتابعة", dot: "bg-gold", on: "border-gold bg-gold/15 text-gold" },
  not: { label: "غير منجز", dot: "bg-destructive", on: "border-destructive bg-destructive/15 text-destructive" },
};
const ad = (n: number) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));
const isEmptyPlan = (p: Plan) => { const r = p.result_data as { criteria?: unknown[]; gaps?: unknown[] } | null | undefined; return !p.items.length && !p.file_path && !(r?.criteria?.length || r?.gaps?.length); };
async function deletePlanRow(p: Plan) {
  if (!isEmptyPlan(p) && !confirm(`الخطة «${p.title || "بدون عنوان"}» تحتوي على بنود أو ملف أو بيانات متابعة.\nهل تريد حذفها نهائيًا؟ لا يمكن التراجع.`)) return false;
  const paths = [p.file_path, ...p.items.flatMap((i) => (i.attachments ?? []).map((a) => a.path))].filter((v): v is string => !!v);
  if (paths.length) { const removed = await supabase.storage.from("school-plans").remove(paths); if (removed.error) { toast.error("تعذّر حذف مرفقات الخطة؛ لم تُحذف الخطة"); return false; } }
  const { error } = await supabase.from("school_plans").delete().eq("id", p.id);
  if (error) { toast.error("تعذّر الحذف"); return false; }
  toast.success("حُذفت الخطة"); return true;
}
const pct = (items: Item[]) => items.length ? Math.round(items.reduce((a, i) => a + (i.status === "done" ? 100 : i.status === "progress" ? 50 : 0), 0) / items.length) : 0;

function PlansPage() {
  const { myCats, hasAdminFollowup, isAdmin, user } = Route.useRouteContext();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [cat, setCat] = useState<string | null>(null);
  const [showMine, setShowMine] = useState(false);
  const [group, setGroup] = useState<null | "plans" | "follow" | "reports">(null);
  const [showReports, setShowReports] = useState(false);
  const [showPerformanceReports, setShowPerformanceReports] = useState(false);
  const [canTools, setCanTools] = useState(false);
  const [reportName, setReportName] = useState("");
  const fetchTools = useServerFn(canManagePerformanceTools);
  useEffect(() => { void fetchTools().then(async (allowed) => {
    setCanTools(allowed);
    if (!allowed) return;
    const [t, s, p, cv] = await Promise.all([
      supabase.from("teachers").select("full_name").eq("user_id", user.id).maybeSingle(),
      supabase.from("staff").select("full_name").eq("user_id", user.id).maybeSingle(),
      supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
      supabase.from("perf_cv").select("data").eq("user_id", user.id).maybeSingle(),
    ]);
    const saved = cv.data?.data as { display_name?: string } | null;
    setReportName(saved?.display_name || t.data?.full_name || s.data?.full_name || p.data?.display_name || "");
  }).catch(() => setCanTools(false)); }, [user.id]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<PlanTask[]>([]);

  const load = async () => {
    const [{ data, error }, taskResult] = await Promise.all([supabase.from("school_plans").select("*").eq("plan_kind", "plan").order("created_at"), supabase.rpc("my_plan_execution_tasks")]);
    if (taskResult.error) toast.error("تعذّر تحميل مسؤوليات التنفيذ");
    setTasks((taskResult.data ?? []) as unknown as PlanTask[]);
    if (error) toast.error("تعذّر تحميل الخطط");
    setPlans((data ?? []).map((p) => ({ ...p, items: (p.items as unknown as Item[]) ?? [] })));
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const create = async (category: string, title: string, fromResult = false) => {
    const { data, error } = await supabase.from("school_plans").insert({ category, title, ...(fromResult ? { result_data: blankResultData() as never } : {}) }).select("*").single();
    if (error || !data) { toast.error("تعذّر إنشاء الخطة"); return null; }
    const p = { ...data, items: [] as Item[] };
    setPlans((l) => [...l, p]);
    return p;
  };

  const [importing, setImporting] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [uploadCategory, setUploadCategory] = useState(myCats?.[0] ?? "operational");
  const importNew = async (f: File, category: string) => {
    if (f.type !== "application/pdf") { toast.error("ارفع ملف PDF فقط"); return; }
    setImporting(true);
    const p = await create(category, f.name.replace(/\.pdf$/i, ""));
    setImporting(false);
    if (p) { setPlans((list) => list.map((row) => row.id === p.id ? { ...row, uploaded_plan: true } : row)); setCat(category); setImportFile(f); setOpenId(p.id); }
  };
  const importReady = (f: File) => importNew(f, cat || "improvement");

  const openCat = async (c: (typeof CATS)[number]) => {
    if (c.multi || plans.filter((p) => p.category === c.code).length > 1 || plans.some((p) => p.category === c.code && p.uploaded_plan)) { setCat(c.code); return; }
    const p = plans.find((x) => x.category === c.code) ?? await create(c.code, c.name);
    if (p) { setCat(c.code); setOpenId(p.id); }
  };

  const current = plans.find((p) => p.id === openId);
  const catInfo = CATS.find((c) => c.code === cat);
  // غير المشرف يرى خطة وظيفته فقط
  const visibleCats = myCats ? CATS.filter((c) => myCats.includes(c.code)) : CATS;
  const mine = !!myCats;

  if (current && !usesUploadedEditor(current, !!importFile) && (current.category === "academic" || current.category === "school" || current.category === "students")) return <AcademicWeeklyPlan key={current.id} plan={current} variant={current.category === "school" ? "school" : current.category === "students" ? "students" : "academic"}
    onBack={() => { setOpenId(null); setCat(null); }}
    onSaved={(data: WeeklyData) => setPlans((list) => list.map((p) => p.id === current.id ? { ...p, weekly_data: data } : p))} />;

  if (current?.result_data && !usesUploadedEditor(current, !!importFile)) return <ResultImprovementPlan key={current.id} plan={current} onBack={() => setOpenId(null)}
    onSaved={(data, items) => setPlans((l) => l.map((p) => p.id === current.id ? { ...p, result_data: data, items: items as Item[] } : p))} />;

  if (current) return <PlanEditor key={current.id} plan={current} multi={!!catInfo?.multi || !!current.uploaded_plan} initialFile={importFile}
    onInitialUsed={() => setImportFile(null)}
    onBack={() => { setOpenId(null); if (!catInfo?.multi && !current.uploaded_plan && plans.filter((p) => p.category === current.category).length < 2) setCat(null); }}
    onSaved={(p) => { setPlans((l) => l.map((x) => x.id === p.id ? p : x)); void load(); }}
    onDeleted={(id) => { setPlans((l) => l.filter((x) => x.id !== id)); setOpenId(null); void load(); }} />;

  return (
    <div dir="rtl" className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="mb-6 flex min-w-0 items-center gap-3">
        {cat || showMine || showReports || showPerformanceReports || group
          ? <button onClick={() => { if (cat || showMine || showReports || showPerformanceReports) { setCat(null); setShowMine(false); setShowReports(false); setShowPerformanceReports(false); } else setGroup(null); }} className="rounded-lg border border-border p-2 hover:border-primary" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></button>
          : <Link to="/dashboard" className="rounded-lg border border-border p-2 hover:border-primary" aria-label="الرئيسية"><ArrowRight className="h-4 w-4" /></Link>}
        <div className="section-nav-glyph h-11 w-11"><IconPlans className="h-6 w-6" /></div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold">{catInfo ? catInfo.name : showPerformanceReports ? "التقارير" : showReports ? "مركز التقارير المدرسية الذكية" : showMine ? "مسؤولياتي في تنفيذ الخطط" : group === "plans" ? "الخطط" : group === "follow" ? "المتابعة" : group === "reports" ? "التقارير" : "الخطط والمتابعة والتقارير"}</h1>
          <p className="text-xs text-muted-foreground">{catInfo?.hint ?? (showReports ? "تقارير موثقة بالصور والشواهد والإحصاءات من بيانات المنصة الفعلية" : mine ? "خطتك حسب وظيفتك في المدرسة" : "خطط المدرسة ومتابعة إنجاز بنودها")}</p>
        </div>
      </div>

      {showMine && !cat && !loading && <MyPlanExecution tasks={tasks} onSaved={() => void load()} />}
      {group === "plans" && !showMine && !showReports && !showPerformanceReports && !cat && !loading && (myCats === null || myCats.length > 0) && <div className="mb-5 flex flex-wrap items-center gap-2 border-b border-border pb-4"><span className="text-sm font-bold">رفع خطة جديدة</span><select aria-label="نوع الخطة الجديدة" value={uploadCategory} onChange={(e) => setUploadCategory(e.target.value)} className="h-10 rounded-md border border-input bg-background px-2 text-sm">{visibleCats.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select><Button asChild disabled={importing}><label className="cursor-pointer"><FileUp />رفع PDF<input type="file" hidden accept="application/pdf" disabled={importing} onChange={(e) => { const f = e.target.files?.[0]; if (f) void importNew(f, uploadCategory); e.target.value = ""; }} /></label></Button></div>}
      {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        : showPerformanceReports && canTools ? <PerformanceReports uid={user.id} name={reportName} />
        : showReports ? <ReportsCenterPage embedded isAdmin={isAdmin} userId={user.id} />
        : showMine ? null : !cat ? (
          <div className="space-y-5">
            {!group && <>
            {tasks.length > 0 && (<div className="function-grid">
              <ServiceTile asChild legacy><button onClick={() => setShowMine(true)} className="section-nav-card group min-h-0 p-4 text-right">
                <div className="section-nav-glyph h-10 w-10"><CheckCircle2 className="h-5 w-5" /></div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-extrabold leading-7">مسؤولياتي في تنفيذ الخطط</h3>
                  <p className="text-xs text-muted-foreground">{ad(tasks.length)} بند مسند إليك</p>
                </div>
                <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button></ServiceTile>
            </div>)}
            <div className="function-grid">
            <ServiceTile asChild legacy><button onClick={() => setGroup("plans")} className="section-nav-card group min-h-0 p-4 text-right">
              <div className="section-nav-glyph h-10 w-10"><IconPlans className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1"><h3 className="text-lg font-extrabold leading-7">الخطط</h3><p className="text-xs text-muted-foreground">جميع خطط المدرسة ورفعها</p></div>
              <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button></ServiceTile>
            <ServiceTile asChild legacy><button onClick={() => setGroup("follow")} className="section-nav-card group min-h-0 p-4 text-right">
              <div className="section-nav-glyph h-10 w-10"><ClipboardList className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1"><h3 className="text-lg font-extrabold leading-7">المتابعة</h3><p className="text-xs text-muted-foreground">متابعة الإنجاز والإداريين والموجه</p></div>
              <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button></ServiceTile>
            <ServiceTile asChild legacy><button onClick={() => setGroup("reports")} className="section-nav-card group min-h-0 p-4 text-right">
              <div className="section-nav-glyph h-10 w-10"><FileText className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1"><h3 className="text-lg font-extrabold leading-7">التقارير</h3><p className="text-xs text-muted-foreground">مركز التقارير والتقرير الأسبوعي ونافس وقياس الأثر</p></div>
              <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button></ServiceTile>
            </div>
            </>}
            {group === "follow" && <div className="function-grid">
            {!mine && (
              <ServiceTile asChild legacy><Link to="/plans/delivery" className="section-nav-card group min-h-0 p-4 text-right">
                <div className="section-nav-glyph h-10 w-10"><ClipboardList className="h-5 w-5" /></div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-extrabold leading-7">متابعة الإنجاز والتسليم</h3>
                  <p className="text-xs text-muted-foreground">حالة جميع المستخدمين لكل بند ونسبة الإنجاز</p>
                </div>
                <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link></ServiceTile>
            )}
            {hasAdminFollowup && <ServiceTile asChild legacy><Button asChild variant="ghost" className="section-nav-card h-auto justify-start whitespace-normal p-4 text-right"><Link to="/admin-followup"><ClipboardList className="section-nav-glyph h-6 w-6" /><span className="flex-1 text-lg font-extrabold">متابعة الإداريين</span><ChevronLeft className="h-4 w-4" /></Link></Button></ServiceTile>}
            {(!mine || myCats?.some((c) => c === "counselor" || c === "health")) && <ServiceTile asChild legacy><Button asChild variant="ghost" className="section-nav-card h-auto justify-start whitespace-normal p-4 text-right"><Link to="/plans/mentor-programs"><ClipboardList className="section-nav-glyph h-6 w-6" /><span className="min-w-0 flex-1"><span className="block text-lg font-extrabold">متابعة الموجه الطلابي والصحي</span><span className="mt-1 block text-xs font-normal text-muted-foreground">برامج نور · موعد وحالة التنفيذ</span></span><ChevronLeft className="h-4 w-4" /></Link></Button></ServiceTile>}
            </div>}
            {group === "reports" && <div className="function-grid">
            <ServiceTile asChild legacy><button onClick={() => setShowReports(true)} className="section-nav-card group min-h-0 p-4 text-right">
              <div className="section-nav-glyph h-10 w-10"><FileText className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-extrabold leading-7">مركز التقارير المدرسية الذكية</h3>
                <p className="text-xs text-muted-foreground">تقارير موثقة بالصور والشواهد والإحصاءات من بيانات المنصة</p>
              </div>
              <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button></ServiceTile>
            {isAdmin && <ServiceTile asChild legacy><Button asChild variant="ghost" className="section-nav-card h-auto justify-start whitespace-normal p-4 text-right"><Link to="/plans/principal-weekly"><span className="section-nav-glyph"><FileText /></span><span className="min-w-0 flex-1"><span className="block text-lg font-extrabold">التقرير الأسبوعي للمدير</span><span className="mt-1 block text-xs font-normal text-muted-foreground">الأرشيف الأسبوعي · ملخصات المتابعة</span></span></Link></Button></ServiceTile>}
            {canTools && <>
              <ServiceTile asChild legacy><button onClick={() => setShowPerformanceReports(true)} className="section-nav-card p-4 text-right"><span className="section-nav-glyph"><FileText /></span><span className="text-lg font-extrabold">التقارير</span></button></ServiceTile>
              <ServiceTile asChild legacy><Link to="/performance/impact" className="section-nav-card p-4 text-right"><span className="section-nav-glyph"><FileText /></span><span className="text-lg font-extrabold">أداة قياس الأثر</span></Link></ServiceTile>
              <ServiceTile asChild legacy><Link to="/performance/nafes" className="section-nav-card p-4 text-right"><span className="section-nav-glyph"><FileText /></span><span className="text-lg font-extrabold">شواهد نافس</span></Link></ServiceTile>
            </>}
            </div>}
            {group === "plans" && <div className="function-grid">
            {visibleCats.map((c) => {
              const list = plans.filter((p) => p.category === c.code);
              const items = list.flatMap((p) => p.items);
              return (
                <ServiceTile asChild legacy key={c.code}><button key={c.code} onClick={() => void openCat(c)} className="section-nav-card group min-h-0 p-4 text-right">
                  <div className="section-nav-glyph h-10 w-10"><IconPlans className="h-5 w-5" /></div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-extrabold leading-7">{c.name}</h3>
                    <p className="text-xs text-muted-foreground">
                      {c.multi ? `${ad(list.length)} خطة · ` : ""}{ad(items.length)} بند{items.length ? ` · إنجاز ${ad(pct(items))}٪` : ""}
                    </p>
                  </div>
                  <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button></ServiceTile>
              );
            })}
            </div>}
          </div>
        ) : catInfo ? (
          <MultiList cat={catInfo} plans={plans.filter((p) => p.category === cat)} onOpen={setOpenId} importing={importing} onImport={(f) => void importReady(f)}
            onDelete={async (p) => { if (await deletePlanRow(p)) setPlans((l) => l.filter((x) => x.id !== p.id)); }}
            onCreate={async (t, r) => { const p = await create(cat, t, r); if (p) setOpenId(p.id); }} />
        ) : null}
    </div>
  );
}

function MultiList({ cat, plans, onOpen, onCreate, onImport, onDelete, importing }: { cat: (typeof CATS)[number]; plans: Plan[]; onOpen: (id: string) => void; onCreate: (t: string, fromResult?: boolean) => void; onImport: (f: File) => void; onDelete: (p: Plan) => void; importing: boolean }) {
  const [title, setTitle] = useState("");
  const presets = cat.code === "improvement" ? ["خطة التحسين", "خطة تحسين نواتج التعلم (نافس)"] : cat.code === "operational" ? ["الخطة التشغيلية للعام الدراسي 1448هـ"] : [];
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="mb-2 text-sm font-bold">إضافة خطة جديدة</div>
        {presets.length > 0 && <div className="mb-2 flex flex-wrap gap-2">{presets.map((p) => (
          <button key={p} onClick={() => onCreate(p)} className="inline-flex items-center gap-1 rounded-lg border border-primary/40 px-3 py-1.5 text-sm text-primary hover:bg-primary/10"><Plus className="h-4 w-4" />{p}</button>
        ))}</div>}
        {cat.code === "improvement" && <button onClick={() => onCreate("خطة تحسين من نتيجة", true)} className="mb-3 flex w-full items-center gap-3 rounded-xl border border-gold/60 bg-gold/10 p-3 text-right hover:bg-gold/15">
          <FileUp className="h-6 w-6 shrink-0 text-gold" />
          <span><b className="block text-sm">خطة تحسين من نتيجة (PDF)</b><span className="text-xs text-muted-foreground">ارفع نتيجة التقويم المدرسي أو أي نتيجة، فتُشخَّص وتُبنى لها خطة تحسين مبدعة مع قياس الأثر</span></span>
        </button>}
        {<label className={`mb-3 flex w-full cursor-pointer items-center gap-3 rounded-xl border border-primary/50 bg-primary/5 p-3 text-right hover:bg-primary/10 ${importing ? "pointer-events-none opacity-60" : ""}`}>
          {importing ? <Loader2 className="h-6 w-6 shrink-0 animate-spin text-primary" /> : <FileUp className="h-6 w-6 shrink-0 text-primary" />}
          <span><b className="block text-sm">{importing ? "جارٍ قراءة الخطة واستخراج برامجها…" : "رفع خطة جاهزة (PDF)"}</b><span className="text-xs text-muted-foreground">استخراج البنود واستمارة المتابعة للمراجعة قبل الحفظ</span></span>
          <input type="file" accept="application/pdf" className="hidden" disabled={importing} onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ""; }} />
        </label>}
        <div className="flex gap-2">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان الخطة" className="h-10 flex-1 rounded-lg border border-input bg-background px-3 text-sm" />
          <button disabled={!title.trim()} onClick={() => { onCreate(title.trim()); setTitle(""); }} className="inline-flex items-center gap-1 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50"><Plus className="h-4 w-4" />إضافة</button>
        </div>
      </div>
      {plans.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">لا توجد خطط بعد.</p> : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {plans.map((p) => (
            <div key={p.id} className="relative">
            <ServiceTile asChild legacy><button onClick={() => onOpen(p.id)} className="section-nav-card group min-h-0 w-full p-4 pl-12 text-right">
              <div className="section-nav-glyph h-10 w-10"><IconPlans className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-extrabold">{p.title || "بدون عنوان"}</h3>
                <p className="text-xs text-muted-foreground">{ad(p.items.length)} بند · إنجاز {ad(pct(p.items))}٪{p.file_name ? " · مرفق PDF" : ""}</p>
              </div>
              <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button></ServiceTile>
            <button onClick={() => onDelete(p)} className="absolute left-2 top-2 rounded-md border border-border bg-card p-1.5 text-destructive hover:border-destructive" aria-label="حذف الخطة" title={isEmptyPlan(p) ? "حذف الخطة الفارغة" : "حذف الخطة"}><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PlanEditor({ plan, multi, onBack, onSaved, onDeleted, initialFile, onInitialUsed }: { plan: Plan; multi: boolean; initialFile: File | null; onInitialUsed: () => void; onBack: () => void; onSaved: (p: Plan) => void; onDeleted: (id: string) => void }) {
  const [title, setTitle] = useState(plan.title);
  const [items, setItems] = useState<Item[]>(plan.items);
  const [file, setFile] = useState({ path: plan.file_path, name: plan.file_name });
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [people, setPeople] = useState<PlanPerson[]>([]);
  useEffect(() => { void supabase.rpc("platform_people_directory", { _category: plan.category }).then(({ data, error }) => { if (error) toast.error("تعذّر تحميل قائمة المسؤولين"); else setPeople(data ?? []); }); }, [plan.category]);
  const dirty = !!pendingFile || title !== plan.title || JSON.stringify(items) !== JSON.stringify(plan.items);

  const counts = useMemo(() => ({
    done: items.filter((i) => i.status === "done").length,
    progress: items.filter((i) => i.status === "progress").length,
    not: items.filter((i) => i.status === "not").length,
  }), [items]);

  const save = async () => {
    if (uploading || !title.trim()) return;
    setSaving(true);
    let nextFile = file;
    let uploadedPath: string | null = null;
    try {
      if (pendingFile) {
        uploadedPath = `${plan.id}/${crypto.randomUUID()}.pdf`;
        const { error } = await supabase.storage.from("school-plans").upload(uploadedPath, pendingFile, { contentType: "application/pdf" });
        if (error) throw new Error("تعذّر رفع الملف؛ بقي الملف السابق محفوظًا.");
        nextFile = { path: uploadedPath, name: pendingFile.name };
      }
      const { data, error } = await supabase.rpc("save_school_plan_items", { _plan: plan.id, _expected: plan.updated_at, _title: title.trim(), _items: items as never, _file_path: nextFile.path ?? "", _file_name: nextFile.name, _uploaded: !!pendingFile });
      if (error || !data) throw new Error(error?.message ?? "تعذّر الحفظ؛ لم يُحذف الملف السابق.");
      setFile(nextFile); setPendingFile(null);
      onSaved({ ...plan, ...data, items, file_path: nextFile.path || null });
      if (uploadedPath && file.path && uploadedPath !== file.path) {
        const removed = await supabase.storage.from("school-plans").remove([file.path]);
        if (removed.error) toast.warning("حُفظت الخطة، وتعذّر تنظيف نسخة الملف السابقة.");
      }
      toast.success("حُفظت البنود واستمارة المتابعة");
    } catch (error) {
      if (uploadedPath) await supabase.storage.from("school-plans").remove([uploadedPath]);
      toast.error(error instanceof Error ? error.message : "تعذّر الحفظ");
    } finally { setSaving(false); }
  };

  const addItems = () => {
    const lines = draft.split("\n").map((l) => l.replace(/^[\s\d\u0660-\u0669\-–•.)(]+/, "").trim()).filter(Boolean);
    if (!lines.length) return;
    setItems((l) => [...l, ...lines.map((text) => ({ id: crypto.randomUUID(), text, status: null }))]);
    setDraft("");
  };


  const viewFile = async () => {
    if (!file.path) return;
    const w = window.open("", "_blank");
    const { data } = await supabase.storage.from("school-plans").createSignedUrl(file.path, 600);
    if (data?.signedUrl) { if (w) w.location.href = data.signedUrl; else window.location.href = data.signedUrl; } else { w?.close(); toast.error("تعذّر فتح الملف"); }
  };

  const remove = async () => {
    if (await deletePlanRow({ ...plan, items, file_path: file.path })) onDeleted(plan.id);
  };
  const [view, setView] = useState<"items" | "follow">("items");
  const setF = (id: string, patch: Partial<Item>) => setItems((l) => l.map((x) => x.id === id ? { ...x, ...patch } : x));
  const hijri = (d?: string) => d ? new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00")) : "";

  const back = () => { if (dirty && !confirm("لديك تعديلات غير محفوظة. الخروج دون حفظ؟")) return; onBack(); };

  return (<>
    <style>{`@media print{@page{size:A4 portrait;margin:10mm}.plan-screen{display:none!important}.plan-print{display:block!important;background:var(--print-paper);color:var(--print-ink)}
      .plan-print table{width:100%;border-collapse:collapse;font-size:10pt}.plan-print th,.plan-print td{border:1px solid var(--print-rule);padding:4px 6px;text-align:right}
      .plan-print th{background:var(--royal-100)!important;color:var(--royal-700);-webkit-print-color-adjust:exact;print-color-adjust:exact}.plan-print tr{break-inside:avoid}.plan-print thead{display:table-header-group}}`}</style>
    {view === "follow" ? <section className="plan-print hidden" dir="rtl">
      <PrintHeader title={`استمارة متابعة تنفيذ ${title || plan.title}`} sub={`${title || plan.title} · عدد البرامج: ${ad(items.length)} · نسبة الإنجاز: ${ad(pct(items))}٪`} />
      <table><thead><tr><th style={{ width: "4%", textAlign: "center" }}>م</th><th style={{ width: "21%" }}>البرنامج / الإجراء</th><th style={{ width: "10%" }}>المسؤول</th><th style={{ width: "8%" }}>الفئة المستهدفة</th><th style={{ width: "9%" }}>الموعد</th><th style={{ width: "9%" }}>تاريخ التنفيذ</th><th style={{ width: "8%", textAlign: "center" }}>الحالة</th><th style={{ width: "5%", textAlign: "center" }}>النسبة</th><th style={{ width: "10%" }}>الشاهد</th><th>ملاحظات</th></tr></thead>
        <tbody>{items.map((it, i) => <tr key={it.id}><td style={{ textAlign: "center" }}>{ad(i + 1)}</td><td>{it.text}{it.indicator ? <div style={{ fontSize: "8.5pt", color: "var(--print-rule)" }}>المؤشر: {it.indicator}</div> : null}</td><td>{it.owner}</td><td>{it.target_group}</td><td>{it.due}</td><td>{hijri(it.done_on)}</td><td style={{ textAlign: "center", fontWeight: 700 }}>{it.status ? ST[it.status].label : "—"}</td><td style={{ textAlign: "center" }}>{it.progress != null ? `${ad(it.progress)}٪` : ""}</td><td>{[it.evidence, ...(it.attachments ?? []).map((a) => a.name)].filter(Boolean).join(" · ")}</td><td>{it.note}</td></tr>)}</tbody></table>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: "12mm", fontWeight: 700, color: "var(--royal-700)" }}><span>مسؤول المتابعة: ....................</span><span>مدير المدرسة: ....................</span></div>
    </section> : <section className="plan-print hidden" dir="rtl">
      <PrintHeader title={title || plan.title} sub={`عدد البنود: ${ad(items.length)} · منجز: ${ad(counts.done)} · جاري المتابعة: ${ad(counts.progress)} · غير منجز: ${ad(counts.not)} · نسبة الإنجاز: ${ad(pct(items))}٪`} />
      <table><thead><tr><th style={{ width: "7%", textAlign: "center" }}>م</th><th>البند</th><th style={{ width: "18%", textAlign: "center" }}>حالة الإنجاز</th></tr></thead>
        <tbody>{items.map((it, i) => <tr key={it.id}><td style={{ textAlign: "center" }}>{ad(i + 1)}</td><td>{it.text}</td><td style={{ textAlign: "center", fontWeight: 700 }}>{it.status ? ST[it.status].label : "—"}</td></tr>)}</tbody></table>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: "12mm", fontWeight: 700, color: "var(--royal-700)" }}><span>المسؤول عن الخطة: ....................</span><span>مدير المدرسة: ....................</span></div>
    </section>}
    <div dir="rtl" className="plan-screen mx-auto max-w-4xl px-4 py-6 pb-28 sm:px-6">
      <div className="mb-5 flex items-center gap-3">
        <button onClick={back} className="rounded-lg border border-border p-2 hover:border-primary" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></button>
        {multi
          ? <input value={title} onChange={(e) => setTitle(e.target.value)} className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-lg font-extrabold" aria-label="عنوان الخطة" />
          : <h1 className="flex-1 text-2xl font-extrabold">{plan.title}</h1>}
        <button onClick={() => printPage()} disabled={!items.length} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-sm text-primary hover:border-primary disabled:opacity-50"><Printer className="h-4 w-4" />طباعة</button>
        {multi && <button onClick={() => void remove()} className="rounded-lg border border-border p-2 text-destructive hover:border-destructive" aria-label="حذف الخطة"><Trash2 className="h-4 w-4" /></button>}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-3 text-center"><div className="text-2xl font-extrabold text-primary">{ad(pct(items))}٪</div><div className="text-xs text-muted-foreground">نسبة الإنجاز</div></div>
        {(Object.keys(ST) as Status[]).map((s) => (
          <div key={s} className="rounded-xl border border-border bg-card p-3 text-center"><div className="text-2xl font-extrabold">{ad(counts[s])}</div><div className="flex items-center justify-center gap-1 text-xs text-muted-foreground"><span className={`h-2 w-2 rounded-full ${ST[s].dot}`} />{ST[s].label}</div></div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
        <FileUp className="h-5 w-5 text-primary" />
        <span className="min-w-0 flex-1 truncate text-sm">{file.name || "لم يُرفع ملف PDF بعد"}</span>
        {file.path && <button onClick={() => void viewFile()} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-sm hover:border-primary"><Eye className="h-4 w-4" />عرض</button>}
        <SchoolPlanPdf planId={plan.id} items={items} savedPath={file.path} onBusy={setUploading} initialFile={initialFile} onInitialUsed={onInitialUsed} onReviewed={(rows, f) => { setItems(rows); if (f) setPendingFile(f); }} />
        {pendingFile && <span className="w-full text-xs text-primary">{pendingFile.name} · بانتظار حفظ البنود والملف</span>}
      </div>

      {<div className="mb-4 flex flex-wrap gap-2">
        <button onClick={() => setView("items")} className={`rounded-lg border px-3 py-1.5 text-sm ${view === "items" ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>بنود الخطة</button>
        <button onClick={() => setView("follow")} className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm ${view === "follow" ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}><ClipboardList className="h-4 w-4" />استمارة متابعة التنفيذ</button>

      </div>}

      {view === "follow" ? (items.length ? <div className="space-y-3">
        {items.map((it, idx) => (
          <div key={it.id} className="rounded-xl border border-border bg-card p-3">
            <div className="mb-2 flex items-start gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{ad(idx + 1)}</span><p className="flex-1 text-sm font-bold leading-6">{it.text}</p></div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label className="text-xs">مسؤول التنفيذ<select aria-label={`مسؤول تنفيذ البند ${idx + 1}`} value={planSelectedPerson(it, people)} onChange={(e) => setF(it.id, assignPlanItem(it, e.target.value, people))} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-sm"><option value="">اختر من مستخدمي ومنسوبي المنصة</option>{people.map((p) => <option key={planPersonKey(p)} value={planPersonKey(p)}>{p.full_name} — {p.job_title}</option>)}</select>{!it.assignee_id && it.owner && <span className="mt-1 block text-muted-foreground">الوارد بالملف: {it.owner}</span>}</label>
              <label className="text-xs">الفئة المستهدفة<input value={it.target_group ?? ""} onChange={(e) => setF(it.id, { target_group: e.target.value })} maxLength={200} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm" /></label>
              <label className="text-xs">الموعد المخطط<input value={it.due ?? ""} onChange={(e) => setF(it.id, { due: e.target.value })} maxLength={150} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm" /></label>
              <label className="text-xs">تاريخ التنفيذ<input type="date" value={it.done_on ?? ""} onChange={(e) => setF(it.id, { done_on: e.target.value })} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm" /><span className="text-[11px] text-muted-foreground">{hijri(it.done_on)}</span></label>
              <label className="text-xs sm:col-span-3">مؤشر التحقق<input value={it.indicator ?? ""} onChange={(e) => setF(it.id, { indicator: e.target.value })} maxLength={400} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm" /></label>
              <label className="text-xs">نسبة التنفيذ ٪<input type="number" min={0} max={100} value={it.progress ?? ""} onChange={(e) => { const v = e.target.value === "" ? undefined : Math.max(0, Math.min(100, Number(e.target.value))); setF(it.id, { progress: v, status: v == null ? it.status : v >= 100 ? "done" : v > 0 ? "progress" : "not" }); }} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm" /></label>
              <label className="text-xs">الشاهد<input value={it.evidence ?? ""} onChange={(e) => setF(it.id, { evidence: e.target.value })} maxLength={300} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm" /></label>
              <label className="text-xs">ملاحظات<input value={it.note ?? ""} onChange={(e) => setF(it.id, { note: e.target.value })} maxLength={500} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm" /></label>
            </div>
            <div className="mt-3"><PlanEvidence planId={plan.id} item={it} onChange={(attachments) => setF(it.id, { attachments })} /></div>
            <div className="mt-2 flex flex-wrap gap-1.5">{(Object.keys(ST) as Status[]).map((s) => (
              <button key={s} onClick={() => setF(it.id, { status: it.status === s ? null : s, ...(s === "done" ? { progress: 100 } : {}) })} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${it.status === s ? ST[s].on + " font-bold" : "border-border text-muted-foreground"}`}><span className={`h-2 w-2 rounded-full ${ST[s].dot}`} />{ST[s].label}</button>
            ))}</div>
          </div>
        ))}
      </div> : <p className="py-10 text-center text-sm text-muted-foreground">أضف برامج الخطة أولًا من «بنود الخطة» لتظهر هنا للمتابعة.</p>) : <>
      {items.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold">تحديد الكل:</span>
          {(Object.keys(ST) as Status[]).map((s) => (
            <button key={s} onClick={() => setItems((l) => l.map((i) => ({ ...i, status: s })))} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm ${ST[s].on}`}><span className={`h-2 w-2 rounded-full ${ST[s].dot}`} />{ST[s].label}</button>
          ))}
          <button onClick={() => setItems((l) => l.map((i) => ({ ...i, status: null })))} className="rounded-lg border border-border px-3 py-1.5 text-sm text-muted-foreground">مسح الحالات</button>
        </div>
      )}

      <ol className="space-y-2">
        {items.map((it, idx) => (
          <li key={it.id} className="rounded-xl border border-border bg-card p-3">
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{ad(idx + 1)}</span>
              {editing === it.id ? (
                <textarea autoFocus defaultValue={it.text} rows={2} className="min-w-0 flex-1 rounded-lg border border-input bg-background p-2 text-sm"
                  onBlur={(e) => { const v = e.target.value.trim(); if (v) setItems((l) => l.map((x) => x.id === it.id ? { ...x, text: v } : x)); setEditing(null); }} />
              ) : <p className="min-w-0 flex-1 text-sm leading-6">{it.text}</p>}
              <button onClick={() => setEditing(editing === it.id ? null : it.id)} className="rounded-md p-1.5 text-muted-foreground hover:text-primary" aria-label="تعديل البند">{editing === it.id ? <Check className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}</button>
              <button onClick={() => setItems((l) => l.filter((x) => x.id !== it.id))} className="rounded-md p-1.5 text-muted-foreground hover:text-destructive" aria-label="حذف البند"><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 pr-8">
              <label className="mb-2 w-full text-xs">مسؤول التنفيذ<select aria-label={`مسؤول تنفيذ البند ${idx + 1}`} value={planSelectedPerson(it, people)} onChange={(e) => setF(it.id, assignPlanItem(it, e.target.value, people))} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-sm"><option value="">اختر من مستخدمي ومنسوبي المنصة</option>{people.map((p) => <option key={planPersonKey(p)} value={planPersonKey(p)}>{p.full_name} — {p.job_title}</option>)}</select>{!it.assignee_id && it.owner && <span className="text-muted-foreground">الوارد بالملف: {it.owner}</span>}</label>
              {(Object.keys(ST) as Status[]).map((s) => (
                <button key={s} onClick={() => setItems((l) => l.map((x) => x.id === it.id ? { ...x, status: x.status === s ? null : s } : x))}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors ${it.status === s ? ST[s].on + " font-bold" : "border-border text-muted-foreground hover:border-primary/40"}`}>
                  <span className={`h-2 w-2 rounded-full ${ST[s].dot}`} />{ST[s].label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-4 rounded-xl border border-dashed border-border bg-card p-3">
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} placeholder="اكتب بندًا جديدًا، أو الصق عدة بنود (كل سطر بند)" className="w-full rounded-lg border border-input bg-background p-2 text-sm" />
        <button onClick={addItems} disabled={!draft.trim()} className="mt-2 inline-flex items-center gap-1 rounded-lg border border-primary/40 px-3 py-1.5 text-sm text-primary hover:bg-primary/10 disabled:opacity-50"><Plus className="h-4 w-4" />إضافة البنود</button>
      </div>
      </>}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">{dirty ? "توجد تعديلات غير محفوظة" : "كل التعديلات محفوظة"}</span>
          <button onClick={() => void save()} disabled={!dirty || saving || uploading} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-5 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}حفظ
          </button>
        </div>
      </div>
    </div>
  </>);
}
