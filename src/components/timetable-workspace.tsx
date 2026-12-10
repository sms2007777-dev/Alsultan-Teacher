import { subjectConcurrencyRules } from "@/lib/subject-concurrency";
import { useEffect, useMemo, useState, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowDownUp, CheckCircle2, ChevronLeft, ClipboardCopy, Copy, FileClock, Info, Lightbulb, Lock, LockOpen, Plus, Redo2, Save, Search, Shuffle, Trash2, Undo2, UserRound, WandSparkles, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ar } from "@/lib/schedule-utils";
import { testTimetable, type BuilderCard, type BuilderRelation, type BuilderSlot, type Conflict } from "@/lib/timetable-builder";
import { applyPlacement, compareVersions, evaluatePlacement, suggestPlacements, teacherReplacementPlan, type PlacementStatus } from "@/lib/timetable-editor";
import { SubjectTimetablePanel } from "./subject-timetable-panel";
import { TimetableGeneratorDialog } from "./timetable-generator-dialog";
import { netLoad, qualified, teacherLoads, type LessonCard } from "@/lib/lesson-card-assignment";

const input = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string) => supabase.from(name as "tt_timetable_slots") as any;
async function must<T>(promise: PromiseLike<{ data: T; error: { message: string } | null }>) { const result = await promise; if (result.error) throw new Error(result.error.message); return result.data; }

type Period = { id: string; period_no: number; start_time: string; end_time: string; name: string; kind: string; sort: number; stage_id: string | null };
export type TimetableData = {
  days: { id: string; day_index: number; name: string; active: boolean }[];
  stages: { id: string; name: string }[];
  periods: Period[]; allPeriods: Period[];
  rooms: { id: string; name: string; capacity: number | null; kind: string }[];
  subjects: { id: string; name: string; short_name: string; color: string; kind: string; room_id: string | null; max_daily: number; allow_double: boolean; heavy: boolean; needs_room: boolean; avoid_first?: boolean; avoid_after_break?: boolean; concurrent_capacity?: number | null; shared_daily_limit?: number | null; shared_day_limits?: unknown }[];
  teachers: { id: string; teacher_id: string | null; full_name: string; specialization: string; max_load: number; short_name: string; phone: string; color: string; stage_ids: string[]; subject_ids: string[]; is_vacant: boolean; max_daily: number | null; max_consecutive: number | null; max_gaps: number | null; rest_day: number | null }[];
  avail: { id: string; tt_teacher_id: string; day: number; period: number; status: string }[];
  roles: { id: string; tt_teacher_id: string; role: string; reduction: number }[];
  grades: { id: string; name: string; sort: number; stage_id: string | null }[];
  sections: { id: string; grade_id: string; name: string; homeroom_teacher_id: string | null; room_id: string | null; students: number | null }[];
  quotas: { subject_id: string; grade_id: string; weekly: number }[];
  cards: LessonCard[]; relations: BuilderRelation[];
  slots: { id: string; card_id: string; day: number; period: number; locked: boolean; room_id?: string | null; tt_teacher_id?: string | null }[];
  versions: { id: string; name: string; slots: unknown; assignments?: Record<string, string>; approved: boolean; created_at: string; generation_report?: unknown }[];
  fair: { id: string; max_daily: number; max_consecutive: number; spread_subjects: boolean; generation_weights?: unknown; max_late_weekly: number | null; max_late_consecutive: number | null; max_gaps: number | null; min_attendance_days: number | null } | null;
  editLogs: { id: string; action: string; details: unknown; created_at: string }[];
};
type Props = { y: { id: string; name: string }; d: TimetableData; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void>; focus: { cardId: string; day: number | undefined; period: number | undefined } | undefined };
type ViewKind = "section" | "teacher" | "room" | "subject" | "master";
type PickSlot = { cardId: string; from?: number };
type Filter = "all" | "critical" | "warning" | "quota";
type EditLog = { action: string; details?: Record<string, unknown> };

const statusLabel: Record<PlacementStatus, string> = { suitable: "مناسبة للإفلات", warning: "غير مفضّلة", blocked: "ممنوعة أو متعارضة" };
const statusClass: Record<PlacementStatus, string> = {
  suitable: "border-success bg-success/10 ring-2 ring-success/30",
  warning: "border-warning bg-warning/10 ring-2 ring-warning/30",
  blocked: "border-destructive bg-destructive/10 ring-2 ring-destructive/30",
};
const conflictGroup = (c: Conflict): Filter => {
  if (["teacher", "section", "unavailable", "room", "subject_capacity", "subject_shared"].includes(c.kind) || (c.kind === "relation" && c.strength === "required")) return "critical";
  if (["unplaced", "quota"].includes(c.kind)) return "quota";
  return "warning";
};
const dayName = (d: TimetableData, day?: number) => d.days.find((x) => x.day_index === day)?.name ?? "—";
const periodName = (d: TimetableData, period?: number) => d.allPeriods.find((x) => x.period_no === period && !x.stage_id)?.name ?? (period ? `الحصة ${ar(period)}` : "—");

export function TimetableWorkspace({ y, d: saved, run, focus: focusRequest }: Props) {
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const d = useMemo(() => ({ ...saved, cards: saved.cards.map((c) => ({ ...c, tt_teacher_id: assignments[c.id] ?? c.tt_teacher_id })) }), [saved, assignments]);
  const fromSaved = (rows: TimetableData["slots"]): BuilderSlot[] => rows.map((s) => ({ card_id: s.card_id, day: s.day, period: s.period, locked: s.locked, room_id: s.room_id ?? null, tt_teacher_id: s.tt_teacher_id ?? null }));
  const [slots, setSlots] = useState<BuilderSlot[]>(() => fromSaved(d.slots));
  const baseline = useRef(saved.slots);
  const cardBaseline = useRef(saved.cards);
  const [pendingLogs, setPendingLogs] = useState<EditLog[]>([]);
  const [past, setPast] = useState<{ slots: BuilderSlot[]; assignments: Record<string, string> }[]>([]), [future, setFuture] = useState<{ slots: BuilderSlot[]; assignments: Record<string, string> }[]>([]);
  const [dirty, setDirty] = useState(false), [action, setAction] = useState("تعديل يدوي");
  const [view, setView] = useState<ViewKind>("section"), [viewId, setViewId] = useState(d.sections[0]?.id ?? "");
  const [pick, setPick] = useState<PickSlot | null>(null), [hover, setHover] = useState<{ day: number; period: number } | null>(null);
  const [editIndex, setEditIndex] = useState<number | null>(null), [smart, setSmart] = useState<PickSlot | null>(null);
  const [filter, setFilter] = useState<Filter>("all"), [focus, setFocus] = useState("");
  const [copyFrom, setCopyFrom] = useState(0), [copyTo, setCopyTo] = useState(1);
  const [versionName, setVersionName] = useState(""), [compareA, setCompareA] = useState(""), [compareB, setCompareB] = useState("");
  const [replaceOpen, setReplaceOpen] = useState(false), [generatorOpen, setGeneratorOpen] = useState(false), [sourceTeacher, setSourceTeacher] = useState(""), [targetTeacher, setTargetTeacher] = useState("");
  const [replaceSections, setReplaceSections] = useState<string[]>([]), [replaceReport, setReplaceReport] = useState<{ updates: { id: string }[]; failed: { id: string; reason: string }[] } | null>(null);

  useEffect(() => { if (!dirty) { setSlots(fromSaved(d.slots)); baseline.current = saved.slots; cardBaseline.current = saved.cards; } }, [d.slots, dirty, y.id]);
  useEffect(() => {
    const first = view === "section" ? d.sections[0]?.id : view === "teacher" ? d.teachers[0]?.id : view === "room" ? d.rooms[0]?.id : view === "subject" ? d.subjects[0]?.id : "";
    setViewId((id) => viewOptions(view, d).some(([key]) => key === id) ? id : first ?? ""); setPick(null); setEditIndex(null);
  }, [view]);
  useEffect(() => { if (viewId && !viewOptions(view, d).some(([id]) => id === viewId)) setViewId(viewOptions(view, d)[0]?.[0] ?? ""); }, [d, view, viewId]);
  useEffect(() => {
    if (!focusRequest) return;
    const card = saved.cards.find((item) => item.id === focusRequest.cardId); if (!card) return;
    setView("section"); setViewId(card.section_id);
    const target = saved.slots.find((slot) => slot.card_id === card.id && (focusRequest.day === undefined || slot.day === focusRequest.day) && (focusRequest.period === undefined || slot.period === focusRequest.period));
    if (!target) return;
    const cellId = `cell-${target.day}-${target.period}`;
    window.setTimeout(() => { setFocus(cellId); document.getElementById(cellId)?.scrollIntoView({ block: "center", behavior: "smooth" }); }, 120);
  }, [focusRequest?.cardId, focusRequest?.day, focusRequest?.period, saved.cards, saved.slots]);

  const names = useMemo(() => {
    const subject = new Map(d.subjects.map((s) => [s.id, s.name])), teacher = new Map(d.teachers.map((t) => [t.id, t.full_name]));
    const section = new Map(d.sections.map((s) => [s.id, `${d.grades.find((g) => g.id === s.grade_id)?.name ?? ""} ${s.name}`]));
    const card = (id: string) => { const c = d.cards.find((x) => x.id === id); return c ? `${subject.get(c.subject_id) ?? "مادة"} — ${section.get(c.section_id) ?? "فصل"}` : id; };
    return { subject, teacher, section, card };
  }, [d]);
  const cardOf = (id: string) => d.cards.find((c) => c.id === id);
  const roomOf = (s: BuilderSlot, c: LessonCard) => s.room_id ?? c.room_id ?? d.subjects.find((x) => x.id === c.subject_id)?.room_id ?? null;
  const visible = (c: LessonCard, s?: BuilderSlot) => view === "master" || (view === "section" ? c.section_id === viewId : view === "teacher" ? (s?.tt_teacher_id ?? c.tt_teacher_id) === viewId : view === "subject" ? c.subject_id === viewId : view === "room" ? roomOf(s ?? { card_id: c.id, day: 0, period: 0 }, c) === viewId : false);
  const engineCards: BuilderCard[] = useMemo(() => d.cards.map((c) => {
    const teacher = d.teachers.find((t) => t.id === c.tt_teacher_id), subject = d.subjects.find((s) => s.id === c.subject_id);
    return { id: c.id, teacher: c.tt_teacher_id, section: c.section_id, subject: c.subject_id, weekly: c.weekly, group: c.class_group_id, consecutive: c.consecutive, avoidFirst: subject?.avoid_first ?? false, avoidAfterBreak: subject?.avoid_after_break ?? false, maxDaily: subject?.max_daily ?? 1, room: c.room_id ?? subject?.room_id ?? null, heavy: subject?.heavy ?? false, teacherMaxDaily: teacher?.max_daily ?? null, teacherMaxConsecutive: teacher?.max_consecutive ?? null, teacherMaxGaps: teacher?.max_gaps ?? null, restDay: teacher?.rest_day ?? null };
  }), [d]);
  const fair = d.fair ?? { max_daily: 6, max_consecutive: 4, spread_subjects: true };
  const rules = useMemo(() => ({ days: d.days.filter((x) => x.active).map((x) => x.day_index), periods: d.periods.map((p) => p.period_no), maxDaily: fair.max_daily, maxConsecutive: fair.max_consecutive, spreadSubjects: fair.spread_subjects, afterBreak: d.allPeriods.filter((p) => !p.stage_id).sort((a,b) => a.sort-b.sort).filter((p,i,all) => p.kind === "teaching" && all[i-1]?.kind === "break").map((p) => p.period_no), subjectConcurrency: subjectConcurrencyRules(d.subjects), rooms: Object.fromEntries(d.rooms.map((r) => [r.id, Math.max(1, r.capacity ?? 1)])), teachers: Object.fromEntries(d.teachers.map((t) => [t.id, { maxDaily: t.max_daily ?? fair.max_daily, maxConsecutive: t.max_consecutive ?? fair.max_consecutive, maxGaps: t.max_gaps }])) }), [d, fair.max_daily, fair.max_consecutive, fair.spread_subjects]);
  const unavailable = useMemo(() => new Set(d.avail.filter((a) => a.status === "unavailable").map((a) => `${a.tt_teacher_id}|${a.day}|${a.period}`)), [d.avail]);
  const preferred = useMemo(() => new Set(d.avail.filter((a) => a.status === "preferred").map((a) => `${a.tt_teacher_id}|${a.day}|${a.period}`)), [d.avail]);
  const conflicts = useMemo(() => testTimetable(engineCards, slots, rules, unavailable, { card: names.card }, d.relations), [engineCards, slots, rules, unavailable, names, d.relations]);
  const relevant = conflicts.filter((issue) => {
    if (view === "master") return true;
    const card = cardOf(issue.cardId ?? ""), related = cardOf(issue.relatedCardId ?? "");
    return Boolean((card && (visible(card) || slots.some((s) => s.card_id === card.id && visible(card, s)))) || (related && visible(related)));
  });
  const shownConflicts = relevant.filter((c) => filter === "all" || conflictGroup(c) === filter);
  const remaining = d.cards.filter((c) => visible(c)).flatMap((c) => Array.from({ length: Math.max(0, c.weekly - slots.filter((s) => s.card_id === c.id).length) }, () => c.id));
  const rawHoverEvaluation = pick && hover ? evaluatePlacement(engineCards, slots, rules, unavailable, d.relations, pick.cardId, pick.from, hover.day, hover.period, { card: names.card }, targetAt(hover.day, hover.period)) : null;
  const hoveredTeacher = pick ? (pick.from === undefined ? cardOf(pick.cardId)?.tt_teacher_id : slots[pick.from]?.tt_teacher_id ?? cardOf(pick.cardId)?.tt_teacher_id) : null;
  const hoverEvaluation = rawHoverEvaluation && hover && hoveredTeacher && rawHoverEvaluation.status === "suitable" && (d.teachers.find((t) => t.id === hoveredTeacher)?.rest_day === hover.day || (d.avail.some((a) => a.tt_teacher_id === hoveredTeacher && a.status === "preferred") && !preferred.has(`${hoveredTeacher}|${hover.day}|${hover.period}`))) ? { ...rawHoverEvaluation, status: "warning" as const } : rawHoverEvaluation;
  const placementMap = useMemo(() => {
    if (!pick) return new Map<string, PlacementStatus>();
    const map = new Map<string, PlacementStatus>();
    for (const day of rules.days) for (const period of rules.periods) {
      const result = evaluatePlacement(engineCards, slots, rules, unavailable, d.relations, pick.cardId, pick.from, day, period, { card: names.card }, targetAt(day, period));
      const notPreferred = hoveredTeacher && (d.teachers.find((t) => t.id === hoveredTeacher)?.rest_day === day || (d.avail.some((a) => a.tt_teacher_id === hoveredTeacher && a.status === "preferred") && !preferred.has(`${hoveredTeacher}|${day}|${period}`)));
      map.set(`${day}-${period}`, result.status === "suitable" && notPreferred ? "warning" : result.status);
    }
    return map;
  }, [pick, slots, engineCards, rules, unavailable, d, view, viewId, hoveredTeacher, preferred, names]);
  const suggestions = useMemo(() => smart ? suggestPlacements(engineCards, slots, rules, unavailable, d.relations, smart.cardId, smart.from, { preferred, restDay: engineCards.find((c) => c.id === smart.cardId)?.restDay ?? null, names: { card: names.card } }) : [], [smart, engineCards, slots, rules, unavailable, d.relations, preferred, names.card]);

  function change(next: BuilderSlot[], label: string, nextAssignments = assignments) {
    setPendingLogs((logs) => [...logs, { action: label, details: { changes: compareVersions(slots, next) } }]);
    setPast((p) => [...p.slice(-49), { slots: slots.map((s) => ({ ...s })), assignments }]); setAssignments(nextAssignments); setFuture([]); setSlots(next); setDirty(true); setAction(label); setPick(null); setHover(null); setFocus("");
  }
  function undo() { const previous = past[past.length - 1]; if (!previous) return; setFuture((f) => [{ slots, assignments }, ...f].slice(0, 50)); setSlots(previous.slots); setAssignments(previous.assignments); setPast((p) => p.slice(0, -1)); setDirty(true); setAction("تراجع"); setPendingLogs((logs) => [...logs, { action: "تراجع" }]); setPick(null); }
  function redo() { const next = future[0]; if (!next) return; setPast((p) => [...p, { slots, assignments }]); setSlots(next.slots); setAssignments(next.assignments); setFuture((f) => f.slice(1)); setDirty(true); setAction("إعادة"); setPendingLogs((logs) => [...logs, { action: "إعادة" }]); }
  async function logEdit(entry: EditLog) {
    const { data } = await supabase.auth.getUser();
    await must(table("tt_timetable_edit_logs").insert({ year_id: y.id, user_id: data.user?.id ?? null, action: entry.action, details: entry.details ?? {} }));
  }
  async function save() {
    await run(async () => {
      await must(supabase.rpc("tt_save_editor_full", { _year: y.id, _expected_cards: JSON.parse(JSON.stringify(cardBaseline.current)), _assignments: assignments, _expected: JSON.parse(JSON.stringify(baseline.current)), _slots: JSON.parse(JSON.stringify(slots)), _logs: JSON.parse(JSON.stringify(pendingLogs.length ? pendingLogs : [{ action }])) }));
      setDirty(false); setPast([]); setFuture([]); setPendingLogs([]); setAssignments({});
    }, "حُفظ الجدول وسجل التعديل");
  }
  function targetAt(day: number, period: number) {
    if (!pick || pick.from === undefined) return undefined;
    const moving = cardOf(pick.cardId); if (!moving) return undefined;
    const index = slots.findIndex((s, i) => {
      const target = cardOf(s.card_id);
      return i !== pick.from && s.day === day && s.period === period && target && visible(target, s) && (view !== "master" || target.section_id === moving.section_id);
    });
    return index < 0 ? undefined : index;
  }
  function place(day: number, period: number) {
    if (!pick) return;
    const evaluated = evaluatePlacement(engineCards, slots, rules, unavailable, d.relations, pick.cardId, pick.from, day, period, { card: names.card }, targetAt(day, period));
    if (evaluated.status === "blocked") { toast.error(evaluated.issues[0]?.message ?? "الموضع ممنوع"); return; }
    const target = targetAt(day, period);
    if ((pick.from !== undefined && slots[pick.from]?.locked) || (target !== undefined && slots[target]?.locked)) { toast.error("ألغِ قفل الحصة قبل نقلها أو تبديلها"); return; }
    if (target !== undefined && !confirm(`تبديل الحصتين؟ ${evaluated.issues.length ? evaluated.issues.map((c) => c.message).join("؛ ") : "لا تعارض جديد"}`)) return;
    change(evaluated.slots, pick.from === undefined ? "إفلات حصة غير موزعة" : "نقل أو تبديل حصة");

  }
  function goTo(c: Conflict) {
    if (c.cardId) { const card = cardOf(c.cardId); if (card) { setView("section"); setViewId(card.section_id); } }
    const located = slots.find((s) => s.card_id === c.cardId && (c.day === undefined || c.day === s.day));
    const day = c.day ?? located?.day, period = c.period ?? located?.period;
    if (day !== undefined && period !== undefined) {
      const id = `cell-${day}-${period}`; setFocus(id);
      window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" }), 80);
    }
  }
  function repair(c: Conflict) {
    if (!c.cardId) { toast.info("لا يوجد إصلاح تلقائي لهذا التنبيه"); return; }
    if (c.kind === "quota") { const index = slots.map((s) => s.card_id).lastIndexOf(c.cardId); if (index >= 0) change(slots.filter((_, i) => i !== index), "إصلاح زيادة نصاب"); return; }
    const index = c.kind === "unplaced" ? undefined : slots.findIndex((s) => s.card_id === c.cardId && (c.day === undefined || s.day === c.day));
    if (index !== undefined && index < 0) { toast.info("لم تعد الحصة موجودة"); return; }
    setSmart(index === undefined ? { cardId: c.cardId } : { cardId: c.cardId, from: index });
  }
  function copyDay() {
    if (copyFrom === copyTo) return;
    if (!confirm(`نسخ ${dayName(d, copyFrom)} إلى ${dayName(d, copyTo)}؟ تبقى الحصص المقفلة في اليوم الهدف.`)) return;
    const kept = slots.filter((s) => s.day !== copyTo || s.locked), copied = slots.filter((s) => s.day === copyFrom).map((s) => ({ ...s, day: copyTo, locked: false }));
    change([...kept, ...copied], `نسخ ${dayName(d, copyFrom)} إلى ${dayName(d, copyTo)}`);
  }

  const editSlot = editIndex === null ? undefined : slots[editIndex], editCard = editSlot ? cardOf(editSlot.card_id) : undefined;
  const editSubject = editCard ? d.subjects.find((s) => s.id === editCard.subject_id) : undefined;
  const versionDiff = compareA && compareB && compareA !== compareB ? compareVersions(versionSlots(d, compareA), versionSlots(d, compareB)) : [];
  const homeroom = view === "section" ? d.teachers.find((t) => t.id === d.sections.find((s) => s.id === viewId)?.homeroom_teacher_id) : undefined;
  const counts = { critical: relevant.filter((c) => conflictGroup(c) === "critical").length, warning: relevant.filter((c) => conflictGroup(c) === "warning").length, quota: relevant.filter((c) => conflictGroup(c) === "quota").length };

  return <div dir="rtl" className="space-y-4">
    <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-display text-2xl">الجدول الدراسي</h2><p className="mt-1 text-sm text-muted-foreground">العام الدراسي {y.name} · {dirty ? "تعديلات غير محفوظة" : "النسخة المحفوظة"}</p></div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="icon" aria-label="تراجع" title="تراجع" disabled={!past.length} onClick={undo}><Undo2 className="h-4 w-4" /></Button>
          <Button variant="outline" size="icon" aria-label="إعادة" title="إعادة" disabled={!future.length} onClick={redo}><Redo2 className="h-4 w-4" /></Button>
          <Button variant="outline" onClick={() => setReplaceOpen(true)} ><ArrowDownUp className="h-4 w-4" />استبدال معلم</Button>
          <Button onClick={() => setGeneratorOpen(true)}><WandSparkles className="h-4 w-4" />توليد الجدول تلقائيًا</Button>
          <Link to="/schedule/builder" search={{ s: "test" }}><Button variant="outline"><CheckCircle2 className="h-4 w-4" />اختبار الجدول</Button></Link>
          <Button variant="secondary" disabled={!dirty} onClick={() => void save()}><Save className="h-4 w-4" />حفظ التعديلات</Button>
        </div>
      </div>
      <div className="mt-4 flex gap-1 overflow-x-auto rounded-lg bg-muted p-1" role="tablist" aria-label="أنماط عرض الجدول">
        {([["section", "حسب الفصل"], ["teacher", "حسب المعلم"], ["room", "حسب القاعة"], ["subject", "حسب المادة"], ["master", "الجدول العام"]] as [ViewKind, string][]).map(([k, label]) => <Button variant="ghost" key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`shrink-0 rounded-md px-3 py-2 text-sm ${view === k ? "bg-background font-semibold text-primary shadow-sm" : "text-muted-foreground"}`}>{label}</Button>)}
      </div>
      {view !== "master" && <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="text-sm">{view === "section" ? "الفصل" : view === "teacher" ? "المعلم" : view === "room" ? "القاعة" : "المادة"}<select aria-label="اختيار عنصر الجدول" className={input} value={viewId} onChange={(e) => setViewId(e.target.value)}>{viewOptions(view, d).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        {view === "section" && <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm"><UserRound className="h-4 w-4 text-primary" /><span>معلم الفصل: <strong>{homeroom?.full_name ?? "غير محدد"}</strong></span></div>}
      </div>}
    </div>

    {view === "subject" ? <SubjectTimetablePanel yearId={y.id} d={d} slots={slots} subjectId={viewId} run={run} onCell={(cardId, day, period) => {
      const c = cardOf(cardId); if (!c) return;
      setView("section"); setViewId(c.section_id);
      const index = slots.findIndex((s) => s.card_id === cardId && s.day === day && s.period === period);
      window.setTimeout(() => { if (index >= 0) setPick({ cardId, from: index }); setFocus(`cell-${day}-${period}`); document.getElementById(`cell-${day}-${period}`)?.scrollIntoView({ block: "center" }); }, 100);
    }} /> : <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_270px]">
      <div className="min-w-0 rounded-xl border border-border bg-card p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>حصص الأسبوع</span>{pick && <Button size="sm" variant="ghost" onClick={() => { setPick(null); setHover(null); }}>إلغاء النقل</Button>}</div>
        <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[600px] table-fixed border-collapse text-center text-xs">
          <thead><tr><th className="w-24 bg-muted p-2">الحصة</th>{rules.days.map((day) => <th key={day} className="bg-primary/10 p-2 font-semibold text-primary">{dayName(d, day)}</th>)}</tr></thead>
          <tbody>{d.allPeriods.filter((p) => !p.stage_id).sort((a, b) => a.sort - b.sort).map((period) => period.kind !== "teaching" ? <tr key={period.id}><td colSpan={rules.days.length + 1} className={`border border-border p-2 text-center text-xs font-medium ${period.kind === "break" ? "bg-warning/10 text-warning" : "bg-secondary text-secondary-foreground"}`}>{period.name || (period.kind === "break" ? "فسحة" : "صلاة")} <span className="font-normal" dir="ltr">{period.start_time} – {period.end_time}</span></td></tr> : <tr key={period.id}>
            <th className="border border-border bg-muted p-2"><div>{period.name || `الحصة ${ar(period.period_no)}`}</div><div className="mt-1 text-[10px] font-normal text-muted-foreground" dir="ltr">{period.start_time} – {period.end_time}</div></th>
            {rules.days.map((day) => {
              const cellSlots = slots.map((s, index) => ({ s, index, c: cardOf(s.card_id) })).filter((x) => x.s.day === day && x.s.period === period.period_no && x.c && visible(x.c, x.s));
              const id = `cell-${day}-${period.period_no}`, hovering = hover?.day === day && hover.period === period.period_no;
              const placement = placementMap.get(`${day}-${period.period_no}`);
              const badges = relevant.filter((c) => c.day === day && (c.period ?? slots.find((s) => s.card_id === c.cardId && s.day === c.day)?.period) === period.period_no);
              return <td id={id} key={day} aria-label={`${dayName(d, day)} ${period.name}`} onClick={() => pick && place(day, period.period_no)} onMouseEnter={() => pick && setHover({ day, period: period.period_no })} onDragEnter={() => pick && setHover({ day, period: period.period_no })} onDragOver={(e) => { e.preventDefault(); if (pick) setHover({ day, period: period.period_no }); }} onDrop={(e) => { e.preventDefault(); place(day, period.period_no); }} className={`h-[76px] border border-border p-1 align-top transition-colors ${pick ? "cursor-pointer" : ""} ${placement ? statusClass[placement] : focus === id ? "ring-2 ring-primary" : ""}`}>
                <div className="space-y-1">{cellSlots.map(({ s, index, c }) => {
                  if (!c) return null;
                  const sub = d.subjects.find((x) => x.id === c.subject_id), selected = pick?.from === index;
                  return <div key={`${index}-${s.card_id}`} draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; setPick({ cardId: s.card_id, from: index }); }} onDragEnd={() => setHover(null)} onClick={(e) => { e.stopPropagation(); if (!pick) setEditIndex(index); }} className={`relative min-h-[58px] cursor-pointer rounded-md border p-1.5 text-right ${selected ? "ring-2 ring-primary" : ""}`} style={{ backgroundColor: `color-mix(in srgb, ${sub?.color ?? "var(--primary)"} 9%, var(--card))`, borderColor: `color-mix(in srgb, ${sub?.color ?? "var(--primary)"} 35%, var(--border))` }}>
                    <div className="flex items-center gap-1"><span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sub?.color }} /><strong className="min-w-0 flex-1 truncate">{sub?.name}</strong>{s.locked && <Lock className="h-3 w-3 shrink-0" />}</div>
                    <div className="mt-1 truncate text-[10px] text-muted-foreground">{view === "teacher" ? names.section.get(c.section_id) : names.teacher.get(s.tt_teacher_id ?? c.tt_teacher_id ?? "") ?? "بلا معلم"}</div>
                    <div className="mt-1 flex items-center justify-between"><span className="truncate text-[9px] text-muted-foreground">{roomOf(s, c) ? d.rooms.find((r) => r.id === roomOf(s, c))?.name : ""}</span><Button variant="ghost" type="button" aria-label={`نقل ${sub?.name}`} className="rounded p-0.5 text-primary hover:bg-background" onClick={(e) => { e.stopPropagation(); setPick({ cardId: s.card_id, from: index }); }}><ArrowDownUp className="h-3 w-3" /></Button></div>
                  </div>;
                })}</div>
                {!cellSlots.length && <span className="text-muted-foreground/40">+</span>}
                {badges.length > 0 && <span className={`mt-1 inline-block rounded-full px-1.5 py-0.5 text-[9px] ${badges.some((c) => conflictGroup(c) === "critical") ? "bg-destructive text-destructive-foreground" : "bg-warning text-foreground"}`}>{ar(badges.length)} تنبيه</span>}
              </td>;
            })}
          </tr>)}</tbody>
        </table></div>
        {pick && hoverEvaluation && <div className={`mt-2 rounded-lg border p-2 text-xs ${statusClass[hoverEvaluation.status]}`}><strong>{statusLabel[hoverEvaluation.status]}</strong>{hoverEvaluation.issues.length > 0 && ` — ${hoverEvaluation.issues[0]?.message}`}</div>}
        <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-muted-foreground"><span><i className="me-1 inline-block h-3 w-3 rounded border border-success bg-success/10" />مناسبة</span><span><i className="me-1 inline-block h-3 w-3 rounded border border-warning bg-warning/10" />غير مفضلة</span><span><i className="me-1 inline-block h-3 w-3 rounded border border-destructive bg-destructive/10" />ممنوعة أو متعارضة</span><span><Lock className="me-1 inline h-3 w-3" />حصة مقفلة</span></div>
      </div>

      <aside className="rounded-xl border border-border bg-card p-4">
        <div className="mb-3 flex items-center justify-between"><h3 className="font-display text-lg">التعارضات</h3><span className="rounded-full bg-muted px-2 py-1 text-xs">{ar(relevant.length)} ملاحظات</span></div>
        <div className="mb-3 grid grid-cols-4 gap-1 rounded-lg bg-muted p-1 text-xs">{([["all", "الكل"], ["critical", "حرجة"], ["warning", "تحذيرات"], ["quota", "نقص/زيادة"]] as [Filter, string][]).map(([k, label]) => <Button variant="ghost" key={k} onClick={() => setFilter(k)} className={`rounded px-1 py-2 ${filter === k ? "bg-background font-semibold text-primary" : ""}`}>{label}<span className="block text-[10px]">{ar(k === "all" ? relevant.length : counts[k])}</span></Button>)}</div>
        <div className="max-h-[520px] space-y-2 overflow-y-auto">{shownConflicts.map((c, i) => <div key={`${c.kind}-${c.relationId ?? c.cardId}-${i}`} className={`rounded-lg border p-3 text-xs ${conflictGroup(c) === "critical" ? "border-destructive/30 bg-destructive/5" : conflictGroup(c) === "warning" ? "border-warning/30 bg-warning/5" : "border-primary/20 bg-primary/5"}`}>
          <div className="mb-1 flex items-center gap-1 font-semibold">{conflictGroup(c) === "critical" ? <AlertTriangle className="h-4 w-4 text-destructive" /> : conflictGroup(c) === "warning" ? <AlertTriangle className="h-4 w-4 text-warning" /> : <Info className="h-4 w-4 text-primary" />}{conflictGroup(c) === "critical" ? "خطأ حرج" : conflictGroup(c) === "warning" ? "تحذير" : "نقص / زيادة"}</div>
          <p className="leading-5">{c.message}</p><div className="mt-2 flex flex-wrap gap-1"><Button size="sm" variant="outline" disabled={c.day === undefined && !slots.some((s) => s.card_id === c.cardId)} onClick={() => goTo(c)}><Search className="h-3 w-3" />اذهب للخلية</Button><Button size="sm" variant="outline" onClick={() => repair(c)}><Lightbulb className="h-3 w-3" />إصلاح مقترح</Button></div>
        </div>)}{!shownConflicts.length && <div className="rounded-lg bg-success/10 p-4 text-center text-sm text-success"><CheckCircle2 className="mx-auto mb-2 h-6 w-6" />لا توجد ملاحظات في هذا العرض.</div>}</div>
      </aside>
    </div>}

    <div className="grid items-start gap-4 lg:grid-cols-2">
      <section className="rounded-xl border border-border bg-card p-4"><h3 className="mb-3 font-display text-lg">حصص غير موزعة <span className="text-sm font-normal text-muted-foreground">({ar(remaining.length)})</span></h3><div className="flex max-h-56 flex-wrap gap-2 overflow-y-auto">{remaining.map((id, i) => { const c = cardOf(id), sub = d.subjects.find((s) => s.id === c?.subject_id); return <Button variant="ghost" type="button" draggable onDragStart={() => setPick({ cardId: id })} onClick={() => setPick({ cardId: id })} key={`${id}-${i}`} className={`h-auto flex-col items-start whitespace-normal rounded-lg border border-dashed px-3 py-2 text-right text-xs hover:bg-muted ${pick?.cardId === id && pick.from === undefined ? "border-primary ring-2 ring-primary/20" : ""}`}><strong>{sub?.name}</strong><span className="block text-muted-foreground">{names.section.get(c?.section_id ?? "")} · {names.teacher.get(c?.tt_teacher_id ?? "") ?? "بلا معلم"}</span></Button>; })}{!remaining.length && <p className="text-sm text-muted-foreground">جميع حصص هذا العرض موزعة.</p>}</div></section>
      <section className="rounded-xl border border-border bg-card p-4"><h3 className="mb-3 font-display text-lg">نسخ يوم إلى يوم</h3><div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><select aria-label="اليوم المصدر" className={input} value={copyFrom} onChange={(e) => setCopyFrom(Number(e.target.value))}>{rules.days.map((day) => <option key={day} value={day}>{dayName(d, day)}</option>)}</select><select aria-label="اليوم الهدف" className={input} value={copyTo} onChange={(e) => setCopyTo(Number(e.target.value))}>{rules.days.map((day) => <option key={day} value={day}>{dayName(d, day)}</option>)}</select><Button variant="outline" disabled={copyFrom === copyTo} onClick={copyDay}><Copy className="h-4 w-4" />نسخ</Button></div><p className="mt-2 text-xs text-muted-foreground">ينسخ كل فصول الجدول العام؛ الحصص المقفلة في اليوم الهدف تبقى كما هي.</p></section>
    </div>

    <section className="rounded-xl border border-border bg-card p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-display text-lg">النسخ المحفوظة والمقارنة</h3><span className="text-xs text-muted-foreground">الحفظ هنا لا يغيّر الجدول الحالي</span></div>
      <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); if (!versionName.trim()) return; void run(async () => { await must(table("tt_versions").insert({ year_id: y.id, name: versionName.trim(), slots, assignments: Object.fromEntries(d.cards.filter((c) => c.tt_teacher_id).map((c) => [c.id, c.tt_teacher_id])) })); await logEdit({ action: `حفظ نسخة: ${versionName.trim()}` }); setVersionName(""); }, "حُفظت نسخة من المسودة"); }}><input aria-label="اسم النسخة" className={input} placeholder="اسم النسخة، مثال: قبل تعديل الاثنين" value={versionName} onChange={(e) => setVersionName(e.target.value)} /><Button type="submit" disabled={!versionName.trim()}><Plus className="h-4 w-4" />حفظ نسخة</Button></form>
      <div className="mt-3 space-y-2">{d.versions.map((v) => <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2 text-sm"><span>{v.name}{v.approved ? " (معتمدة)" : ""}<small className="block text-muted-foreground">{new Date(v.created_at).toLocaleDateString("ar-SA")}</small></span><Button size="sm" variant="outline" onClick={() => { if (confirm("استرجاع النسخة إلى المحرر؟ احفظ التعديلات بعد الاسترجاع.")) change(versionSlots(d, v.id).filter((s) => d.cards.some((c) => c.id === s.card_id)), `استرجاع نسخة ${v.name}`, v.assignments ?? {}); }}><Undo2 className="h-3 w-3" />استرجاع</Button></div>)}</div>
      {d.versions.length > 1 && <div className="mt-4 border-t border-border pt-3"><div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><select aria-label="النسخة الأولى" className={input} value={compareA} onChange={(e) => setCompareA(e.target.value)}><option value="">النسخة الأولى</option>{d.versions.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select><select aria-label="النسخة الثانية" className={input} value={compareB} onChange={(e) => setCompareB(e.target.value)}><option value="">النسخة الثانية</option>{d.versions.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select><span className="flex items-center justify-center rounded-lg bg-muted px-3 text-sm">{ar(versionDiff.length)} اختلاف</span></div>{versionDiff.length > 0 && <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">{versionDiff.slice(0, 30).map((x, i) => <li key={i} className="rounded bg-muted p-2">{names.card(x.cardId)}: {x.change} {x.from ? `من ${dayName(d, x.from.day)} ${periodName(d, x.from.period)}` : ""} {x.to ? `إلى ${dayName(d, x.to.day)} ${periodName(d, x.to.period)}` : ""}</li>)}</ul>}</div>}
    </section>

    <section className="rounded-xl border border-border bg-card p-4"><h3 className="mb-3 flex items-center gap-2 font-display text-lg"><FileClock className="h-5 w-5 text-primary" />سجل التعديلات</h3><ul className="space-y-1 text-sm">{d.editLogs.slice(0, 10).map((log) => <li key={log.id} className="flex items-center justify-between gap-3 border-b border-border py-2 last:border-0"><span>{log.action}</span><time className="shrink-0 text-xs text-muted-foreground">{new Date(log.created_at).toLocaleString("ar-SA")}</time></li>)}{!d.editLogs.length && <li className="text-muted-foreground">يُحفظ الإجراء في السجل عند حفظ الجدول أو النسخ.</li>}</ul></section>

    <SlotDialog slot={editSlot} card={editCard} slots={slots} subjectName={editSubject?.name ?? ""} d={d} names={names} rules={rules} unavailable={unavailable} onClose={() => setEditIndex(null)} onLock={() => { if (editIndex === null || !editSlot) return; change(slots.map((s, i) => i === editIndex ? { ...s, locked: !s.locked } : s), editSlot.locked ? "إلغاء قفل حصة" : "قفل حصة"); setEditIndex(null); }} onDelete={() => { if (editIndex === null) return; change(slots.filter((_, i) => i !== editIndex), "حذف حصة من الشبكة"); setEditIndex(null); }} onSmart={() => { if (editSlot && editIndex !== null) { setSmart({ cardId: editSlot.card_id, from: editIndex }); setEditIndex(null); } }} onRoom={(roomId) => { if (editIndex === null) return; change(slots.map((s, i) => i === editIndex ? { ...s, room_id: roomId } : s), "تغيير قاعة حصة"); setEditIndex(null); }} onTeacher={(teacherId) => { if (!editCard || editIndex === null) return; change(slots.map((s, i) => i === editIndex ? { ...s, tt_teacher_id: teacherId || null } : s), "تغيير معلم حصة"); setEditIndex(null); }} />

    <Dialog open={Boolean(smart)} onOpenChange={(open) => !open && setSmart(null)}><DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>نقل ذكي — أفضل ٥ أماكن</DialogTitle><DialogDescription>{smart ? names.card(smart.cardId) : ""}؛ الترتيب حسب التعارضات والتفضيلات ويوم الراحة.</DialogDescription></DialogHeader><div className="space-y-2">{suggestions.map((s) => <Button variant="ghost" key={`${s.day}-${s.period}`} onClick={() => { change(s.slots, "نقل ذكي"); setSmart(null); }} disabled={s.status === "blocked"} className={`h-auto w-full flex-col items-stretch whitespace-normal rounded-lg border p-3 text-right text-sm ${statusClass[s.status]}`}><div className="flex items-center justify-between"><strong>{dayName(d, s.day)} · {periodName(d, s.period)}</strong><span>{statusLabel[s.status]}</span></div>{s.issues.length > 0 && <p className="mt-1 text-xs">{s.issues[0]?.message}</p>}</Button>)}</div></DialogContent></Dialog>

    <ReplacementDialog open={replaceOpen} onOpenChange={setReplaceOpen} d={d} source={sourceTeacher} setSource={setSourceTeacher} target={targetTeacher} setTarget={setTargetTeacher} sections={replaceSections} setSections={setReplaceSections} report={replaceReport} clearReport={() => setReplaceReport(null)} onApply={() => {
      if (!sourceTeacher || !targetTeacher || sourceTeacher === targetTeacher) { toast.error("اختر معلمين مختلفين"); return; }
      const target = d.teachers.find((t) => t.id === targetTeacher); if (!target) return;
      const result = teacherReplacementPlan(engineCards, slots, sourceTeacher, targetTeacher, replaceSections, { qualified: (c) => { const original = cardOf(c.id); return original ? qualified(target, original, d) : false; }, capacity: netLoad(target, d.roles), currentLoad: teacherLoads(d.cards).get(targetTeacher) ?? 0, unavailable });
      setReplaceReport(result);
      if (!result.updates.length) { toast.warning("لم يمكن استبدال أي بطاقة؛ راجع الأسباب"); return; }
      if (!confirm(`استبدال ${ar(result.updates.length)} بطاقة؟ تبقى البطاقات المتعذرة دون تغيير.`)) return;
      const ids = new Set(result.updates.map((u) => u.id));
      const changed = { ...assignments, ...Object.fromEntries(result.updates.map((u) => [u.id, targetTeacher])) };
      change(slots.map((s) => ids.has(s.card_id) ? { ...s, tt_teacher_id: targetTeacher } : s), "استبدال معلم", changed);
      toast.success(`استُبدلت ${ar(result.updates.length)} بطاقة في المسودة؛ احفظ التعديلات`);

    }} />
    <TimetableGeneratorDialog open={generatorOpen} onOpenChange={setGeneratorOpen} y={y} d={d} slots={slots} cards={engineCards} rules={rules} unavailable={unavailable} preferred={preferred} run={run} />
  </div>;
}

function viewOptions(view: ViewKind, d: TimetableData): [string, string][] {
  if (view === "section") return d.sections.map((s) => [s.id, `${d.grades.find((g) => g.id === s.grade_id)?.name ?? ""} ${s.name}`]);
  if (view === "teacher") return d.teachers.map((t) => [t.id, t.full_name]);
  if (view === "room") return d.rooms.map((r) => [r.id, r.name]);
  if (view === "subject") return d.subjects.map((s) => [s.id, s.name]);
  return [];
}
function versionSlots(d: TimetableData, id: string): BuilderSlot[] {
  const version = d.versions.find((v) => v.id === id); if (!version || !Array.isArray(version.slots)) return [];
  return (version.slots as BuilderSlot[]).filter((s) => typeof s.card_id === "string" && Number.isFinite(s.day) && Number.isFinite(s.period));
}

type SlotDialogProps = {
  slot: BuilderSlot | undefined; card: LessonCard | undefined; slots: BuilderSlot[]; subjectName: string; d: TimetableData;
  names: { card: (id: string) => string; teacher: Map<string, string>; section: Map<string, string> };
  rules: { days: number[]; periods: number[] }; unavailable: Set<string>;
  onClose: () => void; onLock: () => void; onDelete: () => void; onRoom: (id: string | null) => void; onSmart: () => void; onTeacher: (id: string) => void;
};
function SlotDialog({ slot, card, slots, subjectName, d, names, rules, unavailable, onClose, onLock, onDelete, onRoom, onSmart, onTeacher }: SlotDialogProps) {
  const [teacher, setTeacher] = useState(""), [room, setRoom] = useState("default");
  useEffect(() => { setTeacher(slot?.tt_teacher_id ?? card?.tt_teacher_id ?? ""); setRoom(slot?.room_id ?? "default"); }, [card?.id, card?.tt_teacher_id, slot?.room_id, slot?.tt_teacher_id]);
  const loads = teacherLoads(d.cards);
  const teacherReason = (id: string) => {
    if (!card || !slot || id === (slot.tt_teacher_id ?? card.tt_teacher_id)) return "";
    const t = d.teachers.find((x) => x.id === id); if (!t) return "غير موجود";
    if (!qualified(t, card, d)) return "غير مؤهل للمادة أو المرحلة";
    if (unavailable.has(`${id}|${slot.day}|${slot.period}`)) return "غير متاح في هذا الوقت";
    if (slots.some((s) => s !== slot && (s.tt_teacher_id ?? d.cards.find((c) => c.id === s.card_id)?.tt_teacher_id) === id && s.day === slot.day && s.period === slot.period)) return "لديه حصة أخرى في هذا الوقت";
    const load = slots.filter((s) => (s.tt_teacher_id ?? d.cards.find((c) => c.id === s.card_id)?.tt_teacher_id) === id).length;
    if (load + 1 > netLoad(t, d.roles)) return `يتجاوز النصاب الصافي ${netLoad(t, d.roles)}`;
    return "";
  };
  return <Dialog open={Boolean(slot && card)} onOpenChange={(open) => !open && onClose()}><DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{subjectName}</DialogTitle><DialogDescription>{card ? names.section.get(card.section_id) : ""} · {slot ? `${dayName(d, slot.day)}، ${periodName(d, slot.period)}` : ""}</DialogDescription></DialogHeader>
    <div className="space-y-3"><label className="block text-sm">تغيير المعلم <span className="text-xs text-muted-foreground">(لهذه الحصة فقط)</span><select aria-label="معلم الحصة" className={input} value={teacher} onChange={(e) => setTeacher(e.target.value)}><option value="" disabled>اختر المعلم</option>{d.teachers.map((t) => { const reason = teacherReason(t.id); return <option key={t.id} value={t.id} disabled={Boolean(reason)}>{t.full_name}{reason ? ` — ${reason}` : " — متاح"}</option>; })}</select></label>
      {card && <div className="rounded-lg bg-muted p-2 text-xs text-muted-foreground">الأسماء غير المتاحة موضحة بسبب عدم توفرها.</div>}
      <Button variant="outline" disabled={!card || teacher === (slot?.tt_teacher_id ?? card.tt_teacher_id ?? "") || Boolean(teacher && teacherReason(teacher))} onClick={() => onTeacher(teacher || "")}><UserRound className="h-4 w-4" />حفظ تغيير المعلم</Button>
      <label className="block text-sm">القاعة<select aria-label="قاعة الحصة" className={input} value={room} onChange={(e) => setRoom(e.target.value)}><option value="default">قاعة البطاقة أو المادة</option>{d.rooms.map((r) => <option key={r.id} value={r.id}>{r.name} — سعة {ar(r.capacity ?? 1)}</option>)}</select></label>
      <div className="flex flex-wrap gap-2 border-t border-border pt-3"><Button variant="outline" onClick={() => onRoom(room === "default" ? null : room)} disabled={!slot}>حفظ القاعة</Button><Button variant="outline" onClick={onLock}>{slot?.locked ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}{slot?.locked ? "إلغاء القفل" : "قفل الحصة"}</Button><Button variant="outline" disabled={slot?.locked} onClick={onSmart}><Lightbulb className="h-4 w-4" />نقل ذكي</Button><Button variant="destructive" disabled={slot?.locked} onClick={onDelete}><Trash2 className="h-4 w-4" />حذف من الشبكة</Button></div>
    </div></DialogContent></Dialog>;
}

function ReplacementDialog({ open, onOpenChange, d, source, setSource, target, setTarget, sections, setSections, report, clearReport, onApply }: { open: boolean; onOpenChange: (v: boolean) => void; d: TimetableData; source: string; setSource: (v: string) => void; target: string; setTarget: (v: string) => void; sections: string[]; setSections: (v: string[]) => void; report: { updates: { id: string }[]; failed: { id: string; reason: string }[] } | null; clearReport: () => void; onApply: () => void }) {
  const sourceSections = d.sections.filter((s) => d.cards.some((c) => c.section_id === s.id && c.tt_teacher_id === source));
  return <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) clearReport(); }}><DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>استبدال معلم</DialogTitle><DialogDescription>استبدال حصص المعلم مع تقرير بالبطاقات المتعذرة.</DialogDescription></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">المعلم الحالي<select aria-label="المعلم الحالي" className={input} value={source} onChange={(e) => { setSource(e.target.value); setSections([]); clearReport(); }}><option value="">اختر</option>{d.teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select></label><label className="text-sm">المعلم البديل<select aria-label="المعلم البديل" className={input} value={target} onChange={(e) => { setTarget(e.target.value); clearReport(); }}><option value="">اختر</option>{d.teachers.filter((t) => t.id !== source).map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select></label></div>
    {source && <fieldset className="rounded-lg border border-border p-3"><legend className="px-1 text-sm">الفصول — اتركها جميعًا دون تحديد لاستبدال كل الحصص</legend><div className="grid max-h-36 gap-2 overflow-y-auto sm:grid-cols-2">{sourceSections.map((s) => <label key={s.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sections.includes(s.id)} onChange={(e) => setSections(e.target.checked ? [...sections, s.id] : sections.filter((id) => id !== s.id))} />{d.grades.find((g) => g.id === s.grade_id)?.name} {s.name}</label>)}</div></fieldset>}
    {report && <div className="rounded-lg bg-muted p-3 text-sm"><p>يمكن نقل {ar(report.updates.length)} بطاقة، وتعذر {ar(report.failed.length)}.</p>{report.failed.map((f) => <p key={f.id} className="mt-1 text-xs text-destructive">{d.cards.find((c) => c.id === f.id)?.subject_id ? `${d.subjects.find((s) => s.id === d.cards.find((c) => c.id === f.id)?.subject_id)?.name}: ` : ""}{f.reason}</p>)}</div>}
    <Button disabled={!source || !target || source === target} onClick={onApply}><ArrowDownUp className="h-4 w-4" />فحص واستبدال الممكن</Button>
  </DialogContent></Dialog>;
}
