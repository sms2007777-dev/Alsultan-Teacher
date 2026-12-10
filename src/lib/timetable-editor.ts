import { testTimetable, type BuilderCard, type BuilderRelation, type BuilderRules, type BuilderSlot, type Conflict, type Unavailable } from "./timetable-builder";

export type PlacementStatus = "suitable" | "warning" | "blocked";
export type PlacementEvaluation = { slots: BuilderSlot[]; status: PlacementStatus; issues: Conflict[] };

const critical = (c: Conflict) => ["teacher", "section", "unavailable", "room", "subject_capacity", "subject_shared"].includes(c.kind) || (c.kind === "relation" && c.strength === "required");
const warning = (c: Conflict) => ["daily", "consecutive", "subject_daily", "gaps", "undesirable"].includes(c.kind) || (c.kind === "relation" && c.strength === "preferred");
const signature = (c: Conflict) => [c.kind, c.cardId, c.relatedCardId, c.day, c.period, c.relationId, c.message].join("|");

export function newConflicts(before: Conflict[], after: Conflict[]) {
  const counts = new Map<string, number>(); before.forEach((c) => counts.set(signature(c), (counts.get(signature(c)) ?? 0) + 1));
  return after.filter((c) => {
    const k = signature(c), n = counts.get(k) ?? 0;
    if (n > 0) { counts.set(k, n - 1); return false; }
    return true;
  });
}

/** ينقل حصة، ويبدلها مع الحصة الموجودة عند السحب فوقها، أو يضيف بطاقة غير موزعة. */
export function applyPlacement(slots: BuilderSlot[], cardId: string, from: number | undefined, day: number, period: number, targetIndex?: number): BuilderSlot[] {
  const next = slots.map((s) => ({ ...s }));
  if (from === undefined) { next.push({ card_id: cardId, day, period }); return next; }
  const moving = next[from]; if (!moving || moving.card_id !== cardId) return next;
  const target = targetIndex ?? -1;
  if (moving.locked || (target >= 0 && next[target]?.locked)) return next;
  if (target >= 0) {
    const other = next[target];
    if (other) next[target] = { ...other, day: moving.day, period: moving.period };
  }
  next[from] = { ...moving, day, period };
  return next;
}

export function evaluatePlacement(
  cards: BuilderCard[], slots: BuilderSlot[], rules: BuilderRules, unavailable: Unavailable, relations: BuilderRelation[],
  cardId: string, from: number | undefined, day: number, period: number,
  names: { card: (id: string) => string } = { card: (id) => id }, targetIndex?: number,
): PlacementEvaluation {
  const next = applyPlacement(slots, cardId, from, day, period, targetIndex);
  if ((from !== undefined && slots[from]?.locked) || (targetIndex !== undefined && slots[targetIndex]?.locked)) return { slots: next, status: "blocked", issues: [{ kind: "unavailable", cardId, day, period, message: "الحصة مقفلة" }] };
  const issues = newConflicts(
    testTimetable(cards, slots, rules, unavailable, names, relations),
    testTimetable(cards, next, rules, unavailable, names, relations),
  );
  return { slots: next, issues, status: issues.some(critical) ? "blocked" : issues.some(warning) ? "warning" : "suitable" };
}

export type MoveSuggestion = { day: number; period: number; status: PlacementStatus; issues: Conflict[]; slots: BuilderSlot[]; score: number };
/** أفضل خمس خانات؛ الخانة المفضلة للمعلم تتقدم، ويوم الراحة والتعارضات تؤخر الاقتراح. */
export function suggestPlacements(
  cards: BuilderCard[], slots: BuilderSlot[], rules: BuilderRules, unavailable: Unavailable, relations: BuilderRelation[],
  cardId: string, from: number | undefined,
  options: { preferred?: Unavailable; restDay?: number | null; names?: { card: (id: string) => string } } = {},
): MoveSuggestion[] {
  const originalCard = cards.find((c) => c.id === cardId); if (!originalCard) return [];
  const card = { ...originalCard, teacher: from === undefined ? originalCard.teacher : slots[from]?.tt_teacher_id ?? originalCard.teacher };
  const out: MoveSuggestion[] = [];
  for (const day of rules.days) for (const period of rules.periods) {
    const original = from === undefined ? undefined : slots[from];
    if (original?.day === day && original.period === period) continue;
    const evaluated = evaluatePlacement(cards, slots, rules, unavailable, relations, cardId, from, day, period, options.names);
    const criticalCount = evaluated.issues.filter(critical).length, warningCount = evaluated.issues.filter(warning).length;
    const preferred = card.teacher && options.preferred?.has(`${card.teacher}|${day}|${period}`);
    const rest = card.teacher && (options.restDay ?? card.restDay) === day;
    const score = criticalCount * 1000 + warningCount * 25 + (rest ? 8 : 0) - (preferred ? 4 : 0);
    out.push({ day, period, status: evaluated.status === "suitable" && (rest || (options.preferred?.size && !preferred)) ? "warning" : evaluated.status, issues: evaluated.issues, slots: evaluated.slots, score });
  }
  return out.sort((a, b) => a.score - b.score || a.day - b.day || a.period - b.period).slice(0, 5);
}

export type ReplacementResult = { updates: { id: string; tt_teacher_id: string }[]; failed: { id: string; reason: string }[] };
/** يستبدل معلم البطاقات المحددة مع تقرير مستقل لكل بطاقة تعذر نقلها. */
export function teacherReplacementPlan(
  cards: BuilderCard[], slots: BuilderSlot[], source: string, target: string, sectionIds: string[] | undefined,
  options: { qualified: (card: BuilderCard) => boolean; capacity: number; currentLoad: number; unavailable: Unavailable },
): ReplacementResult {
  const result: ReplacementResult = { updates: [], failed: [] };
  let load = options.currentLoad;
  const selected = cards.filter((c) => c.teacher === source && (!sectionIds?.length || sectionIds.includes(c.section)));
  for (const card of selected) {
    if (!options.qualified(card)) { result.failed.push({ id: card.id, reason: "المعلم البديل غير مؤهل للمادة أو المرحلة" }); continue; }
    const ownSlots = slots.filter((s) => s.card_id === card.id);
    if (ownSlots.some((s) => options.unavailable.has(`${target}|${s.day}|${s.period}`))) { result.failed.push({ id: card.id, reason: "المعلم البديل غير متاح في أحد مواعيد البطاقة" }); continue; }
    const replacing = new Set(result.updates.map((c) => c.id));
    if (ownSlots.some((s) => slots.some((o) => o.card_id !== s.card_id && o.day === s.day && o.period === s.period && ((o.tt_teacher_id ?? cards.find((c) => c.id === o.card_id)?.teacher) === target || replacing.has(o.card_id))))) {
      result.failed.push({ id: card.id, reason: "للمعلم البديل حصة أخرى في أحد المواعيد" }); continue;
    }
    if (load + card.weekly > options.capacity) { result.failed.push({ id: card.id, reason: `تجاوز النصاب الصافي (${options.capacity} حصص)` }); continue; }
    result.updates.push({ id: card.id, tt_teacher_id: target }); load += card.weekly;
  }
  return result;
}

export type VersionDiff = { cardId: string; change: "نقل" | "إضافة" | "حذف" | "قاعة" | "معلم" | "قفل"; from?: BuilderSlot; to?: BuilderSlot };
export function compareVersions(a: BuilderSlot[], b: BuilderSlot[]): VersionDiff[] {
  const out: VersionDiff[] = [];
  const ids = new Set([...a.map((s) => s.card_id), ...b.map((s) => s.card_id)]);
  ids.forEach((id) => {
    const aa = a.filter((s) => s.card_id === id), bb = b.filter((s) => s.card_id === id);
    const matchedA = new Set<number>(), matchedB = new Set<number>();
    aa.forEach((s, ai) => {
      const bi = bb.findIndex((x, j) => !matchedB.has(j) && x.day === s.day && x.period === s.period && (x.room_id ?? null) === (s.room_id ?? null) && (x.tt_teacher_id ?? null) === (s.tt_teacher_id ?? null) && Boolean(x.locked) === Boolean(s.locked));
      if (bi >= 0) { matchedA.add(ai); matchedB.add(bi); }
    });
    const unmatchedA = aa.filter((_, i) => !matchedA.has(i));
    const unmatchedB = bb.filter((_, j) => !matchedB.has(j));
    const n = Math.max(unmatchedA.length, unmatchedB.length);
    for (let i = 0; i < n; i++) {
      const from = unmatchedA[i], to = unmatchedB[i];
      if (from && to) {
        const roomOnly = from.day === to.day && from.period === to.period;
        out.push({ cardId: id, change: roomOnly ? (from.tt_teacher_id !== to.tt_teacher_id ? "معلم" : Boolean(from.locked) !== Boolean(to.locked) ? "قفل" : "قاعة") : "نقل", from, to });
      } else if (from) out.push({ cardId: id, change: "حذف", from });
      else if (to) out.push({ cardId: id, change: "إضافة", to });
    }
  });
  return out;
}
