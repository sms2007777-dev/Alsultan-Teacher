import { pendingRemedialPlans, signableRemedialPlans } from '@/lib/pending-remedial-plans';
import { loadPlanApprovalKeys } from '@/lib/pending-remedial-plans.data';
import { getMyIdentity } from '@/lib/identity-cache';
import { PlanApprovalAlerts } from "@/components/plan-approval-alerts";
import { TeacherFollowup } from "@/components/teacher-followup";
import { SessionNeeds } from "@/components/session-needs";
import { EnrichmentDocs } from "@/components/enrichment-docs";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { ArrowRight, BrainCircuit, Check, CalendarRange, ClipboardList, FileUp, GraduationCap, Loader2, Plus, Printer, Save, Search, Settings2, Trash2, Users, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { GradeFolders } from "@/components/grade-folders";
import { byGrade, gradeDisplay, gradeSectionLabel, cleanSections } from "@/lib/grade-order";
import { ar, normName, pdfToImages } from "@/lib/schedule-utils";
import { PlanDoc, type Plan } from "@/components/results-plans";
import { supportCeiling } from "@/lib/individual-plans";
import { closeImprovedPlans, remedialPlanFamily } from "@/lib/remedial-continuity";
import { RemedialOfficialEditor, PlanApprovalLabel } from "@/components/remedial-official-editor";
import { DiagnosticPlans } from "@/components/diagnostic-remedy";
import { ParentCards } from "@/components/parent-card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { ResultsInsights } from "@/components/results-insights";
import { ResultsProgress } from "@/components/results-progress";
import { ResultsPeriodSummary } from "@/components/results-period-summary";
import { ResultsAnalysisFolders } from "@/components/results-analysis-folders";
import { ResultsDistribution } from "@/components/results-distribution";
import { ResultsMissingGrades } from "@/components/results-missing-grades";
import { TeacherWeaknessReports } from "@/components/teacher-weakness-reports";
import { resultsFolderRows, resultsScopeChanged, type ResultsFolderScope, type ResultsFolderSearch } from "@/lib/results-folders";
import { explicitPeriod, periodLabel, type PeriodKey } from "@/lib/results-progress";
import { continuousFinalSync, isContinuousFinal } from "@/lib/results-continuous-final";
import { StudentSuccess } from "@/components/student-success";
import { excellenceCard } from "@/lib/parent-cards";
import { StrugglersReport } from "@/components/strugglers-report";
import { ResultsWizard, blankWizard, type WState } from "@/components/results-wizard";
import { analyzeResults, extractResults, type EnrichRow, type PlanRow, type ResultsAI } from "@/lib/results-ai.functions";

export const Route = createFileRoute("/_authenticated/teacher-work_/results")({
  validateSearch: (raw: Record<string, unknown>): ResultsFolderSearch => ({
    ...(typeof raw["resultGrade"] === "number" ? { resultGrade: raw["resultGrade"] } : {}),
    ...(typeof raw["resultYear"] === "string" ? { resultYear: raw["resultYear"] } : {}),
    ...(typeof raw["resultTerm"] === "string" ? { resultTerm: raw["resultTerm"] } : {}),
    ...(typeof raw["resultPeriod"] === "string" ? { resultPeriod: raw["resultPeriod"] } : {}),
    ...(typeof raw["resultClass"] === "string" ? { resultClass: raw["resultClass"] } : {}),
    ...(typeof raw["resultSubject"] === "string" ? { resultSubject: raw["resultSubject"] } : {}),
    ...(typeof raw["q"] === "string" ? { q: raw["q"] } : {}),
    ...(typeof raw["weakTeacher"] === "string" ? { weakTeacher: raw["weakTeacher"] } : {}),
    ...(typeof raw["weakQ"] === "string" ? { weakQ: raw["weakQ"] } : {}),
    ...(typeof raw["plans"] === "string" ? { plans: raw["plans"] } : {}),
    ...(typeof raw["openAnalysis"] === "string" ? { openAnalysis: raw["openAnalysis"] } : {}),
    ...(typeof raw["openPlan"] === "string" ? { openPlan: raw["openPlan"] } : {}),
  }),
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "تحليل النتائج | منصة السلطان المدرسية" },
      { name: "description", content: "تحليل نتائج الطلاب وتصنيفهم وبناء خطط علاجية وإثرائية ومتابعة أثرها." },
      { property: "og:title", content: "تحليل النتائج | منصة السلطان المدرسية" },
      { property: "og:description", content: "تشخيص النتائج وخطط علاجية وإثرائية وتقرير قابل للطباعة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResultsPage,
});

type Student = { name: string; score: number | null; unclear?: boolean };
type Th = { struggling: number; low: number; mid: number };
type Analysis = {
  teacher_ids?: string[]; id?: string; title: string; plan_title: string; subject: string; grade: string; section: string; exam_type: string;
  exam_date: string | null; max_score: number; target_pct: number; thresholds: Th; students: Student[]; ai: ResultsAI | null; baseline_id: string | null; created_at?: string; updated_at?: string;
};
const blank = (): Analysis => ({ title: "", plan_title: "", subject: "", grade: "", section: "", exam_type: "", exam_date: null, max_score: 100, target_pct: 80, thresholds: { struggling: 50, low: 65, mid: 85 }, students: [], ai: null, baseline_id: null });

const LEVELS = [
  { key: "struggling", label: "متعثرون", tone: "bg-destructive/10 text-destructive border-destructive/30" },
  { key: "low", label: "منخفضو التحصيل", tone: "bg-warning/10 text-warning border-warning/30" },
  { key: "mid", label: "متوسطو التحصيل", tone: "bg-primary/10 text-primary border-primary/30" },
  { key: "high", label: "متميزون", tone: "bg-success/10 text-success border-success/30" },
] as const;
type LevelKey = (typeof LEVELS)[number]["key"];
const r1 = (n: number) => Math.round(n * 10) / 10;
const pct = (s: number, max: number) => (max > 0 ? (s / max) * 100 : 0);
function levelOf(p: number, t: Th): LevelKey { return p < t.struggling ? "struggling" : p < t.low ? "low" : p < t.mid ? "mid" : "high"; }
function criteria(t: Th) {
  return { struggling: `أقل من ${ar(t.struggling)}٪`, low: `من ${ar(t.struggling)}٪ إلى أقل من ${ar(t.low)}٪`, mid: `من ${ar(t.low)}٪ إلى أقل من ${ar(t.mid)}٪`, high: `${ar(t.mid)}٪ فأعلى` } as Record<LevelKey, string>;
}
const isG = (v: unknown): v is number => typeof v === "number" && !isNaN(v);
const splitT = (s: string) => String(s ?? "").split("،").map((x) => x.trim()).filter(Boolean);
type WizStudent = { n: string; c: string; score: number | null };
function wizOf(a: Analysis) { return ((a as any).wizard ?? {}) as any; }
function wizInfo(a: Analysis) { return { ...blankWizard().info, ...(wizOf(a).info ?? {}) }; }
function studentsOf(a: Analysis): WizStudent[] {
  const w = wizOf(a);
  const k = w?.set?.mode === "compare" ? "b" : "a";
  return ((w?.classes ?? []) as any[]).flatMap((c) => ((c.st ?? []) as any[]).map((s) => ({ n: s.n, c: c.name, score: isG(s[k]) ? (s[k] as number) : null })));
}
function stats(a: Analysis) {
  const v = a.students.filter((s) => s.name.trim() && typeof s.score === "number") as { name: string; score: number }[];
  const n = v.length;
  const scores = v.map((s) => s.score);
  const avg = n ? scores.reduce((x, y) => x + y, 0) / n : 0;
  const avgPct = pct(avg, a.max_score);
  const groups: Record<LevelKey, { name: string; score: number }[]> = { struggling: [], low: [], mid: [], high: [] };
  v.forEach((s) => groups[levelOf(pct(s.score, a.max_score), a.thresholds)].push(s));
  const pass = v.filter((s) => pct(s.score, a.max_score) >= a.thresholds.struggling).length;
  const mastery = v.filter((s) => pct(s.score, a.max_score) >= a.target_pct).length;
  return { n, max: n ? Math.max(...scores) : 0, min: n ? Math.min(...scores) : 0, avg, avgPct, passPct: n ? (pass / n) * 100 : 0, masteryPct: n ? (mastery / n) * 100 : 0, gap: a.target_pct - avgPct, groups, valid: v };
}

async function readFile(file: File, extract: (p: { data: { images: string[]; text: string } }) => Promise<{ max: number | null; students: Student[] }>) {
  if (/\.(xlsx|xls|csv)$/i.test(file.name)) {
    const wb = XLSX.read(await file.arrayBuffer());
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0] ?? ""]!, { header: 1, blankrows: false });
    const width = Math.max(0, ...rows.map((r) => r.length));
    let nameCol = -1, scoreCol = -1, best = 0, bestN = 0;
    for (let c = 0; c < width; c++) {
      const txt = rows.map((r) => r[c]).filter((x) => typeof x === "string" && /[\u0600-\u06FFa-zA-Z]{2,}/.test(x) && x.trim().split(/\s+/).length >= 2).length;
      if (txt > best) { best = txt; nameCol = c; }
    }
    const isNum = (x: unknown) => typeof x === "number" || (typeof x === "string" && /^\s*\d+(\.\d+)?\s*$/.test(x));
    const nameRows = rows.filter((r) => typeof r[nameCol] === "string" && /[\u0600-\u06FFa-zA-Z]/.test(String(r[nameCol])));
    // header hint: a column titled درجة/الدرجة/المجموع/score wins
    let hinted = -1;
    rows.slice(0, 10).forEach((r) => r.forEach((x, c) => { if (hinted < 0 && c !== nameCol && typeof x === "string" && /(درج|مجموع|الدرجة|score|total|النتيجة)/i.test(x)) hinted = c; }));
    for (let c = 0; c < width; c++) {
      if (c === nameCol) continue;
      const nums = nameRows.map((r) => r[c]).filter(isNum).map(Number);
      if (!nums.length) continue;
      // skip serial-number columns (1,2,3,...) and ID-like columns
      const serial = nums.length > 2 && nums.every((v, i) => i === 0 || v === (nums[i - 1] ?? 0) + 1);
      const idLike = nums.every((v) => v > 100000);
      if (serial || idLike) continue;
      const n = nums.length + (c === hinted ? 1000 : 0);
      if (n > bestN) { bestN = n; scoreCol = c; }
    }
    if (nameCol >= 0 && scoreCol >= 0 && best >= 2) {
      const students = rows.map((r) => ({ name: String(r[nameCol] ?? "").trim(), raw: r[scoreCol] }))
        .filter((r) => r.name && /[\u0600-\u06FFa-zA-Z]/.test(r.name) && r.name.split(/\s+/).length >= 2)
        .map((r) => { const s = r.raw === "" || r.raw == null ? null : Number(r.raw); return { name: r.name, score: s != null && !isNaN(s) ? s : null, unclear: s == null || isNaN(s) }; });
      if (students.length) return { max: null, students };
    }
    return extract({ data: { images: [], text: rows.map((r) => r.join(" | ")).join("\n").slice(0, 150_000) } });
  }
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await (await import("@/lib/schedule-utils")).loadPdfjs();
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    let text = "";
    for (let i = 1; i <= Math.min(doc.numPages, 12); i++) {
      const c = await (await doc.getPage(i)).getTextContent();
      text += c.items.map((it: any) => it.str).join(" ") + "\n";
    }
    if (text.replace(/\s/g, "").length > 80) return extract({ data: { images: [], text: text.slice(0, 150_000) } });
    return extract({ data: { images: await pdfToImages(file, 8), text: "" } });
  }
  throw new Error("الصيغة غير مدعومة: ارفع Excel أو PDF");
}

function toWizard(a: Analysis, inferredPeriod?: PeriodKey): WState {
  const w = (a as any).wizard as WState | null;
  if (w?.classes) return { ...blankWizard(), ...w, info: { ...blankWizard().info, ...w.info, period: w.info.period ?? explicitPeriod(`${a.exam_type} ${a.title}`) ?? inferredPeriod } };
  const b = blankWizard();
  return { ...b, info: { ...b.info, subject: a.subject, grade: a.grade, testType: a.exam_type, period: explicitPeriod(`${a.exam_type} ${a.title}`) ?? inferredPeriod }, set: { ...b.set, max: a.max_score || 100, pass: a.max_score === 60 ? 35 : Math.round(((a.thresholds?.struggling ?? 50) / 100) * (a.max_score || 100)) }, classes: [{ name: a.section || "الفصل 1", st: a.students.map((s) => ({ n: s.name, a: s.score, b: null })) }] };
}

function ResultsPage() {
  const navigate = useNavigate();
  const folderNavigate = Route.useNavigate();
  const folderSearch = Route.useSearch();
  const changeFolders = (next: ResultsFolderSearch) => { void folderNavigate({ search: next }); };
  const newInFolder = (scope: ResultsFolderScope) => {
    const w = blankWizard();
    const grade = ["", "أول", "ثاني", "ثالث", "رابع", "خامس", "سادس"][scope.grade];
    w.info = { ...w.info, year: scope.year, term: scope.term, period: scope.period, testType: scope.period === "final" ? "اختبار نهاية الفصل" : "اختبار فتري", grade: grade ? `${grade} الكل` : "" };
    w.classes = [{ name: w.info.grade || "الفصل 1", st: [] }];
    setCur({ ...blank(), wizard: w } as Analysis);
  };
  const [list, setList] = useState<Analysis[]>([]);
  const [cur, setCur] = useState<Analysis | null>(null);
  const [history, setHistory] = useState<{id:string;title:string;payload:{analysis:Analysis}}[]>([]);
  const [oldVersion, setOldVersion] = useState<{title:string;analysis:Analysis}|null>(null);
  const [busy, setBusy] = useState("");
  const [showTh, setShowTh] = useState(false);
  const [strug, setStrug] = useState(false);
  const [showPlans, setShowPlans] = useState(Boolean(folderSearch.plans));
  const [enrDoc, setEnrDoc] = useState(false);
  const [parent, setParent] = useState<{ a: Analysis; p: Plan; whole?: { score: number; max: number } | undefined } | null>(null);
  const [steps, setSteps] = useState<{ a: Analysis; p: Plan } | null>(null);
  const [prog, setProg] = useState(false);
  const [success, setSuccess] = useState(false);
  const [sessionNeeds, setSessionNeeds] = useState(false);
  const [board, setBoard] = useState(false);
  const [periods, setPeriods] = useState(false);
  const [missingGrades, setMissingGrades] = useState(false);
  const [weaknessReports, setWeaknessReports] = useState(false);
  const [distribution, setDistribution] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [insightFromStrug, setInsightFromStrug] = useState(false);
  const [pp, setPp] = useState<{ kind: "analysis"; a: Analysis } | { kind: "plan"; a: Analysis; p: Plan } | null>(null);
  const doPrint = (t: NonNullable<typeof pp>) => {
    setPp(t);
    setTimeout(() => { void printPage().finally(() => setPp(null)); }, 80);
  };
  const extract = useServerFn(extractResults);
  const analyze = useServerFn(analyzeResults);

  const load = async () => {
    setListLoading(true);
    setListError("");
    const data: any[] = [];
    try {
      for (;;) {
        const { data: page, error } = await supabase.from("result_analyses").select("*").order("created_at", { ascending: false }).order("id").range(data.length, data.length + 299);
        if (error) throw error;
        if (!page?.length) break;
        data.push(...page);
      }
    } catch {
      setListError("تعذّر تحميل جميع التحليلات؛ أعد المحاولة قبل عرض التقرير أو طباعته.");
      setListLoading(false);
      return;
    }
    setList((data ?? []).filter((d:any)=>!d.wizard?.distributionEmpty).map((d: any) => ({ ...d, max_score: Number(d.max_score), target_pct: Number(d.target_pct), wizard: d.wizard?.classes ? { ...d.wizard, classes: [...d.wizard.classes.slice(0, d.wizard.set?.count ?? d.wizard.classes.length).sort(byGrade((c: any) => c.name, (c: any) => c.name)), ...d.wizard.classes.slice(d.wizard.set?.count ?? d.wizard.classes.length)] } : d.wizard })).sort(byGrade((d: any) => d.grade, (d: any) => d.section)));
    setListLoading(false);
    const versions: typeof history = [];
    for (;;) {
      const {data: page,error} = await supabase.from('result_analysis_history').select('id,title,payload').order('saved_at',{ascending:false}).order('id').range(versions.length,versions.length+299);
      if(error){toast.error('تعذر تحميل النسخ السابقة؛ أعد المحاولة.');break;}
      if(!page?.length)break;
      versions.push(...page as unknown as typeof history);
    }
    setHistory(versions);
  };
  const { isAdmin } = Route.useRouteContext() as any;
  const [me, setMe] = useState<string | null>(null);
  const [myName, setMyName] = useState("");
  const [myTeacherId, setMyTeacherId] = useState<string | null>(null);
  const [identityReady, setIdentityReady] = useState(false);
  const [approvalKeys, setApprovalKeys] = useState<Set<string> | null>(null);
  const [approvalError, setApprovalError] = useState(false);
  const pendingOnly = folderSearch.plans === "pending";
  const myAnalyses = useMemo(() => isAdmin ? list : list.filter(a => myTeacherId && a.teacher_ids?.includes(myTeacherId)), [isAdmin, list, myTeacherId]);
  useEffect(() => {
    if (!pendingOnly || listLoading || !identityReady) return;
    let active = true;
    setApprovalKeys(null); setApprovalError(false);
    const candidates = signableRemedialPlans(myAnalyses, a => (wizOf(a).plans ?? []) as Plan[]);
    void loadPlanApprovalKeys(candidates.map(({ a, p }) => p.originAnalysisId || a.id!)).then(keys => { if (active) setApprovalKeys(keys); }).catch(() => { if (active) setApprovalError(true); });
    return () => { active = false; };
  }, [pendingOnly, listLoading, myAnalyses, identityReady]);
  const pendingRows = useMemo(() => approvalKeys ? pendingRemedialPlans(myAnalyses, a => (wizOf(a).plans ?? []) as Plan[], approvalKeys) : [], [myAnalyses, approvalKeys]);
  const closeSteps = () => {
    setSteps(null);
    if (folderSearch.openPlan || folderSearch.openAnalysis) void folderNavigate({ search: prev => ({ ...prev, openPlan: undefined, openAnalysis: undefined }), replace: true });
  };
  useEffect(() => {
    if (!pendingOnly || !approvalKeys || listLoading || listError || !folderSearch.openPlan || !folderSearch.openAnalysis) return;
    const hit = pendingRows.find(({ a, p }) => a.id === folderSearch.openAnalysis && p.id === folderSearch.openPlan);
    if (hit) setSteps({ a: hit.a, p: hit.p });
    else { toast.info("هذه الخطة لم تعد تنتظر التوقيع؛ حُدّثت القائمة."); closeSteps(); }
  }, [pendingOnly, approvalKeys, listLoading, listError, pendingRows, folderSearch.openPlan, folderSearch.openAnalysis]);
  useEffect(() => { if (folderSearch.plans) setShowPlans(true); }, [folderSearch.plans]);
  // مواد التقويم من ١٠٠: نتيجتها النهائية معدل الفترتين، تُحفظ تلقائيًا في تحليل الاختبار النهائي وتتحدث عند تعديل درجات الفترتين.
  useEffect(() => {
    // المعلم قد لا يرى تحليل الفترة الأولى؛ لا يسمح له استبدال النهائي بناتج عرض ناقص.
    if (!isAdmin || listLoading || listError || !list.length) return;
    const { inserts, updates } = continuousFinalSync(list as any, () => crypto.randomUUID());
    if (!inserts.length && !updates.length) return;
    let active = true;
    void (async () => {
      let saved = 0, failed = 0;
      for (const row of inserts) { const { error } = await supabase.from("result_analyses").insert(row as never); if (!error) saved++; else if (error.code !== "23505") failed++; }
      for (const { id, ...row } of updates) { const { error } = await supabase.from("result_analyses").update(row as never).eq("id", id); if (!error) saved++; else if (error.code !== "23505") failed++; }
      if (!active) return;
      if (failed) toast.error("تعذر حفظ بعض النتائج النهائية المحتسبة؛ أعد تحميل التحليلات للمحاولة مجددًا.");
      if (!saved) return;
      toast.success(`حُدّث ${ar(saved)} تحليل نهائي لمواد التقويم من ١٠٠ بمعدل الفترتين`);
      void load();
    })();
    return () => { active = false; };
  }, [list, listLoading, listError, isAdmin]);
  useEffect(() => { void load(); void supabase.auth.getUser().then(async ({ data }) => {
    setMe(data.user?.id ?? null);
    if (data.user) { const identity = await getMyIdentity(data.user.id); setMyName(identity.teacherName ?? ""); setMyTeacherId(identity.teacherId); }
    setIdentityReady(true);
  }).catch(() => { setIdentityReady(true); }); }, []);


  const st = useMemo(() => (cur ? stats(cur) : null), [cur]);
  const base = useMemo(() => (cur?.baseline_id ? list.find((x) => x.id === cur.baseline_id) ?? null : null), [cur, list]);
  const planGroups = useMemo(() => {
    const scopes = new Map(resultsFolderRows(list).map(r => [r.analysis.id ?? "", r.scope]));
    const rank: Record<string, number> = { p1: 1, p2: 2, final: 3, other: 0 };
    const latest = new Map<string, { a: Analysis; p: Plan; order: string }>();
    for (const a of list) for (const p of (wizOf(a).plans ?? []) as Plan[]) {
      const key = p.continuityKey ? remedialPlanFamily(a.id ?? "", p) : `${a.id ?? "draft"}:${p.id}`;
      const period = scopes.get(a.id ?? "")?.period ?? "other";
      const order = `${String(rank[period] ?? 0).padStart(2, "0")}:${a.created_at ?? ""}`;
      if ((latest.get(key)?.order ?? "") < order) latest.set(key, { a, p, order });
    }
    return list.map(a => ({ a, plans: [...latest.values()].filter(x => x.a.id === a.id).map(x => x.p) })).filter(g => g.plans.length);
  }, [list]);
  const q = folderSearch.q ?? "";
  const setQ = (value: string) => { void folderNavigate({ search: (prev) => ({ ...prev, q: value || undefined }), replace: true }); };
  const [pq, setPq] = useState("");
  const [insight, setInsight] = useState<null | "student" | "teacher">(null);
  const planTotal = planGroups.reduce((n, g) => n + g.plans.length, 0);
  const cmp = useMemo(() => {
    if (!cur || !base || !st) return null;
    const bs = stats(base);
    const bm = new Map(bs.valid.map((s) => [normName(s.name), pct(s.score, base.max_score)]));
    const rows = st.valid.flatMap((s) => { const b = bm.get(normName(s.name)); if (b == null) return []; const n = pct(s.score, cur.max_score); return [{ name: s.name, before: b, after: n, diff: n - b, level: levelOf(n, cur.thresholds) }]; });
    const improved = rows.filter((r) => r.diff > 0);
    const need = rows.filter((r) => r.level === "struggling" || r.level === "low");
    const success = rows.length ? (improved.length / rows.length) * 100 : 0;
    return { before: bs.avgPct, after: st.avgPct, delta: st.avgPct - bs.avgPct, rows, improved, need, success };
  }, [cur, base, st]);

  const set = (p: Partial<Analysis>) => setCur((c) => (c ? { ...c, ...p } : c));
  const setStudent = (i: number, p: Partial<Student>) => set({ students: cur!.students.map((s, j) => (j === i ? { ...s, ...p, unclear: false } : s)) });

  const onFile = async (f?: File) => {
    if (!f || !cur) return;
    setBusy("file");
    try {
      const r = await readFile(f, extract as any);
      set({ students: r.students, ...(r.max ? { max_score: r.max } : {}) });
      const u = r.students.filter((s) => s.unclear).length;
      toast.success(`استُخرج ${ar(r.students.length)} طالبًا${u ? ` — راجع ${ar(u)} درجة غير واضحة (مظللة)` : ""}`);
    } catch (e: any) { toast.error(e?.message ?? "تعذّر قراءة الملف"); }
    setBusy("");
  };

  const runAI = async () => {
    if (!cur || !st || !st.n) { toast.error("أدخل الدرجات أولًا"); return; }
    const c = criteria(cur.thresholds);
    const lines = [
      `المادة: ${cur.subject || "—"}، الصف: ${gradeSectionLabel(cur.grade, cur.section)}، نوع الاختبار: ${cur.exam_type || "—"}، الدرجة الكلية: ${cur.max_score}، النسبة المستهدفة: ${cur.target_pct}%`,
      `عدد الطلاب ${st.n}، المتوسط ${r1(st.avg)} (${r1(st.avgPct)}%)، أعلى ${st.max}، أدنى ${st.min}، نسبة النجاح ${r1(st.passPct)}%، نسبة الإتقان ${r1(st.masteryPct)}%، الفجوة عن المستهدف ${r1(st.gap)} نقطة مئوية.`,
      ...LEVELS.map((l) => `${l.label} (${c[l.key]}): ${st.groups[l.key].length}`),
      cmp ? `مقارنة بالتحليل السابق: المتوسط من ${r1(cmp.before)}% إلى ${r1(cmp.after)}%، تحسن ${cmp.improved.length} من ${cmp.rows.length}.` : "",
    ].join("\n");
    setBusy("ai");
    try { set({ ai: await analyze({ data: { summary: lines } }) }); toast.success("تم توليد التشخيص والخطط"); }
    catch (e: any) { toast.error(e?.message ?? "تعذّر التحليل"); }
    setBusy("");
  };

  const save = async () => {
    if (!cur) return;
    if (!cur.title.trim()) { toast.error("اكتب عنوان التحليل"); return; }
    setBusy("save");
    const { id, created_at, ...row } = cur as any;
    const q = id ? supabase.from("result_analyses").update(row as never).eq("id", id).select().single() : supabase.from("result_analyses").insert(row as never).select().single();
    const { data, error } = await q;
    setBusy("");
    if (error) { toast.error("تعذّر الحفظ"); return; }
    toast.success("تم الحفظ");
    set({ id: (data as any).id });
    void load();
  };

  const del = async (id: string) => {
    if (!confirm("حذف هذا التحليل؟")) return;
    await supabase.from("result_analyses").delete().eq("id", id);
    void load();
  };

  const navBtn = "grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold";
  const inp = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm";
  const card = "rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5";

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <style>{`@media print{@page{size:A4 portrait;margin:10mm}body{-webkit-print-color-adjust:exact;print-color-adjust:exact;background:var(--print-paper)!important}.no-print{display:none!important}.print-only{display:block!important}.ra-print{padding:0!important;max-width:none!important}.ra-print section{break-inside:avoid;box-shadow:none!important}table{font-size:10.5px}tr{break-inside:avoid}textarea,input{border:none!important;resize:none}}.print-only{display:none}@media print{.ra-screen{display:none!important}.ra-quick{display:block!important}}.ra-quick{display:none}`}</style>
      <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-8">
          {cur ? <button className={navBtn} onClick={() => setCur(null)} aria-label="رجوع"><ArrowRight className="h-5 w-5" /></button>
            : <Link to="/teacher-work" className={navBtn} aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>}
          <div className="text-sm text-muted-foreground">أعمال المعلم <span className="mx-1">/</span> <span className="font-medium text-foreground">تحليل النتائج</span></div>
        </div>
      </header>

      <main className="ra-print mx-auto max-w-6xl space-y-5 px-4 pb-16 pt-6 sm:px-8">
        {cur ? (
          <ResultsWizard analysisId={cur.id} analyses={list} key={`${cur.id ?? "new"}:${cur.updated_at ?? ""}`} initial={toWizard(cur, resultsFolderRows(list).find((r) => r.analysis.id === cur.id)?.scope.period)} importFile={async (f) => (await readFile(f, extract as any)).students} onSave={async (w0, revision) => {
            if (!w0.info.year.trim() || !w0.info.term || !w0.info.period) { toast.error("حدد العام والفصل الدراسي والفترة قبل الحفظ"); return false; }
            const sc = new Map<string, number | null>();
            w0.classes.slice(0, w0.set.count).forEach((c) => c.st.forEach((s) => { const v = w0.set.mode === "compare" ? s.b : s.a; sc.set(String(s.n).replace(/\s+/g, " ").trim(), typeof v === "number" ? v : null); }));
            const mx = w0.set.max;
            const ps = mx === 60 ? 35 : w0.set.pass;
            const pr = closeImprovedPlans((w0.plans ?? []) as Plan[], sc, ps, supportCeiling(mx, ps));
            const w = pr.closed.length ? { ...w0, plans: pr.plans } : w0;
            const flat = w.classes.slice(0, w.set.count).flatMap((c) => c.st.map((s) => ({ name: s.n, score: w.set.mode === "compare" ? s.b : s.a })));
            const row = { title: ("تحليل نتائج " + [w.info.subject, w.info.grade, w.info.testType].filter(Boolean).join(" - ")).trim(), subject: w.info.subject, grade: w.info.grade, section: w.classes.slice(0, w.set.count).map((c) => c.name).join("، "), exam_type: w.info.testType, max_score: w.set.max, thresholds: { struggling: w.set.max ? (w.set.pass / w.set.max) * 100 : 50, low: 70, mid: 90 }, students: flat, wizard: w };
            const oldScope = resultsFolderRows(list).find((r) => r.analysis.id === cur.id)?.scope;
            const moved = cur.id && oldScope && resultsScopeChanged(oldScope, w.info);
            if (moved && !confirm("تغيّر العام أو الفصل أو الفترة. سيُحفظ تحليل جديد ويبقى السابق كما هو؛ هل تريد المتابعة؟")) return false;
            const { data: result, error } = await supabase.rpc('save_result_revision', { _id: cur.id && !moved ? cur.id : null as any, _expected: cur.id && !moved ? cur.updated_at ?? null as any : null as any, _row: row as any, _previous: revision?.previous as any ?? [], _choice: revision?.choice ?? null as any });
            if (error) { toast.error(error.message || "تعذّر الحفظ؛ لم يُحفظ أي تعديل"); return false; }
            const saved = result as unknown as {id:string;ids:string[];unresolved:number};
            const {data,error:reloadError}=await supabase.from('result_analyses').select('*').eq('id',saved.id).single();
            if(reloadError || !data){toast.error('حُفظ التحليل؛ أعد تحميل الصفحة لعرض فصوله.');void load();return true;}
            if(saved.ids.length>1) toast.success(`حُفظت النتائج في ${ar(saved.ids.length)} تحليلات مستقلة حسب الفصول`);
            if(saved.unresolved) toast.warning(`بقيت ${ar(saved.unresolved)} نتيجة غير مؤكدة في «غير مطابق»؛ يراجعها المدير دون تغيير درجاتها.`);
            if (pr.closed.length) toast.success(`أُغلقت ${ar(pr.closed.length)} خطة بقرار «تحققت الأهداف» مع بقاء سجلاتها: ${pr.closed.map((p) => p.students[0]).join("، ")}`);
            setCur(data as unknown as Analysis);
            const savedScope = resultsFolderRows([{ ...cur, ...row, id: (data as any).id }]).at(0)?.scope;
            if (savedScope) changeFolders({ resultGrade: savedScope.grade, resultYear: savedScope.year, resultTerm: savedScope.term, resultPeriod: savedScope.period });
            void load(); return true;
          }} />
        ) : distribution && isAdmin ? (
          <ResultsDistribution onBack={()=>setDistribution(false)} onApplied={()=>void load()}/>
        ) : weaknessReports ? (
          <TeacherWeaknessReports list={list} isAdmin={!!isAdmin} search={folderSearch} onChange={changeFolders} onBack={() => setWeaknessReports(false)} loading={listLoading} error={listError} onRetry={() => { void load(); }} />
        ) : missingGrades ? (
          <ResultsMissingGrades list={list} search={folderSearch} onChange={changeFolders} onBack={() => setMissingGrades(false)} loading={listLoading} error={listError} onRetry={() => { void load(); }} />
        ) : sessionNeeds && isAdmin ? (
          <SessionNeeds list={list} onBack={() => setSessionNeeds(false)} />
        ) : success ? (
          <StudentSuccess list={list} onBack={() => setSuccess(false)} onCard={async (aid, name, whole) => {
            const a = list.find((a) => a.id === aid); if (!a) return;
            const existing = ((wizOf(a).plans ?? []) as Plan[]).find((p) => p.id === `excellence-${name}`);
            const p: Plan = existing ?? { id: `excellence-${name}`, type: "enr", title: `بطاقة تحفيز ${name}`, students: [name], skills: "المحافظة على التميّز", strategy: "تحفيز ودعم الأسرة", activities: "", tool: "درجات الاختبارات", weeks: 1, sessionsPlanned: 0, start: "", end: "", status: "active", notes: "", sessions: [], post: {}, parentCards: { [name]: excellenceCard() } };
            setParent({ a, p, whole });
          }} />
        ) : insight ? (
          <ResultsInsights list={list as any} initial={insight} isAdmin={isAdmin} onBack={() => { setInsight(null); if (insightFromStrug) { setInsightFromStrug(false); setStrug(true); } }} />
        ) : prog ? (
          <ResultsProgress list={list as any} onBack={() => setProg(false)} />
        ) : strug ? (
          <StrugglersReport list={list as any} onBack={() => setStrug(false)} onStudentReport={() => { setStrug(false); setInsightFromStrug(true); setInsight("student"); }} />
        ) : board ? (
          <div><button className={`${navBtn} mb-2`} onClick={() => setBoard(false)} aria-label="رجوع"><ArrowRight className="h-5 w-5" /></button><TeacherFollowup ownOnly={!isAdmin} /></div>
        ) : periods ? (
          <div><button className={`${navBtn} mb-2`} onClick={() => setPeriods(false)} aria-label="رجوع"><ArrowRight className="h-5 w-5" /></button><ResultsPeriodSummary list={list} /></div>
        ) : enrDoc ? (
          <EnrichmentDocs isAdmin={!!isAdmin} onBack={() => setEnrDoc(false)} />
        ) : showPlans ? (
          <div className="ra-screen"><PlansHub pendingOnly={pendingOnly} pendingLoading={pendingOnly && (listLoading || !identityReady || !approvalKeys)} pendingError={Boolean(listError) || approvalError} onRetry={() => void load()} initialTeacher={!pendingOnly && !isAdmin ? myName : ""} onEnrich={() => setEnrDoc(true)} groups={(pendingOnly ? myAnalyses.map(a => ({ a, plans: pendingRows.filter(r => r.a.id === a.id).map(r => r.p) })).filter(g => g.plans.length) : planGroups).filter((g) => match(g.a, pq) || g.plans.some((p: any) => JSON.stringify(p).includes(pq.trim())))} q={pq} setQ={setPq} onBack={() => { setShowPlans(false); void folderNavigate({ search: prev => ({ ...prev, plans: undefined, openPlan: undefined, openAnalysis: undefined }), replace: true }); }} onPrint={(a, p) => doPrint({ kind: "plan", a, p })} onParent={(a, p) => setParent({ a, p })} onSteps={(a,p) => setSteps({a,p})} onOpen={(a) => { setShowPlans(false); setCur(a); }} /></div>
        ) : (
          <div className="ra-screen">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h1 className="text-2xl font-extrabold text-primary">تحليل النتائج</h1><p className="text-sm text-muted-foreground">حوّل نتائج الطلاب إلى تشخيص وخطط علاجية وإثرائية قابلة للمتابعة.</p></div>
            </div>
            <FunctionGrid label="وظائف تحليل النتائج" className="my-5">
              <FunctionCard axis="التعليم" icon={Users} onClick={() => setBoard(true)}>لوحة المتابعة</FunctionCard>
              <FunctionCard axis="التعليم" icon={Plus} onClick={() => setCur(blank())}>تحليل جديد</FunctionCard>
              {isAdmin && <FunctionCard axis="الجودة" icon={GraduationCap} onClick={() => void navigate({ to: "/teacher-work/student-levels" })}>بطاقة مستوى الطالب</FunctionCard>}
              {isAdmin && <FunctionCard axis="التعليم" icon={Users} onClick={()=>setDistribution(true)}>توزيع الطلاب ومراجعة المطابقة</FunctionCard>}
              <FunctionCard axis="الجودة" onClick={() => setSuccess(true)}>تميّز الطلاب ومتابعة التقدم</FunctionCard>
              {isAdmin && <FunctionCard axis="التعليم" icon={ClipboardList} onClick={() => setSessionNeeds(true)}>احتياج الحصص العلاجية والإثرائية</FunctionCard>}
              <FunctionCard axis="الجودة" onClick={() => setProg(true)}>التحليل الشامل والمتابعة</FunctionCard>
              <FunctionCard axis="التعليم" onClick={() => setInsight("teacher")}>تقرير المعلم</FunctionCard>
              <FunctionCard axis="التعليم" onClick={() => setStrug(true)}>الطلاب المتعثرون حسب الصف</FunctionCard>
              <FunctionCard axis="التعليم" icon={ClipboardList} onClick={() => setShowPlans(true)}>الخطط العلاجية والدعم{planTotal ? ` (${ar(planTotal)})` : ""}</FunctionCard>
              <FunctionCard axis="الجودة" icon={CalendarRange} onClick={() => setPeriods(true)}>احتساب الفترات واحتياج الطلاب</FunctionCard>
              <FunctionCard axis="التعليم" icon={ClipboardList} onClick={() => setMissingGrades(true)}>تقرير الدرجات المفقودة</FunctionCard>
              <FunctionCard axis="الجودة" icon={ClipboardList} onClick={() => setWeaknessReports(true)}>تقارير الضعف لدى المعلمين</FunctionCard>
            </FunctionGrid>
            <div className="mt-4"><SearchBox q={q} setQ={setQ} ph="ابحث عن تحليل بالعنوان أو المادة أو الصف أو المعلم أو نوع الاختبار" /></div>
            <ResultsAnalysisFolders list={list} search={folderSearch} onChange={changeFolders} onNew={newInFolder} matches={(a) => match(a, q)} render={(sl) => <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {sl.map((a) => { const s = stats(a); return (
                  <div key={a.id} className={`${card} cursor-pointer transition hover:border-gold`} onClick={() => setCur(a)}>
                    <div className="flex items-start justify-between gap-2">
                      <div><b className="text-primary">{a.title}</b><p className="text-xs text-muted-foreground">{a.subject} · {gradeSectionLabel(a.grade, a.section)} · {a.exam_type}</p><p className="mt-1 text-xs text-muted-foreground">{[wizOf(a).info?.year, wizOf(a).info?.term, wizOf(a).info?.period ? periodLabel(wizOf(a).info.period as PeriodKey) : "الفترة غير محددة"].filter(Boolean).join(" · ")}</p>{(a as any).wizard?.info?.teacher ? <p className="mt-1 text-[11px] text-muted-foreground">المعلمون: {(a as any).wizard.info.teacher}</p> : null}{isContinuousFinal(a as any) ? <p className="mt-1 inline-block rounded-full border border-gold/50 px-2 py-0.5 text-[10px] font-bold text-gold">محسوب تلقائيًا من معدل الفترتين</p> : null}</div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button onClick={(e) => { e.stopPropagation(); doPrint({ kind: "analysis", a }); }} className="text-primary hover:text-gold" title="طباعة سريعة للتقرير" aria-label="طباعة سريعة"><Printer className="h-4 w-4" /></button>
                        {isAdmin || (me && (a as any).created_by === me) ? <button onClick={(e) => { e.stopPropagation(); void del(a.id!); }} className="text-muted-foreground hover:text-destructive" aria-label="حذف"><Trash2 className="h-4 w-4" /></button>
                          : <span className="shrink-0 rounded-full border border-gold/50 px-2 py-0.5 text-[10px] font-bold text-gold">مشترك معي</span>}
                      </div>
                    </div>
                    <div className="mt-3 flex gap-3 text-xs"><span>الطلاب {ar(s.n)}</span><span>المتوسط {ar(r1(s.avgPct))}٪</span><span>النجاح {ar(r1(s.passPct))}٪</span></div>
                  </div>
                ); })}
              </div>} />
            {history.length > 0 && <section aria-label="النسخ السابقة المؤرخة" className={`${card} mt-5 space-y-3`}><h2 className="font-bold text-primary">النسخ السابقة المؤرخة</h2><p className="text-sm text-muted-foreground">للاطلاع فقط؛ لا تدخل في نتائج الطلاب الحالية أو إحصائياتها.</p>{history.filter(v=>match(v.payload.analysis,q)).map(v=><Button key={v.id} variant="outline" className="h-auto w-full whitespace-normal justify-start text-right" onClick={()=>setOldVersion({title:v.title,analysis:v.payload.analysis})}>{v.title}</Button>)}</section>}
          </div>
        )}
      </main>
      <Dialog open={!!oldVersion} onOpenChange={open=>{if(!open)setOldVersion(null);}}><DialogContent dir="rtl" className="max-h-[85vh] overflow-y-auto"><DialogTitle>{oldVersion?.title}</DialogTitle><DialogDescription>نسخة محفوظة للاطلاع دون تغيير النتائج الحالية.</DialogDescription>{oldVersion && <><p>{oldVersion.analysis.subject} · {oldVersion.analysis.grade}</p><table className="w-full text-sm"><thead><tr><th className="text-right">الطالب</th><th>الدرجة</th></tr></thead><tbody>{oldVersion.analysis.students.map((s,i)=><tr key={i}><td className="py-2">{s.name}</td><td className="text-center">{s.score??'لم تُرصد'} / {oldVersion.analysis.max_score}</td></tr>)}</tbody></table>{((wizOf(oldVersion.analysis).plans??[]) as Plan[]).map(p=><section key={p.id} className="rounded-lg border border-border p-3"><h3 className="font-bold">{p.title}</h3><p>{p.students.join('، ')}</p><p>{p.skills}</p><p>{p.activities}</p><p>{p.notes}</p></section>)}</>}</DialogContent></Dialog>
      <div className="ra-quick">{pp?.kind === "analysis" ? <AnalysisPrintDoc a={pp.a} /> : pp?.kind === "plan" ? <PlanQuickPrint a={pp.a} p={pp.p} /> : null}</div>
      {steps && <RemedialOfficialEditor analysisId={steps.a.id} plan={steps.p} currentScore={studentsOf(steps.a).find(s => s.n === steps.p.students[0])?.score ?? null} currentMax={Number(wizOf(steps.a).set?.max) || steps.a.max_score} currentPeriod={wizInfo(steps.a).period} onClose={closeSteps} onSaved={() => { closeSteps(); void load(); }} />}
      {parent && <ParentCards analysisId={parent.a.id} analyses={list} key={`${parent.a.id}-${parent.p.id}`} plan={parent.p} students={studentsOf(parent.a)} max={Number(wizOf(parent.a).set?.max) || parent.a.max_score} info={{ subject: parent.a.subject, grade: gradeDisplay(parent.a.grade), school: wizInfo(parent.a).school, teacher: wizInfo(parent.a).teacher, whole: parent.whole }} onClose={() => setParent(null)} onSave={async (name, draft) => {
        if (!parent.a.id) throw new Error("missing analysis");
        const wizard = wizOf(parent.a);
        const p = { ...parent.p, parentCards: { ...parent.p.parentCards, [name]: draft } };
        const plans = (wizard.plans ?? []) as Plan[];
        const updated = { ...wizard, plans: plans.some((x) => x.id === p.id) ? plans.map((x) => x.id === p.id ? p : x) : [...plans, p] };
        const { error } = await supabase.from("result_analyses").update({ wizard: updated } as never).eq("id", parent.a.id);
        if (error) throw error;
        setParent({ a: { ...parent.a, wizard: updated } as Analysis, p }); void load(); toast.success("حُفظت البطاقة");
      }} />}
    </div>
  );
}

/** طباعة سريعة: تقرير التحليل من الشاشة الرئيسية */
function AnalysisPrintDoc({ a }: { a: Analysis }) {
  const I = wizInfo(a);
  const w = wizOf(a);
  const s = stats(a);
  const c = criteria(a.thresholds);
  const st = studentsOf(a);
  const lv: Record<LevelKey, WizStudent[]> = { struggling: [], low: [], mid: [], high: [] };
  st.forEach((x) => { if (isG(x.score)) lv[levelOf(pct(x.score, a.max_score), a.thresholds)].push(x); });
  const top = st.filter((x) => isG(x.score)).sort((x, y) => (y.score as number) - (x.score as number)).slice(0, 10);
  const teachers = splitT(I.teacher);
  const tbl = "w-full border-collapse text-[11px] [&_td]:border [&_td]:border-border [&_td]:p-1.5 [&_th]:border [&_th]:border-border [&_th]:bg-primary [&_th]:p-1.5 [&_th]:text-primary-foreground";
  const mx = +(w?.set?.max ?? 0) || a.max_score || 100;
  const pass = +(w?.set?.pass ?? 0) || Math.round(((a.thresholds?.struggling ?? 50) / 100) * mx);
  return (
    <div className="text-[12px]">
      <PrintHeader title={`تقرير تحليل نتائج ${I.testType || a.exam_type || "الاختبار"}`} sub={[I.subject || a.subject, I.grade || a.grade].filter(Boolean).join(" — ")} />
      <table className={`${tbl} mb-3`}><tbody>
        <tr><td className="bg-muted font-bold">الإدارة التعليمية</td><td>{I.region}</td><td className="bg-muted font-bold">مكتب التعليم</td><td>{I.office}</td></tr>
        <tr><td className="bg-muted font-bold">المدرسة</td><td>{I.school}</td><td className="bg-muted font-bold">معلم المادة</td><td>{I.teacher}</td></tr>
        <tr><td className="bg-muted font-bold">المادة</td><td>{I.subject || a.subject}</td><td className="bg-muted font-bold">الصف</td><td>{gradeDisplay(I.grade || a.grade)}</td></tr>
        <tr><td className="bg-muted font-bold">نوع الاختبار</td><td>{I.testType || a.exam_type}</td><td className="bg-muted font-bold">الفصل / العام</td><td>{[I.term, I.year].filter(Boolean).join(" — ")}</td></tr>
        <tr><td className="bg-muted font-bold">الدرجة العظمى</td><td>{ar(mx)}</td><td className="bg-muted font-bold">حد النجاح</td><td>{ar(pass)}</td></tr>
        <tr><td className="bg-muted font-bold">الفصول</td><td colSpan={3}>{cleanSections(I.grade || a.grade, a.section).join("، ") || "الكل"}</td></tr>
      </tbody></table>
      {st.length > 0 && <>
        <h3 className="mb-1 font-extrabold text-primary">أولًا: المؤشرات العامة</h3>
        <table className={`${tbl} mb-3`}><tbody>
          <tr><td className="bg-muted font-bold">عدد الطلاب</td><td>{ar(s.n)}</td><td className="bg-muted font-bold">المتوسط</td><td>{ar(r1(s.avg))} ({ar(r1(s.avgPct))}٪)</td></tr>
          <tr><td className="bg-muted font-bold">أعلى درجة</td><td>{ar(s.max)}</td><td className="bg-muted font-bold">أدنى درجة</td><td>{ar(s.min)}</td></tr>
          <tr><td className="bg-muted font-bold">نسبة النجاح</td><td>{ar(r1(s.passPct))}٪</td><td className="bg-muted font-bold">نسبة الإتقان</td><td>{ar(r1(s.masteryPct))}٪</td></tr>
          <tr><td className="bg-muted font-bold">الفجوة عن المستهدف</td><td colSpan={3}>{ar(r1(s.gap))} نقطة مئوية (المستهدف {ar(a.target_pct)}٪)</td></tr>
        </tbody></table>
        <h3 className="mb-1 mt-3 font-extrabold text-primary">ثانيًا: المستويات</h3>
        <table className={`${tbl} mb-3`}><thead><tr><th>المستوى</th><th>المعيار</th><th>العدد</th><th>أسماء الطلاب</th></tr></thead>
          <tbody>{LEVELS.map((l) => <tr key={l.key}><td className="font-bold">{l.label}</td><td className="text-center">{c[l.key]}</td><td className="text-center">{ar(lv[l.key].length)}</td><td>{lv[l.key].map((x) => x.n).join("، ") || "—"}</td></tr>)}</tbody>
        </table>
        <h3 className="mb-1 mt-3 font-extrabold text-primary">ثالثًا: قائمة الدرجات</h3>
        <table className={`${tbl} mb-3`}><thead><tr><th>م</th><th>اسم الطالب</th><th>الفصل</th><th>الدرجة</th><th>النسبة</th><th>المستوى</th></tr></thead>
          <tbody>{st.map((x, i) => { const sc = x.score; const lp = isG(sc) ? LEVELS.find((l) => l.key === levelOf(pct(sc, mx), a.thresholds))?.label : null; return <tr key={i}><td className="text-center">{i + 1}</td><td>{x.n}</td><td className="text-center">{x.c}</td><td className="text-center">{isG(sc) ? ar(sc) : "غ"}</td><td className="text-center">{isG(sc) ? `${ar(r1(pct(sc, mx)))}٪` : "—"}</td><td className="text-center">{lp ?? "—"}</td></tr>; })}</tbody>
        </table>
        {top.length > 0 && <><h3 className="mb-1 mt-3 font-extrabold text-primary">أعلى 10 درجات</h3>
          <p className="mb-3">{top.map((x) => `${x.n} (${ar(x.score as number)})`).join("، ")}</p></>}
      </>}
      {(w?.notes || w?.recs) && <div className="mt-3 space-y-2">
        {w?.notes ? <><h3 className="font-extrabold text-primary">الملاحظات</h3><p className="whitespace-pre-wrap rounded border border-border p-2">{w.notes}</p></> : null}
        {w?.recs ? <><h3 className="font-extrabold text-primary">التوصيات</h3><p className="whitespace-pre-wrap rounded border border-border p-2">{w.recs}</p></> : null}
      </div>}
      <div className="mt-8 grid gap-8 text-center" style={{ breakInside: "avoid", gridTemplateColumns: `repeat(${Math.min(teachers.length || 1, 3) + 1}, minmax(0,1fr))` }}>
        {(teachers.length ? teachers : [""]).map((t, i) => <div key={i}><b>معلم المادة</b><p className="mt-2">{t}</p><p className="mt-4">التوقيع: ....................</p></div>)}
        <div><b>مدير المدرسة</b><p className="mt-2">{I.principal}</p><p className="mt-4">التوقيع: ....................</p></div>
      </div>
    </div>
  );
}

/** طباعة سريعة: خطة علاجية / إثرائية / دعم مولدة من تحليل محفوظ */
function PlanQuickPrint({ a, p }: { a: Analysis; p: Plan }) {
  const w = wizOf(a);
  const I = wizInfo(a);
  const mx = +(w?.set?.max ?? 0) || a.max_score || 100;
  return (
    <div className="text-[12px]">
      <PrintHeader title={p.type === "rem" ? "خطة علاجية" : "خطة إثرائية"} sub={[I.subject || a.subject, gradeDisplay(I.grade || a.grade)].filter(Boolean).join(" — ")} />
      <PlanDoc analysisId={a.id} p={p} max={mx} currentPeriod={I.period} info={{ teacher: I.teacher, principal: I.principal, subject: I.subject || a.subject, grade: gradeDisplay(I.grade || a.grade) }} students={studentsOf(a)} />
    </div>
  );
}

/** شاشة الخطط العلاجية والدعم المولدة من كل التحليلات المحفوظة */
const isSupportPlan = (p: Plan) => p.type === "rem" && p.title.trim().startsWith("خطة دعم");
function PlansHub({ onEnrich, groups: allGroups, onBack, onPrint, onOpen, onParent, onSteps, q, setQ, initialTeacher = "", pendingOnly = false, pendingLoading = false, pendingError = false, onRetry }: { pendingOnly?: boolean; pendingLoading?: boolean; pendingError?: boolean; onRetry: () => void; initialTeacher?: string; onEnrich: () => void; q: string; setQ: (v: string) => void; groups: { a: Analysis; plans: Plan[] }[]; onBack: () => void; onPrint: (a: Analysis, p: Plan) => void; onOpen: (a: Analysis) => void; onParent: (a: Analysis, p: Plan) => void; onSteps: (a: Analysis, p: Plan) => void }) {
  const [kind, setKind] = useState<"rem" | "sup">("rem");
  const [teacher, setTeacher] = useState<string | null>(null);
  useEffect(() => { if (initialTeacher) setTeacher(initialTeacher); }, [initialTeacher]);
  const kindGroups = allGroups.map((g) => ({ ...g, plans: g.plans.filter((p) => p.type === "rem" && (kind === "sup") === isSupportPlan(p)) })).filter((g) => g.plans.length);
  const teacherCounts = new Map<string, number>();
  for (const g of kindGroups) { const t = wizInfo(g.a).teacher.trim(); if (t) teacherCounts.set(t, (teacherCounts.get(t) ?? 0) + g.plans.length); }
  const teachers = [...teacherCounts.entries()].sort((a, b) => b[1] - a[1]);
  const groups = teacher ? kindGroups.filter((g) => wizInfo(g.a).teacher.trim() === teacher) : kindGroups;
  const kindLabel = kind === "rem" ? "الخطط العلاجية" : "خطط الدعم";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-primary">{pendingOnly ? "خطط تنتظر توقيعك" : kindLabel}</h1><p className="text-sm text-muted-foreground">{pendingOnly ? pendingLoading ? "جارٍ تحميل الخطط المنتظرة للتوقيع…" : pendingError ? "تعذر التأكد من عدد الخطط؛ أعد المحاولة." : `الخطط غير الموقعة فقط (${ar(allGroups.reduce((n, g) => n + g.plans.length, 0))}) — افتح الخطة لإعدادها وتوقيعها.` : "جميع الخطط المولدة من تحليلات النتائج المحفوظة — اطبع أي خطة مباشرة."}</p></div>
        <div className="flex gap-2">{!pendingOnly && <button onClick={onEnrich} className="inline-flex h-11 items-center gap-2 rounded-lg bg-gold px-4 font-bold text-primary">✨ الخطط الإثرائية</button>}<button onClick={onBack} className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 font-bold text-primary"><ArrowRight className="h-4 w-4" /> رجوع</button></div>
      </div>
      {!pendingOnly && <div role="group" aria-label="نوع الخطط" className="flex gap-2 border-b border-border pb-3">{(["rem", "sup"] as const).map((k) => <Button key={k} variant={kind === k ? "default" : "outline"} aria-pressed={kind === k} onClick={() => { setKind(k); setTeacher(null); }}>{k === "rem" ? "الخطط العلاجية" : "خطط الدعم"} ({ar(allGroups.reduce((n, g) => n + g.plans.filter((p) => p.type === "rem" && (k === "sup") === isSupportPlan(p)).length, 0))})</Button>)}</div>}
      {!pendingOnly && <PlanApprovalAlerts groups={groups} />}
      {!pendingOnly && kind === "rem" && <DiagnosticPlans />}
      {!pendingOnly && teachers.length > 1 && (
        <div role="group" aria-label="تصفية حسب المعلم" className="flex flex-wrap gap-2">
          <Button size="sm" variant={teacher === null ? "default" : "outline"} aria-pressed={teacher === null} onClick={() => setTeacher(null)}>جميع المعلمين ({ar(kindGroups.reduce((n, g) => n + g.plans.length, 0))})</Button>
          {teachers.map(([t, n]) => <Button key={t} size="sm" variant={teacher === t ? "default" : "outline"} aria-pressed={teacher === t} onClick={() => setTeacher(teacher === t ? null : t)}>{t} ({ar(n)})</Button>)}
        </div>
      )}
      <SearchBox q={q} setQ={setQ} ph="ابحث عن خطة بالمادة أو الصف أو المعلم أو محتوى الخطة" />
      {pendingOnly && pendingError ? <div role="alert"><p>تعذر تحميل الخطط المنتظرة للتوقيع.</p><Button onClick={onRetry}>إعادة تحميل الخطط</Button></div> : pendingOnly && pendingLoading ? <p role="status">جارٍ تحميل الخطط المنتظرة للتوقيع…</p> : !groups.length ? <p className="rounded-2xl border border-border bg-card p-5 text-center text-sm text-muted-foreground">{pendingOnly ? "لا توجد خطط تنتظر توقيعك حاليًا." : `لا توجد ${kindLabel} بعد — افتح أي تحليل ثم انتقل إلى خطوة «الخطط العلاجية والدعم» وولّد الخطط.`}</p> : (
        <GradeFolders items={groups} grade={gradeOfA} prefix="خطط" count={(g) => g.plans.length} searching={pendingOnly || !!q.trim()} render={(gs) => <div className="space-y-5">
          {gs.map((g) => (
            <section key={g.a.id} className="rounded-2xl border border-border bg-card p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div><b className="text-primary">{g.a.title}</b><p className="text-xs text-muted-foreground">{g.a.subject} · {gradeSectionLabel(g.a.grade, g.a.section)}</p></div>
                <button onClick={() => onOpen(g.a)} className="text-xs font-bold text-primary hover:underline">فتح التحليل</button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {g.plans.map((p) => (
                  <div key={p.id} data-plan-id={p.id} data-analysis-id={g.a.id} className="flex flex-col justify-between rounded-xl border border-border bg-muted/30 p-3">
                    <div>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${p.type === "rem" ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}>{p.type === "rem" ? (isSupportPlan(p) ? "دعم" : "علاجية") : "إثرائية"}{p.students.length === 1 ? " — فردية" : " — جماعية"}</span>
                      <b className="mt-2 block text-sm">{p.title}</b>
                      {p.students.length === 1 && <p className="mt-1 rounded-lg bg-primary/10 px-2 py-1 text-sm font-extrabold text-primary">👤 الطالب: {p.students[0]}</p>}
                      {p.continuedFromPeriod && <span className="mt-2 inline-block rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">مستمرة من {periodLabel(p.continuedFromPeriod)}</span>}
                      {p.closureDecision && <span className="ms-1 mt-2 inline-block rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success">{p.closureDecision}</span>}
                      {p.type === 'rem' && <PlanApprovalLabel analysisId={g.a.id} plan={p} />}
                      <p className="mt-1 text-xs text-muted-foreground">الطلاب {ar(p.students.length)} · الجلسات {ar(p.sessions?.length ?? 0)}/{ar(p.sessionsPlanned)} · {p.start} — {p.end}</p>
                    </div>
                    <button onClick={() => onPrint(g.a, p)} className="mt-3 inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground"><Printer className="h-4 w-4" /> طباعة سريعة</button>
                    {p.type === "rem" && <Button variant="outline" size="sm" className="mt-2" onClick={() => onParent(g.a, p)}>بطاقات ولي الأمر</Button>}
                    {p.type === "rem" && (pendingOnly ? <Link to="/teacher-work/results" search={{ plans: "pending", openAnalysis: g.a.id!, openPlan: p.id }} className="mt-2 rounded-lg border border-border p-2 text-center text-sm font-bold text-primary">فتح للتوقيع</Link> : <Button variant="outline" size="sm" className="mt-2" onClick={() => onSteps(g.a,p)}>خطوات الخطة واعتمادها</Button>)}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>} />
      )}
    </div>
  );
}
const gradeOfA = (g: { a: Analysis }) => g.a.grade;

function ListEdit({ title, items, onChange, card }: { title: string; items: string[]; onChange: (v: string[]) => void; card: string }) {
  return (
    <section className={card}>
      <h2 className="mb-2 font-extrabold text-primary">{title}</h2>
      <ol className="space-y-1.5">{items.map((t, i) => (
        <li key={i} className="flex gap-2"><span className="mt-2 text-xs font-bold text-gold">{ar(i + 1)}</span>
          <textarea rows={1} className="min-h-9 flex-1 rounded-lg border border-input bg-background px-2 py-1.5 text-sm [field-sizing:content]" value={t} onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} />
          <button className="no-print text-muted-foreground hover:text-destructive" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="حذف"><X className="h-4 w-4" /></button></li>
      ))}</ol>
      <button className="no-print mt-2 text-xs font-bold text-primary" onClick={() => onChange([...items, ""])}>+ إضافة</button>
    </section>
  );
}

const PLAN_COLS: [keyof PlanRow, string][] = [["group", "الفئة المستهدفة"], ["skills", "المهارات المستهدفة"], ["goals", "الأهداف"], ["actions", "الإجراءات"], ["programs", "البرامج العلاجية"], ["extra_periods", "الحصص الإضافية"], ["activities", "الأنشطة"], ["strategies", "الاستراتيجيات"], ["duration", "مدة التنفيذ"], ["owner", "المسؤول"], ["tools", "أدوات القياس"], ["indicator", "مؤشر النجاح"]];
const ENR_COLS: [keyof EnrichRow, string][] = [["programs", "البرامج الإثرائية"], ["challenges", "التحديات"], ["projects", "المشروعات"], ["competitions", "المسابقات"], ["thinking", "مهارات التفكير العليا"], ["activities", "الأنشطة المتقدمة"], ["goals", "أهداف رفع التحصيل"]];

function RowsEdit<T extends Record<string, string>>({ title, rows, cols, onChange, card, empty }: { title: string; rows: T[]; cols: [keyof T, string][]; onChange: (r: T[]) => void; card: string; empty: T }) {
  return (
    <section className={card}>
      <h2 className="mb-3 font-extrabold text-primary">{title}</h2>
      {rows.map((r, i) => (
        <div key={i} className="mb-3 grid gap-2 rounded-xl border border-border bg-muted/30 p-3 sm:grid-cols-2 lg:grid-cols-3">
          {cols.map(([k, l]) => (
            <label key={String(k)} className="text-[11px] font-bold text-muted-foreground">{l}
              <textarea rows={2} className="w-full rounded-lg border border-input bg-background px-2 py-1 text-sm text-foreground [field-sizing:content]" value={r[k]} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} />
            </label>
          ))}
          <button className="no-print justify-self-start text-xs text-destructive" onClick={() => onChange(rows.filter((_, j) => j !== i))}>حذف هذا الصف</button>
        </div>
      ))}
      <button className="no-print text-xs font-bold text-primary" onClick={() => onChange([...rows, { ...empty }])}>+ إضافة صف</button>
    </section>
  );
}

function AISections({ ai, onChange, card }: { ai: ResultsAI; onChange: (a: ResultsAI) => void; card: string }) {
  const emptyPlan = Object.fromEntries(PLAN_COLS.map(([k]) => [k, ""])) as PlanRow;
  const emptyEnr = Object.fromEntries(ENR_COLS.map(([k]) => [k, ""])) as EnrichRow;
  const sugg = ai.suggestions as (ResultsAI["suggestions"][number] & { approved?: boolean })[];
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-3">
        <ListEdit title="التشخيص والملاحظات" items={ai.diagnosis} onChange={(v) => onChange({ ...ai, diagnosis: v })} card={card} />
        <ListEdit title="أولويات التدخل" items={ai.priorities} onChange={(v) => onChange({ ...ai, priorities: v })} card={card} />
        <ListEdit title="التوصيات التربوية" items={ai.recommendations} onChange={(v) => onChange({ ...ai, recommendations: v })} card={card} />
      </div>
      <RowsEdit title="الخطة العلاجية" rows={ai.remedial} cols={PLAN_COLS} onChange={(r) => onChange({ ...ai, remedial: r })} card={card} empty={emptyPlan} />
      <RowsEdit title="خطة المتميزين" rows={ai.enrichment} cols={ENR_COLS} onChange={(r) => onChange({ ...ai, enrichment: r })} card={card} empty={emptyEnr} />
      <section className={card}>
        <h2 className="mb-2 font-extrabold text-primary">البرامج والحصص الإضافية المقترحة</h2>
        <ul className="space-y-1.5">{sugg.map((s, i) => (
          <li key={i} className={`flex items-start gap-2 rounded-lg border p-2 ${s.approved ? "border-success/40 bg-success/5" : "border-border"}`}>
            <span className="mt-1.5 shrink-0 rounded bg-muted px-1.5 text-[10px] font-bold">{s.kind || "اقتراح"}</span>
            <textarea rows={1} className="flex-1 rounded border border-input bg-background px-2 py-1 text-sm [field-sizing:content]" value={s.text} onChange={(e) => onChange({ ...ai, suggestions: sugg.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
            {s.approved ? <span className="mt-1.5 text-[11px] font-bold text-success">معتمد</span> : null}
            <button className="no-print mt-1 text-success" title="اعتماد" onClick={() => onChange({ ...ai, suggestions: sugg.map((x, j) => (j === i ? { ...x, approved: !x.approved } : x)) })}><Check className="h-4 w-4" /></button>
            <button className="no-print mt-1 text-muted-foreground hover:text-destructive" title="حذف" onClick={() => onChange({ ...ai, suggestions: sugg.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></button>
          </li>
        ))}</ul>
        <button className="no-print mt-2 text-xs font-bold text-primary" onClick={() => onChange({ ...ai, suggestions: [...sugg, { text: "", kind: "" }] })}>+ إضافة اقتراح</button>
      </section>
    </>
  );
}

function match(a: Analysis, q: string) {
  const t = q.trim(); if (!t) return true;
  const w = (a as any).wizard?.info ?? {};
  return [a.title, a.subject, a.grade, a.section, a.exam_type, w.teacher, w.term, w.year].filter(Boolean).join(" ").includes(t);
}
function SearchBox({ q, setQ, ph }: { q: string; setQ: (v: string) => void; ph: string }) {
  return (
    <div className="relative no-print">
      <Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={ph} className="h-10 w-full rounded-lg border border-input bg-background pr-9 pl-9 text-sm" />
      {q ? <button onClick={() => setQ("")} className="absolute left-3 top-3 text-muted-foreground" aria-label="مسح"><X className="h-4 w-4" /></button> : null}
    </div>
  );
}

