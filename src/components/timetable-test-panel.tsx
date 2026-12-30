import { useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, CheckCircle2, Info, LoaderCircle, RefreshCw, Save, ShieldAlert, WandSparkles } from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { ar } from "@/lib/schedule-utils";
import type { BuilderCard, BuilderRelation, BuilderRules, BuilderSlot, Unavailable } from "@/lib/timetable-builder";
import { suggestPlacements, type PlacementStatus } from "@/lib/timetable-editor";
import { rebalanceSuggestions, type FairnessLimits } from "@/lib/timetable-fairness";
import type { TimetableAudit, TimetableAuditIssue } from "@/lib/timetable-audit";
import type { TimetableData } from "./timetable-workspace";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string) => supabase.from(name as "tt_timetable_slots") as any;
async function must<T>(promise: PromiseLike<{ data: T; error: { message: string } | null }>) { const result = await promise; if (result.error) throw new Error(result.error.message); return result.data; }

type Engine = { cards: BuilderCard[]; rules: BuilderRules; unavailable: Unavailable; relations: BuilderRelation[] };
type Run = (fn: () => Promise<unknown>, ok?: string) => Promise<void>;
type RepairOption = { id: string; label: string; detail: string; slots: BuilderSlot[]; status?: PlacementStatus };

export function TimetableAuditGate({ open, onOpenChange, audit, action, onConfirm }: {
  open: boolean; onOpenChange: (open: boolean) => void; audit: TimetableAudit;
  action: "print" | "export" | "approve"; onConfirm: () => void;
}) {
  const doubleBooked = audit.critical.some(issue => ["teacher", "section"].includes(issue.kind));
  const cannotOverride = action === "approve" && (doubleBooked || audit.critical.some(issue => ["subject_capacity", "subject_shared"].includes(issue.kind)));
  const labels = { print: "الطباعة", export: "التصدير", approve: "اعتماد ونشر الجدول" };
  const confirmLabels = { print: "طباعة رغم الأخطاء", export: "تصدير رغم الأخطاء", approve: "اعتماد رغم الأخطاء" };
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent dir="rtl" className="max-w-2xl">
      <DialogHeader><DialogTitle className="flex items-center gap-2 text-destructive"><ShieldAlert className="h-5 w-5" />أوقفنا {labels[action]} مؤقتًا</DialogTitle><DialogDescription>وجد الفحص {ar(audit.critical.length)} أخطاء حرجة. راجعها قبل المتابعة، أو تجاوز المنع بقرار صريح.</DialogDescription></DialogHeader>
      <div className="max-h-72 space-y-2 overflow-y-auto">{audit.critical.slice(0, 8).map((issue) => <div key={issue.id} className="rounded-lg bg-destructive/10 p-3 text-sm"><strong>{issue.title}</strong><p className="mt-1 leading-6">{issue.message}</p></div>)}{audit.critical.length > 8 && <p className="text-xs text-muted-foreground">و{ar(audit.critical.length - 8)} أخطاء أخرى ظاهرة في صفحة الاختبار.</p>}</div>
      {cannotOverride && <p className="text-sm text-destructive">{doubleBooked ? "تعارض المعلم/الفصل (حصة مزدوجة في نفس الوقت) لا يُتجاوز أبدًا؛ أصلحه قبل الاعتماد. التجاوز متاح لبقية التحذيرات فقط." : "حدود سعة المادة والاشتراك إلزامية؛ أصلحها أو غيّر إعداداتها قبل الاعتماد."}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
        <Link to="/schedule/builder" search={{ s: "test" }}><Button variant="secondary" onClick={() => onOpenChange(false)}>فتح اختبار الجدول</Button></Link>
        <Button variant="destructive" disabled={cannotOverride} onClick={() => { onOpenChange(false); onConfirm(); }}>{confirmLabels[action]}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}

const issueStyle = {
  critical: "border-destructive/20 bg-destructive/10",
  warning: "border-warning/20 bg-warning/10",
  fairness: "border-info/20 bg-info/10",
};
const issueIcon = { critical: "text-destructive", warning: "text-warning", fairness: "text-info" };

export function TimetableTestPanel({ y, d, run, engine, audit, onApprove }: {
  y: { id: string; name: string; tested_at: string | null };
  d: TimetableData; run: Run; engine: Engine; audit: TimetableAudit;
  onApprove: (override: boolean) => Promise<void>;
}) {
  const navigate = useNavigate();
  const [lastRun, setLastRun] = useState(() => new Date());
  const [repairIssue, setRepairIssue] = useState<TimetableAuditIssue | null>(null);
  const [options, setOptions] = useState<RepairOption[]>([]);
  const [applying, setApplying] = useState("");
  const [gate, setGate] = useState(false);
  const slots = useMemo<BuilderSlot[]>(() => d.slots.map((slot) => ({ card_id: slot.card_id, day: slot.day, period: slot.period, locked: slot.locked, room_id: slot.room_id ?? null, tt_teacher_id: slot.tt_teacher_id ?? null })), [d.slots]);
  const names = useMemo(() => ({
    day: (index: number) => d.days.find((day) => day.day_index === index)?.name ?? `اليوم ${ar(index + 1)}`,
    period: (index: number) => d.allPeriods.find((period) => !period.stage_id && period.period_no === index)?.name ?? `الحصة ${ar(index)}`,
  }), [d.days, d.allPeriods]);
  const limits: FairnessLimits = { maxLateWeekly: d.fair?.max_late_weekly ?? null, maxLateConsecutive: d.fair?.max_late_consecutive ?? null, maxGaps: d.fair?.max_gaps ?? null, minAttendanceDays: d.fair?.min_attendance_days ?? null };

  async function recheck() {
    setLastRun(new Date());
    await run(async () => { await must(table("tt_academic_years").update({ tested_at: audit.ready ? new Date().toISOString() : null }).eq("id", y.id)); }, audit.ready ? "اكتمل الفحص؛ الجدول جاهز للاعتماد" : "اكتمل الفحص؛ راجع الأخطاء الحرجة قبل الاعتماد");
  }
  function requestApproval() {
    if (!audit.ready) { setGate(true); return; }
    if (confirm("سيحل هذا الجدول محل جداول المعلمين والفصول الحالية ويظهر في الانتظار والمناوبة. متابعة الاعتماد؟")) void onApprove(false);
  }
  function go(issue: TimetableAuditIssue) {
    if (!issue.cardId) return;
    void navigate({ to: "/schedule/builder", search: { s: "timetable", card: issue.cardId, ...(issue.day !== undefined ? { day: issue.day } : {}), ...(issue.period !== undefined ? { period: issue.period } : {}) } });
  }
  function proposeRepair(issue: TimetableAuditIssue) {
    if (!issue.cardId) { toast.info("هذه الملاحظة تحتاج تعديل إعدادات المعلم أو اليوم، وليس نقل حصة."); return; }
    const from = issue.day !== undefined && issue.period !== undefined ? slots.findIndex((slot) => slot.card_id === issue.cardId && slot.day === issue.day && slot.period === issue.period) : -1;
    let next: RepairOption[] = [];
    if (issue.kind === "quota" && from >= 0) {
      next = [{ id: "remove-extra", label: "حذف الحصة الزائدة المحددة", detail: `${names.day(issue.day ?? 0)}، ${names.period(issue.period ?? 0)}`, slots: slots.filter((_, index) => index !== from) }];
    } else if (issue.severity === "fairness" && issue.teacherId) {
      next = rebalanceSuggestions(engine.cards, slots, d.teachers.map((teacher) => ({ id: teacher.id, name: teacher.full_name, isVacant: teacher.is_vacant })), engine.rules, engine.unavailable, engine.relations, limits, { card: (id) => id })
        .filter((suggestion) => suggestion.changes.some((change) => change.teacherId === issue.teacherId && change.improved))
        .slice(0, 5).map((suggestion) => ({ id: suggestion.id, label: suggestion.kind === "swap" ? "تبديل لإعادة التوازن" : "نقل لإعادة التوازن", detail: `إلى ${names.day(suggestion.to.day)}، ${names.period(suggestion.to.period)}؛ مؤشر الفارق من ${suggestion.beforeScore} إلى ${suggestion.afterScore}`, slots: suggestion.slots }));
    } else {
      next = suggestPlacements(engine.cards, slots, engine.rules, engine.unavailable, engine.relations, issue.cardId, from >= 0 ? from : undefined, { names: { card: (id) => id } })
        .filter((suggestion) => suggestion.status !== "blocked")
        .map((suggestion, index) => ({ id: `move-${index}`, label: `${suggestion.status === "suitable" ? "نقل مناسب" : "نقل مع تحذير"} إلى ${names.day(suggestion.day)}، ${names.period(suggestion.period)}`, detail: suggestion.issues.length ? suggestion.issues.map((item) => item.message).join("؛ ") : "لا يضيف هذا النقل تعارضًا جديدًا", slots: suggestion.slots, status: suggestion.status }));
    }
    setRepairIssue(issue); setOptions(next);
    if (!next.length) toast.info("لم نجد إصلاحًا آمنًا لهذه الملاحظة؛ جرّب النقل الذكي أو تعديل القيود.");
  }
  async function apply(option: RepairOption) {
    if (!repairIssue || applying) return;
    setApplying(option.id);
    await run(async () => {
      await must(supabase.rpc("tt_save_editor_full", {
        _year: y.id, _expected_cards: d.cards.map((card) => ({ id: card.id, tt_teacher_id: card.tt_teacher_id })),
        _assignments: {}, _expected: d.slots, _slots: option.slots,
        _logs: [{ action: "إصلاح مقترح من اختبار الجدول", details: { issue: repairIssue.message, repair: option.label } }],
      }));
    }, "طُبق الإصلاح على المسودة؛ أعد الاختبار للتأكد");
    setApplying(""); setRepairIssue(null);
  }

  const ring = 2 * Math.PI * 45;
  return <div dir="rtl" className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-display text-2xl">اختبار الجدول</h2><p className="mt-1 text-sm text-muted-foreground">فحص شامل قبل الاعتماد والطباعة والتصدير · آخر فحص {lastRun.toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" })}</p></div>
      <div className="flex flex-wrap gap-2"><Button onClick={() => void recheck()}><RefreshCw className="h-4 w-4" />إعادة الاختبار</Button>{!audit.ready && <Button variant="outline" onClick={() => setGate(true)}>اعتماد رغم الأخطاء</Button>}</div>
    </header>

    <section className="grid items-center gap-5 rounded-xl border border-border bg-card p-5 md:grid-cols-[180px_minmax(0,1fr)]">
      <div className="relative mx-auto h-36 w-36" role="img" aria-label={`درجة جودة الجدول ${audit.score} من 100`}>
        <svg viewBox="0 0 110 110" className="h-full w-full -rotate-90"><circle cx="55" cy="55" r="45" fill="none" strokeWidth="10" className="text-muted" stroke="currentColor" /><circle cx="55" cy="55" r="45" fill="none" strokeWidth="10" strokeLinecap="round" className={audit.ready ? "text-success" : "text-primary"} stroke="currentColor" strokeDasharray={ring} strokeDashoffset={ring * (1 - audit.score / 100)} /></svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center"><strong className="text-4xl font-bold">{ar(audit.score)}</strong><span className="text-xs text-muted-foreground">من ١٠٠</span></div>
      </div>
      <div><span className={`rounded-full px-3 py-1 text-xs font-semibold ${audit.ready ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>{audit.ready ? "جاهز للاعتماد" : `غير جاهز للاعتماد · ${ar(audit.critical.length)} أخطاء حرجة`}</span><h3 className="mt-3 font-display text-xl">{audit.ready ? (audit.issues.length ? "اجتاز الجدول الفحوصات الحرجة" : "جودة ممتازة؛ الجدول جاهز للاعتماد") : "يلزم إصلاح الأخطاء الحرجة قبل الاعتماد"}</h3><p className="mt-2 text-sm leading-7 text-muted-foreground">نجح {ar(audit.passedChecks.length)} من {ar(audit.totalChecks)} فحوصات. {audit.ready ? "يمكنك الاعتماد والطباعة والتصدير، مع مراجعة التنبيهات غير المانعة." : "تمنع الأخطاء الحرجة العمليات تلقائيًا، ولا تتم المتابعة إلا باختيار التجاوز صراحة."}</p></div>
      <div className="grid grid-cols-2 gap-3 md:col-span-2 lg:grid-cols-4">{[
        [audit.critical.length, "أخطاء حرجة", "bg-destructive/10 text-destructive"], [audit.warnings.length, "تحذيرات", "bg-warning/10 text-warning"],
        [audit.fairness.length, "ملاحظات عدالة", "bg-info/10 text-info"], [audit.passedChecks.length, "فحصًا ناجحًا", "bg-success/10 text-success"],
      ].map(([value, label, style]) => <div key={String(label)} className={`rounded-xl p-4 text-center ${style}`}><strong className="block text-3xl">{ar(Number(value))}</strong><span className="mt-1 block text-xs">{label}</span></div>)}</div>
    </section>

    <section className="rounded-xl border border-border bg-card p-4"><div className="mb-4 flex items-center justify-between"><h3 className="font-display text-lg">نتائج الفحص</h3><span className="text-xs text-muted-foreground">مرتبة من الأخطر</span></div>
      {!audit.issues.length ? <div className="rounded-lg bg-success/10 p-6 text-center text-success"><CheckCircle2 className="mx-auto mb-2 h-7 w-7" />لم تظهر أخطاء أو تحذيرات أو ملاحظات عدالة.</div> : <div className="space-y-3">{audit.issues.map((issue) => <article key={issue.id} className={`rounded-lg border p-4 ${issueStyle[issue.severity]}`}>
        <div className="flex items-start gap-3">{issue.severity === "fairness" ? <Info className={`mt-1 h-5 w-5 shrink-0 ${issueIcon[issue.severity]}`} /> : <AlertTriangle className={`mt-1 h-5 w-5 shrink-0 ${issueIcon[issue.severity]}`} />}<div className="min-w-0 flex-1"><h4 className={`text-sm font-semibold ${issueIcon[issue.severity]}`}>{issue.title}</h4><p className="mt-1 text-sm leading-7">{issue.message}</p><div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="secondary" disabled={!issue.cardId} onClick={() => go(issue)}>اذهب للخلية<ArrowLeft className="h-3 w-3" /></Button><Button size="sm" variant="outline" disabled={!issue.cardId} onClick={() => proposeRepair(issue)}><WandSparkles className="h-3 w-3" />إصلاح مقترح</Button></div></div></div>
      </article>)}</div>}
    </section>

    <section className="rounded-xl border border-border bg-card p-4"><h3 className="mb-4 font-display text-lg">فحوصات ناجحة</h3>{audit.passedChecks.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{audit.passedChecks.map((check) => <div key={check} className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 shrink-0 text-success" />{check}</div>)}</div> : <p className="text-sm text-muted-foreground">لا توجد فحوصات ناجحة بعد.</p>}</section>

    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"><p className="text-xs leading-6 text-muted-foreground">الاعتماد ينقل المسودة إلى الجدول المدرسي الحالي. لا يغير الفحص أي حصة.</p><Button disabled={!audit.ready} onClick={requestApproval}><Save className="h-4 w-4" />اعتماد ونقله للجدول المدرسي</Button></div>

    <Dialog open={Boolean(repairIssue)} onOpenChange={(open) => { if (!open) setRepairIssue(null); }}><DialogContent dir="rtl" className="max-w-2xl"><DialogHeader><DialogTitle>إصلاح مقترح</DialogTitle><DialogDescription>{repairIssue?.message}</DialogDescription></DialogHeader><div className="max-h-96 space-y-2 overflow-y-auto">{options.map((option) => <div key={option.id} className="rounded-lg border border-border p-3"><div className="flex items-start justify-between gap-3"><div><strong className="text-sm">{option.label}</strong><p className="mt-1 text-xs leading-6 text-muted-foreground">{option.detail}</p></div><Button size="sm" disabled={Boolean(applying)} onClick={() => void apply(option)}>{applying === option.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}تطبيق وحفظ</Button></div></div>)}{!options.length && <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">لا يوجد اقتراح آمن متاح لهذه الملاحظة.</p>}</div></DialogContent></Dialog>
    <TimetableAuditGate open={gate} onOpenChange={setGate} audit={audit} action="approve" onConfirm={() => void onApprove(true)} />
  </div>;
}
