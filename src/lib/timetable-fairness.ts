import { evaluatePlacement } from "./timetable-editor";
import type { BuilderCard, BuilderRelation, BuilderRules, BuilderSlot, Unavailable } from "./timetable-builder";

export type FairnessMetric = "first" | "sixth" | "seventh" | "gaps" | "attendance" | "maxConsecutive" | "lateConsecutive";
export type FairnessLimits = {
  maxLateWeekly: number | null;
  maxLateConsecutive: number | null;
  maxGaps: number | null;
  minAttendanceDays: number | null;
};
export type FairnessTeacher = { id: string; name: string; isVacant?: boolean };
export type Deviation = "normal" | "above" | "large" | "below";
export type FairnessRow = {
  teacherId: string;
  teacherName: string;
  first: number;
  sixth: number;
  seventh: number;
  gaps: number;
  attendance: number;
  maxConsecutive: number;
  lateConsecutive: number;
  lateWeekly: number;
  evaluation: "عادل" | "مرتفع" | "ظلم واضح";
  violations: string[];
};
export type FairnessReport = {
  rows: FairnessRow[];
  averages: Record<FairnessMetric, number>;
  score: number;
};
export type FairnessChange = { teacherId: string; metric: FairnessMetric; before: number; after: number; improved: boolean };
export type FairnessSuggestion = {
  id: string;
  kind: "move" | "swap";
  slots: BuilderSlot[];
  firstCardId: string;
  secondCardId?: string;
  from: { day: number; period: number };
  to: { day: number; period: number };
  beforeScore: number;
  afterScore: number;
  improvement: number;
  changes: FairnessChange[];
};

export const EMPTY_FAIRNESS_LIMITS: FairnessLimits = {
  maxLateWeekly: null,
  maxLateConsecutive: null,
  maxGaps: null,
  minAttendanceDays: null,
};

export const FAIRNESS_METRIC_LABELS: Record<FairnessMetric, string> = {
  first: "الحصة الأولى",
  sixth: "الحصة السادسة",
  seventh: "الحصة السابعة",
  gaps: "الحصص الفارغة",
  attendance: "أيام الحضور",
  maxConsecutive: "أقصى متتالية",
  lateConsecutive: "المتأخرة المتتالية",
};

const metricKeys: FairnessMetric[] = ["first", "sixth", "seventh", "gaps", "attendance", "maxConsecutive", "lateConsecutive"];
const teacherOf = (slot: BuilderSlot, cards: Map<string, BuilderCard>) => slot.tt_teacher_id ?? cards.get(slot.card_id)?.teacher ?? null;
const average = (values: number[]) => values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : 0;

function consecutive(periods: number[], used: Set<number>, lateOnly = false) {
  let best = 0, current = 0;
  periods.forEach((period, index) => {
    if (used.has(period) && (!lateOnly || index >= 5)) {
      current += 1;
      best = Math.max(best, current);
    } else current = 0;
  });
  return best;
}

/** يقيس الجدول المحفوظ نفسه، مع اعتبار معلم الحصة الخاص بدل معلم البطاقة عند وجوده. */
export function fairnessReport(
  cards: BuilderCard[],
  slots: BuilderSlot[],
  teachers: FairnessTeacher[],
  rules: Pick<BuilderRules, "days" | "periods">,
  limits: FairnessLimits = EMPTY_FAIRNESS_LIMITS,
): FairnessReport {
  const cardMap = new Map(cards.map((card) => [card.id, card]));
  const periods = [...rules.periods].sort((a, b) => a - b);
  const teacherList = teachers.filter((teacher) => !teacher.isVacant);
  const known = new Map(teacherList.map((teacher) => [teacher.id, teacher.name]));
  slots.forEach((slot) => {
    const id = teacherOf(slot, cardMap);
    if (id && !known.has(id)) known.set(id, id);
  });
  const first = periods[0], sixth = periods[5], seventh = periods[6];
  const baseRows = [...known].map(([teacherId, teacherName]) => {
    const own = slots.filter((slot) => teacherOf(slot, cardMap) === teacherId);
    let gaps = 0, maxConsecutive = 0, lateConsecutive = 0;
    for (const day of rules.days) {
      const used = new Set(own.filter((slot) => slot.day === day).map((slot) => slot.period));
      const indexes = periods.map((period, index) => used.has(period) ? index : -1).filter((index) => index >= 0);
      const start = indexes[0], end = indexes[indexes.length - 1];
      if (start !== undefined && end !== undefined) {
        gaps += periods.filter((_, index) => index > start && index < end && !used.has(periods[index] ?? -1)).length;
      }
      maxConsecutive = Math.max(maxConsecutive, consecutive(periods, used));
      lateConsecutive = Math.max(lateConsecutive, consecutive(periods, used, true));
    }
    const sixthCount = sixth === undefined ? 0 : own.filter((slot) => slot.period === sixth).length;
    const seventhCount = seventh === undefined ? 0 : own.filter((slot) => slot.period === seventh).length;
    return {
      teacherId,
      teacherName,
      first: first === undefined ? 0 : own.filter((slot) => slot.period === first).length,
      sixth: sixthCount,
      seventh: seventhCount,
      gaps,
      attendance: new Set(own.map((slot) => slot.day)).size,
      maxConsecutive,
      lateConsecutive,
      lateWeekly: sixthCount + seventhCount,
    };
  });
  const averages = Object.fromEntries(metricKeys.map((key) => [key, average(baseRows.map((row) => row[key]))])) as Record<FairnessMetric, number>;
  const rows: FairnessRow[] = baseRows.map((row) => {
    const violations: string[] = [];
    if (limits.maxLateWeekly !== null && row.lateWeekly > limits.maxLateWeekly) violations.push(`السادسة والسابعة: ${row.lateWeekly} فوق الحد ${limits.maxLateWeekly}`);
    if (limits.maxLateConsecutive !== null && row.lateConsecutive > limits.maxLateConsecutive) violations.push(`المتأخرة المتتالية: ${row.lateConsecutive} فوق الحد ${limits.maxLateConsecutive}`);
    if (limits.maxGaps !== null && row.gaps > limits.maxGaps) violations.push(`الفراغات: ${row.gaps} فوق الحد ${limits.maxGaps}`);
    if (limits.minAttendanceDays !== null && row.attendance < limits.minAttendanceDays) violations.push(`أيام الحضور: ${row.attendance} أقل من ${limits.minAttendanceDays}`);
    const large = metricKeys.some((key) => assessmentDeviation(row[key], averages[key], key === "attendance") === "large");
    const above = metricKeys.some((key) => assessmentDeviation(row[key], averages[key], key === "attendance") === "above");
    return { ...row, violations, evaluation: violations.length || large ? "ظلم واضح" : above ? "مرتفع" : "عادل" };
  });
  return { rows, averages, score: fairnessScore(rows, averages, limits) };
}

/** اللون يتبع البعد الخام عن المتوسط: الأقل تركوازي والأعلى برتقالي أو أحمر. */
export function deviation(value: number, avg: number): Deviation {
  const raw = value - avg;
  const largeAt = Math.max(1.5, Math.abs(avg) * 0.5);
  if (raw > largeAt) return "large";
  if (raw > 0.75) return "above";
  if (raw < -0.75) return "below";
  return "normal";
}

function assessmentDeviation(value: number, avg: number, higherIsBetter: boolean): Deviation {
  const raw = value - avg;
  const burden = higherIsBetter ? -raw : raw;
  const largeAt = Math.max(1.5, Math.abs(avg) * 0.5);
  if (burden > largeAt) return "large";
  if (burden > 0.75) return "above";
  return "normal";
}

function fairnessScore(rows: FairnessRow[], averages: Record<FairnessMetric, number>, limits: FairnessLimits) {
  let score = 0;
  for (const row of rows) {
    for (const key of metricKeys) {
      const raw = row[key] - averages[key];
      const burden = key === "attendance" ? -raw : raw;
      score += Math.max(0, burden) ** 2;
    }
    if (limits.maxLateWeekly !== null) score += Math.max(0, row.lateWeekly - limits.maxLateWeekly) ** 2 * 25;
    if (limits.maxLateConsecutive !== null) score += Math.max(0, row.lateConsecutive - limits.maxLateConsecutive) ** 2 * 25;
    if (limits.maxGaps !== null) score += Math.max(0, row.gaps - limits.maxGaps) ** 2 * 25;
    if (limits.minAttendanceDays !== null) score += Math.max(0, limits.minAttendanceDays - row.attendance) ** 2 * 25;
  }
  return Math.round(score * 100) / 100;
}

function burden(row: FairnessRow, averages: Record<FairnessMetric, number>) {
  return metricKeys.reduce((sum, key) => {
    const raw = row[key] - averages[key];
    return sum + Math.max(0, key === "attendance" ? -raw : raw);
  }, row.violations.length * 10);
}

function changesBetween(before: FairnessReport, after: FairnessReport): FairnessChange[] {
  const previous = new Map(before.rows.map((row) => [row.teacherId, row]));
  return after.rows.flatMap((row) => {
    const old = previous.get(row.teacherId);
    if (!old) return [];
    return metricKeys.filter((key) => old[key] !== row[key]).map((key) => ({
      teacherId: row.teacherId,
      metric: key,
      before: old[key],
      after: row[key],
      improved: key === "attendance" ? row[key] > old[key] : row[key] < old[key],
    }));
  });
}

/** يقترح نقلًا أو تبديلًا فقط عندما لا يضيف أي تعارض جديد ويخفض مؤشر الفارق فعلًا. */
export function rebalanceSuggestions(
  cards: BuilderCard[],
  slots: BuilderSlot[],
  teachers: FairnessTeacher[],
  rules: BuilderRules,
  unavailable: Unavailable,
  relations: BuilderRelation[],
  limits: FairnessLimits = EMPTY_FAIRNESS_LIMITS,
  names: { card: (id: string) => string } = { card: (id) => id },
  maximum = 8,
): FairnessSuggestion[] {
  const before = fairnessReport(cards, slots, teachers, rules, limits);
  if (!before.rows.length || !slots.length) return [];
  const burdens = new Map(before.rows.map((row) => [row.teacherId, burden(row, before.averages)]));
  const sources = before.rows.filter((row) => (burdens.get(row.teacherId) ?? 0) > 0).sort((a, b) => (burdens.get(b.teacherId) ?? 0) - (burdens.get(a.teacherId) ?? 0));
  const sourceIds = new Set(sources.map((row) => row.teacherId));
  const sourceSlots = slots.map((slot, index) => ({ slot, index, teacher: teacherOf(slot, new Map(cards.map((card) => [card.id, card]))) }))
    .filter((item): item is { slot: BuilderSlot; index: number; teacher: string } => Boolean(item.teacher && sourceIds.has(item.teacher)) && !item.slot.locked)
    .slice(0, 18);
  const candidates: { kind: "move" | "swap"; from: number; to: { day: number; period: number }; target?: number }[] = [];
  for (const source of sourceSlots) {
    for (const day of rules.days) for (const period of rules.periods) {
      if (source.slot.day !== day || source.slot.period !== period) candidates.push({ kind: "move", from: source.index, to: { day, period } });
    }
    slots.forEach((target, targetIndex) => {
      if (target.locked || targetIndex === source.index) return;
      const card = cards.find((item) => item.id === target.card_id);
      const targetTeacher = target.tt_teacher_id ?? card?.teacher ?? null;
      if (!targetTeacher || targetTeacher === source.teacher) return;
      if ((burdens.get(targetTeacher) ?? 0) >= (burdens.get(source.teacher) ?? 0)) return;
      candidates.push({ kind: "swap", from: source.index, to: { day: target.day, period: target.period }, target: targetIndex });
    });
  }
  const results: FairnessSuggestion[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates.slice(0, 1800)) {
    const source = slots[candidate.from];
    if (!source) continue;
    const target = candidate.target === undefined ? undefined : slots[candidate.target];
    const signature = `${candidate.from}|${candidate.target ?? "move"}|${candidate.to.day}|${candidate.to.period}`;
    if (seen.has(signature)) continue;
    seen.add(signature);
    const evaluated = evaluatePlacement(cards, slots, rules, unavailable, relations, source.card_id, candidate.from, candidate.to.day, candidate.to.period, names, candidate.target);
    if (evaluated.status !== "suitable") continue;
    const after = fairnessReport(cards, evaluated.slots, teachers, rules, limits);
    const improvement = Math.round((before.score - after.score) * 100) / 100;
    if (improvement <= 0) continue;
    const changes = changesBetween(before, after);
    if (!changes.some((change) => change.improved)) continue;
    results.push({
      id: signature,
      kind: candidate.kind,
      slots: evaluated.slots,
      firstCardId: source.card_id,
      ...(target ? { secondCardId: target.card_id } : {}),
      from: { day: source.day, period: source.period },
      to: candidate.to,
      beforeScore: before.score,
      afterScore: after.score,
      improvement,
      changes,
    });
  }
  return results.sort((a, b) => b.improvement - a.improvement || a.id.localeCompare(b.id)).slice(0, Math.max(1, maximum));
}
