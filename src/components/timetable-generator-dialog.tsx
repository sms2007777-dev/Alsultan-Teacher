import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, LoaderCircle, Save, WandSparkles, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ar } from "@/lib/schedule-utils";
import { DEFAULT_GENERATOR_WEIGHTS, explainUnplaced, generateTimetable, type BuilderCard, type BuilderRelation, type BuilderRules, type BuilderSlot, type GenerationResult, type GeneratorWeights, type Unavailable, type UnplacedExplanation } from "@/lib/timetable-builder";
import type { TimetableData } from "./timetable-workspace";

const input = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string) => supabase.from(name as "tt_versions") as any;
async function must<T>(promise: PromiseLike<{ data: T; error: { message: string } | null }>) { const result = await promise; if (result.error) throw new Error(result.error.message); return result.data; }

type Scope = "school" | "stage" | "grade";
type Report = {
  scope: string; scopeKind: Scope; scopeId: string; attempts: number; total: number; placed: number; percentage: number;
  weights: GeneratorWeights; unplaced: UnplacedExplanation[]; createdAt: string;
};
type Props = {
  open: boolean; onOpenChange: (open: boolean) => void; y: { id: string; name: string }; d: TimetableData;
  slots: BuilderSlot[]; cards: BuilderCard[]; rules: BuilderRules; unavailable: Unavailable; preferred: Unavailable;
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<void>;
};

const weightLabels: { key: keyof GeneratorWeights; label: string; hint: string }[] = [
  { key: "spread", label: "توزيع المادة على الأسبوع", hint: "تقليل تكرار المادة للفصل في اليوم نفسه" },
  { key: "heavy", label: "المواد الثقيلة أول اليوم", hint: "تقديم المواد المحددة كثقيلة" },
  { key: "gaps", label: "تقليل الحصص الفارغة", hint: "تقريب حصص المعلم في اليوم" },
  { key: "doubles", label: "الحصتان المتتاليتان", hint: "تفضيل تجميع البطاقات المعدة لذلك" },
  { key: "preferences", label: "تفضيلات المعلمين", hint: "الأوقات المفضلة ويوم الراحة" },
  { key: "relations", label: "العلاقات المفضّلة", hint: "مع مراعاة وزن كل علاقة" },
  { key: "fairness", label: "العدالة", hint: "موازنة أعباء المعلم بين الأيام" },
];

function savedWeights(value: unknown): GeneratorWeights {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ...DEFAULT_GENERATOR_WEIGHTS };
  const source = value as Record<string, unknown>;
  return Object.fromEntries(Object.entries(DEFAULT_GENERATOR_WEIGHTS).map(([key, fallback]) => {
    const n = source[key];
    return [key, typeof n === "number" && Number.isFinite(n) ? Math.min(10, Math.max(0, n)) : fallback];
  })) as unknown as GeneratorWeights;
}

export function TimetableGeneratorDialog({ open, onOpenChange, y, d, slots, cards, rules, unavailable, preferred, run }: Props) {
  const [scope, setScope] = useState<Scope>("school"), [scopeId, setScopeId] = useState("");
  const [attempts, setAttempts] = useState(60), [weights, setWeights] = useState<GeneratorWeights>(() => savedWeights(d.fair?.generation_weights));
  const [running, setRunning] = useState(false), [attempt, setAttempt] = useState(0), [bestPercent, setBestPercent] = useState(0);
  const [best, setBest] = useState<GenerationResult | null>(null), [report, setReport] = useState<Report | null>(null), [saved, setSaved] = useState(false);
  const cancel = useRef(false);

  useEffect(() => { if (open) { setWeights(savedWeights(d.fair?.generation_weights)); setReport(null); setBest(null); setAttempt(0); setBestPercent(0); setSaved(false); cancel.current = false; } }, [open, y.id]);
  useEffect(() => () => { cancel.current = true; }, []);

  const targetIds = useMemo(() => {
    if (scope === "school") return new Set(cards.map((c) => c.id));
    const gradeIds = scope === "grade" ? new Set([scopeId]) : new Set(d.grades.filter((g) => g.stage_id === scopeId).map((g) => g.id));
    const sections = new Set(d.sections.filter((s) => gradeIds.has(s.grade_id)).map((s) => s.id));
    return new Set(cards.filter((c) => sections.has(c.section)).map((c) => c.id));
  }, [scope, scopeId, cards, d.grades, d.sections]);
  const targetCards = cards.filter((c) => targetIds.has(c.id));
  const total = targetCards.reduce((sum, c) => sum + c.weekly, 0);
  const scopeName = scope === "school" ? "المدرسة كاملة" : scope === "stage" ? d.stages.find((s) => s.id === scopeId)?.name ?? "المرحلة" : d.grades.find((g) => g.id === scopeId)?.name ?? "الصف";
  const names = useMemo(() => {
    const subjects = new Map(d.subjects.map((s) => [s.id, s.name]));
    const sections = new Map(d.sections.map((s) => [s.id, `${d.grades.find((g) => g.id === s.grade_id)?.name ?? ""} ${s.name}`]));
    const teachers = new Map(d.teachers.map((t) => [t.id, t.full_name]));
    return (id: string) => { const c = cards.find((x) => x.id === id); return c ? `${subjects.get(c.subject) ?? "المادة"} — ${sections.get(c.section) ?? "الفصل"} — ${teachers.get(c.teacher ?? "") ?? "بلا معلم"}` : id; };
  }, [d, cards]);

  async function persist(result: GenerationResult, finalReport: Report) {
    const versionName = `توليد تلقائي — ${finalReport.scope} — ${new Date().toLocaleString("ar-SA")}`;
    try {
      const fairPayload = { generation_weights: finalReport.weights };
      await must(d.fair?.id ? table("tt_fairness_settings").update(fairPayload).eq("id", d.fair.id) : table("tt_fairness_settings").insert({ year_id: y.id, ...fairPayload }));
      await must(table("tt_versions").insert({
        year_id: y.id, name: versionName, slots: result.slots,
        assignments: Object.fromEntries(cards.filter((c) => c.teacher).map((c) => [c.id, c.teacher])),
        generation_report: finalReport, approved: false,
      }));
      const { data } = await supabase.auth.getUser();
      await must(table("tt_timetable_edit_logs").insert({ year_id: y.id, user_id: data.user?.id ?? null, action: `توليد تلقائي وحفظ نسخة: ${versionName}`, details: { attempts: finalReport.attempts, percentage: finalReport.percentage, scope: finalReport.scope } }));
      setSaved(true);
      toast.success("حُفظت نتيجة التوليد كنسخة جديدة؛ بقي الجدول الحالي دون تغيير");
      await run(async () => undefined);
    } catch {
      setSaved(false);
      toast.error("اكتمل التوليد لكن لم تُحفظ النسخة؛ يمكنك إعادة الحفظ من التقرير");
    }
  }

  async function generate() {
    if (!total || running) { if (!total) toast.error("لا توجد بطاقات حصص في النطاق المحدد"); return; }
    const count = Math.min(300, Math.max(1, Math.round(attempts)));
    setRunning(true); setReport(null); setSaved(false); setAttempt(0); setBestPercent(0); cancel.current = false;
    const fixed = slots.filter((s) => !targetIds.has(s.card_id) || s.locked).map((s) => ({ ...s }));
    let winner: GenerationResult | null = null;
    for (let i = 0; i < count; i++) {
      if (cancel.current) { setRunning(false); return; }
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      const result = generateTimetable(cards, rules, unavailable, fixed, 1, d.relations, { targetIds, weights, preferred, seedOffset: i * 997, softDoubles: true });
      if (!winner || result.score < winner.score) winner = result;
      setBest(winner); setAttempt(i + 1); setBestPercent(Math.round(((total - winner.unplaced.length) / total) * 100));
    }
    setRunning(false);
    if (!winner || cancel.current) return;
    const unplaced = explainUnplaced(cards, rules, unavailable, winner.slots, winner.unplaced, d.relations, true);
    const finalReport: Report = { scope: scopeName, scopeKind: scope, scopeId, attempts: count, total, placed: total - winner.unplaced.length, percentage: Math.round(((total - winner.unplaced.length) / total) * 100), weights, unplaced, createdAt: new Date().toISOString() };
    setReport(finalReport);
    await persist(winner, finalReport);
  }

  function close(next: boolean) {
    if (!next && running) { cancel.current = true; setRunning(false); toast.info("أُلغي التوليد؛ لم تتغير أي نسخة"); }
    onOpenChange(next);
  }

  return <Dialog open={open} onOpenChange={close}><DialogContent dir="rtl" className="max-h-[92vh] max-w-3xl overflow-y-auto">
    <DialogHeader><DialogTitle className="flex items-center gap-2"><WandSparkles className="h-5 w-5 text-primary" />توليد الجدول تلقائيًا</DialogTitle><DialogDescription>محاولات متعددة بأسلوب الجداول الذكية؛ تُحفظ أفضل نتيجة كنسخة جديدة ولا تستبدل المسودة أو الجدول الحالي.</DialogDescription></DialogHeader>
    {!report && <div className="space-y-5">
      <section className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-3">
        <label className="text-sm">نطاق التوليد<select aria-label="نطاق التوليد" className={`${input} mt-1`} value={scope} disabled={running} onChange={(e) => { setScope(e.target.value as Scope); setScopeId(""); }}><option value="school">المدرسة كاملة</option><option value="stage">مرحلة</option><option value="grade">صف</option></select></label>
        {scope !== "school" && <label className="text-sm">{scope === "stage" ? "المرحلة" : "الصف"}<select aria-label="تحديد نطاق التوليد" className={`${input} mt-1`} value={scopeId} disabled={running} onChange={(e) => setScopeId(e.target.value)}><option value="">اختر…</option>{scope === "stage" ? d.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>) : d.grades.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
        <label className="text-sm">عدد المحاولات<input aria-label="عدد محاولات التوليد" type="number" min={1} max={300} className={`${input} mt-1`} value={attempts} disabled={running} onChange={(e) => setAttempts(Number(e.target.value))} /></label>
      </section>
      <section><div className="mb-3"><h3 className="font-display text-lg">أوزان القيود المرنة</h3><p className="text-xs text-muted-foreground">من ٠ إلى ١٠؛ الصفر يوقف تأثير التفضيل. القيود الصلبة تبقى إلزامية دائمًا.</p></div><div className="grid gap-2 sm:grid-cols-2">{weightLabels.map((item) => <label key={item.key} className="grid grid-cols-[minmax(0,1fr)_70px] items-center gap-3 rounded-lg bg-muted/50 p-3 text-sm"><span><strong className="block font-medium">{item.label}</strong><small className="text-muted-foreground">{item.hint}</small></span><input aria-label={item.label} type="number" min={0} max={10} step={1} className={input} value={weights[item.key]} disabled={running} onChange={(e) => setWeights((w) => ({ ...w, [item.key]: Math.min(10, Math.max(0, Number(e.target.value))) }))} /></label>)}</div></section>
      <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs leading-6">لن يتحرك أي درس مقفل. تبقى حصص النطاقات الأخرى ثابتة وتدخل في فحص تعارض المعلم والفصل والقاعة والمجموعات والتوفر والعلاقات الإلزامية والسعة.</div>
      {(running || attempt > 0) && <div aria-live="polite" className="rounded-xl border border-border p-4"><div className="mb-2 flex items-center justify-between text-sm"><span>{running ? "جارٍ البحث عن أفضل جدول…" : "اكتملت المحاولات"}</span><span>{ar(attempt)} / {ar(Math.min(300, Math.max(1, attempts)))}</span></div><progress aria-label="تقدم توليد الجدول" className="h-3 w-full accent-primary" max={Math.min(300, Math.max(1, attempts))} value={attempt} /><p className="mt-2 text-xs text-muted-foreground">أفضل إنجاز حتى الآن: {ar(bestPercent)}٪</p></div>}
      <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => close(false)}>{running ? "إلغاء" : "إغلاق"}</Button><Button disabled={running || !total || (scope !== "school" && !scopeId)} onClick={() => void generate()}>{running ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <WandSparkles className="h-4 w-4" />}{running ? "جارٍ التوليد" : `بدء التوليد (${ar(total)} حصة)`}</Button></div>
    </div>}
    {report && <div className="space-y-4">
      <div className={`rounded-xl border p-4 ${report.unplaced.length ? "border-warning/30 bg-warning/5" : "border-success/30 bg-success/5"}`}><div className="flex items-center gap-2">{report.unplaced.length ? <AlertTriangle className="h-6 w-6 text-warning" /> : <CheckCircle2 className="h-6 w-6 text-success" />}<div><h3 className="font-display text-xl">نسبة الإنجاز {ar(report.percentage)}٪</h3><p className="text-sm text-muted-foreground">وُزعت {ar(report.placed)} من {ar(report.total)} حصة في {report.scope} خلال {ar(report.attempts)} محاولة.</p></div></div></div>
      <div className="grid grid-cols-3 gap-2 text-center text-sm"><div className="rounded-lg bg-muted p-3"><strong className="block text-xl">{ar(report.placed)}</strong>موزعة</div><div className="rounded-lg bg-muted p-3"><strong className="block text-xl">{ar(report.total - report.placed)}</strong>تعذر توزيعها</div><div className="rounded-lg bg-muted p-3"><strong className="block text-xl">{ar(report.attempts)}</strong>محاولات</div></div>
      {report.unplaced.length > 0 && <section><h3 className="mb-2 font-display text-lg">الحصص المتعذرة وأسبابها</h3><div className="max-h-72 space-y-2 overflow-y-auto">{report.unplaced.map((row) => <div key={row.cardId} className="rounded-lg border border-warning/30 p-3 text-sm"><strong>{names(row.cardId)} <span className="text-warning">({ar(row.missing)} حصة)</span></strong><ul className="mt-1 list-inside list-disc text-xs leading-6 text-muted-foreground">{row.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></div>)}</div></section>}
      <p className={`rounded-lg p-3 text-sm ${saved ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>{saved ? "حُفظت النتيجة والتقرير في النسخ المحفوظة. لم تتغير المسودة الحالية ولا الجدول المعتمد." : "النتيجة ظاهرة هنا لكنها لم تُحفظ بعد."}</p>
      <div className="flex flex-wrap justify-end gap-2">{!saved && best && <Button variant="outline" onClick={() => void persist(best, report)}><Save className="h-4 w-4" />إعادة حفظ النسخة</Button>}<Button onClick={() => close(false)}><X className="h-4 w-4" />إغلاق التقرير</Button></div>
    </div>}
  </DialogContent></Dialog>;
}
