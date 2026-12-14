import { useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Printer, RotateCcw, Trash2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ParentCards } from "@/components/parent-card";
import type { ParentCardDraft } from "@/lib/parent-cards";
import type { SuccessAnalysis } from "@/lib/student-success";
import type { RemedialOfficial } from "@/lib/remedial-official";
import { RemedialOfficialEditor, PlanApprovalLabel } from "@/components/remedial-official-editor";
import { RemedialOfficialDoc } from "@/components/remedial-official-doc";
import { hasIndividualStudent, individualPlans, supportCeiling } from "@/lib/individual-plans";
import { reconcileRemedialPlans, type ContinuityAnalysis, type ContinuityPlan } from "@/lib/remedial-continuity";
import { periodLabel, type PeriodKey } from "@/lib/results-progress";

/* بنك الاستراتيجيات وأدوات التقويم */
export const BANK = {
  rem: [
    ["التعليم المصغر (المجموعات الصغيرة)", "إعادة شرح المهارة لمجموعة صغيرة بأسلوب مبسط.\nعرض أمثلة محلولة متدرجة من السهل إلى الصعب.\nتدريب موجّه مع المعلم ثم تدريب مستقل.\nتقويم قصير في نهاية كل جلسة وتقديم تغذية راجعة فورية."],
    ["التعلم بالأقران", "تكليف طالب متقن بمساندة زميله في المهارة المستهدفة.\nتزويد الطالب المساند ببطاقة إرشادية لخطوات الشرح.\nمتابعة المعلم للثنائيات وتقديم الدعم عند الحاجة.\nتبادل الأدوار لتعزيز الثقة."],
    ["البطاقات العلاجية المتدرجة", "إعداد بطاقات علاجية مرتبة حسب مستوى الصعوبة.\nيبدأ الطالب بالبطاقة الأسهل وينتقل بعد إتقانها.\nبطاقات تصحيح ذاتي لتعزيز التعلم المستقل.\nرصد تقدم الطالب في سجل البطاقات."],
    ["إعادة التدريس المباشر", "تحديد الخطأ المفاهيمي الشائع من نتائج الاختبار.\nإعادة تدريس المهارة بطريقة مختلفة عن الشرح الأول.\nاستخدام النمذجة والتفكير بصوت مرتفع.\nأسئلة تحقق من الفهم خلال الشرح."],
    ["المحسوسات والوسائل البصرية", "توظيف المحسوسات والصور والمخططات لتقريب المفهوم.\nالانتقال من المحسوس إلى شبه المحسوس ثم المجرد.\nخرائط ذهنية مبسطة للمهارة."],
    ["التعلم باللعب والألعاب التعليمية", "ألعاب تعليمية قصيرة مرتبطة بالمهارة.\nمسابقات تشجيعية بين المجموعات.\nتعزيز معنوي فوري لكل إنجاز."],
    ["أوراق العمل العلاجية", "أوراق عمل مركزة على المهارة غير المتقنة.\nأمثلة محلولة في بداية كل ورقة.\nتصحيح فوري ومناقشة الأخطاء مع الطالب."],
    ["التعلم الإلكتروني الموجّه (مدرستي / عين)", "إسناد مقاطع ودروس إلكترونية مختارة للمهارة.\nواجبات واختبارات إلكترونية قصيرة عبر منصة مدرستي.\nمتابعة إنجاز الطالب أسبوعيًا."],
    ["الشراكة مع ولي الأمر (خطة منزلية)", "التواصل مع ولي الأمر وإطلاعه على المهارات المستهدفة.\nتزويده بأنشطة منزلية قصيرة ومحددة.\nمتابعة أسبوعية لمدى التزام الطالب."],
  ],
  enr: [
    ["المشروعات البحثية", "تكليف الطالب بمشروع بحثي قصير مرتبط بالمحتوى.\nتدريبه على مهارات البحث وجمع المعلومات وتوثيقها.\nعرض المشروع أمام الزملاء."],
    ["حل المشكلات والتحديات العليا", "تقديم مسائل ومواقف تتطلب تفكيرًا ناقدًا وإبداعيًا.\nتحديات أسبوعية بمستويات تفكير عليا.\nمناقشة الحلول المتعددة."],
    ["المسابقات والمنافسات", "ترشيح الطالب للمسابقات المدرسية والوطنية (موهبة، نافس...).\nتدريب مكثف على نماذج المسابقات.\nتكريم المتميزين."],
    ["المعلم الصغير (القيادة الطلابية)", "إشراك الطالب في شرح أجزاء من الدرس لزملائه.\nتكليفه بمساندة زميل ضمن التعلم بالأقران.\nتنمية مهارات التواصل والقيادة."],
    ["التعلم الذاتي الموجّه", "تزويد الطالب بمصادر إثرائية متقدمة.\nخطة تعلم ذاتي يحدد أهدافها مع المعلم.\nلقاء متابعة دوري لمناقشة ما تعلمه."],
    ["الأنشطة الإبداعية والابتكار", "تصميم منتجات أو نماذج مبتكرة مرتبطة بالمهارة.\nتوظيف التقنية في إنتاج محتوى رقمي.\nمعرض لأعمال الطلاب."],
    ["الإثراء المتقدم والتسريع", "تقديم محتوى أعمق وأوسع من المقرر.\nمهام مفتوحة النهاية.\nربط المحتوى بتطبيقات حياتية وعلمية."],
  ],
} as const;
export const TOOLS = ["اختبار قصير (إعادة قياس)", "ورقة عمل تقويمية", "الملاحظة المباشرة وبطاقة الملاحظة", "سلم تقدير لفظي", "الأسئلة الشفهية", "ملف الإنجاز", "قائمة رصد لتقويم المشروع", "اختبار إلكتروني"];

export type Session = { id: string; date: string; topic: string; absent: string[] };
export type Plan = ContinuityPlan & {
  id: string; type: "rem" | "enr"; title: string; students: string[]; skills: string; strategy: string; activities: string; tool: string;
  weeks: number; sessionsPlanned: number; start: string; end: string; status: "active" | "done"; notes: string;
  sessions: Session[]; post: Record<string, number | null>;
  parentCards?: Record<string, ParentCardDraft>;
  official?: RemedialOfficial;
};
export type PStudent = { n: string; c: string; score: number | null };

const uid = () => Math.random().toString(36).slice(2, 10);
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d: string, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const isG = (v: unknown): v is number => typeof v === "number" && !isNaN(v);
const r1 = (x: number) => Math.round(x * 10) / 10;

export function newPlan(type: "rem" | "enr", students: string[], title: string, subject: string): Plan {
  const [s, a] = BANK[type][0];
  const st = today();
  return { id: uid(), type, title, students, skills: subject ? `المهارات العامة في ${subject}` : "المهارات العامة", strategy: s, activities: a, tool: TOOLS[0]!, weeks: 4, sessionsPlanned: 8, start: st, end: addDays(st, 28), status: "active", notes: "", sessions: [], post: {} };
}

/** متوسط التحسن (نقطة مئوية) بين درجة التحليل ودرجة إعادة القياس للطلاب المقاسين. */
export function planGain(p: Plan, scoreOf: (n: string) => number | null, max: number) {
  const d = p.students.flatMap((n) => { const a = scoreOf(n), b = p.post[n]; return isG(a) && isG(b) ? [((b - a) / max) * 100] : []; });
  return d.length ? d.reduce((x, y) => x + y, 0) / d.length : null;
}

export function ResultsPlans({ plans, onChange, students, pass, near, max, subject, onPrint, info, onSaveCards, analysisId, analyses }: {
  plans: Plan[]; onChange: (p: Plan[]) => void; students: PStudent[]; pass: number; near: number; max: number; subject: string; onPrint: (p: Plan) => void;
  analysisId?: string | undefined;
  analyses?: SuccessAnalysis[] | undefined;
  info?: { grade: string; school: string; teacher: string; year?: string; term?: string; period?: string | undefined }; onSaveCards: (plans: Plan[]) => Promise<boolean>;
}) {
  const [edit, setEdit] = useState<Plan | null>(null);
  const [officialPlan, setOfficialPlan] = useState<Plan | null>(null);
  const [parentId, setParentId] = useState<string | null>(null);
  const parentPlan = plans.find((p) => p.id === parentId);
  const [follow, setFollow] = useState<string | null>(null);
  const [measure, setMeasure] = useState<string | null>(null);
  const graded = students.filter((s) => isG(s.score));
  const nr = (near / 100) * max;
  const low = graded.filter((s) => s.score! < pass).map((s) => s.n);
  const nearL = graded.filter((s) => s.score! >= pass && s.score! < pass + nr).map((s) => s.n);
  const top = graded.filter((s) => (s.score! / max) * 100 >= 90).map((s) => s.n);
  const scoreOf = (n: string) => students.find((s) => s.n === n)?.score ?? null;
  const upd = (id: string, p: Partial<Plan>) => onChange(plans.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const auto = () => {
    const makeRemedial = (name: string) => newPlan("rem", [name], `خطة علاجية — ${name}${subject ? ` — ${subject}` : ""}`, subject);
    const makeSupport = (name: string) => { const p = newPlan("rem", [name], `خطة دعم — ${name}${subject ? ` — ${subject}` : ""}`, subject); p.strategy = BANK.rem[6][0]; p.activities = BANK.rem[6][1]; p.sessionsPlanned = 6; p.weeks = 3; p.end = addDays(p.start, 21); return p; };
    const period = info?.period;
    if ((period === "p1" || period === "p2" || period === "final") && info?.year && info.term) {
      const result = reconcileRemedialPlans<Plan>({
        currentPlans: plans, analyses: (analyses ?? []) as unknown as ContinuityAnalysis[], currentAnalysisId: analysisId ?? "",
        scope: { year: info.year, term: info.term, period, subject, grade: info.grade }, students: graded,
        pass, supportCeiling: supportCeiling(max, pass), max, createRemedial: makeRemedial, createSupport: makeSupport,
      });
      if (JSON.stringify(result.plans) === JSON.stringify(plans)) { toast.error(result.ambiguous.length ? "تعذر ربط الاسم المكرر؛ راجع فصل الطالب أولًا" : "لا توجد خطط جديدة أو مستمرة أو متحسنة لهذا التحليل"); return; }
      if (plans.length && !confirm("ستُحدّث متابعة الفترة وتُستكمل الخطط السابقة دون تكرارها، وتُغلق خطط المتحسنين دون حذفها. متابعة؟")) return;
      onChange(result.plans);
      toast.success(`خطط جديدة: ${result.created} · مستمرة: ${result.continued} · مغلقة بتحقق الأهداف: ${result.closed} — احفظ التحليل`);
      if (result.ambiguous.length) toast.warning(`لم تُربط أسماء مكررة: ${result.ambiguous.join("، ")}`);
      return;
    }
    const out: Plan[] = [];
    out.push(...individualPlans(low, names => makeRemedial(names[0]!)));
    out.push(...individualPlans(nearL, names => makeSupport(names[0]!)));
    void top; // الخطط الإثرائية تُوثّق عبر «الخطط الإثرائية» السريعة
    if (!out.length) { toast.error("لا يوجد طلاب متعثرون لتوليد خطط لهم"); return; }
    if (plans.length && !confirm("ستُضاف خطط جديدة إلى الخطط الحالية. متابعة؟")) return;
    onChange([...plans, ...out]); toast.success(`تم توليد ${out.length} خطط — راجعها وعدّلها ثم احفظ`);
  };

  const inp = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm";
  const lab = "flex flex-col gap-1 text-xs font-bold text-muted-foreground";
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold";
  const card = "rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5";

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-extrabold text-primary">🩺 الخطط العلاجية والدعم</h2>
          <span className="flex-1" />
          <Button onClick={auto} variant="outline"><Zap className="h-4 w-4" /> توليد تلقائي من التحليل</Button>
          <Button onClick={() => setEdit(newPlan("rem", [], "", subject))}><Plus className="h-4 w-4" /> خطة جديدة</Button>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-2"><b className="block text-lg text-destructive">{low.length}</b>متعثر</div>
          <div className="rounded-xl border border-warning/30 bg-warning/5 p-2"><b className="block text-lg text-warning">{nearL.length}</b>يحتاج دعمًا</div>
          <div className="rounded-xl border border-success/30 bg-success/5 p-2"><b className="block text-lg text-success">{top.length}</b>متميز</div>
        </div>
      </section>

      {!plans.length ? <p className={`${card} text-center text-sm text-muted-foreground`}>لا توجد خطط بعد — ولّدها تلقائيًا أو أنشئ خطة جديدة.</p> : (
        <div className="grid gap-3 md:grid-cols-2">
          {plans.map((p) => { const pr = Math.min(100, Math.round((p.sessions.length / (p.sessionsPlanned || 1)) * 100)); const g = planGain(p, scoreOf, max); return (
            <div key={p.id} data-testid={`remedial-plan-${p.id}`} className={`${card} border-s-4 ${p.type === "rem" ? "border-s-destructive" : "border-s-emerald-600"} ${p.status === "done" ? "opacity-75" : ""}`}>
              <div className="flex flex-wrap gap-1 text-[11px] font-bold">
                <span className={`rounded-full px-2 py-0.5 ${p.type === "rem" ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}>{p.type === "rem" ? "علاجية" : "إثرائية"}</span>
                <span className="rounded-full bg-muted px-2 py-0.5">{p.status === "done" ? (p.closureDecision ?? "مكتملة") : "نشطة"}</span>
                {p.continuedFromPeriod && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-primary">مستمرة من {periodLabel(p.continuedFromPeriod)}</span>}
                <span className="rounded-full bg-muted px-2 py-0.5">{p.students.length === 1 ? "فردية" : "جماعية"}</span>
              </div>
              <h3 className="mt-2 font-extrabold text-primary">{p.title}</h3>
              {p.students.length === 1 && <p className="mt-1 rounded-lg bg-primary/5 px-2 py-1 text-sm font-extrabold text-primary">👤 الطالب: {p.students[0]}</p>}
              {p.type === 'rem' && <PlanApprovalLabel analysisId={analysisId} plan={p} />}
              <p className="text-xs text-muted-foreground">📅 {p.start} ← {p.end} · {p.weeks} أسابيع · 🧠 {p.strategy}</p>
              {p.students.length > 1 && <p className="mt-1 text-xs">👥 {p.students.length} طالب: {p.students.slice(0, 4).join("، ")}{p.students.length > 4 ? " ..." : ""}</p>}
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${pr}%` }} /></div>
              <p className="mt-1 text-xs">الجلسات: {p.sessions.length} / {p.sessionsPlanned}{g != null && <b className={`ms-2 ${g >= 0 ? "text-success" : "text-destructive"}`}>الأثر: {g >= 0 ? "+" : ""}{r1(g)}%</b>}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button onClick={() => setFollow(follow === p.id ? null : p.id)} className={`${btn} border border-primary text-primary`}>📈 الجلسات</button>
                <button onClick={() => setMeasure(measure === p.id ? null : p.id)} className={`${btn} border border-border`}><RotateCcw className="h-3.5 w-3.5" /> إعادة القياس</button>
                <button onClick={() => setEdit({ ...p })} className={`${btn} border border-border`} aria-label="تعديل"><Pencil className="h-3.5 w-3.5" /></button>
                <button onClick={() => onPrint(p)} className={`${btn} border border-border`} aria-label="طباعة"><Printer className="h-3.5 w-3.5" /></button>
                {p.type === "rem" && <Button size="sm" variant="outline" onClick={() => setParentId(p.id)}>بطاقات ولي الأمر</Button>}
                {p.type === "rem" && <Button size="sm" variant="outline" onClick={async () => {
                  if (!analysisId) { toast.error('احفظ التحليل والخطة أولًا'); return; }
                  if (!await onSaveCards(plans)) return;
                  setOfficialPlan(p);
                }}>خطوات الخطة واعتمادها</Button>}
                <button onClick={() => upd(p.id, { status: p.status === "done" ? "active" : "done" })} className={`${btn} border border-border`}>{p.status === "done" ? "إعادة فتح" : "✔ إغلاق"}</button>
                <button onClick={() => { if (confirm("حذف هذه الخطة؟")) onChange(plans.filter((x) => x.id !== p.id)); }} className={`${btn} text-destructive`} aria-label="حذف"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>

              {follow === p.id && (
                <div className="mt-3 space-y-2 rounded-xl bg-muted/40 p-3">
                  <b className="text-sm text-primary">الجلسات المنفذة</b>
                  {p.sessions.map((s, i) => (
                    <div key={s.id} className="rounded-lg border border-border bg-card p-2 text-xs">
                      <div className="flex gap-2"><span className="font-bold">{i + 1}.</span>
                        <input type="date" className="rounded border border-input bg-background px-1" value={s.date} onChange={(e) => upd(p.id, { sessions: p.sessions.map((x) => (x.id === s.id ? { ...x, date: e.target.value } : x)) })} />
                        <input className="flex-1 rounded border border-input bg-background px-1" placeholder="موضوع الجلسة / المهارة" value={s.topic} onChange={(e) => upd(p.id, { sessions: p.sessions.map((x) => (x.id === s.id ? { ...x, topic: e.target.value } : x)) })} />
                        <button onClick={() => upd(p.id, { sessions: p.sessions.filter((x) => x.id !== s.id) })} className="text-destructive" aria-label="حذف"><Trash2 className="h-3.5 w-3.5" /></button></div>
                      <div className="mt-1 flex flex-wrap gap-1">{p.students.map((n) => { const ab = s.absent.includes(n); return (
                        <button key={n} onClick={() => upd(p.id, { sessions: p.sessions.map((x) => (x.id === s.id ? { ...x, absent: ab ? x.absent.filter((y) => y !== n) : [...x.absent, n] } : x)) })} className={`rounded-full px-2 py-0.5 ${ab ? "bg-destructive/10 text-destructive line-through" : "bg-success/10 text-success"}`}>{n}</button>); })}</div>
                    </div>
                  ))}
                  <button onClick={() => upd(p.id, { sessions: [...p.sessions, { id: uid(), date: today(), topic: "", absent: [] }] })} className={`${btn} bg-primary text-primary-foreground`}><Plus className="h-3.5 w-3.5" /> تسجيل جلسة</button>
                  <p className="text-[11px] text-muted-foreground">اضغط اسم الطالب لتسجيله غائبًا عن الجلسة.</p>
                </div>
              )}

              {measure === p.id && (
                <div className="mt-3 rounded-xl bg-muted/40 p-3">
                  <b className="text-sm text-primary">إعادة القياس (من {max})</b>
                  <table className="mt-2 w-full text-xs"><thead><tr className="text-muted-foreground"><th className="text-start">الطالب</th><th>قبل</th><th>بعد</th><th>التغير</th></tr></thead>
                    <tbody>{p.students.map((n) => { const a = scoreOf(n), b = p.post[n]; return (
                      <tr key={n}><td>{n}</td><td className="text-center">{isG(a) ? a : "—"}</td>
                        <td className="text-center"><input className="h-7 w-16 rounded border border-input bg-background text-center" defaultValue={isG(b) ? String(b) : ""} onBlur={(e) => { const v = e.target.value.trim() === "" ? null : +e.target.value; upd(p.id, { post: { ...p.post, [n]: isG(v) ? v : null } }); }} /></td>
                        <td className={`text-center font-bold ${isG(a) && isG(b) ? (b - a >= 0 ? "text-success" : "text-destructive") : ""}`}>{isG(a) && isG(b) ? `${b - a > 0 ? "+" : ""}${r1(b - a)}` : "—"}</td></tr>); })}</tbody></table>
                </div>
              )}
            </div>
          ); })}
        </div>
      )}

      {parentPlan && <ParentCards analysisId={analysisId} analyses={analyses} plan={parentPlan} students={students} max={max} info={{ ...info, subject }} onClose={() => setParentId(null)} onSave={async (name, draft) => {
        const next = plans.map((p) => p.id === parentPlan.id ? { ...p, parentCards: { ...p.parentCards, [name]: draft } } : p);
        if (!await onSaveCards(next)) throw new Error("save failed");
        onChange(next); toast.success("حُفظت البطاقة والخطة");
      }} />}
      {officialPlan && <RemedialOfficialEditor analysisId={analysisId} plan={officialPlan} currentScore={scoreOf(officialPlan.students[0] ?? "")} currentMax={max} currentPeriod={info?.period} onClose={() => setOfficialPlan(null)} onSaved={p => onChange(plans.map(x => x.id === p.id ? p : x))} />}
      {edit && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-3" onClick={() => setEdit(null)}>
          <div className="max-h-[92vh] w-full max-w-2xl space-y-3 overflow-auto rounded-2xl bg-card p-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-extrabold text-primary">{plans.some((x) => x.id === edit.id) ? "تعديل الخطة" : "خطة جديدة"}</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className={lab}>نوع الخطة<select className={inp} value={edit.type} onChange={(e) => { const t = e.target.value as "rem" | "enr"; setEdit({ ...edit, type: t, strategy: BANK[t][0][0], activities: BANK[t][0][1] }); }}><option value="rem">علاجية</option></select></label>
              <label className={`${lab} sm:col-span-2`}>عنوان الخطة<input className={inp} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></label>
            </div>
            <label className={lab}>الطالب المستهدف
              <select aria-label="الطالب المستهدف" className={inp} value={edit.students.length === 1 ? edit.students[0] : ""} onChange={e => setEdit({ ...edit, students: e.target.value ? [e.target.value] : [] })}>
                <option value="">اختر طالبًا</option>
                {students.map(s => <option key={s.n + s.c} value={s.n}>{s.n}{s.c ? ` · ${s.c}` : ""}{isG(s.score) ? ` (${s.score})` : ""}</option>)}
              </select>
            </label>
            <label className={lab}>المهارات المستهدفة<input className={inp} value={edit.skills} onChange={(e) => setEdit({ ...edit, skills: e.target.value })} /></label>
            <label className={lab}>الاستراتيجية<select className={inp} value={BANK[edit.type].some(([n]) => n === edit.strategy) ? edit.strategy : ""} onChange={(e) => { const b = BANK[edit.type].find(([n]) => n === e.target.value); if (b) setEdit({ ...edit, strategy: b[0], activities: b[1] }); }}><option value="">— أخرى (تكتب أدناه) —</option>{BANK[edit.type].map(([n]) => <option key={n}>{n}</option>)}</select>
              <input className={inp} value={edit.strategy} onChange={(e) => setEdit({ ...edit, strategy: e.target.value })} /></label>
            <label className={lab}>الإجراءات والأنشطة<textarea className="min-h-28 rounded-lg border border-input bg-background p-2 text-sm text-foreground" value={edit.activities} onChange={(e) => setEdit({ ...edit, activities: e.target.value })} /></label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className={lab}>أداة التقويم<input className={inp} list="rp-tools" value={edit.tool} onChange={(e) => setEdit({ ...edit, tool: e.target.value })} /><datalist id="rp-tools">{TOOLS.map((t) => <option key={t} value={t} />)}</datalist></label>
              <label className={lab}>المدة (أسابيع)<input type="number" min={1} className={inp} value={edit.weeks} onChange={(e) => { const w = +e.target.value || 1; setEdit({ ...edit, weeks: w, end: addDays(edit.start, w * 7) }); }} /></label>
              <label className={lab}>الجلسات المخططة<input type="number" min={1} className={inp} value={edit.sessionsPlanned} onChange={(e) => setEdit({ ...edit, sessionsPlanned: +e.target.value || 1 })} /></label>
              <label className={lab}>تاريخ البدء<input type="date" className={inp} value={edit.start} onChange={(e) => setEdit({ ...edit, start: e.target.value, end: addDays(e.target.value, edit.weeks * 7) })} /></label>
              <label className={lab}>تاريخ الانتهاء<input type="date" className={inp} value={edit.end} onChange={(e) => setEdit({ ...edit, end: e.target.value })} /></label>
            </div>
            <label className={lab}>ملاحظات<textarea className="min-h-16 rounded-lg border border-input bg-background p-2 text-sm text-foreground" value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></label>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEdit(null)}>إلغاء</Button>
              <Button onClick={() => {
                if (!edit.title.trim()) { toast.error("أدخل عنوان الخطة"); return; }
                if (!hasIndividualStudent(edit.students)) { toast.error("اختر طالبًا واحدًا للخطة"); return; }
                onChange(plans.some((x) => x.id === edit.id) ? plans.map((x) => (x.id === edit.id ? edit : x)) : [...plans, edit]); setEdit(null);
              }}>حفظ الخطة</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** نموذج طباعة خطة واحدة A4 */
export function PlanDoc({ p, students, max, info, analysisId, currentPeriod }: { p: Plan; students: PStudent[]; max: number; info: { teacher: string; principal: string; subject: string; grade: string }; analysisId?: string | undefined; currentPeriod?: string | undefined }) {
  const sc = (n: string) => students.find((s) => s.n === n);
  const tbl = "w-full border-collapse text-[11px] [&_td]:border [&_td]:border-border [&_td]:p-1.5 [&_th]:border [&_th]:border-border [&_th]:bg-primary [&_th]:p-1.5 [&_th]:text-primary-foreground";
  const g = planGain(p, (n) => sc(n)?.score ?? null, max);
  if (p.type === 'rem') return <RemedialOfficialDoc p={p} students={students} max={max} info={info} analysisId={analysisId} currentPeriod={currentPeriod} />;
  return (
    <div className="space-y-3">
      <table className={tbl}><tbody>
        <tr><td className="bg-muted font-bold">عنوان الخطة</td><td colSpan={3}>{p.title}</td></tr>
        <tr><td className="bg-muted font-bold">نوع الخطة</td><td>{"إثرائية"} — {p.students.length === 1 ? "فردية" : "جماعية"}</td><td className="bg-muted font-bold">المادة / الصف</td><td>{[info.subject, info.grade].filter(Boolean).join(" — ")}</td></tr>
        <tr><td className="bg-muted font-bold">المهارات المستهدفة</td><td colSpan={3}>{p.skills}</td></tr>
        <tr><td className="bg-muted font-bold">الاستراتيجية</td><td>{p.strategy}</td><td className="bg-muted font-bold">أداة التقويم</td><td>{p.tool}</td></tr>
        <tr><td className="bg-muted font-bold">المدة</td><td>{p.weeks} أسابيع ({p.start} — {p.end})</td><td className="bg-muted font-bold">الجلسات</td><td>المنفذة {p.sessions.length} من {p.sessionsPlanned}</td></tr>
        <tr><td className="bg-muted font-bold">الإجراءات والأنشطة</td><td colSpan={3} className="whitespace-pre-wrap">{p.activities}</td></tr>
        {p.notes && <tr><td className="bg-muted font-bold">ملاحظات</td><td colSpan={3} className="whitespace-pre-wrap">{p.notes}</td></tr>}
      </tbody></table>
      <table className={tbl}><thead><tr><th>م</th><th>اسم الطالب</th><th>الفصل</th><th>الدرجة قبل</th><th>إعادة القياس</th><th>التغير</th><th>الغياب عن الجلسات</th></tr></thead>
        <tbody>{p.students.map((n, i) => { const s = sc(n); const b = p.post[n]; const a = s?.score; return (
          <tr key={n}><td className="text-center">{i + 1}</td><td>{n}</td><td className="text-center">{s?.c}</td><td className="text-center">{isG(a) ? a : "—"}</td><td className="text-center">{isG(b) ? b : ""}</td><td className="text-center">{isG(a) && isG(b) ? r1(b - a) : ""}</td><td className="text-center">{p.sessions.filter((x) => x.absent.includes(n)).length}</td></tr>); })}</tbody></table>
      {p.sessions.length > 0 && <table className={tbl}><thead><tr><th>م</th><th>التاريخ</th><th>موضوع الجلسة</th><th>الحضور</th></tr></thead>
        <tbody>{p.sessions.map((s, i) => <tr key={s.id}><td className="text-center">{i + 1}</td><td className="text-center">{s.date}</td><td>{s.topic}</td><td className="text-center">{p.students.length - s.absent.length} / {p.students.length}</td></tr>)}</tbody></table>}
      {g != null && <p className="font-bold">متوسط الأثر بعد إعادة القياس: {g >= 0 ? "+" : ""}{r1(g)} نقطة مئوية</p>}
      <div className="mt-8 grid grid-cols-2 gap-8 text-center" style={{ breakInside: "avoid" }}>
        <div><b>معلم المادة</b><p className="mt-2">{info.teacher}</p><p className="mt-4">التوقيع: ....................</p></div>
        <div><b>مدير المدرسة</b><p className="mt-2">{info.principal}</p><p className="mt-4">التوقيع: ....................</p></div>
      </div>
    </div>
  );
}
