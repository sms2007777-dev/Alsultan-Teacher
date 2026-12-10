import { subjectConcurrencyRules } from "@/lib/subject-concurrency";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowDownUp, CheckCircle2, LoaderCircle, Move, Save, Scale, WandSparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ar } from "@/lib/schedule-utils";
import type { BuilderCard, BuilderRules, BuilderSlot } from "@/lib/timetable-builder";
import { EMPTY_FAIRNESS_LIMITS, FAIRNESS_METRIC_LABELS, deviation, fairnessReport, rebalanceSuggestions, type Deviation, type FairnessLimits, type FairnessMetric, type FairnessSuggestion } from "@/lib/timetable-fairness";
import type { TimetableData } from "./timetable-workspace";

const input = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string) => supabase.from(name as "tt_fairness_settings") as any;
async function must<T>(promise: PromiseLike<{ data: T; error: { message: string } | null }>) {
  const result = await promise;
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

type Props = { y: { id: string; name: string }; d: TimetableData; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> };
type LimitKey = keyof FairnessLimits;
const limitFields: { key: LimitKey; label: string; suffix: string }[] = [
  { key: "maxLateWeekly", label: "أقصى حصص سادسة وسابعة أسبوعيًا للمعلم", suffix: "حصص" },
  { key: "maxLateConsecutive", label: "أقصى حصص متأخرة متتالية", suffix: "حصص" },
  { key: "maxGaps", label: "أقصى حصص فارغة أسبوعيًا", suffix: "حصص" },
  { key: "minAttendanceDays", label: "أقل أيام حضور", suffix: "أيام" },
];
const columns: { key: Exclude<FairnessMetric, "lateConsecutive">; label: string }[] = [
  { key: "first", label: "الحصة الأولى" }, { key: "sixth", label: "الحصة السادسة" }, { key: "seventh", label: "الحصة السابعة" },
  { key: "gaps", label: "حصص فارغة" }, { key: "attendance", label: "أيام الحضور" }, { key: "maxConsecutive", label: "أقصى متتالية" },
];
const tone: Record<Deviation, string> = {
  normal: "border-transparent bg-muted/30",
  above: "border-warning/40 bg-warning/10 text-warning",
  large: "border-destructive/40 bg-destructive/10 text-destructive",
  below: "border-info/40 bg-info/10 text-info",
};
const number = (n: number) => n.toLocaleString("ar-SA", { maximumFractionDigits: 1, useGrouping: false });
const savedWeight = (value: unknown): number | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const fairness = (value as Record<string, unknown>)["fairness"];
  return typeof fairness === "number" && Number.isFinite(fairness) ? fairness : null;
};
const savedLimits = (d: TimetableData): FairnessLimits => ({
  maxLateWeekly: d.fair?.max_late_weekly ?? null,
  maxLateConsecutive: d.fair?.max_late_consecutive ?? null,
  maxGaps: d.fair?.max_gaps ?? null,
  minAttendanceDays: d.fair?.min_attendance_days ?? null,
});

export function TimetableFairnessPanel({ y, d, run }: Props) {
  const [limits, setLimits] = useState<FairnessLimits>(() => savedLimits(d));
  const [weight, setWeight] = useState<number | null>(() => savedWeight(d.fair?.generation_weights));
  const [suggestions, setSuggestions] = useState<FairnessSuggestion[]>([]);
  const [proposing, setProposing] = useState(false);
  const [proposed, setProposed] = useState(false);
  const [applying, setApplying] = useState("");

  useEffect(() => {
    setLimits(savedLimits(d));
    setWeight(savedWeight(d.fair?.generation_weights));
    setSuggestions([]); setProposed(false);
  }, [y.id, d.fair]);
  useEffect(() => { setSuggestions([]); setProposed(false); }, [d.slots]);

  const slots = useMemo<BuilderSlot[]>(() => d.slots.map((slot) => ({ card_id: slot.card_id, day: slot.day, period: slot.period, locked: slot.locked, room_id: slot.room_id ?? null, tt_teacher_id: slot.tt_teacher_id ?? null })), [d.slots]);
  const cards = useMemo<BuilderCard[]>(() => d.cards.map((card) => {
    const teacher = d.teachers.find((item) => item.id === card.tt_teacher_id), subject = d.subjects.find((item) => item.id === card.subject_id);
    return {
      id: card.id, teacher: card.tt_teacher_id, section: card.section_id, subject: card.subject_id, weekly: card.weekly,
      group: card.class_group_id, consecutive: card.consecutive, avoidFirst: subject?.avoid_first ?? false,
      avoidAfterBreak: subject?.avoid_after_break ?? false, maxDaily: subject?.max_daily ?? 1,
      room: card.room_id ?? subject?.room_id ?? null, heavy: subject?.heavy ?? false,
      teacherMaxDaily: teacher?.max_daily ?? null, teacherMaxConsecutive: teacher?.max_consecutive ?? null,
      teacherMaxGaps: teacher?.max_gaps ?? null, restDay: teacher?.rest_day ?? null,
    };
  }), [d.cards, d.teachers, d.subjects]);
  const fair = d.fair;
  const rules = useMemo<BuilderRules>(() => ({
    days: d.days.filter((day) => day.active).map((day) => day.day_index),
    periods: d.periods.map((period) => period.period_no),
    maxDaily: fair?.max_daily ?? 6, maxConsecutive: fair?.max_consecutive ?? 4, spreadSubjects: fair?.spread_subjects ?? true,
    afterBreak: d.allPeriods.filter((period) => !period.stage_id).sort((a, b) => a.sort - b.sort).filter((period, index, all) => period.kind === "teaching" && all[index - 1]?.kind === "break").map((period) => period.period_no),
    subjectConcurrency: subjectConcurrencyRules(d.subjects), rooms: Object.fromEntries(d.rooms.map((room) => [room.id, Math.max(1, room.capacity ?? 1)])),
    teachers: Object.fromEntries(d.teachers.map((teacher) => [teacher.id, { maxDaily: teacher.max_daily ?? fair?.max_daily ?? 6, maxConsecutive: teacher.max_consecutive ?? fair?.max_consecutive ?? 4, maxGaps: teacher.max_gaps }])),
  }), [d, fair]);
  const unavailable = useMemo(() => new Set(d.avail.filter((item) => item.status === "unavailable").map((item) => `${item.tt_teacher_id}|${item.day}|${item.period}`)), [d.avail]);
  const teachers = useMemo(() => d.teachers.map((teacher) => ({ id: teacher.id, name: teacher.full_name, isVacant: teacher.is_vacant })), [d.teachers]);
  const report = useMemo(() => fairnessReport(cards, slots, teachers, rules, limits), [cards, slots, teachers, rules, limits]);
  const names = useMemo(() => {
    const subjects = new Map(d.subjects.map((subject) => [subject.id, subject.name]));
    const sections = new Map(d.sections.map((section) => [section.id, `${d.grades.find((grade) => grade.id === section.grade_id)?.name ?? ""} ${section.name}`]));
    const teacherNames = new Map(d.teachers.map((teacher) => [teacher.id, teacher.full_name]));
    return {
      card: (id: string) => { const card = cards.find((item) => item.id === id); return card ? `${subjects.get(card.subject) ?? "المادة"} — ${sections.get(card.section) ?? "الفصل"}` : id; },
      teacher: (id: string) => teacherNames.get(id) ?? id,
      day: (index: number) => d.days.find((day) => day.day_index === index)?.name ?? `اليوم ${index + 1}`,
      period: (index: number) => d.allPeriods.find((period) => !period.stage_id && period.period_no === index)?.name ?? `الحصة ${ar(index)}`,
    };
  }, [d, cards]);
  const dirty = JSON.stringify(limits) !== JSON.stringify(savedLimits(d)) || weight !== savedWeight(d.fair?.generation_weights);

  function changeLimit(key: LimitKey, raw: string) {
    const value = raw === "" ? null : Math.max(0, Math.round(Number(raw)));
    setLimits((current) => ({ ...current, [key]: Number.isFinite(value) ? value : null }));
    setSuggestions([]); setProposed(false);
  }

  async function saveSettings() {
    await run(async () => {
      const existing = d.fair?.generation_weights;
      const oldWeights = existing && typeof existing === "object" && !Array.isArray(existing) ? existing as Record<string, unknown> : {};
      const generationWeights = weight === null ? oldWeights : { ...oldWeights, fairness: Math.min(10, Math.max(0, weight)) };
      const payload = {
        max_late_weekly: limits.maxLateWeekly, max_late_consecutive: limits.maxLateConsecutive,
        max_gaps: limits.maxGaps, min_attendance_days: limits.minAttendanceDays,
        generation_weights: Object.keys(generationWeights).length ? generationWeights : null,
      };
      await must(d.fair?.id ? table("tt_fairness_settings").update(payload).eq("id", d.fair.id) : table("tt_fairness_settings").insert({ year_id: y.id, ...payload }));
    }, "حُفظت حدود العدالة ووزنها في التوليد");
  }

  function propose() {
    if (!slots.length || proposing) return;
    setProposing(true); setProposed(false); setSuggestions([]);
    window.setTimeout(() => {
      try {
        setSuggestions(rebalanceSuggestions(cards, slots, teachers, rules, unavailable, d.relations, limits, { card: names.card }));
        setProposed(true);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "تعذر إعداد اقتراحات التوازن");
      } finally { setProposing(false); }
    }, 30);
  }

  async function apply(suggestion: FairnessSuggestion) {
    if (applying) return;
    setApplying(suggestion.id);
    const description = suggestion.kind === "swap" ? "تبديل لإعادة التوازن" : "نقل لإعادة التوازن";
    await run(async () => {
      await must(supabase.rpc("tt_save_editor_full", {
        _year: y.id,
        _expected_cards: d.cards.map((card) => ({ id: card.id, tt_teacher_id: card.tt_teacher_id })),
        _assignments: {},
        _expected: d.slots,
        _slots: suggestion.slots,
        _logs: [{ action: description, details: { cardId: suggestion.firstCardId, secondCardId: suggestion.secondCardId ?? null, from: suggestion.from, to: suggestion.to, beforeScore: suggestion.beforeScore, afterScore: suggestion.afterScore } }],
      }));
    }, "طُبق الاقتراح وحُفظ في المسودة؛ لم يتغير الجدول المعتمد");
    setApplying("");
  }

  return <div dir="rtl" className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-display text-2xl">ميزان العدالة</h2><p className="mt-1 text-sm text-muted-foreground">مقارنة أعباء المعلمين في رتب الحصص والفراغات وأيام الحضور — {y.name}</p></div>
      <Button variant="secondary" disabled={!slots.length || proposing} onClick={propose}><WandSparkles className="h-4 w-4" />{proposing ? "جارٍ فحص النقلات…" : "إعادة التوازن"}</Button>
    </header>

    {!slots.length ? <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center"><Scale className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="text-sm text-muted-foreground">لا توجد حصص موزعة في هذه المسودة بعد.</p><Link to="/schedule/builder" search={{ s: "timetable" }}><Button className="mt-4" variant="outline">فتح الجدول</Button></Link></div> : <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
      <section className="min-w-0 rounded-xl border border-border bg-card p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-display text-lg">أعباء المعلمين</h3><span className="text-xs text-muted-foreground">مؤشر الفارق الحالي: <strong className="text-foreground">{number(report.score)}</strong></span></div>
        <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[850px] table-fixed border-collapse text-center text-xs">
          <thead><tr className="bg-muted/60 text-primary"><th className="w-32 p-3 text-right">المعلم</th>{columns.map((column) => <th key={column.key} className="p-3">{column.label}</th>)}<th className="w-24 p-3">التقييم</th></tr></thead>
          <tbody>{report.rows.map((row) => <tr key={row.teacherId} className="border-t border-border">
            <th className="p-2 text-right"><span className="block truncate rounded-lg bg-muted/50 px-3 py-2 font-medium" title={row.teacherName}>{row.teacherName}</span></th>
            {columns.map((column) => { const state = deviation(row[column.key], report.averages[column.key]); return <td key={column.key} className="p-1.5"><div title={`${column.label}: ${ar(row[column.key])}؛ المتوسط ${number(report.averages[column.key])}`} className={`rounded-lg border px-2 py-2.5 font-semibold ${tone[state]}`}>{ar(row[column.key])}</div></td>; })}
            <td className="p-1.5"><div className={`rounded-lg px-2 py-2 text-xs font-semibold ${row.evaluation === "عادل" ? "bg-success/10 text-success" : row.evaluation === "مرتفع" ? "bg-warning/10 text-warning" : "bg-destructive/10 text-destructive"}`}>{row.evaluation}</div>{row.violations.length > 0 && <div className="mt-1 text-[10px] leading-4 text-destructive">{row.violations.join("؛ ")}</div>}</td>
          </tr>)}
          <tr className="border-t border-border bg-primary/5 font-semibold text-primary"><th className="p-3 text-right">المتوسط</th>{columns.map((column) => <td key={column.key} className="p-3">{number(report.averages[column.key])}</td>)}<td className="p-3">—</td></tr>
          </tbody>
        </table></div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-muted-foreground"><span><i className="me-1 inline-block h-3 w-3 rounded border border-border bg-muted/30" />قريب من المتوسط</span><span><i className="me-1 inline-block h-3 w-3 rounded border border-warning/40 bg-warning/10" />أعلى من المتوسط</span><span><i className="me-1 inline-block h-3 w-3 rounded border border-destructive/40 bg-destructive/10" />فارق كبير</span><span><i className="me-1 inline-block h-3 w-3 rounded border border-info/40 bg-info/10" />أقل من المتوسط</span></div>
      </section>

      <aside className="space-y-4">
        <section className="rounded-xl border border-border bg-card p-4">
          <div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-display text-lg">حدود العدالة</h3>{dirty && <span className="text-[11px] text-warning">غير محفوظة</span>}</div>
          <div className="space-y-3">{limitFields.map((field) => <label key={field.key} className="block text-xs leading-5 text-muted-foreground">{field.label}<span className="relative mt-1 block"><input aria-label={field.label} type="number" min={0} step={1} className={`${input} pe-14 text-foreground`} placeholder="دون حد" value={limits[field.key] ?? ""} onChange={(event) => changeLimit(field.key, event.target.value)} /><span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[11px]">{field.suffix}</span></span></label>)}
            <label className="block text-xs leading-5 text-muted-foreground">وزن العدالة في التوليد التلقائي<span className="relative mt-1 block"><input aria-label="وزن العدالة في التوليد" type="number" min={0} max={10} step={1} className={`${input} pe-14 text-foreground`} placeholder="دون تحديد" value={weight ?? ""} onChange={(event) => { const value = event.target.value === "" ? null : Math.min(10, Math.max(0, Math.round(Number(event.target.value)))); setWeight(Number.isFinite(value) ? value : null); setSuggestions([]); setProposed(false); }} /><span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[11px]">من ١٠</span></span></label>
          </div>
          <p className="mt-3 text-[11px] leading-5 text-muted-foreground">اترك الحد فارغًا إذا لم ترغب في تحديده. الوزن من صفر إلى عشرة، والصفر يوقف تأثير العدالة.</p>
          <Button className="mt-3 w-full" variant="outline" disabled={!dirty} onClick={() => void saveSettings()}><Save className="h-4 w-4" />حفظ الحدود والوزن</Button>
        </section>

        <section className="rounded-xl border border-border bg-card p-4">
          <h3 className="mb-3 font-display text-lg">اقتراحات إعادة التوازن</h3>
          {proposing && <div className="flex items-center justify-center gap-2 rounded-lg bg-muted p-5 text-sm text-muted-foreground"><LoaderCircle className="h-4 w-4 animate-spin" />نفحص النقلات والتبديلات الآمنة…</div>}
          {!proposing && proposed && !suggestions.length && <div className="rounded-lg bg-success/10 p-4 text-center text-xs leading-6 text-success"><CheckCircle2 className="mx-auto mb-2 h-5 w-5" />لم نجد نقلًا أو تبديلًا يخفض الفارق دون إضافة تعارض. جرّب تعديل الحدود أو الحصص المقفلة.</div>}
          {!proposed && !proposing && <p className="rounded-lg bg-muted/50 p-3 text-xs leading-6 text-muted-foreground">اضغط «إعادة التوازن» لاقتراح نقلات أو تبديلات. لن يتغير الجدول قبل اختيار «تطبيق وحفظ».</p>}
          <div className="space-y-3">{suggestions.map((suggestion) => <article key={suggestion.id} className="rounded-lg border border-border p-3 text-xs">
            <div className="flex items-start gap-2">{suggestion.kind === "swap" ? <ArrowDownUp className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> : <Move className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}<p className="leading-6"><strong>{suggestion.kind === "swap" ? "تبديل" : "نقل"} {names.card(suggestion.firstCardId)}</strong>{suggestion.secondCardId ? ` مع ${names.card(suggestion.secondCardId)}` : ""}<br />من {names.day(suggestion.from.day)}، {names.period(suggestion.from.period)} إلى {names.day(suggestion.to.day)}، {names.period(suggestion.to.period)}.</p></div>
            <div className="mt-2 rounded-md bg-success/10 px-2 py-1.5 text-success">ينخفض مؤشر الفارق من {number(suggestion.beforeScore)} إلى {number(suggestion.afterScore)}</div>
            <ul className="mt-2 space-y-1 text-[11px] leading-5 text-muted-foreground">{suggestion.changes.filter((change) => change.improved).slice(0, 3).map((change) => <li key={`${change.teacherId}-${change.metric}`}>• {names.teacher(change.teacherId)}: {FAIRNESS_METRIC_LABELS[change.metric]} من {ar(change.before)} إلى {ar(change.after)}</li>)}</ul>
            <Button className="mt-3 w-full" size="sm" disabled={Boolean(applying)} onClick={() => void apply(suggestion)}>{applying === suggestion.id ? <LoaderCircle className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3" />}تطبيق وحفظ</Button>
          </article>)}</div>
        </section>
      </aside>
    </div>}
    <p className="text-xs text-muted-foreground">تُطبق الاقتراحات على مسودة هذا العام فقط، ولا تغيّر الجدول المدرسي المعتمد قبل إجراء الاعتماد المعتاد.</p>
  </div>;
}
