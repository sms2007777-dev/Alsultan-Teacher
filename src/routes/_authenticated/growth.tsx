import { ServiceTile } from "@/components/record-presentation";
import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { HeartHandshake, BadgeCheck, GraduationCap, ShieldCheck, Network, ArrowRight, ClipboardList, Copy, FileText, Loader2, Lock, Pencil, Plus, Printer, Save, Sparkles, Trash2, Unlock, Users, Wand2, X } from "lucide-react";
import { toast } from "sonner";
import { MyGrowth } from "@/components/self-views";
import { supabase } from "@/integrations/supabase/client";
import { IconGrowth } from "@/components/sultan-icons";
import { PrintHeader } from "@/components/print-header";
import { safePrint, printPage } from "@/lib/print";
import { PdPrograms } from "@/components/pd-programs";
import { PdAnnualTracker } from "@/components/pd-annual";
import { Plc } from "@/components/plc";
import { MandatoryCourses } from "@/components/mandatory-courses";
import { ProfessionalLicenses } from "@/components/professional-licenses";
import { VisitExchangePage } from "@/components/visit-exchange";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ar } from "@/lib/schedule-utils";
import { QUESTIONS_BY_AUDIENCE } from "@/lib/growth-questions";
import { initialGrowthPlan } from "@/lib/growth-plan-template";
import { AUD, ALL_AUDIENCES, type Audience } from "@/lib/survey-audiences";
import { analyzeGrowthResponse, analyzeGrowthSurvey, generateGrowthPlan, generateRoleGrowthSurvey, type OverallAnalysis, type PersonAnalysis, type PlanItem, type Question } from "@/lib/growth-ai.functions";

export const Route = createFileRoute("/_authenticated/growth")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher && !context.isStaff) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "النمو المهني | منصة السلطان المدرسية" },
      { name: "description", content: "استبيان الاحتياجات التدريبية للمعلمين والإداريين وتحليلها ذكيًا وبناء خطة النمو المهني." },
      { property: "og:title", content: "النمو المهني | منصة السلطان المدرسية" },
      { property: "og:description", content: "احتياجات تدريبية وتحليل ذكي وخطة نمو مهني للمدرسة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (Route.useRouteContext().isAdmin ? <GrowthPage /> : <MyGrowth />),
});

type Survey = { id: string; audience: string; title: string; intro: string; questions: Question[]; token: string; is_open: boolean; overall_analysis: OverallAnalysis | null };
type Resp = { id: string; survey_id: string; respondent_name: string; answers: Record<string, string | string[]>; analysis: PersonAnalysis | null; created_at: string };
type Plan = PlanItem & { id?: string };
type Tab = "surveys" | "responses" | "plan" | "cpd" | "plc" | "license" | "mandatory" | "exchange";
type PrintView = null | { kind: "person"; r: Resp } | { kind: "all"; s: Survey } | { kind: "plan" };

const PRI: Record<string, string> = { "عالية": "border-destructive/50 bg-destructive/10 text-destructive", "متوسطة": "border-gold/50 bg-gold/15 text-gold", "منخفضة": "border-status/50 bg-status/15 text-status" };
const COLS: { k: keyof PlanItem; label: string; w: number }[] = [
  { k: "task", label: "المهمة / النشاط", w: 22 }, { k: "activity_type", label: "نوع النشاط", w: 11 }, { k: "exec_date", label: "تاريخ التنفيذ", w: 10 },
  { k: "method", label: "أسلوب التنفيذ", w: 12 }, { k: "targets", label: "المستهدفون", w: 12 }, { k: "owner", label: "مسؤول التنفيذ", w: 12 }, { k: "indicator", label: "مؤشر تحقيق الهدف", w: 21 },
];
const ansText = (v: unknown) => (Array.isArray(v) ? v.join("، ") : String(v ?? "—")) || "—";

function GrowthPage() {
  const [tab, setTab] = useState<Tab>("surveys");
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [resps, setResps] = useState<Resp[]>([]);
  const [plan, setPlan] = useState<Plan[]>([]);
  const [planLoading, setPlanLoading] = useState(true);
  const [proposed, setProposed] = useState(false);
  const [editingItem, setEditingItem] = useState<{ index: number; row: Plan } | null>(null);
  const [sel, setSel] = useState<string>("");
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [print, setPrint] = useState<PrintView>(null);
  const [year, setYear] = useState("1448هـ");
  const anaOne = useServerFn(analyzeGrowthResponse);
  const anaAll = useServerFn(analyzeGrowthSurvey);
  const genPlan = useServerFn(generateGrowthPlan);
  const genRoleSurvey = useServerFn(generateRoleGrowthSurvey);

  async function load(refreshPlan = false) {
    const [s, r, p] = await Promise.all([
      supabase.from("pd_surveys").select("*").order("created_at"),
      supabase.from("pd_responses").select("*").order("created_at", { ascending: false }),
      supabase.from("pd_plan_items").select("*").order("sort"),
    ]);
    const ss = (s.data ?? []) as unknown as Survey[];
    setSurveys(ss);
    setResps((r.data ?? []) as unknown as Resp[]);
    if (refreshPlan) {
      if (p.error) toast.error("تعذّر تحميل الخطة المحفوظة؛ أعد فتح الصفحة للمحاولة مجددًا");
      else {
        const saved = (p.data ?? []) as Plan[];
        setPlan(initialGrowthPlan(saved));
        setProposed(!saved.length);
      }
      setPlanLoading(false);
    }
    setSel((cur) => cur || ss[0]?.id || "");
  }
  useEffect(() => { void load(true); }, []);
  // فتح الطباعة تلقائيًا عند القدوم من المعاينة المضمّنة (?autoprint=...)
  const [autoDone, setAutoDone] = useState(false);
  useEffect(() => {
    if (autoDone) return;
    const ap = new URLSearchParams(window.location.search).get("autoprint");
    if (!ap) { setAutoDone(true); return; }
    const [kind, id] = ap.split(":");
    if (kind === "pd") { setAutoDone(true); setTab("cpd"); return; }
    let view: PrintView = null;
    if (kind === "plan" && plan.length) view = { kind: "plan" };
    else if (kind === "person") { const r = resps.find((x) => x.id === id); if (r) view = { kind: "person", r }; }
    else if (kind === "all") { const s = surveys.find((x) => x.id === id); if (s) view = { kind: "all", s }; }
    if (!view) return;
    setAutoDone(true); setTab("plan"); setPrint(view);
    setTimeout(() => printPage(), 900);
  }, [plan, resps, surveys, autoDone]);

  async function createSurvey(aud: Audience) {
    setBusy(`c-${aud}`);
    try {
      const generated = aud === "counselor" || aud === "activity" ? await genRoleSurvey({ data: { audience: aud } }) : null;
      const { error } = await supabase.from("pd_surveys").insert({ audience: aud, title: `استبيان الاحتياجات التدريبية — ${AUD[aud]}`, intro: generated?.intro ?? "نسعد بمشاركتك في تحديد احتياجاتك التدريبية؛ لبناء خطة نمو مهني تلبي تطلعاتك وتخدم أهداف المدرسة.", questions: (generated?.questions ?? QUESTIONS_BY_AUDIENCE[aud]) as never });
      if (error) throw new Error("تعذّر حفظ الاستبيان");
      await load(); toast.success("تم توليد الاستبيان");
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(""); }
  }
  async function regenerateSurvey(s: Survey) {
    if (s.audience !== "counselor" && s.audience !== "activity") return;
    if (resps.some((r) => r.survey_id === s.id)) { toast.error("لا يمكن استبدال أسئلة استبيان له استجابات محفوظة"); return; }
    if (!confirm(`إعادة توليد أسئلة ${AUD[s.audience]} من مهامه الوظيفية؟ ستُستبدل الأسئلة الحالية بعد حفظ التعديلات.`)) return;
    setBusy(`g-${s.id}`);
    try {
      const generated = await genRoleSurvey({ data: { audience: s.audience } });
      patchSurvey(s.id, generated); toast.success("تم توليد الأسئلة المرتبطة بالمهام — راجعها ثم احفظ التعديلات");
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(""); }
  }
  const patchSurvey = (id: string, p: Partial<Survey>) => setSurveys((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));
  async function saveSurvey(s: Survey) {
    setBusy(`s-${s.id}`);
    const { error } = await supabase.from("pd_surveys").update({ title: s.title, intro: s.intro, questions: s.questions as never, is_open: s.is_open }).eq("id", s.id);
    setBusy(""); error ? toast.error("تعذّر الحفظ") : toast.success("حُفظ الاستبيان");
  }
  const link = (s: Survey) => `${window.location.origin}/survey/${s.token}`;
  async function copy(s: Survey) { await navigator.clipboard.writeText(link(s)); toast.success("نُسخ الرابط — أرسله الآن"); }

  async function runOne(r: Resp) {
    setBusy(`r-${r.id}`);
    try { const a = await anaOne({ data: { responseId: r.id } }); setResps((xs) => xs.map((x) => (x.id === r.id ? { ...x, analysis: a } : x))); }
    catch (e) { toast.error((e as Error).message); }
    setBusy("");
  }
  async function runAll(s: Survey) {
    setBusy(`a-${s.id}`);
    try { const a = await anaAll({ data: { surveyId: s.id } }); patchSurvey(s.id, { overall_analysis: a }); }
    catch (e) { toast.error((e as Error).message); }
    setBusy("");
  }
  async function deleteResponse(r: Resp) {
    if (!confirm(`حذف استجابة ${r.respondent_name} نهائيًا؟`)) return;
    setBusy(`d-${r.id}`);
    const { error } = await supabase.from("pd_responses").delete().eq("id", r.id);
    if (error) {
      toast.error("تعذّر حذف الاستجابة");
    } else {
      setResps((xs) => xs.filter((x) => x.id !== r.id));
      setOpen((id) => id === r.id ? null : id);
      const survey = surveys.find((x) => x.id === r.survey_id);
      if (survey?.overall_analysis) {
        await supabase.from("pd_surveys").update({ overall_analysis: null }).eq("id", r.survey_id);
        patchSurvey(r.survey_id, { overall_analysis: null });
      }
      toast.success("حُذفت الاستجابة");
    }
    setBusy("");
  }
  async function makePlan() {
    if (plan.length && !confirm("سيتم استبدال الخطة الحالية بخطة جديدة. متابعة؟")) return;
    setBusy("plan");
    try { const items = await genPlan({ data: { year } }); setPlan(items); setProposed(false); toast.success("وُلّدت الخطة — راجعها ثم احفظ"); }
    catch (e) { toast.error((e as Error).message); }
    setBusy("");
  }
  async function savePlan() {
    setBusy("save");
    const removed = await supabase.from("pd_plan_items").delete().not("id", "is", null);
    if (removed.error) { setBusy(""); toast.error("تعذّر حفظ الخطة"); return; }
    const { error } = await supabase.from("pd_plan_items").insert(plan.map((p, i) => ({ task: p.task, activity_type: p.activity_type, exec_date: p.exec_date, method: p.method, targets: p.targets, owner: p.owner, indicator: p.indicator, sort: i })));
    setBusy(""); error ? toast.error("تعذّر حفظ الخطة") : (toast.success("حُفظت الخطة"), void load(true));
  }

  const navBtn = "grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition hover:border-gold hover:text-gold";
  const btn = "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition hover:-translate-y-0.5 disabled:opacity-50";
  const primary = `${btn} bg-primary text-primary-foreground`;
  const ghost = `${btn} border border-border bg-card text-primary hover:border-gold`;
  const input = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
  const printCss = <style>{`
    .gp-report{width:194mm;min-height:277mm;margin-inline:auto}
    .gp-report .gp-summary{border:1px solid var(--royal-500);border-right:4px solid var(--royal-700);border-radius:4px;padding:10px 12px;line-height:1.9;background:var(--royal-100)}
    .gp-report .gp-meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid var(--royal-500);margin-bottom:12px}
    .gp-report .gp-meta>div{padding:8px 10px;text-align:center;border-left:1px solid var(--royal-500)}
    .gp-report .gp-meta>div:last-child{border-left:0}
    .gp-report .gp-meta b{display:block;font-size:15px;color:var(--royal-700)}
    .gp-report .gp-meta span{font-size:10px;color:var(--royal-700)}
    .gp-report .gp-section{margin-top:12px;break-inside:avoid}
    .gp-report .gp-section-title{margin:0 0 6px;padding:6px 9px;border-right:4px solid var(--accent-gold);background:var(--royal-100);font-size:13px;font-weight:800}
    .gp-report .gp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
    .gp-report .gp-item{border:1px solid var(--royal-500);border-radius:4px;padding:8px 10px;line-height:1.75;break-inside:avoid}
    .gp-report .gp-item b{color:var(--royal-700)}
    .gp-report table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11px;line-height:1.65}
    .gp-report th,.gp-report td{border:1px solid var(--royal-500);padding:7px 6px;vertical-align:top;white-space:normal;overflow-wrap:break-word}
    .gp-report th{background:var(--royal-100);font-weight:800;text-align:center;vertical-align:middle}
    .gp-report tbody tr:nth-child(even){background:var(--royal-100)}
    .gp-plan{width:277mm;min-height:190mm;margin-inline:auto}
    .gp-plan table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11px;line-height:1.65}
    .gp-plan th,.gp-plan td{border:1px solid var(--print-rule);padding:7px 6px;vertical-align:top;white-space:normal;overflow-wrap:break-word;word-break:normal}
    .gp-plan th{background:var(--royal-100);font-weight:800;text-align:center;vertical-align:middle}
    .gp-plan tbody tr:nth-child(even){background:var(--royal-100)}
    .gp-plan tbody td:first-child{text-align:center;font-weight:800;vertical-align:middle}
    .gp-plan tbody tr{height:46px}
    @media print{@page{size:A4 ${print?.kind === "plan" ? "landscape" : "portrait"};margin:8mm}
    body{color:var(--print-ink)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    html,body,.min-h-screen{background:var(--print-paper)!important}
    .no-print{display:none!important} main{padding:0!important;max-width:none!important}
    .gp{border:none!important;box-shadow:none!important;padding:0!important}
    .gp table{width:100%;border-collapse:collapse;font-size:10px;table-layout:fixed}
    .gp th,.gp td{border:1px solid var(--print-rule)!important;padding:1.2mm!important;overflow-wrap:anywhere}
    .gp thead{display:table-header-group} .gp tr,.gp .avoid{break-inside:avoid}
    .gp-plan{width:auto!important;min-height:0!important}
    .gp-plan table{font-size:9px!important;line-height:1.45!important}
    .gp-plan th,.gp-plan td{padding:1.5mm 1.2mm!important;overflow-wrap:break-word!important;word-break:normal!important}
    .gp-plan tbody tr{height:auto!important;min-height:13mm}
    .gp-plan-header{margin-bottom:4mm!important}
    .gp-plan-signatures{margin-top:8mm!important}}
    @media print{
    .gp-report{width:auto!important;min-height:0!important}
    .gp-report{font-size:9.5px!important;line-height:1.55!important}
    .gp-report .gp-summary{padding:2.5mm 3mm!important}
    .gp-report .gp-meta{margin-bottom:2.5mm!important}
    .gp-report .gp-meta>div{padding:1.8mm 2mm!important}
    .gp-report .gp-meta b{font-size:12px!important}
    .gp-report .gp-section{margin-top:2.5mm!important}
    .gp-report .gp-section-title{padding:1.5mm 2.5mm!important}
    .gp-report .gp-grid{gap:1.5mm!important}
    .gp-report .gp-item{padding:1.5mm 2mm!important;line-height:1.55!important}
    .gp-report table{font-size:9px!important;line-height:1.45!important}
    .gp-report th,.gp-report td{padding:1.35mm!important}
    .gp-report thead{display:table-header-group}
    .gp-report tr,.gp-report .gp-item{break-inside:avoid!important}
    .gp-report>.avoid{margin-top:5mm!important}
    }
  `}</style>;

  /* ---------- عرض الطباعة ---------- */
  if (print) {
    const head = print.kind === "plan" ? `خطة النمو المهني للعام الدراسي ${year}` : print.kind === "person" ? `تقرير الاحتياجات التدريبية — ${print.r.respondent_name}` : `التقرير الشامل للاحتياجات التدريبية — ${AUD[print.s.audience]}`;
    return (
      <div className="min-h-screen bg-background" dir="rtl">
        {printCss}
        <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5">
            <button onClick={() => setPrint(null)} className={navBtn} aria-label="إغلاق"><X className="h-5 w-5" /></button>
            <span className="text-sm font-medium">معاينة قبل الطباعة</span>
            <button onClick={() => safePrint(print.kind === "plan" ? "plan" : print.kind === "person" ? `person:${print.r.id}` : `all:${print.s.id}`)} className={`${primary} ms-auto`}><Printer className="h-4 w-4" /> طباعة</button>
          </div>
        </header>
        <main className={`mx-auto px-5 py-8 ${print.kind === "plan" ? "max-w-none overflow-x-auto" : "max-w-5xl"}`}>
          <section className={`gp rounded-2xl border border-border bg-card p-6 text-foreground shadow-sm ${print.kind === "plan" ? "gp-plan" : "gp-report"}`}>
            <div className={`mb-4 ${print.kind === "plan" ? "gp-plan-header" : ""}`}>
              <PrintHeader title={head} />
            </div>
            {print.kind === "person" && (() => {
              const a = print.r.analysis;
              return (
                <div className="space-y-4 text-sm">
                  <div className="gp-meta">
                    <div><b>{print.r.respondent_name}</b><span>المستفيد</span></div>
                    <div><b>{a ? ar(a.needs.length) : "—"}</b><span>الاحتياجات المحددة</span></div>
                    <div><b>{new Date(print.r.created_at).toLocaleDateString("ar-SA-u-ca-islamic-umalqura")}</b><span>تاريخ الاستجابة</span></div>
                  </div>
                  {a ? <p className="gp-summary avoid"><b>الملخص التنفيذي: </b>{a.summary}</p> : <p className="gp-summary avoid">لم يُحلّل التقرير بعد.</p>}
                  {a && (
                    <div className="gp-section">
                      <h2 className="gp-section-title">الاحتياجات التدريبية ذات الأولوية</h2>
                      <table><thead><tr><th style={{ width: "7%" }}>م</th><th style={{ width: "31%" }}>الاحتياج التدريبي</th><th style={{ width: "15%" }}>الأولوية</th><th>مبرر الاحتياج</th></tr></thead>
                        <tbody>{a.needs.map((n, i) => <tr key={i}><td className="text-center">{ar(i + 1)}</td><td>{n.title}</td><td className="text-center">{n.priority}</td><td>{n.reason}</td></tr>)}</tbody></table>
                    </div>
                  )}
                  {a && <div className="gp-section"><h2 className="gp-section-title">البرامج والأنشطة المقترحة</h2><div className="gp-grid">{a.recommendations.map((x, i) => <div className="gp-item" key={i}><b>{ar(i + 1)}.</b> {x}</div>)}</div></div>}
                </div>
              );
            })()}
            {print.kind === "all" && (() => {
              const a = print.s.overall_analysis;
              if (!a) return null;
              return (
                <div className="space-y-4 text-sm">
                  <div className="gp-meta">
                    <div><b>{ar(resps.filter((r) => r.survey_id === print.s.id).length)}</b><span>عدد المستجيبين</span></div>
                    <div><b>{ar(a.top_needs.length)}</b><span>الاحتياجات الرئيسة</span></div>
                    <div><b>{ar(a.groups.length)}</b><span>المجموعات التدريبية</span></div>
                  </div>
                  <p className="gp-summary avoid"><b>الملخص التنفيذي: </b>{a.summary}</p>
                  <div className="gp-section"><h2 className="gp-section-title">الاحتياجات التدريبية الرئيسة</h2><table><thead><tr><th style={{ width: "7%" }}>م</th><th>الاحتياج التدريبي</th><th style={{ width: "20%" }}>عدد المستفيدين</th><th style={{ width: "16%" }}>الأولوية</th></tr></thead>
                    <tbody>{a.top_needs.map((n, i) => <tr key={i}><td className="text-center">{ar(i + 1)}</td><td>{n.title}</td><td className="text-center">{ar(n.count)}</td><td className="text-center">{n.priority}</td></tr>)}</tbody></table></div>
                  <div className="gp-section"><h2 className="gp-section-title">المجموعات التدريبية المقترحة</h2><table><thead><tr><th style={{ width: "7%" }}>م</th><th style={{ width: "34%" }}>المجموعة التدريبية</th><th>المستفيدون</th></tr></thead>
                    <tbody>{a.groups.map((g, i) => <tr key={i}><td className="text-center">{ar(i + 1)}</td><td>{g.title}</td><td>{g.members.join("، ")}</td></tr>)}</tbody></table></div>
                  <div className="gp-section"><h2 className="gp-section-title">الأهداف المدرسية</h2><div className="gp-grid">{a.school_goals.map((x, i) => <div className="gp-item" key={i}><b>{ar(i + 1)}.</b> {x}</div>)}</div></div>
                  <div className="gp-section"><h2 className="gp-section-title">التوصيات التنفيذية</h2><div className="gp-grid">{a.recommendations.map((x, i) => <div className="gp-item" key={i}><b>{ar(i + 1)}.</b> {x}</div>)}</div></div>
                </div>
              );
            })()}
            {print.kind === "plan" && (
              <table aria-label="خطة النمو المهني">
                <colgroup><col style={{ width: "4%" }} />{COLS.map((c) => <col key={c.k} style={{ width: `${c.w * 0.96}%` }} />)}</colgroup>
                <thead><tr><th>م</th>{COLS.map((c) => <th key={c.k}>{c.label}</th>)}</tr></thead>
                <tbody>{plan.map((p, i) => <tr key={i}><td>{ar(i + 1)}</td>{COLS.map((c) => <td key={c.k}>{p[c.k] || "—"}</td>)}</tr>)}</tbody>
              </table>
            )}
            <div className={`avoid mt-10 flex justify-end px-6 text-xs ${print.kind === "plan" ? "gp-plan-signatures" : ""}`}>
              <span>مدير المدرسة: ....................</span>
            </div>
          </section>
        </main>
      </div>
    );
  }

  const tabBtn = (k: Tab, label: string, Icon: typeof Users) => (
    <FunctionCard active={tab === k} icon={Icon} axis="التعليم" onClick={() => setTab(k)}>{label}</FunctionCard>
  );
  const cur = surveys.find((s) => s.id === sel);
  const curResps = resps.filter((r) => r.survey_id === sel);

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          <Link to="/dashboard" className={navBtn} aria-label="العودة إلى الرئيسية"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الرئيسية <span className="mx-1">/</span> <span className="font-medium text-foreground">النمو المهني</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
        <div className="ds-rise mb-6 flex items-center gap-4">
          <div className="ds-glyph"><IconGrowth className="h-6 w-6" /></div>
          <div><h1 className="font-display text-3xl sm:text-4xl">النمو المهني</h1><p className="mt-1 text-sm text-muted-foreground">الاحتياجات التدريبية وخطة التطوير المهني</p></div>
        </div>
        <FunctionGrid label="وظائف النمو المهني" className="mb-5">
          {tabBtn("surveys", "استبيان الاحتياجات", ClipboardList)}
          {tabBtn("responses", `الاستجابات (${ar(resps.length)})`, Users)}
          {tabBtn("plan", "خطة النمو المهني", FileText)}
          {tabBtn("cpd", "التطوير المهني المستمر", GraduationCap)}
          {tabBtn("plc", "مجتمعات التعلم المهنية", Network)}
          {tabBtn("license", "الرخص المهنية", BadgeCheck)}
          {tabBtn("mandatory", "الدورات الإلزامية", ShieldCheck)}
          {tabBtn("exchange", "تبادل الزيارات", Users)}
        </FunctionGrid>
        <Link to="/growth/workshops" className="ds-card mb-5 flex items-center gap-3 p-4 hover:border-gold"><Users className="h-6 w-6 text-gold" /><b>الورش والدورات التدريبية</b><span className="text-xs text-muted-foreground">سجلات الحضور والطباعة الرسمية</span></Link>
        <ServiceTile asChild legacy><Link to="/growth/forms" className="section-nav-card mb-5 flex items-center gap-3 p-4"><FileText className="section-nav-glyph h-6 w-6" /><b>نماذج النمو المهني</b><span className="text-xs text-muted-foreground">رفع النماذج وحفظها وتحميلها</span><ArrowRight className="ms-auto h-4 w-4 rotate-180" /></Link></ServiceTile>
        <ServiceTile asChild legacy><Link to="/growth/volunteering" className="section-nav-card mb-5 flex items-center gap-3 p-4"><HeartHandshake className="section-nav-glyph h-6 w-6" /><b>العمل التطوعي</b><ArrowRight className="ms-auto h-4 w-4 rotate-180" /></Link></ServiceTile>

        {tab === "surveys" && (
          <div className="space-y-5">
            {ALL_AUDIENCES.filter((a) => !surveys.some((s) => s.audience === a)).map((a) => (
              <div key={a} className="ds-card flex flex-wrap items-center gap-3 p-5">
                <Wand2 className="h-6 w-6 text-gold" />
                <div><b>استبيان {AUD[a]}</b></div>
                <Button onClick={() => createSurvey(a)} disabled={!!busy} className="ms-auto">{busy === `c-${a}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} توليد الاستبيان</Button>
              </div>
            ))}
            {surveys.map((s) => (
              <section key={s.id} className="rounded-2xl border border-border bg-card shadow-sm min-w-0 max-w-full overflow-hidden p-4 sm:p-5">
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-gold/50 bg-gold/15 px-3 py-1 text-xs font-bold text-gold">{AUD[s.audience]}</span>
                  <span className="text-xs text-muted-foreground">{ar(resps.filter((r) => r.survey_id === s.id).length)} استجابة</span>
                  {(s.audience === "counselor" || s.audience === "activity") && <Button variant="outline" onClick={() => regenerateSurvey(s)} disabled={!!busy || resps.some((r) => r.survey_id === s.id)} title={resps.some((r) => r.survey_id === s.id) ? "الأسئلة مرتبطة باستجابات محفوظة" : `توليد احتياجات ${AUD[s.audience]} من مهامه الوظيفية`}>
                    {busy === `g-${s.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} إعادة التوليد حسب المهام
                  </Button>}
                  <button onClick={() => { patchSurvey(s.id, { is_open: !s.is_open }); void supabase.from("pd_surveys").update({ is_open: !s.is_open }).eq("id", s.id); }} className={`${ghost} ms-auto`}>{s.is_open ? <><Unlock className="h-4 w-4" /> مفتوح</> : <><Lock className="h-4 w-4" /> مغلق</>}</button>
                  <button onClick={() => copy(s)} className={primary}><Copy className="h-4 w-4" /> نسخ الرابط</button>
                </div>
                <div className="mb-3 block w-full max-w-full overflow-hidden text-ellipsis whitespace-nowrap rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2 text-xs ltr:text-left" dir="ltr">{link(s)}</div>
                <input value={s.title} onChange={(e) => patchSurvey(s.id, { title: e.target.value })} className={`${input} mb-2 font-bold`} />
                <textarea value={s.intro} onChange={(e) => patchSurvey(s.id, { intro: e.target.value })} rows={2} className={`${input} mb-4`} />
                <div className="min-w-0 space-y-2">
                  {s.questions.map((q, i) => {
                    const setQ = (p: Partial<Question>) => patchSurvey(s.id, { questions: s.questions.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                    return (
                      <div key={q.id} className="grid min-w-0 grid-cols-1 gap-2 rounded-lg border border-border p-3 sm:grid-cols-[2rem_minmax(0,1fr)_9rem_2.5rem] sm:items-start">
                        <div className="flex items-center justify-between sm:contents">
                        <span className="text-sm font-bold text-primary">{ar(i + 1)}</span>
                        <button onClick={() => patchSurvey(s.id, { questions: s.questions.filter((_, j) => j !== i) })} className="grid h-9 w-9 place-items-center rounded-lg text-destructive hover:bg-destructive/10 sm:order-last" aria-label="حذف السؤال"><Trash2 className="h-4 w-4" /></button>
                        </div>
                        <div className="min-w-0 space-y-2">
                          <input value={q.text} onChange={(e) => setQ({ text: e.target.value })} className={input} />
                          {q.type !== "text" && <input value={(q.options ?? []).join("، ")} onChange={(e) => setQ({ options: e.target.value.split(/[،,]/).map((x) => x.trim()).filter(Boolean) })} placeholder="الخيارات مفصولة بفاصلة" className={`${input} text-xs`} />}
                        </div>
                        <select value={q.type} onChange={(e) => { const t = e.target.value as Question["type"]; setQ({ type: t, options: t === "scale" ? ["لا أحتاج", "احتياج منخفض", "احتياج متوسط", "احتياج عالٍ"] : t === "text" ? [] : q.options ?? ["خيار ١", "خيار ٢"] }); }} className={input}>
                          <option value="scale">مقياس الاحتياج</option><option value="choice">اختيار واحد</option><option value="multi">اختيار متعدد</option><option value="text">نص حر</option>
                        </select>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button onClick={() => patchSurvey(s.id, { questions: [...s.questions, { id: `q${Date.now()}`, text: "سؤال جديد", type: "scale", options: ["لا أحتاج", "احتياج منخفض", "احتياج متوسط", "احتياج عالٍ"] }] })} className={ghost}><Plus className="h-4 w-4" /> إضافة سؤال</button>
                  <button onClick={() => saveSurvey(s)} disabled={!!busy} className={`${primary} ms-auto`}>{busy === `s-${s.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ التعديلات</button>
                </div>
              </section>
            ))}
          </div>
        )}

        {tab === "responses" && (
          <div className="space-y-5">
            <div className="ds-card flex flex-wrap items-center gap-3 p-4">
              <select value={sel} onChange={(e) => setSel(e.target.value)} className={`${input} w-auto`}>
                {surveys.map((s) => <option key={s.id} value={s.id}>استبيان {AUD[s.audience]}</option>)}
              </select>
              <span className="text-sm text-muted-foreground">{ar(curResps.length)} استجابة</span>
              {cur && <button onClick={() => runAll(cur)} disabled={!!busy || !curResps.length} className={`${primary} ms-auto`}>{busy === `a-${cur.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} تحليل ذكي للجميع</button>}
              {cur?.overall_analysis && <button onClick={() => setPrint({ kind: "all", s: cur })} className={ghost}><Printer className="h-4 w-4" /> التقرير الشامل</button>}
            </div>
            {cur?.overall_analysis && (
              <section className="rounded-2xl border border-border bg-card shadow-sm border-gold/50 p-5">
                <h3 className="mb-2 flex items-center gap-2 font-display text-lg"><Sparkles className="h-5 w-5 text-gold" /> التقرير الشامل — {AUD[cur.audience]}</h3>
                <p className="mb-4 text-sm leading-7">{cur.overall_analysis.summary}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {cur.overall_analysis.top_needs.map((n, i) => (
                    <div key={i} className="flex items-center gap-3 rounded-lg border border-border p-3">
                      <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{ar(i + 1)}</span>
                      <span className="flex-1 text-sm font-medium">{n.title}</span>
                      <span className="text-xs text-muted-foreground">{ar(n.count)} مستجيب</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${PRI[n.priority] ?? ""}`}>{n.priority}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {!curResps.length && <div className="rounded-2xl border border-border bg-card shadow-sm p-10 text-center text-sm text-muted-foreground">لا توجد استجابات بعد — انسخ رابط الاستبيان وأرسله.</div>}
            {curResps.map((r) => (
              <article key={r.id} className="rounded-2xl border border-border bg-card shadow-sm p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => setOpen(open === r.id ? null : r.id)} className="text-start font-bold text-primary hover:text-gold">{r.respondent_name}</button>
                  <span className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleDateString("ar-SA-u-ca-islamic-umalqura")}</span>
                  {r.analysis && <span className="rounded-full border border-status/50 bg-status/15 px-2 py-0.5 text-[11px] text-status">مُحلّل</span>}
                  <button onClick={() => runOne(r)} disabled={!!busy} className={`${ghost} ms-auto`}>{busy === `r-${r.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {r.analysis ? "إعادة التحليل" : "تحليل"}</button>
                  <button onClick={() => setPrint({ kind: "person", r })} className={ghost}><Printer className="h-4 w-4" /> تقرير</button>
                  <Button type="button" variant="outline" size="icon" onClick={() => void deleteResponse(r)} disabled={!!busy} className="text-destructive hover:bg-destructive/10 hover:text-destructive" aria-label={`حذف استجابة ${r.respondent_name}`} title="حذف الاستجابة">
                    {busy === `d-${r.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  </Button>
                </div>
                {r.analysis && (
                  <div className="mt-3 space-y-2">
                    <p className="text-sm leading-7 text-muted-foreground">{r.analysis.summary}</p>
                    <div className="flex flex-wrap gap-2">{r.analysis.needs.map((n, i) => <span key={i} title={n.reason} className={`rounded-full border px-3 py-1 text-xs font-medium ${PRI[n.priority] ?? ""}`}>{n.title}</span>)}</div>
                  </div>
                )}
                {open === r.id && (
                  <dl className="mt-3 grid gap-2 border-t border-border pt-3 text-sm sm:grid-cols-2">
                    {(cur?.questions ?? []).map((q) => <div key={q.id}><dt className="text-xs text-muted-foreground">{q.text}</dt><dd className="font-medium">{ansText(r.answers[q.id])}</dd></div>)}
                  </dl>
                )}
              </article>
            ))}
          </div>
        )}

        {tab === "cpd" && <div className="space-y-4"><PdAnnualTracker /><PdPrograms /></div>}
        {tab === "plc" && <Plc />}
        {tab === "license" && <ProfessionalLicenses />}
        {tab === "mandatory" && <MandatoryCourses />}
        {tab === "exchange" && <VisitExchangePage mode="admin" />}

        {tab === "plan" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 border-b border-border pb-4">
              <label htmlFor="growth-plan-year" className="text-sm">العام الدراسي</label>
              <input id="growth-plan-year" value={year} onChange={(e) => setYear(e.target.value)} className={`${input} w-28`} />
              <Button variant="outline" disabled={!!busy || planLoading} onClick={() => {
                if (plan.length && !confirm("استبدال البنود المعروضة بمسودة الخطة المقترحة؟ لن تتغير الخطة المحفوظة إلا عند الضغط على حفظ.")) return;
                setPlan(initialGrowthPlan([])); setProposed(true);
              }}><FileText className="h-4 w-4" /> خطة مقترحة جاهزة</Button>
              <Button onClick={makePlan} disabled={!!busy || planLoading} variant="outline">{busy === "plan" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} توليد من الاستبيانات</Button>
              <Button onClick={() => setPlan([...plan, { task: "", activity_type: "", exec_date: "", method: "", targets: "", owner: "", indicator: "" }])} disabled={!!busy || planLoading} variant="outline"><Plus className="h-4 w-4" /> بند يدوي</Button>
              <Button onClick={savePlan} disabled={!!busy || planLoading || !plan.length} className="ms-auto">{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ</Button>
              <Button onClick={() => setPrint({ kind: "plan" })} disabled={!plan.length || planLoading} variant="outline"><Printer className="h-4 w-4" /> طباعة</Button>
            </div>
            {proposed && <p className="text-sm font-medium text-gold">خطة مقترحة — مسودة غير محفوظة</p>}
            {busy === "plan" && <p className="text-sm text-muted-foreground">يجري بناء الخطة من نتائج التحليل…</p>}
            {planLoading ? <p className="text-sm text-muted-foreground">جارٍ تحميل الخطة…</p> : !plan.length ? (
              <div className="py-8 text-center"><Button variant="outline" disabled={!!busy} onClick={() => { setPlan(initialGrowthPlan([])); setProposed(true); }}><FileText className="h-4 w-4" /> إضافة الخطة المقترحة</Button></div>
            ) : (
              <div className="rounded-2xl border border-border bg-card shadow-sm overflow-x-auto p-2">
                <table className="w-full min-w-[1100px] text-sm">
                  <thead><tr className="bg-muted/50"><th className="w-8 p-2">م</th>{COLS.map((c) => <th key={c.k} className="p-2" style={{ width: `${c.w}%` }}>{c.label}</th>)}<th className="w-10" /></tr></thead>
                  <tbody>
                    {plan.map((p, i) => (
                      <tr key={i} className="border-t border-border align-top">
                        <td className="p-2 text-center font-bold text-primary">{ar(i + 1)}<Button variant="ghost" size="icon" className="mt-2 h-8 w-8" disabled={!!busy} aria-label={`تعديل البند ${ar(i + 1)}`} title="تعديل البند" onClick={() => setEditingItem({ index: i, row: { ...p } })}><Pencil className="h-4 w-4" /></Button></td>
                        {COLS.map((c) => (
                          <td key={c.k} className="p-1"><textarea aria-label={`${c.label} — البند ${ar(i + 1)}`} disabled={!!busy} value={p[c.k]} onChange={(e) => setPlan(plan.map((x, j) => (j === i ? { ...x, [c.k]: e.target.value } : x)))} rows={c.k === "task" || c.k === "indicator" ? 3 : 2} className="w-full resize-y rounded border border-transparent bg-transparent p-1.5 text-xs hover:border-border focus:border-primary focus:bg-background" /></td>
                        ))}
                        <td className="p-1"><Button variant="ghost" size="icon" disabled={!!busy} onClick={() => setPlan(plan.filter((_, j) => j !== i))} className="h-8 w-8 text-destructive hover:bg-destructive/10" aria-label="حذف البند"><Trash2 className="h-4 w-4" /></Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>
      <Dialog open={editingItem !== null} onOpenChange={(opened) => { if (!opened) setEditingItem(null); }}>
        <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>تعديل بند الخطة {editingItem ? ar(editingItem.index + 1) : ""}</DialogTitle></DialogHeader>
          {editingItem && <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault();
            setPlan((items) => items.map((item, index) => index === editingItem.index ? editingItem.row : item));
            setEditingItem(null);
          }}>
            {COLS.map((column) => <label key={column.k} className="block space-y-1 text-sm"><span>{column.label}</span><Textarea aria-label={column.label} rows={column.k === "task" || column.k === "indicator" ? 3 : 2} value={editingItem.row[column.k]} onChange={(event) => setEditingItem({ ...editingItem, row: { ...editingItem.row, [column.k]: event.target.value } })} /></label>)}
            <div className="flex flex-wrap gap-2"><Button type="submit"><Save />تطبيق التعديل</Button><Button variant="outline" type="button" onClick={() => setEditingItem(null)}>إلغاء</Button></div>
          </form>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
