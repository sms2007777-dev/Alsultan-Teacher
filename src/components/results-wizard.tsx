import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, FileUp, Loader2, Plus, Printer, Save, Sparkles, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { PlanDoc, ResultsPlans, type Plan } from "@/components/results-plans";
import { gradeDisplay, gradeRank, shortGradeName, toArabicDigits } from "@/lib/grade-order";
import type { SuccessAnalysis } from "@/lib/student-success";
import type { AssessmentKind } from "@/lib/results-periods";
import { StudentRegisterPrint } from '@/components/student-register-print';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { addResultsStudent, resultsGradeRegister } from '@/lib/results-grade-entry';
import { PERIODS, type PeriodKey } from "@/lib/results-progress";
import { sectionNumber, teacherClassFill, teacherScopeOptions, type ScopeOption } from "@/lib/results-teacher-scope";
import { previousResults, type RevisionChoice } from '@/lib/results-revisions';
import { Button } from '@/components/ui/button';

/* ======== النموذج ======== */
export type WStudent = { n: string; a: number | null; b: number | null };
export type WClass = { name: string; st: WStudent[] };
export type WInfo = { region: string; office: string; school: string; subject: string; grade: string; testType: string; term: string; year: string; teacher: string; principal: string; period?: string | undefined };
export type WState = {
  info: WInfo;
  set: { mode: "single" | "compare"; max: number; pass: number; near: number; count: number; t1: string; t2: string; assessment?: AssessmentKind };
  classes: WClass[]; notes: string; recs: string; plans?: Plan[];
};
const SHARED: (keyof WInfo)[] = ["region", "office", "school", "term", "year", "principal"];
export const blankWizard = (): WState => ({
  info: { region: "", office: "", school: "", subject: "", grade: "", testType: "", term: "", year: "1448هـ", teacher: "", principal: "" },
  set: { mode: "single", max: 100, pass: 50, near: 10, count: 1, t1: "الاختبار الأول", t2: "الاختبار الثاني" },
  classes: [{ name: "الفصل 1", st: [] }], notes: "", recs: "",
});

const STEPS = ["بيانات التقرير", "الإعدادات", "إدخال الدرجات", "لوحة النتائج", "تحديد المستويات", "الملاحظات والحفظ", "الخطط العلاجية والدعم"];
const BANDS = ["ممتاز", "جيد جدًا", "جيد", "مقبول", "دون حد النجاح"];
const BCOL = ["var(--success)", "var(--royal-700)", "var(--accent-gold)", "var(--royal-500)", "var(--danger)"];
const TEST_TYPES = ["اختبار تشخيصي", "اختبار قبلي", "اختبار بعدي", "اختبار فتري", "اختبار قصير", "اختبار نهاية الفصل", "اختبار نافس تجريبي", "اختبار محاكي"];
const GRADES = ["الأول الابتدائي", "الثاني الابتدائي", "الثالث الابتدائي", "الرابع الابتدائي", "الخامس الابتدائي", "السادس الابتدائي", "الأول المتوسط", "الثاني المتوسط", "الثالث المتوسط", "الأول الثانوي", "الثاني الثانوي", "الثالث الثانوي"];

const isG = (v: unknown): v is number => typeof v === "number" && !isNaN(v);
const fmt = (x: number) => String(Math.round((+x || 0) * 100) / 100);
const pc = (x: number) => fmt(x) + "%";
const nd = (s: string) => String(s ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/٫/g, ".");
const parseGrade = (v: string): number | null => { v = nd(v).trim(); if (!v || /^غ/.test(v)) return null; const x = parseFloat(v); return isNaN(x) ? null : x; };

type Flat = WStudent & { c: string };
function makeCalc(W: WState) {
  const M = +W.set.max || 100, P = M === 60 ? 35 : +W.set.pass || 0, CMP = W.set.mode === "compare";
  const band = (v: number) => (v < P ? 4 : v / M * 100 >= 90 ? 0 : v / M * 100 >= 80 ? 1 : v / M * 100 >= 70 ? 2 : 3);
  const stats = (list: Flat[], key: "a" | "b") => {
    const vals: number[] = []; let abs = 0;
    list.forEach((s) => (isG(s[key]) ? vals.push(+s[key]!) : abs++));
    const n = vals.length, sum = vals.reduce((a, b) => a + b, 0), mean = n ? sum / n : 0, so = [...vals].sort((a, b) => a - b);
    const med = n ? (n % 2 ? so[(n - 1) / 2]! : (so[n / 2 - 1]! + so[n / 2]!) / 2) : 0;
    const sd = n ? Math.sqrt(vals.reduce((a, v) => a + (v - mean) ** 2, 0) / n) : 0;
    const bands = [0, 0, 0, 0, 0]; vals.forEach((v) => bands[band(v)]!++);
    const pass = vals.filter((v) => v >= P).length;
    return { total: list.length, n, abs, pass, fail: n - pass, rate: n ? pass / n * 100 : 0, mean, meanP: mean / M * 100, med, sd, max: n ? so[n - 1]! : 0, min: n ? so[0]! : 0, bands };
  };
  const cmpStats = (list: Flat[]) => { let up = 0, dn = 0, eq = 0; list.forEach((s) => { if (isG(s.a) && isG(s.b)) { const d = s.b - s.a; d > 0 ? up++ : d < 0 ? dn++ : eq++; } }); return { up, dn, eq }; };
  const levels = (list: Flat[]) => {
    const k: "a" | "b" = CMP ? "b" : "a", nr = (+W.set.near || 10) * M / 100;
    const g = list.filter((s) => isG(s[k]));
    const v = (s: Flat) => s[k] as number;
    return {
      k, nr,
      low: g.filter((s) => v(s) < P).sort((a, b) => v(a) - v(b)),
      near: g.filter((s) => v(s) >= P - nr && v(s) < P + nr).sort((a, b) => v(a) - v(b)),
      top: g.filter((s) => v(s) / M * 100 >= 90).sort((a, b) => v(b) - v(a)),
      abs: list.filter((s) => !isG(s[k])),
      down: CMP ? list.filter((s) => isG(s.a) && isG(s.b) && s.b < s.a).sort((a, b) => (a.b! - a.a!) - (b.b! - b.a!)) : [],
    };
  };
  return { M, P, CMP, band, stats, cmpStats, levels };
}

/* ======== المكوّن ======== */
type Opt = ScopeOption;
// Shared classes: several teachers are stored in one info.teacher string separated by "، ".
const splitT = (s: string) => s.split("،").map((x) => x.trim()).filter(Boolean);
export function ResultsWizard({ initial, onSave, importFile, analysisId, analyses }: {
  analysisId?: string | undefined;
  analyses?: SuccessAnalysis[];
  initial: WState; onSave: (w: WState, revision?: RevisionChoice) => Promise<boolean>;
  importFile: (f: File) => Promise<{ name: string; score: number | null }[]>;
}) {
  const [W, setW] = useState<WState>(initial);
  const sameScope = initial.info.year === W.info.year && initial.info.term === W.info.term && initial.info.period === W.info.period;
  const previous = analysisId && sameScope ? [] : previousResults(analyses ?? [], W.info).filter(a=>a.id!==analysisId);
  const revisionKey = previous.map(a => `${a.id}:${(a as {updated_at?:string}).updated_at ?? ''}`).sort().join('|');
  const [revision, setRevision] = useState<{key:string;value:RevisionChoice} | null>(null);
  const [dismissedRevision, setDismissedRevision] = useState('');
  const needsRevision = !!revisionKey && revision?.key !== revisionKey;
  const chooseRevision = (choice:'keep'|'delete') => setRevision({key:revisionKey,value:{choice,previous:previous.map(a=>({id:a.id!,updated_at:(a as {updated_at?:string}).updated_at??null}))}});
  const [gradePrint, setGradePrint] = useState<number | 'all' | null>(null);
  const [newStudent, setNewStudent] = useState<{ name: string; a: string; b: string } | null>(null);
  const [step, setStep] = useState(0);
  const [cur, setCur] = useState(0);
  const [view, setView] = useState<"all" | number>("all");
  const [paste, setPaste] = useState("");
  const [impMode, setImpMode] = useState<"add" | "rep">("add");
  const [busy, setBusy] = useState("");
  const [pp, setPp] = useState<Plan | null>(null);
  const printPlan = (p: Plan) => { setPp(p); setTimeout(() => { void printPage().finally(() => setPp(null)); }, 80); };
  const [teachers, setTeachers] = useState<string[]>([]);
  const [opts, setOpts] = useState<Opt[]>([]);
  const sharedReady = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // البيانات الثابتة المشتركة + القوائم
  useEffect(() => {
    void (async () => {
      const [{ data: d }, { data: sp }, { data: t }, { data: asg }] = await Promise.all([
        supabase.from("results_defaults").select("info").eq("id", 1).maybeSingle(),
        supabase.from("school_profile").select("school_name, edu_dept, principal_name").eq("id", 1).maybeSingle(),
        supabase.from("teachers").select("id, full_name").order("full_name"),
        supabase.from("teacher_assignments").select("teacher_id, subject, grade, section"),
      ]);
      const sched: { teacher_id: string; subject: string; grade: string; section: string }[] = [];
      for (;;) {
        const { data: page } = await supabase.from("teacher_schedule").select("id, teacher_id, subject, grade, section").order("id").range(sched.length, sched.length + 499);
        if (!page?.length) break;
        sched.push(...page);
        if (page.length < 500) break;
      }
      const sh = (d?.info ?? {}) as Partial<WInfo>;
      setW((w) => {
        const info = { ...w.info };
        SHARED.forEach((k) => { if (!info[k] && sh[k]) info[k] = sh[k]!; });
        if (!info.school && sp?.school_name) info.school = sp.school_name;
        if (!info.region && sp?.edu_dept) info.region = sp.edu_dept;
        if (!info.principal && sp?.principal_name) info.principal = sp.principal_name;
        return { ...w, info };
      });
      const tm = new Map((t ?? []).map((x) => [x.id, x.full_name]));
      setTeachers((t ?? []).map((x) => x.full_name));
      const named = (a: { teacher_id: string; subject: string; grade: string; section: string }) => ({ teacher: tm.get(a.teacher_id) ?? "", subject: a.subject, grade: a.grade, section: a.section });
      setOpts(teacherScopeOptions((asg ?? []).map(named), sched.map(named)));
      sharedReady.current = true;
    })();
  }, []);

  const setInfo = (k: keyof WInfo, v: string) => {
    setW((w) => {
      let next = { ...w, info: { ...w.info, [k]: v } };
      if ((k === "teacher" || k === "subject") && !w.classes.some((c) => c.st.length)) {
        // ربط المعلم بمادته وفصوله من الإسناد/الجدول دون كتابة يدوية
        const fill = teacherClassFill(opts, splitT(next.info.teacher), next.info);
        if (fill.subject) next = { ...next, info: { ...next.info, subject: fill.subject } };
        if (fill.grade && fill.classes) next = { ...next, info: { ...next.info, grade: fill.grade }, classes: fill.classes.map((name) => ({ name, st: [] })), set: { ...next.set, count: fill.classes.length } };
        return next;
      }
      if (k === "period" && w.set.assessment === "exam") {
        const max = v === "final" ? 40 : 60;
        return { ...next, set: { ...w.set, max, pass: max === 60 ? 35 : 20 } };
      }
      if (k !== "grade" || w.classes.some((c) => c.st.length)) return next;
      const label = v.trim();
      if (!label) return next;
      return { ...next, classes: [{ name: label, st: [] }], set: { ...w.set, count: 1 } };
    });
    if (SHARED.includes(k) && sharedReady.current) {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        setW((w) => {
          const info = Object.fromEntries(SHARED.map((s) => [s, w.info[s]]));
          void supabase.from("results_defaults").upsert({ id: 1, info, updated_at: new Date().toISOString() }).then(({ error }) => { if (error) toast.error("تعذّر حفظ البيانات الثابتة"); });
          return w;
        });
      }, 700);
    }
  };
  const setS = (p: Partial<WState["set"]>) => setW((w) => ({ ...w, set: { ...w.set, ...p } }));
  const setClass = (i: number, c: Partial<WClass>) => setW((w) => ({ ...w, classes: w.classes.map((x, j) => (j === i ? { ...x, ...c } : x)) }));

  const C = useMemo(() => makeCalc(W), [W]);
  const all: Flat[] = useMemo(() => W.classes.slice(0, W.set.count).flatMap((c) => c.st.map((s) => ({ ...s, c: c.name }))), [W]);
  const isAll = /الكل$/.test(String(W.info.grade ?? "").trim());
  const scope = view === "all" ? all : (W.classes[view]?.st ?? []).map((s) => ({ ...s, c: W.classes[view]!.name }));

  const selT = splitT(W.info.teacher);
  const byT = (o: Opt) => !selT.length || selT.includes(o.teacher);
  const subjects = [...new Set(opts.filter(byT).map((o) => o.subject).filter(Boolean))];
  const gradeOptions = (() => {
    const filtered = opts.filter((o) => byT(o) && (!W.info.subject || o.subject === W.info.subject));
    const byRank = new Map<number, Set<number>>();
    for (const o of filtered.length ? filtered : opts) {
      const r = gradeRank(o.grade);
      if (r < 1 || r > 6 || /متوسط|ثانوي/.test(o.grade)) continue;
      const set = byRank.get(r) ?? new Set<number>();
      const sec = sectionNumber(String(o.section ?? ""));
      if (sec > 0) set.add(sec);
      byRank.set(r, set);
    }
    if (!byRank.size) for (const [r, cnt] of [[1, 2], [2, 2], [3, 2], [4, 3], [5, 4], [6, 2]] as const) byRank.set(r, new Set(Array.from({ length: cnt }, (_, i) => i + 1)));
    const out: string[] = [];
    for (const r of [...byRank.keys()].sort((a, b) => a - b)) {
      const name = shortGradeName(String(r));
      for (const sec of [...(byRank.get(r) ?? [])].sort((a, b) => a - b)) out.push(`${name} ${toArabicDigits(sec)}`);
      out.push(`${name} الكل`);
    }
    return [...new Set([...out, W.info.grade].filter(Boolean))];
  })();

  const setCount = (n: number) => {
    if (n < W.classes.length && W.classes.slice(n).some((c) => c.st.length) && !confirm("الفصول المحذوفة تحتوي على درجات، هل تريد حذفها؟")) return;
    setW((w) => {
      const short = shortGradeName(w.info.grade);
      const cl = w.classes.slice(0, n);
      while (cl.length < n) cl.push({ name: short ? `${short} ${toArabicDigits(cl.length + 1)}` : `الفصل ${cl.length + 1}`, st: [] });
      return { ...w, classes: cl, set: { ...w.set, count: n } };
    });
    if (cur >= n) setCur(0); if (view !== "all" && view >= n) setView("all");
  };
  const applyParsed = (list: WStudent[]) => {
    if (!list.length) { toast.error("لم يتم العثور على درجات"); return; }
    const k = W.classes[cur]!;
    setClass(cur, { st: impMode === "rep" ? list : [...k.st, ...list] });
    toast.success(`تمت إضافة ${list.length} طالب/ة`);
  };
  const fromPaste = () => {
    const out: WStudent[] = [];
    paste.split(/\r?\n/).forEach((line) => {
      const l = line.trim(); if (!l) return;
      const parts = l.split(/\t|\s{2,}|,|،|;/).map((x) => x.trim()).filter(Boolean);
      const toks = parts.length > 1 ? parts : l.split(/\s+/);
      const nums: (number | null)[] = []; const name: string[] = [];
      toks.forEach((t) => { const g = parseGrade(t); if (g !== null || /^غ/.test(nd(t).trim())) nums.push(g); else name.push(t); });
      const n = name.join(" ").replace(/^\d+[-.)]\s*/, "").trim();
      if (!nums.length && !n) return;
      if (!nums.length) { out.push({ n, a: null, b: null }); return; }
      const take = W.set.mode === "compare" ? nums.slice(-2) : nums.slice(-1);
      out.push({ n, a: take[0] ?? null, b: W.set.mode === "compare" ? (take[1] ?? null) : null });
    });
    applyParsed(out); setPaste("");
  };
  const onFile = async (f?: File) => {
    if (!f) return; setBusy("file");
    try { const r = await importFile(f); applyParsed(r.map((s) => ({ n: s.name, a: s.score, b: null }))); }
    catch (e: any) { toast.error(e?.message ?? "تعذّر قراءة الملف"); }
    setBusy("");
  };
  const genRecs = () => {
    if (!all.length) { toast.error("لا توجد درجات"); return; }
    const k = C.CMP ? "b" : "a", X = C.stats(all, k), Lv = C.levels(all), r: string[] = [];
    if (X.rate >= 90) r.push(`• نسبة النجاح مرتفعة (${pc(X.rate)})، يُوصى بتعزيز الممارسات التدريسية الحالية والمحافظة عليها.`);
    else if (X.rate >= 70) r.push(`• نسبة النجاح جيدة (${pc(X.rate)}) مع وجود فرصة للتحسين، يُوصى بالتركيز على المهارات الأقل إتقانًا.`);
    else r.push(`• نسبة النجاح (${pc(X.rate)}) تستدعي مراجعة أساليب التدريس وإعداد خطة علاجية شاملة للمهارات غير المتقنة.`);
    if (Lv.low.length) r.push(`• إعداد خطط علاجية فردية لعدد (${Lv.low.length}) طالب/ة دون حد النجاح، ومتابعتهم أسبوعيًا والتواصل مع أولياء أمورهم.`);
    if (Lv.near.length) r.push(`• تكثيف الدعم للطلاب القريبين من حد النجاح وعددهم (${Lv.near.length}) عبر مجموعات تقوية وأوراق عمل مركزة.`);
    if (Lv.top.length) r.push(`• تقديم برامج إثرائية وتحفيزية للمتفوقين وعددهم (${Lv.top.length}) وتوظيفهم في التعلم بالأقران.`);
    if (Lv.abs.length) r.push(`• متابعة الغائبين (${Lv.abs.length}) وإتاحة اختبار بديل لهم وفق الأنظمة.`);
    if (X.sd > C.M * 0.2) r.push(`• تباين كبير في الدرجات (الانحراف المعياري ${fmt(X.sd)})، يُوصى بتنويع استراتيجيات التدريس ومراعاة الفروق الفردية.`);
    if (C.CMP) { const A = C.stats(all, "a"), d = X.mean - A.mean; r.push(d >= 0 ? `• تحسّن متوسط الأداء بمقدار (${fmt(d)}) درجة بين الاختبارين، يُوصى بالاستمرار في الإجراءات المتبعة.` : `• تراجع متوسط الأداء بمقدار (${fmt(-d)}) درجة، يُوصى بدراسة الأسباب ومعالجتها.`); if (Lv.down.length) r.push(`• متابعة الطلاب الذين تراجع أداؤهم وعددهم (${Lv.down.length}) بشكل فردي.`); }
    if (W.set.count > 1 && !isAll) { const rows = classRows(); const b = rows[0], w = rows[rows.length - 1]; if (b && w && b !== w) r.push(`• الاستفادة من ممارسات ${b.name} (الأعلى أداءً) ونقلها إلى ${w.name} (الأدنى أداءً).`); }
    setW((x) => ({ ...x, recs: r.join("\n") })); toast.success("تم توليد التوصيات — يمكنك تعديلها");
  };
  const classRows = () => {
    const rows = W.classes.slice(0, W.set.count).map((c) => { const L = c.st.map((s) => ({ ...s, c: c.name })); return { name: c.name, A: C.stats(L, "a"), B: C.stats(L, "b"), rank: 0 }; });
    const key = (r: (typeof rows)[number]) => (C.CMP ? r.B.mean : r.A.mean);
    [...rows].sort((x, y) => key(y) - key(x)).forEach((r, i) => (r.rank = i + 1));
    return rows.sort((a, b) => a.rank - b.rank);
  };
  const save = async () => {
    if (!W.info.year.trim() || !W.info.term || !W.info.period) { toast.error("حدد العام والفصل الدراسي والفترة قبل الحفظ"); return; }
    if (needsRevision) { setDismissedRevision(''); toast.error('اختر ما تريد فعله بالتحليل السابق قبل الحفظ'); return; }
    setBusy("save"); const ok = await onSave(W, revision?.key === revisionKey ? revision.value : undefined); setBusy(""); if (ok) toast.success("تم الحفظ");
  };
  // Plans follow the displayed period's actual score; period averages remain in their own dashboards.
  const planStudents = all.map((s) => { const value = s[C.CMP ? "b" : "a"]; return { n: s.n, c: s.c, score: isG(value) ? value : null }; });
  const planMax = C.M;
  const planPass = C.P;

  const inp = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm";
  const lab = "flex flex-col gap-1 text-xs font-bold text-muted-foreground";
  const card = "rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5";
  const btn = "inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-sm font-bold";
  const k: "a" | "b" = C.CMP ? "b" : "a";

  const ScopeSel = () => (
    <div className="no-print mb-3 flex items-center gap-2 text-sm"><b>نطاق التحليل:</b>
      <select className={`${inp} max-w-xs`} value={String(view)} onChange={(e) => setView(e.target.value === "all" ? "all" : +e.target.value)}>
        <option value="all">جميع الفصول</option>{W.classes.slice(0, W.set.count).map((c, i) => <option key={i} value={i}>{c.name}</option>)}
      </select></div>
  );

  /* ---- كتل العرض المشتركة بين الشاشة والطباعة ---- */
  const Kpis = ({ st, title }: { st: ReturnType<typeof C.stats>; title?: string | undefined }) => (
    <>{title && <h3 className="mb-2 mt-3 font-extrabold text-primary">{title}</h3>}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
        {[[st.total, "عدد الطلاب", ""], [st.n, "المختبرون", "inf"], [st.abs, "الغائبون", ""], [pc(st.rate), `نسبة النجاح (${st.pass})`, "ok"], [st.fail, "دون حد النجاح", "bad"], [fmt(st.mean), `المتوسط (${pc(st.meanP)})`, "inf"], [fmt(st.med), "الوسيط", ""], [`${fmt(st.max)} / ${fmt(st.min)}`, "أعلى / أدنى", ""], [fmt(st.sd), "الانحراف المعياري", ""]].map(([v, l, t], i) => (
          <div key={i} className={`rounded-xl border p-2 text-center ${t === "ok" ? "border-success/30 bg-success/5" : t === "bad" ? "border-destructive/30 bg-destructive/5" : t === "inf" ? "border-primary/30 bg-primary/5" : "border-border bg-muted/40"}`}>
            <div className="text-lg font-extrabold text-primary">{v}</div><div className="text-[11px] text-muted-foreground">{l}</div></div>
        ))}
      </div></>
  );
  const Dist = ({ st }: { st: ReturnType<typeof C.stats> }) => {
    let a = 0; const seg = BANDS.map((_, i) => { const p = st.n ? st.bands[i]! / st.n * 100 : 0; const s = `${BCOL[i]} ${a}% ${a + p}%`; a += p; return s; }).join(",");
    return (
      <div className="mt-3 flex flex-wrap items-center gap-5" style={{ breakInside: "avoid" }}>
        <div className="grid h-36 w-36 shrink-0 place-items-center rounded-full" style={{ background: st.n ? `conic-gradient(${seg})` : "var(--muted)", printColorAdjust: "exact" }}>
          <div className="grid h-24 w-24 place-items-center rounded-full bg-card text-center font-extrabold text-primary">{pc(st.rate)}<small className="block text-[11px] text-muted-foreground">نجاح</small></div>
        </div>
        <div className="min-w-[240px] flex-1 space-y-2">{BANDS.map((b, i) => { const p = st.n ? st.bands[i]! / st.n * 100 : 0; return (
          <div key={b} className="flex items-center gap-2 text-sm"><span className="w-28">{b}</span>
            <div className="h-3 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${p}%`, background: BCOL[i], printColorAdjust: "exact" }} /></div>
            <span className="w-24 text-xs">{st.bands[i]} ({pc(p)})</span></div>); })}</div>
      </div>
    );
  };
  const tbl = "w-full border-collapse text-sm [&_td]:border [&_td]:border-border [&_td]:p-1.5 [&_td]:text-center [&_th]:border [&_th]:border-border [&_th]:bg-primary [&_th]:p-1.5 [&_th]:text-primary-foreground";
  const ClassTable = () => (
    <div className="overflow-x-auto"><table className={tbl}><thead><tr><th>الفصل</th><th>العدد</th><th>المختبرون</th>{C.CMP ? <><th>متوسط {W.set.t1}</th><th>متوسط {W.set.t2}</th><th>التغير</th><th>نسبة النجاح</th></> : <><th>المتوسط</th><th>نسبة النجاح</th></>}{BANDS.map((b) => <th key={b}>{b}</th>)}<th>الترتيب</th></tr></thead>
      <tbody>{classRows().map((r) => { const X = C.CMP ? r.B : r.A; const d = r.B.mean - r.A.mean; return (
        <tr key={r.name}><td><b>{r.name}</b></td><td>{r.A.total}</td><td>{X.n}</td>{C.CMP ? <><td>{fmt(r.A.mean)}</td><td>{fmt(r.B.mean)}</td><td className={d >= 0 ? "text-success" : "text-destructive"}>{d > 0 ? "+" : ""}{fmt(d)}</td><td>{pc(r.B.rate)}</td></> : <><td>{fmt(r.A.mean)}</td><td>{pc(r.A.rate)}</td></>}{X.bands.map((v, i) => <td key={i}>{v}</td>)}<td><b>{r.rank}</b></td></tr>); })}</tbody></table></div>
  );
  const LvlTable = ({ list, diff }: { list: Flat[]; diff?: boolean }) => !list.length ? <p className="py-2 text-center text-xs text-muted-foreground">لا يوجد</p> : (
    <div className="overflow-x-auto"><table className={tbl}><thead><tr><th>م</th><th>الاسم</th><th>الفصل</th>{C.CMP ? <><th>{W.set.t1}</th><th>{W.set.t2}</th></> : <th>الدرجة</th>}<th>{diff ? "الفرق" : "البعد عن حد النجاح"}</th></tr></thead>
      <tbody>{list.map((s, i) => { const d = diff ? s.b! - s.a! : (s[k] ?? 0) - C.P; return (
        <tr key={i}><td>{i + 1}</td><td style={{ textAlign: "right" }}>{s.n || "(بدون اسم)"}</td><td>{s.c}</td>{C.CMP ? <><td>{isG(s.a) ? fmt(s.a) : "غ"}</td><td>{isG(s.b) ? fmt(s.b) : "غ"}</td></> : <td><b>{isG(s.a) ? fmt(s.a) : "غ"}</b></td>}<td className={`font-bold ${d >= 0 ? "text-success" : "text-destructive"}`}>{isG(s[k]) ? (d > 0 ? "+" : "") + fmt(d) : "—"}</td></tr>); })}</tbody></table></div>
  );
  const Levels = ({ list }: { list: Flat[] }) => { const Lv = C.levels(list); const box = "mb-3 rounded-xl border p-3"; return (<>
    <div className={`${box} border-destructive/30 bg-destructive/5`} style={{ breakInside: "avoid" }}><h3 className="mb-2 font-extrabold text-destructive">🔴 يحتاجون متابعة وخطة علاجية (دون حد النجاح {fmt(C.P)}) — {Lv.low.length}</h3><LvlTable list={Lv.low} /></div>
    <div className={`${box} border-warning/30 bg-warning/5`} style={{ breakInside: "avoid" }}><h3 className="mb-2 font-extrabold text-warning">🟠 القريبون من حد النجاح (±{fmt(Lv.nr)} درجة) — {Lv.near.length}</h3><LvlTable list={Lv.near} /></div>
    {C.CMP && <div className={`${box} border-primary/30 bg-primary/5`} style={{ breakInside: "avoid" }}><h3 className="mb-2 font-extrabold text-primary">📉 تراجع أداؤهم بين الاختبارين — {Lv.down.length}</h3><LvlTable list={Lv.down} diff /></div>}
    <div className={`${box} border-success/30 bg-success/5`} style={{ breakInside: "avoid" }}><h3 className="mb-2 font-extrabold text-success">🟢 المتفوقون (90% فأعلى) — برامج إثرائية — {Lv.top.length}</h3><LvlTable list={Lv.top} /></div>
    <div className={`${box} border-border`} style={{ breakInside: "avoid" }}><h3 className="mb-2 font-extrabold text-muted-foreground">⚪ الغائبون / لم تُرصد درجاتهم — {Lv.abs.length}</h3>{Lv.abs.length ? <p className="text-sm">{Lv.abs.map((s) => `${s.n || "(بدون اسم)"} (${s.c})`).join("، ")}</p> : <p className="text-center text-xs text-muted-foreground">لا يوجد</p>}</div>
  </>); };
  const Dash = ({ list }: { list: Flat[] }) => { const A = C.stats(list, "a"); const B = C.stats(list, "b"); const X = C.cmpStats(list); return (<>
    <Kpis st={A} title={C.CMP ? W.set.t1 : undefined} /><Dist st={A} />
    {C.CMP && <><Kpis st={B} title={W.set.t2} /><Dist st={B} />
      <h3 className="mb-2 mt-4 font-extrabold text-primary">🔄 المقارنة بين الاختبارين</h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{[[`${B.mean - A.mean > 0 ? "+" : ""}${fmt(B.mean - A.mean)}`, "التغير في المتوسط"], [`${B.rate - A.rate > 0 ? "+" : ""}${pc(B.rate - A.rate)}`, "التغير في نسبة النجاح"], [X.up, "تحسّن أداؤهم"], [X.dn, "تراجع أداؤهم"], [X.eq, "ثبات الأداء"]].map(([v, l]) => <div key={l} className="rounded-xl border border-border bg-muted/40 p-2 text-center"><div className="text-lg font-extrabold text-primary">{v}</div><div className="text-[11px] text-muted-foreground">{l}</div></div>)}</div></>}
  </>); };
  const top10 = (list: Flat[]) => list.filter((s) => isG(s[k])).sort((x, y) => (y[k] as number) - (x[k] as number)).slice(0, 10);
  const Top = ({ list }: { list: Flat[] }) => (
    <div className="overflow-x-auto"><table className={tbl}><thead><tr><th>الترتيب</th><th>الاسم</th><th>الفصل</th><th>الدرجة</th><th>التقدير</th></tr></thead>
      <tbody>{top10(list).map((s, i) => <tr key={i}><td>{i + 1}</td><td style={{ textAlign: "right" }}>{s.n || "(بدون اسم)"}</td><td>{s.c}</td><td><b>{fmt(s[k] as number)}</b></td><td><Badge v={s[k]} /></td></tr>)}</tbody></table></div>
  );
  const Badge = ({ v }: { v: number | null }) => !isG(v) ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">غائب / لم يُرصد</span>
    : <span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-on-brand" style={{ background: BCOL[C.band(v)], printColorAdjust: "exact" }}>{BANDS[C.band(v)]}</span>;

  const k0 = W.classes[cur] ?? W.classes[0]!;
  const I = W.info;
  const register = resultsGradeRegister(W, gradePrint === 'all' ? null : gradePrint);

  return (
    <div className="space-y-4">
      <style>{`@media print{.rw-screen{display:none!important}.rw-print{display:block!important}}.rw-print{display:none}`}</style>
      {/* شريط الخطوات */}
      <Dialog open={needsRevision && dismissedRevision !== revisionKey} onOpenChange={open=>{if(!open)setDismissedRevision(revisionKey);}}>
        <DialogContent dir="rtl"><DialogTitle>يوجد تحليل سابق لهذا الفصل</DialogTitle><DialogDescription>لن يتغير السابق الآن. عند حفظ التحليل الجديد، هل تريد حذف محتوى السابق أم الاحتفاظ به نسخة مؤرخة؟</DialogDescription>
          <p className="text-sm">{previous.map(a=>a.title).join('، ')}</p>
          <Button type="button" onClick={()=>chooseRevision('keep')}>الاحتفاظ بالسابق بتاريخ قديم</Button>
          <Button type="button" variant="destructive" onClick={()=>chooseRevision('delete')}>حذف السابق عند حفظ الجديد</Button>
        </DialogContent>
      </Dialog>
      <div className="rw-screen no-print grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7">
        {STEPS.map((s, i) => (
          <button key={s} onClick={() => setStep(i)} className={`flex items-center gap-2 rounded-xl border p-2 text-sm font-bold transition ${step === i ? "border-primary bg-primary text-primary-foreground shadow" : "border-border bg-card text-primary hover:border-gold"}`}>
            <b className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${step === i ? "bg-gold text-primary" : "bg-muted"}`}>{i + 1}</b>{s}
          </button>
        ))}
      </div>

      <div className="rw-screen no-print">
        {step === 0 && (
          <section className={card}>
            <h2 className="mb-1 text-lg font-extrabold text-primary">📝 بيانات التقرير</h2>
            <p className="mb-3 text-xs text-muted-foreground">الحقول المميزة بـ «ثابت» تُحفظ تلقائيًا وتظهر للجميع في كل تحليل جديد.</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {([["region", "المنطقة / الإدارة التعليمية"], ["office", "مكتب التعليم"], ["school", "اسم المدرسة"]] as const).map(([f, l]) => <label key={f} className={lab}><span>{l} <i className="not-italic text-gold">• ثابت</i></span><input className={inp} value={I[f]} onChange={(e) => setInfo(f, e.target.value)} /></label>)}
              <label className={lab}>معلم المادة <span className="text-[11px] text-muted-foreground">(يمكن اختيار أكثر من معلم للفصول المشتركة)</span>
                <select className={inp} value="" onChange={(e) => { const v = e.target.value; if (v && !splitT(I.teacher).includes(v)) setInfo("teacher", [...splitT(I.teacher), v].join("، ")); }}>
                  <option value="">{splitT(I.teacher).length ? "+ إضافة معلم آخر" : "— اختر المعلم —"}</option>{teachers.filter((t) => !splitT(I.teacher).includes(t)).map((t) => <option key={t}>{t}</option>)}
                </select>
                {splitT(I.teacher).length > 0 && <div className="mt-1 flex flex-wrap gap-1">{splitT(I.teacher).map((t) => <span key={t} className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">{t}<button type="button" aria-label="إزالة" onClick={(e) => { e.preventDefault(); setInfo("teacher", splitT(I.teacher).filter((x) => x !== t).join("، ")); }}>×</button></span>)}</div>}
              </label>
              <label className={lab}>المادة
                <select className={inp} value={I.subject} onChange={(e) => setInfo("subject", e.target.value)}>
                  <option value="">— اختر المادة —</option>{[...new Set([...subjects, I.subject].filter(Boolean))].map((t) => <option key={t}>{t}</option>)}
                </select>{!subjects.length && <input className={inp} placeholder="أو اكتب المادة" value={I.subject} onChange={(e) => setInfo("subject", e.target.value)} />}</label>
              <label className={lab}>الصف
                <select className={inp} value={I.grade} onChange={(e) => setInfo("grade", e.target.value)}>
                  <option value="">— اختر الصف —</option>
                  {gradeOptions.map((t) => <option key={t}>{t}</option>)}
                </select>
                <input className={`${inp} mt-1`} placeholder="أو اكتب الصف" value={I.grade} onChange={(e) => setInfo("grade", e.target.value)} />
              </label>
              <label className={lab}>نوع الاختبار
                <select className={inp} value={I.testType} onChange={(e) => setInfo("testType", e.target.value)}>
                  <option value="">— اختر —</option>{[...new Set([...TEST_TYPES, I.testType].filter(Boolean))].map((t) => <option key={t}>{t}</option>)}
                </select></label>
              <label className={lab}>الفترة<select className={inp} value={I.period ?? ""} onChange={(e) => setInfo("period", e.target.value)}><option value="">— اختر الفترة —</option>{PERIODS.map((p) => <option key={p.key} value={p.key}>{p.key === "final" ? "نهاية الفصل (النهائي / الفصلي)" : p.label}</option>)}</select></label>
              <label className={lab}><span>الفصل الدراسي <i className="not-italic text-gold">• ثابت</i></span>
                <select className={inp} value={I.term} onChange={(e) => setInfo("term", e.target.value)}><option value="">— اختر —</option>{["الأول", "الثاني", "الثالث"].map((t) => <option key={t}>{t}</option>)}</select></label>
              <label className={lab}><span>العام الدراسي <i className="not-italic text-gold">• ثابت</i></span><input className={inp} value={I.year} onChange={(e) => setInfo("year", e.target.value)} /></label>
              <label className={lab}><span>مدير المدرسة <i className="not-italic text-gold">• ثابت</i></span><input className={inp} value={I.principal} onChange={(e) => setInfo("principal", e.target.value)} /></label>
            </div>
          </section>
        )}

        {step === 1 && (
          <section className={card}>
            <h2 className="mb-3 text-lg font-extrabold text-primary">⚙️ إعدادات التحليل</h2>
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              {([["single", "تحليل اختبار واحد", "درجة واحدة لكل طالب، مع النسب والتقديرات والمستويات"], ["compare", "مقارنة اختبارين", "درجتان لكل طالب (قبلي/بعدي مثلًا) مع قياس التحسن والتراجع"]] as const).map(([m, t, d]) => (
                <button key={m} onClick={() => setS({ mode: m })} className={`rounded-xl border-2 p-3 text-start transition ${W.set.mode === m ? "border-primary bg-primary/5" : "border-border"}`}><b className="block text-primary">{t}</b><span className="text-xs text-muted-foreground">{d}</span></button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={lab}>نظام المادة<select className={inp} value={W.set.assessment ?? (W.set.max === 60 || W.set.max === 40 ? "exam" : "continuous")} onChange={(e) => { const assessment = e.target.value as AssessmentKind; const max = assessment === "exam" ? I.period === "final" ? 40 : 60 : 100; setS({ assessment, max, pass: max === 60 ? 35 : max / 2 }); }}><option value="exam">فترتان من ٦٠ + اختبار نهائي من ٤٠</option><option value="continuous">تقويم من ١٠٠ دون اختبار نهائي</option></select></label>
              <label className={lab}>الدرجة العظمى<input type="number" min={1} className={inp} value={W.set.max} onChange={(e) => { const v = +nd(e.target.value); if (v > 0) setS({ max: v, ...(v < W.set.pass ? { pass: Math.round(v / 2) } : {}) }); }} /></label>
              <label className={lab}>حد النجاح (درجة)<input type="number" min={0} className={inp} readOnly={W.set.max === 60} value={W.set.max === 60 ? 35 : W.set.pass} onChange={(e) => { const v = +nd(e.target.value); if (v > W.set.max) { toast.error("حد النجاح أكبر من الدرجة العظمى"); return; } setS({ pass: v }); }} /></label>
              <label className={lab}>هامش القرب من حد النجاح (% من العظمى)<input type="number" min={1} max={50} className={inp} value={W.set.near} onChange={(e) => setS({ near: +e.target.value || 10 })} /></label>
              <label className={lab}>عدد الفصول<select className={inp} value={W.set.count} onChange={(e) => setCount(+e.target.value)}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
              {C.CMP && <><label className={lab}>اسم الاختبار الأول<input className={inp} value={W.set.t1} onChange={(e) => setS({ t1: e.target.value })} /></label><label className={lab}>اسم الاختبار الثاني<input className={inp} value={W.set.t2} onChange={(e) => setS({ t2: e.target.value })} /></label></>}
            </div>
            <h3 className="mb-2 mt-4 font-extrabold text-primary">أسماء الفصول</h3>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">{W.classes.slice(0, W.set.count).map((c, i) => <label key={i} className={lab}>الفصل {i + 1}<input className={inp} value={c.name} onChange={(e) => setClass(i, { name: e.target.value })} /></label>)}</div>
            <p className="mt-3 rounded-lg bg-muted/60 p-2 text-xs text-muted-foreground">التقديرات تُحسب من نسبة الدرجة إلى العظمى: ممتاز 90% فأعلى • جيد جدًا 80% • جيد 70% • مقبول من حد النجاح • دون حد النجاح أقل من {W.set.pass} درجة.</p>
          </section>
        )}

        {step === 2 && (
          <section className={card}>
            <h2 className="mb-3 text-lg font-extrabold text-primary">✍️ إدخال الدرجات</h2>
            <div className="mb-3 flex flex-wrap gap-2">{W.classes.slice(0, W.set.count).map((c, i) => (
              <button key={i} onClick={() => setCur(i)} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-bold ${i === cur ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{c.name}<i className="rounded-full bg-gold px-1.5 text-[11px] not-italic text-primary">{c.st.length}</i></button>))}</div>
            <div className="mb-3 grid gap-3 sm:grid-cols-2">
              <label className={lab}>اسم الفصل<input className={inp} value={k0.name} onChange={(e) => setClass(cur, { name: e.target.value })} /></label>
              <label className={lab}>عند الاستيراد<select className={inp} value={impMode} onChange={(e) => setImpMode(e.target.value as "add" | "rep")}><option value="add">إضافة إلى الموجود</option><option value="rep">استبدال بيانات الفصل</option></select></label>
            </div>
            <label className={lab}>الصق الدرجات هنا (درجات فقط، أو أسماء مع درجات — من إكسل أو نور أو وورد)
              <textarea className="min-h-32 w-full rounded-lg border border-input bg-background p-3 text-sm" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={C.CMP ? "أحمد محمد علي\t65\t80\nخالد سعد\t40\t55" : "أحمد محمد علي\t85\nخالد سعد\t47\n\nأو درجات فقط:\n85\n47"} /></label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={fromPaste} className={`${btn} bg-primary text-primary-foreground`}>⚡ استخراج الأسماء والدرجات</button>
              <label className={`${btn} cursor-pointer border border-primary text-primary`}>{busy === "file" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} استيراد ملف (Excel / PDF)<input type="file" hidden accept=".xlsx,.xls,.csv,.pdf" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} /></label>
              <button onClick={() => setNewStudent({name:"",a:"",b:""})} className={`${btn} border border-border`}><Plus className="h-4 w-4" /> إضافة طالب</button>
              <button onClick={() => setClass(cur, { st: [...k0.st].sort((x, y) => (isG(y[k]) ? y[k]! : -1) - (isG(x[k]) ? x[k]! : -1)) })} className={`${btn} border border-border`}>↕️ ترتيب حسب الدرجة</button>
              <button onClick={() => { if (k0.st.length && confirm("تفريغ جميع بيانات هذا الفصل؟")) setClass(cur, { st: [] }); }} className={`${btn} border border-destructive/40 text-destructive`}><Trash2 className="h-4 w-4" /> تفريغ الفصل</button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2"><button className={`${btn} border border-primary text-primary`} disabled={!k0.st.length} onClick={() => setGradePrint(cur)}><Printer className="h-4 w-4"/>طباعة كشف درجات الفصل</button>{W.set.count>1&&<button className={`${btn} border border-primary text-primary`} disabled={!all.length} onClick={() => setGradePrint('all')}><Printer className="h-4 w-4"/>طباعة كشف جميع الفصول</button>}</div>
            <div className="mt-4 max-h-[480px] overflow-auto">
              {!k0.st.length ? <p className="py-6 text-center text-sm text-muted-foreground">لا توجد بيانات في هذا الفصل بعد.</p> : (
                <table className={tbl}><thead className="sticky top-0"><tr><th>م</th><th>اسم الطالب</th>{C.CMP ? <><th>{W.set.t1}</th><th>{W.set.t2}</th><th>الفرق</th></> : <th>الدرجة</th>}<th>التقدير</th><th /></tr></thead>
                  <tbody>{k0.st.map((s, i) => { const up = (p: Partial<WStudent>) => setClass(cur, { st: k0.st.map((x, j) => (j === i ? { ...x, ...p } : x)) }); const G = (f: "a" | "b") => (<td>
                    <input className={`${inp} h-8 w-20 text-center ${isG(s[f]) && s[f]! > C.M ? "border-destructive bg-destructive/10" : ""}`} defaultValue={isG(s[f]) ? String(s[f]) : ""} placeholder="غ" onBlur={(e) => { const v = parseGrade(e.target.value); if (isG(v) && v > C.M) toast.error("الدرجة أكبر من الدرجة العظمى"); up({ [f]: v }); }} /></td>); return (
                    <tr key={i + ":" + s.n}><td>{i + 1}</td><td><input className={`${inp} h-8`} defaultValue={s.n} onBlur={(e) => up({ n: e.target.value.trim() })} /></td>{G("a")}{C.CMP && <>{G("b")}<td>{isG(s.a) && isG(s.b) ? <b className={s.b - s.a >= 0 ? "text-success" : "text-destructive"}>{s.b - s.a > 0 ? "+" : ""}{fmt(s.b - s.a)}</b> : "—"}</td></>}<td><Badge v={s[k]} /></td>
                      <td><button onClick={() => setClass(cur, { st: k0.st.filter((_, j) => j !== i) })} className="text-muted-foreground hover:text-destructive" aria-label="حذف"><X className="h-4 w-4" /></button></td></tr>); })}</tbody></table>)}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">اكتب «غ» أو اترك الخانة فارغة للغائب.</p>
          </section>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <section className={card}><h2 className="mb-3 text-lg font-extrabold text-primary">📈 لوحة النتائج</h2>
              {!all.length ? <p className="py-6 text-center text-sm text-muted-foreground">لا توجد درجات بعد. انتقل إلى خطوة «إدخال الدرجات».</p> : <><ScopeSel /><Dash list={scope} /></>}</section>
            {all.length > 0 && W.set.count > 1 && !isAll && <section className={card}><h2 className="mb-3 text-lg font-extrabold text-primary">🏫 مقارنة الفصول</h2><ClassTable /></section>}
            {all.length > 0 && <section className={card}><h2 className="mb-3 text-lg font-extrabold text-primary">🏆 أعلى 10 درجات</h2><Top list={scope} /></section>}
          </div>
        )}

        {step === 4 && (
          <section className={card}><h2 className="mb-3 text-lg font-extrabold text-primary">🎯 تحديد المستويات{C.CMP ? ` — حسب ${W.set.t2}` : ""}</h2>
            {!all.length ? <p className="py-6 text-center text-sm text-muted-foreground">لا توجد درجات بعد.</p> : <><ScopeSel /><Levels list={scope} /></>}</section>
        )}

        {step === 5 && (
          <section className={card}>
            <h2 className="mb-3 text-lg font-extrabold text-primary">🗒️ الملاحظات والتوصيات</h2>
            <label className={lab}>ملاحظات المعلم<textarea className="min-h-28 w-full rounded-lg border border-input bg-background p-3 text-sm" value={W.notes} onChange={(e) => setW({ ...W, notes: e.target.value })} placeholder="ملاحظات حول نتائج الاختبار وأداء الطلاب..." /></label>
            <div className="mb-1 mt-3 flex items-center justify-between"><b className="text-sm text-muted-foreground">التوصيات</b><button onClick={genRecs} className={`${btn} bg-gold text-primary`}><Sparkles className="h-4 w-4" /> توليد توصيات تلقائية من النتائج</button></div>
            <textarea className="min-h-44 w-full rounded-lg border border-input bg-background p-3 text-sm" value={W.recs} onChange={(e) => setW({ ...W, recs: e.target.value })} placeholder="التوصيات والإجراءات العلاجية والإثرائية..." />
            <h3 className="mb-2 mt-4 font-extrabold text-primary">حفظ التقرير وإخراجه</h3>
            <div className="flex flex-wrap gap-2">
              <button onClick={save} disabled={busy === "save"} className={`${btn} bg-primary text-primary-foreground`}>{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ البيانات</button>
              <button onClick={() => printPage()} className={`${btn} border border-primary text-primary`}><Printer className="h-4 w-4" /> طباعة / حفظ PDF</button>
            </div>
          </section>
        )}

        {step === 6 && (!all.length ? <p className={`${card} text-center text-sm text-muted-foreground`}>أدخل الدرجات أولًا حتى تُبنى الخطط على نتائج التحليل.</p>
          : <ResultsPlans analysisId={analysisId} analyses={analyses} plans={W.plans ?? []} onChange={(p) => setW((w) => ({ ...w, plans: p }))} students={planStudents} pass={planPass} near={+W.set.near || 10} max={planMax} subject={I.subject} info={{ grade: gradeDisplay(I.grade), school: I.school, teacher: I.teacher, year: I.year, term: I.term, period: I.period }} onPrint={printPlan} onSaveCards={(plans) => onSave({ ...W, plans })} />)}

        <div className="mt-4 flex items-center justify-between">
          {step > 0 ? <button onClick={() => setStep(step - 1)} className={`${btn} border border-border bg-card`}><ArrowRight className="h-4 w-4" /> السابق</button> : <span />}
          <div className="flex gap-2">
            <button onClick={save} disabled={busy === "save"} className={`${btn} border border-primary text-primary`}><Save className="h-4 w-4" /> حفظ</button>
            {step < 6 && <button onClick={() => setStep(step + 1)} className={`${btn} bg-primary text-primary-foreground`}>التالي <ArrowLeft className="h-4 w-4" /></button>}
          </div>
        </div>
      </div>

      {newStudent&&<Dialog open onOpenChange={open=>{if(!open)setNewStudent(null);}}><DialogContent dir="rtl"><DialogTitle>إضافة طالب ودرجته</DialogTitle><DialogDescription>يُضاف إلى {k0.name} في هذا التحليل فقط. اضغط «حفظ» بعد الإضافة لحفظه مع النتائج؛ دليل الطلاب لا يتغير.</DialogDescription><form className="space-y-4" onSubmit={e=>{e.preventDefault();try{const parse=(value:string)=>{if(!value.trim()||/^غ/.test(value.trim()))return null;const number=Number(nd(value));if(!Number.isFinite(number))throw new Error('أدخل درجة صحيحة.');return number;};const st=addResultsStudent(k0.st,newStudent.name,parse(newStudent.a),C.CMP?parse(newStudent.b):null,C.M);setClass(cur,{st});setNewStudent(null);toast.success('أُضيف الطالب؛ احفظ التحليل للاحتفاظ بالاسم والدرجة.');}catch(e){toast.error(e instanceof Error?e.message:'تعذرت الإضافة');}}}>
        <label className="block space-y-2"><span>اسم الطالب الجديد</span><input className={inp} aria-label="اسم الطالب الجديد" value={newStudent.name} onChange={e=>setNewStudent({...newStudent,name:e.target.value})} maxLength={200} required/></label>
        <label className="block space-y-2"><span>{C.CMP?W.set.t1:'درجة الطالب'} (من {C.M})</span><input className={inp} aria-label="درجة الطالب الجديد" inputMode="decimal" value={newStudent.a} onChange={e=>setNewStudent({...newStudent,a:e.target.value})} placeholder="غ أو فارغ: لم تُرصد"/></label>
        {C.CMP&&<label className="block space-y-2"><span>{W.set.t2} (من {C.M})</span><input className={inp} aria-label="الدرجة الثانية للطالب الجديد" inputMode="decimal" value={newStudent.b} onChange={e=>setNewStudent({...newStudent,b:e.target.value})}/></label>}
        <div className="flex gap-2"><button type="submit" className={`${btn} bg-primary text-primary-foreground`}>إضافة إلى كشف الدرجات</button><button type="button" className={`${btn} border border-border`} onClick={()=>setNewStudent(null)}>إلغاء</button></div>
      </form></DialogContent></Dialog>}
      {gradePrint!==null&&<StudentRegisterPrint rows={register.rows} valueColumns={register.labels} initialTitle="كشف درجات الطلاب" scope={[I.subject,gradePrint==='all'?`${I.grade} — جميع الفصول`:W.classes[gradePrint]?.name,I.testType,I.period?PERIODS.find(p=>p.key===I.period)?.label:'',`الفصل الدراسي ${I.term}`,I.year].filter(Boolean).join(' · ')} onClose={()=>setGradePrint(null)}/>}
      {/* التقرير المطبوع */}
      {pp ? <div className="rw-print text-[12px]"><PrintHeader title={`${pp.type === "rem" ? "خطة علاجية" : "خطة إثرائية"}`} sub={[I.subject, gradeDisplay(I.grade)].filter(Boolean).join(" — ")} />
        <PlanDoc analysisId={analysisId} p={pp} max={planMax} currentPeriod={I.period} info={{ teacher: I.teacher, principal: I.principal, subject: I.subject, grade: gradeDisplay(I.grade) }} students={planStudents} /></div> : <div className="rw-print text-[12px]">
        <PrintHeader title={`تقرير تحليل نتائج ${I.testType || "الاختبار"}`} sub={[I.subject, gradeDisplay(I.grade)].filter(Boolean).join(" — ")} />
        <table className={`${tbl} mb-3`}><tbody>
          <tr><td className="bg-muted font-bold">الإدارة التعليمية</td><td>{I.region}</td><td className="bg-muted font-bold">مكتب التعليم</td><td>{I.office}</td></tr>
          <tr><td className="bg-muted font-bold">المدرسة</td><td>{I.school}</td><td className="bg-muted font-bold">معلم المادة</td><td>{I.teacher}</td></tr>
          <tr><td className="bg-muted font-bold">المادة</td><td>{I.subject}</td><td className="bg-muted font-bold">الصف</td><td>{gradeDisplay(I.grade)}</td></tr>
          <tr><td className="bg-muted font-bold">نوع الاختبار</td><td>{I.testType}</td><td className="bg-muted font-bold">الفصل / العام</td><td>{[I.term, I.year].filter(Boolean).join(" — ")}</td></tr>
          <tr><td className="bg-muted font-bold">الدرجة العظمى</td><td>{W.set.max}</td><td className="bg-muted font-bold">حد النجاح</td><td>{W.set.pass}</td></tr>
        </tbody></table>
        {all.length > 0 && <>
          <h3 className="mb-1 font-extrabold text-primary">أولًا: المؤشرات العامة</h3><Dash list={all} />
          {W.set.count > 1 && !isAll && <><h3 className="mb-1 mt-3 font-extrabold text-primary">ثانيًا: مقارنة الفصول</h3><ClassTable /></>}
          <h3 className="mb-1 mt-3 font-extrabold text-primary">أعلى 10 درجات</h3><Top list={all} />
          <h3 className="mb-1 mt-3 font-extrabold text-primary">تحديد المستويات</h3><Levels list={all} />
        </>}
        {W.notes && <><h3 className="mb-1 mt-3 font-extrabold text-primary">الملاحظات</h3><p className="whitespace-pre-wrap rounded border border-border p-2">{W.notes}</p></>}
        {W.recs && <><h3 className="mb-1 mt-3 font-extrabold text-primary">التوصيات</h3><p className="whitespace-pre-wrap rounded border border-border p-2">{W.recs}</p></>}
        <div className="mt-8 grid gap-8 text-center" style={{ breakInside: "avoid", gridTemplateColumns: `repeat(${Math.min(splitT(I.teacher).length || 1, 3) + 1}, minmax(0,1fr))` }}>
          {(splitT(I.teacher).length ? splitT(I.teacher) : [""]).map((t, i) => <div key={i}><b>معلم المادة</b><p className="mt-2">{t}</p><p className="mt-4">التوقيع: ....................</p></div>)}
          <div><b>مدير المدرسة</b><p className="mt-2">{I.principal}</p><p className="mt-4">التوقيع: ....................</p></div>
        </div>
      </div>}
    </div>
  );
}
