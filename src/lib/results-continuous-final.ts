import { supportCeiling } from "./individual-plans";
import { reconcileRemedialPlans, type ContinuityAnalysis, type ContinuityPlan } from "./remedial-continuity";
import { resultsFolderRows } from "./results-folders";
import { specificSectionKey, type AnalysisLike } from "./results-progress";
import { normName } from "./schedule-utils";
import { identityName } from "./student-level";
import { resultDirectoryName } from "./results-distribution-names";

/** مواد التقويم من ١٠٠ لا اختبار نهائي لها: نتيجتها النهائية معدل الفترتين، وتُحفظ تحليلًا مشتقًا من تحليل الفترة الثانية. */
export const CONTINUOUS_FINAL_TYPE = "معدل الفترتين (مادة من ١٠٠ دون اختبار نهائي)";
const AUTO_PLAN = "__auto__";

export type ContinuousFinalRow = {
  id: string; title: string; subject: string; grade: string; section: string; exam_type: string; max_score: number;
  thresholds: { struggling: number; low: number; mid: number };
  students: { name: string; score: number | null }[];
  wizard: Record<string, unknown>;
};
type Cls = { name: string; st: { n: string; a: number | null; b: null }[] };

function classesOf(a: AnalysisLike): { name: string; st: { n: string; a: unknown }[] }[] {
  const w = a.wizard;
  if (w?.classes) return (w.classes as any[]).slice(0, Number(w.set?.count ?? w.classes.length)).map((c) => ({ name: String(c.name ?? ""), st: ((c.st ?? []) as any[]).map((s) => ({ n: resultDirectoryName(a,String(s.n ?? "")), a: s.a })) }));
  return [{ name: a.section || a.grade, st: (a.students ?? []).map((s) => ({ n: resultDirectoryName(a,s.name), a: s.score })) }];
}
const isDerived = (a: AnalysisLike) => Boolean(a.wizard?.derived?.source);

/** التحليلات المشتقة الناقصة أو التي تغيّرت درجات مصدرها؛ لا يُحتسب طالب بلا إحدى الفترتين ولا يُخمَّن اسم مكرر. */
export function continuousFinalSync(list: AnalysisLike[], newId: () => string): { inserts: ContinuousFinalRow[]; updates: ContinuousFinalRow[] } {
  const inserts: ContinuousFinalRow[] = [], updates: ContinuousFinalRow[] = [];
  const sources = list.filter((a) => !isDerived(a));
  const scopes = resultsFolderRows(sources);
  // درجات الفترة الأولى بهوية الطالب (اختلافات الكتابة و«بن» فقط) داخل المادة والصف والفصل الدراسي والعام.
  const firstPeriod = new Map<string, { section: string; pct: number }[]>();
  for (const { analysis: p1, scope } of scopes) {
    if (scope.period !== "p1" || p1.wizard?.set?.mode === "compare") continue;
    const max = Number(p1.wizard?.set?.max ?? p1.max_score);
    if (!(max > 0)) continue;
    const group = [normName(p1.subject), scope.grade, scope.year, scope.term].join("|");
    for (const c of classesOf(p1)) for (const s of c.st) {
      if (typeof s.a !== "number" || !Number.isFinite(s.a) || s.a < 0 || s.a > max || !s.n.trim()) continue;
      const key = `${group}|${identityName(s.n)}`;
      firstPeriod.set(key, [...(firstPeriod.get(key) ?? []), { section: specificSectionKey(c.name), pct: (s.a / max) * 100 }]);
    }
  }
  const manualFinals = scopes.filter((r) => r.scope.period === "final");
  for (const { analysis: a, scope } of scopes) {
    const w = a.wizard;
    if (scope.period !== "p2" || !a.id || !scope.year || !scope.term) continue;
    if (Number(w?.set?.max ?? a.max_score) !== 100 || w?.set?.assessment === "exam" || w?.set?.mode === "compare") continue;
    if (manualFinals.some((f) => f.scope.year === scope.year && f.scope.term === scope.term && f.scope.grade === scope.grade && normName(f.analysis.subject) === normName(a.subject) && classesOf(f.analysis).some((fc) => classesOf(a).some((ac) => !specificSectionKey(fc.name) || !specificSectionKey(ac.name) || specificSectionKey(fc.name) === specificSectionKey(ac.name))))) continue;
    const group = [normName(a.subject), scope.grade, scope.year, scope.term].join("|");
    const source = classesOf(a);
    const repeated = new Map<string, number>();
    source.forEach((c) => c.st.forEach((s) => repeated.set(identityName(s.n), (repeated.get(identityName(s.n)) ?? 0) + 1)));
    const classes: Cls[] = source.map((c) => ({
      name: c.name,
      st: c.st.filter((s) => s.n.trim()).map((s) => {
        const key = identityName(s.n);
        let found = repeated.get(key) === 1 && typeof s.a === "number" && Number.isFinite(s.a) && s.a >= 0 && s.a <= 100 ? firstPeriod.get(`${group}|${key}`) ?? [] : [];
        if (found.length > 1) { const sec = specificSectionKey(c.name); found = found.filter((r) => r.section === sec); }
        const score = found.length === 1 && typeof s.a === "number" ? (found[0]!.pct + s.a) / 2 : null;
        return { n: s.n, a: score == null ? null : Math.round(score * 100) / 100, b: null };
      }),
    }));
    const existing = list.find((x) => x.wizard?.derived?.source === a.id);
    if (!existing && !classes.some((c) => c.st.some((s) => s.a !== null))) continue;
    const id = existing?.id ?? newId();
    const pass = Number(w?.set?.pass) > 0 ? Number(w?.set?.pass) : 50;
    const graded = classes.flatMap((c) => c.st.flatMap((s) => s.a === null ? [] : [{ n: s.n, score: s.a }]));
    const marker = (title: string) => (name: string): ContinuityPlan => ({ id: AUTO_PLAN, type: "rem", title, students: [name], status: "active" });
    // تستمر الخطط الموجودة في الفترتين فقط؛ لا تُنشأ خطة جديدة تلقائيًا.
    const plans = reconcileRemedialPlans<ContinuityPlan>({
      currentPlans: (existing?.wizard?.plans ?? []) as ContinuityPlan[], analyses: sources as ContinuityAnalysis[], currentAnalysisId: id,
      scope: { year: scope.year, term: scope.term, period: "final", subject: a.subject, grade: a.grade }, students: graded,
      pass, supportCeiling: supportCeiling(100, pass), max: 100, createRemedial: marker("خطة علاجية"), createSupport: marker("خطة دعم"),
    }).plans.filter((p) => p.id !== AUTO_PLAN);
    if (existing) {
      const old = classesOf(existing).map((c) => ({ name: c.name, st: c.st.map((s) => ({ n: s.n, a: typeof s.a === "number" ? s.a : null, b: null })) }));
      const byName = (x: Cls[]) => JSON.stringify([...x].sort((l, r) => l.name.localeCompare(r.name, "ar")));
      if (byName(old) === byName(classes) && JSON.stringify(existing.wizard?.plans ?? []) === JSON.stringify(plans)) continue;
    }
    const row: ContinuousFinalRow = {
      id, subject: a.subject, grade: a.grade, section: classes.map((c) => c.name).join("، "), exam_type: CONTINUOUS_FINAL_TYPE, max_score: 100,
      title: `تحليل نتائج ${[a.subject, a.grade, "معدل الفترتين"].filter(Boolean).join(" - ")}`,
      thresholds: { struggling: pass, low: 70, mid: 90 },
      students: classes.flatMap((c) => c.st.map((s) => ({ name: s.n, score: s.a }))),
      wizard: {
        ...(existing?.wizard ?? { notes: "", recs: "" }),
        info: { ...(w?.info ?? {}), period: "final", testType: CONTINUOUS_FINAL_TYPE },
        set: { near: 10, t1: "الاختبار الأول", t2: "الاختبار الثاني", ...(w?.set ?? {}), mode: "single", max: 100, pass, count: classes.length, assessment: "continuous" },
        classes, plans, derived: { source: a.id, kind: "period-average" },
      },
    };
    (existing ? updates : inserts).push(row);
  }
  return { inserts, updates };
}

/** هل لهذه المادة تحليل نهائي مشتق من معدل الفترتين؟ */
export const isContinuousFinal = (a: AnalysisLike) => isDerived(a);
