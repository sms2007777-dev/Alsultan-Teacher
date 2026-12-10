import { addSubjectCell, subjectPlacementIssue, subjectConcurrencyIssues, type SubjectCell, type SubjectConcurrency } from "./subject-concurrency";
/** محرك توزيع بطاقات الحصص على الجدول — منطق خالص قابل للاختبار. */
export type BuilderCard = {
  id: string; teacher: string | null; section: string; subject: string; weekly: number;
  avoidFirst?: boolean; avoidAfterBreak?: boolean; maxDaily?: number; group?: string | null; consecutive?: number; room?: string | null; heavy?: boolean;
  teacherMaxDaily?: number | null; teacherMaxConsecutive?: number | null; teacherMaxGaps?: number | null; restDay?: number | null;
};
export type BuilderSlot = { card_id: string; day: number; period: number; locked?: boolean; room_id?: string | null; tt_teacher_id?: string | null };
export type BuilderRules = { days: number[]; periods: number[]; maxDaily: number; maxConsecutive: number; spreadSubjects: boolean; afterBreak?: number[]; subjectConcurrency?: Record<string, SubjectConcurrency>; rooms?: Record<string, number>; teachers?: Record<string, { maxDaily: number; maxConsecutive: number; maxGaps: number | null }> };
export type Unavailable = Set<string>; // `${teacher}|${day}|${period}`
export type GeneratorWeights = { spread: number; heavy: number; gaps: number; doubles: number; preferences: number; relations: number; fairness: number };
export const DEFAULT_GENERATOR_WEIGHTS: GeneratorWeights = { spread: 8, heavy: 6, gaps: 7, doubles: 7, preferences: 6, relations: 8, fairness: 5 };
export type GeneratorOptions = { targetIds?: Set<string>; preferred?: Unavailable; weights?: Partial<GeneratorWeights>; seedOffset?: number; softDoubles?: boolean };
export type GenerationResult = { slots: BuilderSlot[]; unplaced: string[]; score: number; softScore: number };
export type RelationKind = "same_day" | "different_day" | "before" | "after" | "same_time" | "consecutive" | "non_consecutive" | "min_gap" | "shared_room";
export type BuilderRelation = {
  id: string;
  name: string;
  kind: RelationKind;
  cardIds: string[];
  strength: "required" | "preferred";
  weight: number;
  minGap?: number | null;
  roomId?: string | null;
  capacity?: number | null;
};
export type Conflict = {
  kind: "teacher" | "section" | "unavailable" | "daily" | "consecutive" | "unplaced" | "relation" | "room" | "subject_daily" | "gaps" | "quota" | "undesirable" | "subject_capacity" | "subject_shared";
  message: string;
  cardId?: string;
  relatedCardId?: string;
  day?: number;
  period?: number;
  relationId?: string;
  strength?: "required" | "preferred";
  weight?: number;
};

export const RELATION_KINDS: Record<RelationKind, string> = {
  same_day: "نفس اليوم",
  different_day: "يوم مختلف",
  before: "قبل بطاقة أخرى",
  after: "بعد بطاقة أخرى",
  same_time: "في نفس الحصة معًا",
  consecutive: "متتالية",
  non_consecutive: "غير متتالية",
  min_gap: "أقل فاصل بين حصتين",
  shared_room: "قاعة مشتركة",
};

const key = (...p: (string | number)[]) => p.join("|");
/** مجموعة البطاقة داخل الفصل: null = الفصل بالكامل. */
export function groupsClash(occupied: (string | null)[], group: string | null) {
  if (!occupied.length) return false;
  if (group === null) return true;
  return occupied.some((g) => g === null || g === group);
}

function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

class Grid {
  subjectCells = new Map<string, SubjectCell>();
  teacher = new Map<string, string>(); section = new Map<string, { id: string; group: string | null }[]>();
  tDay = new Map<string, number>(); subDay = new Map<string, number>(); tCells = new Set<string>(); rooms = new Map<string, number>();
  constructor(private cards: Map<string, BuilderCard>) {}
  add(s: BuilderSlot) {
    const original = this.cards.get(s.card_id); if (!original) return;
    const c = { ...original, teacher: s.tt_teacher_id ?? original.teacher };
    addSubjectCell(this.subjectCells, c.subject, c.section, c.id, s.day, s.period);
    if (c.teacher) { this.teacher.set(key(c.teacher, s.day, s.period), c.id); this.tCells.add(key(c.teacher, s.day, s.period)); this.tDay.set(key(c.teacher, s.day), (this.tDay.get(key(c.teacher, s.day)) ?? 0) + 1); }
    const sk = key(c.section, s.day, s.period); this.section.set(sk, [...(this.section.get(sk) ?? []), { id: c.id, group: c.group ?? null }]);
    this.subDay.set(key(c.section, c.subject, s.day), (this.subDay.get(key(c.section, c.subject, s.day)) ?? 0) + 1);
    const room = s.room_id ?? c.room; if (room) this.rooms.set(key(room, s.day, s.period), (this.rooms.get(key(room, s.day, s.period)) ?? 0) + 1);
  }
  run(teacher: string, day: number, period: number) {
    let n = 1;
    for (let p = period - 1; this.tCells.has(key(teacher, day, p)); p--) n++;
    for (let p = period + 1; this.tCells.has(key(teacher, day, p)); p++) n++;
    return n;
  }
}

export function canPlace(g: Grid, c: BuilderCard, day: number, period: number, rules: BuilderRules, unavailable: Unavailable, subjectCap: number, roomId?: string | null) {
  if (subjectPlacementIssue(g.subjectCells, c.subject, c.section, day, period, rules.subjectConcurrency?.[c.subject])) return false;
  if (groupsClash((g.section.get(key(c.section, day, period)) ?? []).map((x) => x.group), c.group ?? null)) return false;
  if ((g.subDay.get(key(c.section, c.subject, day)) ?? 0) >= subjectCap) return false;
  const room = roomId === undefined ? c.room : roomId;
  if (room && (g.rooms.get(key(room, day, period)) ?? 0) >= Math.max(1, rules.rooms?.[room] ?? 1)) return false;
  if (!c.teacher) return true;
  if (g.teacher.has(key(c.teacher, day, period))) return false;
  if (unavailable.has(key(c.teacher, day, period))) return false;
  if ((g.tDay.get(key(c.teacher, day)) ?? 0) >= (c.teacherMaxDaily ?? rules.maxDaily)) return false;
  return g.run(c.teacher, day, period) <= (c.teacherMaxConsecutive ?? rules.maxConsecutive);
}

function pairOk(kind: RelationKind, a: BuilderSlot, b: BuilderSlot, minGap: number) {
  const sameDay = a.day === b.day;
  const distance = Math.abs(a.period - b.period);
  if (kind === "same_day") return sameDay;
  if (kind === "different_day") return !sameDay;
  if (kind === "before") return sameDay && a.period < b.period;
  if (kind === "after") return sameDay && a.period > b.period;
  if (kind === "same_time") return sameDay && a.period === b.period;
  if (kind === "consecutive") return sameDay && distance === 1;
  if (kind === "non_consecutive") return !sameDay || distance > 1;
  if (kind === "min_gap") return !sameDay || distance >= minGap;
  return true;
}

function relationPairs(r: BuilderRelation) {
  const pairs: [number, number][] = [];
  if (r.kind === "consecutive") {
    for (let i = 0; i < r.cardIds.length - 1; i++) pairs.push([i, i + 1]);
  } else if (r.kind === "before" || r.kind === "after") {
    for (let i = 0; i < r.cardIds.length; i++) for (let j = i + 1; j < r.cardIds.length; j++) pairs.push([i, j]);
  } else if (r.kind !== "same_day" && r.kind !== "same_time" && r.kind !== "shared_room") {
    for (let i = 0; i < r.cardIds.length; i++) for (let j = i + 1; j < r.cardIds.length; j++) pairs.push([i, j]);
  }
  return pairs;
}

/** يمنع وضع حصة تخالف علاقة إلزامية مع الحصص التي وُزعت فعلًا. */
export function canPlaceRelation(relations: BuilderRelation[], cardId: string, candidate: BuilderSlot, slots: BuilderSlot[]) {
  return relations.every((r) => {
    if (r.strength !== "required" || !r.cardIds.includes(cardId)) return true;
    const index = r.cardIds.indexOf(cardId);
    const others = slots.filter((s) => s.card_id !== cardId && r.cardIds.includes(s.card_id));
    if (r.kind === "same_day") return others.every((s) => s.day === candidate.day);
    if (r.kind === "same_time") return others.every((s) => s.day === candidate.day && s.period === candidate.period);
    if (r.kind === "shared_room") return others.filter((s) => s.day === candidate.day && s.period === candidate.period).length + 1 <= Math.max(1, r.capacity ?? 1);
    if (r.kind === "before" || r.kind === "after") {
      return others.every((s) => {
        const otherIndex = r.cardIds.indexOf(s.card_id);
        const first = r.kind === "before" ? index < otherIndex : index > otherIndex;
        return pairOk(first ? "before" : "after", candidate, { ...s, card_id: s.card_id }, 1);
      });
    }
    return others.filter((s) => r.kind !== "consecutive" || Math.abs(r.cardIds.indexOf(s.card_id) - index) === 1).every((s) => pairOk(r.kind, candidate, s, Math.max(1, r.minGap ?? 1)));
  });
}

/** يفحص كل علاقة ويعيد مخالفة واحدة واضحة باسمها وشدتها ووزنها. */
export function relationIssues(cards: BuilderCard[], slots: BuilderSlot[], relations: BuilderRelation[], names: { card: (id: string) => string } = { card: (id) => id }) {
  const known = new Set(cards.map((c) => c.id));
  const out: Conflict[] = [];
  for (const r of relations) {
    const ids = r.cardIds.filter((id) => known.has(id));
    if (ids.length < 2) continue;
    const related = slots.filter((s) => ids.includes(s.card_id));
    if (!related.length || ids.some((id) => !related.some((s) => s.card_id === id))) continue;
    let detail = "";
    if (r.kind === "same_day" && new Set(related.map((s) => s.day)).size > 1) detail = "يجب أن تقع كل حصص البطاقات المرتبطة في يوم واحد";
    if (r.kind === "same_time" && new Set(related.map((s) => key(s.day, s.period))).size > 1) detail = "يجب أن تقع كل حصص البطاقات المرتبطة في اليوم والحصة نفسيهما";
    if (r.kind === "shared_room") {
      const counts = new Map<string, number>();
      related.forEach((s) => { const k = key(s.day, s.period); counts.set(k, (counts.get(k) ?? 0) + 1); });
      const cap = Math.max(1, r.capacity ?? 1);
      const over = [...counts.values()].some((n) => n > cap);
      if (over) detail = `عدد الفصول المتزامنة يتجاوز سعة القاعة (${cap})`;
    }
    if (!detail && r.kind !== "same_day" && r.kind !== "same_time" && r.kind !== "shared_room") {
      outer: for (const [ai, bi] of relationPairs(r)) {
        const aId = ids[ai], bId = ids[bi]; if (!aId || !bId) continue;
        const aSlots = related.filter((s) => s.card_id === aId), bSlots = related.filter((s) => s.card_id === bId);
        for (const a of aSlots) for (const b of bSlots) {
          if (!pairOk(r.kind, a, b, Math.max(1, r.minGap ?? 1))) {
            detail = `${names.card(aId)} مع ${names.card(bId)}: ${RELATION_KINDS[r.kind]}${r.kind === "min_gap" ? ` ${Math.max(1, r.minGap ?? 1)} حصص` : ""}`;
            break outer;
          }
        }
      }
    }
    if (!detail) continue;
    const label = r.strength === "required" ? "مخالفة علاقة إلزامية" : "تفضيل غير متحقق";
    const first = related[0];
    out.push({ kind: "relation", relationId: r.id, ...(first ? { cardId: first.card_id, day: first.day, period: first.period } : {}), strength: r.strength, weight: r.weight, message: `${label}: ${r.name} — ${detail} (الوزن ${r.weight})` });
  }
  return out;
}

function relationScore(cards: BuilderCard[], slots: BuilderSlot[], relations: BuilderRelation[]) {
  return relationIssues(cards, slots, relations).reduce((score, issue) => score + (issue.strength === "required" ? 10_000 : Math.max(1, issue.weight ?? 1)), 0);
}

function teacherGaps(g: Grid, teacher: string, day: number, periods: number[], extra: number[] = []) {
  const used = periods.filter((p) => g.tCells.has(key(teacher, day, p)) || extra.includes(p));
  if (used.length < 2) return 0;
  const first = Math.min(...used), last = Math.max(...used);
  return periods.filter((p) => p > first && p < last && !used.includes(p)).length;
}

function placementSoftScore(g: Grid, c: BuilderCard, day: number, start: number, size: number, rules: BuilderRules, weights: GeneratorWeights, preferred: Unavailable, preferredTeachers: Set<string>, relations: BuilderRelation[], slots: BuilderSlot[], softDoubles: boolean) {
  let score = 0;
  score += (g.subDay.get(key(c.section, c.subject, day)) ?? 0) * weights.spread * 4;
  if (c.heavy && rules.periods.length > 1) score += (rules.periods.indexOf(start) / (rules.periods.length - 1)) * weights.heavy * 4;
  if (c.teacher) {
    const teacher = c.teacher;
    const periods = Array.from({ length: size }, (_, i) => start + i);
    score += Math.max(0, teacherGaps(g, teacher, day, rules.periods, periods) - teacherGaps(g, teacher, day, rules.periods)) * weights.gaps * 3;
    score += (g.tDay.get(key(teacher, day)) ?? 0) * weights.fairness;
    if (c.restDay === day) score += weights.preferences * 5;
    if (preferredTeachers.has(teacher)) {
      const preferredBlock = periods.every((p) => preferred.has(key(teacher, day, p)));
      if (!preferredBlock) score += weights.preferences * 3;
    }
  }
  if (size > 1) score -= (size - 1) * weights.doubles;
  if (softDoubles && size === 1 && (c.consecutive ?? 1) > 1 && slots.some((s) => s.card_id === c.id && s.day === day && Math.abs(s.period - start) === 1)) score -= weights.doubles * 3;
  for (const relation of relations) {
    if (relation.strength !== "preferred" || !relation.cardIds.includes(c.id)) continue;
    for (let i = 0; i < size; i++) {
      const candidate = { card_id: c.id, day, period: start + i };
      if (!canPlaceRelation([{ ...relation, strength: "required" }], c.id, candidate, slots)) score += weights.relations * Math.max(1, relation.weight);
    }
  }
  return score;
}

/** تكلفة القيود المرنة للنسخة كاملة؛ كل قاعدة تتضاعف بوزنها المستقل. */
export function generationSoftScore(cards: BuilderCard[], slots: BuilderSlot[], rules: BuilderRules, weightsInput: Partial<GeneratorWeights> = {}, preferred: Unavailable = new Set(), relations: BuilderRelation[] = []) {
  const weights = { ...DEFAULT_GENERATOR_WEIGHTS, ...weightsInput };
  const map = new Map(cards.map((c) => [c.id, c]));
  let score = 0;
  const subjectDays = new Map<string, number>();
  const teacherDays = new Map<string, number>();
  const teacherCells = new Map<string, Set<number>>();
  const preferredTeachers = new Set([...preferred].map((k) => k.split("|")[0] ?? ""));
  for (const slot of slots) {
    const original = map.get(slot.card_id); if (!original) continue;
    const c = { ...original, teacher: slot.tt_teacher_id ?? original.teacher };
    const sk = key(c.section, c.subject, slot.day);
    subjectDays.set(sk, (subjectDays.get(sk) ?? 0) + 1);
    if (c.heavy && rules.periods.length > 1) score += (Math.max(0, rules.periods.indexOf(slot.period)) / (rules.periods.length - 1)) * weights.heavy * 4;
    if (!c.teacher) continue;
    const tk = key(c.teacher, slot.day);
    teacherDays.set(tk, (teacherDays.get(tk) ?? 0) + 1);
    teacherCells.set(tk, new Set([...(teacherCells.get(tk) ?? []), slot.period]));
    if (c.restDay === slot.day) score += weights.preferences * 5;
    if (preferredTeachers.has(c.teacher) && !preferred.has(key(c.teacher, slot.day, slot.period))) score += weights.preferences * 3;
  }
  subjectDays.forEach((n) => { if (n > 1) score += (n - 1) * weights.spread * 4; });
  teacherCells.forEach((cells, k) => {
    const nums = [...cells].sort((a, b) => a - b), first = nums[0], last = nums[nums.length - 1];
    if (first === undefined || last === undefined) return;
    score += rules.periods.filter((p) => p > first && p < last && !cells.has(p)).length * weights.gaps * 3;
  });
  const teachers = new Set(cards.map((c) => c.teacher).filter((x): x is string => Boolean(x)));
  teachers.forEach((teacher) => {
    const loads = rules.days.map((day) => teacherDays.get(key(teacher, day)) ?? 0);
    score += (Math.max(...loads) - Math.min(...loads)) * weights.fairness;
  });
  cards.filter((c) => (c.consecutive ?? 1) > 1).forEach((c) => {
    const cells = new Set(slots.filter((s) => s.card_id === c.id).map((s) => key(s.day, s.period)));
    const size = c.consecutive ?? 1;
    for (const slot of slots.filter((s) => s.card_id === c.id)) {
      if (cells.has(key(slot.day, slot.period - 1))) continue;
      let length = 0; while (cells.has(key(slot.day, slot.period + length))) length++;
      if (length % size) score += weights.doubles * 3;
    }
  });
  score += relationIssues(cards, slots, relations).filter((issue) => issue.strength === "preferred").reduce((sum, issue) => sum + weights.relations * Math.max(1, issue.weight ?? 1), 0);
  return score;
}

/** يوزع البطاقات مع إبقاء الحصص المثبتة، ويطبق الصلب ويوازن المرن وفق الأوزان. */
export function generateTimetable(cards: BuilderCard[], rules: BuilderRules, unavailable: Unavailable, locked: BuilderSlot[] = [], attempts = 30, relations: BuilderRelation[] = [], options: GeneratorOptions = {}): GenerationResult {
  const map = new Map(cards.map((c) => [c.id, c]));
  const validLocked = locked.filter((s) => map.has(s.card_id));
  const weights = { ...DEFAULT_GENERATOR_WEIGHTS, ...options.weights };
  const preferred = options.preferred ?? new Set<string>();
  const preferredTeachers = new Set([...preferred].map((k) => k.split("|")[0] ?? ""));
  const requiredDegree = new Map<string, number>();
  relations.filter((r) => r.strength === "required").forEach((r) => r.cardIds.forEach((id) => requiredDegree.set(id, (requiredDegree.get(id) ?? 0) + 1)));
  let best: GenerationResult | null = null;
  for (let a = 0; a < attempts; a++) {
    const rnd = seeded(a + 7 + (options.seedOffset ?? 0));
    const g = new Grid(map); validLocked.forEach((s) => g.add(s));
    const slots: BuilderSlot[] = validLocked.map((s) => ({ ...s, locked: s.locked ?? true }));
    const placedCount = new Map<string, number>(); validLocked.forEach((s) => placedCount.set(s.card_id, (placedCount.get(s.card_id) ?? 0) + 1));
    const tLoad = new Map<string, number>(); cards.forEach((c) => c.teacher && tLoad.set(c.teacher, (tLoad.get(c.teacher) ?? 0) + c.weekly));
    const queue: { card: BuilderCard; size: number }[] = [];
    cards.filter((c) => !options.targetIds || options.targetIds.has(c.id)).forEach((c) => { const size = options.softDoubles ? 1 : Math.max(1, c.consecutive ?? 1); for (let i = placedCount.get(c.id) ?? 0; i < c.weekly; i += size) queue.push({ card: c, size: Math.min(size, c.weekly - i) }); });
    queue.sort((x, y) => y.size - x.size || (requiredDegree.get(y.card.id) ?? 0) - (requiredDegree.get(x.card.id) ?? 0) || (tLoad.get(y.card.teacher ?? "") ?? 0) - (tLoad.get(x.card.teacher ?? "") ?? 0) + (rnd() - 0.5) * 6);
    const unplaced: string[] = [];
    for (const { card: c, size } of queue) {
      const cap = c.maxDaily ? c.maxDaily : rules.spreadSubjects ? Math.max(1, Math.ceil(c.weekly / rules.days.length)) : rules.periods.length;
      const cells: [number, number][] = [];
      rules.days.forEach((d) => rules.periods.forEach((p) => cells.push([d, p])));
      const tie = new Map(cells.map(([d, p]) => [key(d, p), rnd()]));
      let done = false;
      for (const tryCap of c.maxDaily ? [cap] : [cap, rules.periods.length]) {
        const valid = cells.filter(([d, p]) => {
          if (size === 1) return canPlace(g, c, d, p, rules, unavailable, tryCap) && canPlaceRelation(relations, c.id, { card_id: c.id, day: d, period: p }, slots);
          const trial = new Grid(map); slots.forEach((s) => trial.add(s));
          const trialSlots = [...slots];
          for (let i = 0; i < size; i++) {
            const candidate = { card_id: c.id, day: d, period: p + i };
            if (!rules.periods.includes(p + i) || !canPlace(trial, c, d, p + i, rules, unavailable, tryCap) || !canPlaceRelation(relations, c.id, candidate, trialSlots)) return false;
            trial.add(candidate); trialSlots.push(candidate);
          }
          return true;
        });
        const ranked = valid.map((cell) => ({ cell, score: placementSoftScore(g, c, cell[0], cell[1], size, rules, weights, preferred, preferredTeachers, relations, slots, options.softDoubles ?? false) + (tie.get(key(cell[0], cell[1])) ?? 0) * 0.01 })).sort((a, b) => a.score - b.score);
        const hit = ranked[0]?.cell;
        if (hit) { for (let i = 0; i < size; i++) { const s = { card_id: c.id, day: hit[0], period: hit[1] + i }; g.add(s); slots.push(s); } done = true; break; }
      }
      if (!done) for (let i = 0; i < size; i++) unplaced.push(c.id);
    }
    const softScore = generationSoftScore(cards, slots, rules, weights, preferred, relations);
    const requiredScore = relationScore(cards, slots, relations) - relationIssues(cards, slots, relations).filter((i) => i.strength === "preferred").reduce((sum, i) => sum + Math.max(1, i.weight ?? 1), 0);
    const score = unplaced.length * 1_000_000 + requiredScore * 10_000 + softScore;
    if (!best || score < best.score) best = { slots, unplaced, score, softScore };
    if (!unplaced.length && score === 0) break;
  }
  return best ?? { slots: [], unplaced: [], score: Number.MAX_SAFE_INTEGER, softScore: 0 };
}

export type UnplacedExplanation = { cardId: string; missing: number; reasons: string[] };
/** يشرح سبب تعذر كل بطاقة بعد أفضل محاولة، دون اقتراح خرق قيد صلب. */
export function explainUnplaced(cards: BuilderCard[], rules: BuilderRules, unavailable: Unavailable, slots: BuilderSlot[], unplaced: string[], relations: BuilderRelation[], softDoubles = false): UnplacedExplanation[] {
  const map = new Map(cards.map((c) => [c.id, c]));
  return [...new Set(unplaced)].map((cardId) => {
    const c = map.get(cardId);
    if (!c) return { cardId, missing: unplaced.filter((id) => id === cardId).length, reasons: ["البطاقة غير موجودة"] };
    const otherSlots = slots.filter((s) => s.card_id !== cardId);
    const g = new Grid(map); otherSlots.forEach((s) => g.add(s));
    const reasons = new Set<string>();
    for (const day of rules.days) for (const period of rules.periods) {
      const candidate = { card_id: cardId, day, period };
      const subjectIssue = subjectPlacementIssue(g.subjectCells, c.subject, c.section, day, period, rules.subjectConcurrency?.[c.subject]);
      if (subjectIssue) reasons.add(subjectIssue);
      if (canPlace(g, c, day, period, rules, unavailable, Math.max(1, c.maxDaily ?? rules.periods.length)) && canPlaceRelation(relations, cardId, candidate, otherSlots)) continue;
      if (groupsClash((g.section.get(key(c.section, day, period)) ?? []).map((x) => x.group), c.group ?? null)) reasons.add("الفصل أو المجموعة مشغول في كل الخانات الممكنة");
      const room = c.room;
      if (room && (g.rooms.get(key(room, day, period)) ?? 0) >= Math.max(1, rules.rooms?.[room] ?? 1)) reasons.add("القاعة ممتلئة أو تجاوزت سعتها");
      if (c.teacher && g.teacher.has(key(c.teacher, day, period))) reasons.add("المعلم لديه حصة أخرى في الوقت نفسه");
      if (c.teacher && unavailable.has(key(c.teacher, day, period))) reasons.add("المعلم غير متاح في الأوقات الممكنة");
      if (c.teacher && (g.tDay.get(key(c.teacher, day)) ?? 0) >= (c.teacherMaxDaily ?? rules.maxDaily)) reasons.add("بلغ المعلم حد الحصص اليومي");
      if (!canPlaceRelation(relations, cardId, candidate, otherSlots)) reasons.add("تمنعها علاقة إلزامية مع بطاقات أخرى");
    }
    if (!softDoubles && (c.consecutive ?? 1) > 1) reasons.add(`تحتاج إلى ${Math.max(1, c.consecutive ?? 1)} حصص متتالية متاحة`);
    if (!reasons.size) reasons.add("لم تكفِ الخانات المتبقية بعد تطبيق جميع القيود");
    return { cardId, missing: unplaced.filter((id) => id === cardId).length, reasons: [...reasons] };
  });
}

/** اختبار الجدول: التعارضات الحرجة والتحذيرات والنقص/الزيادة مع موقع الخلية. */
export function testTimetable(cards: BuilderCard[], slots: BuilderSlot[], rules: BuilderRules, unavailable: Unavailable, names: { card: (id: string) => string } = { card: (id) => id }, relations: BuilderRelation[] = []) {
  const map = new Map(cards.map((c) => [c.id, c]));
  const out: Conflict[] = [];
  const subjectCells = new Map<string, SubjectCell>();
  const t = new Map<string, string>(), s = new Map<string, { id: string; group: string | null }[]>(), count = new Map<string, number>();
  const daily = new Map<string, { n: number; cap: number; cardId: string; day: number }>();
  const subjectDaily = new Map<string, { n: number; cap: number; cardId: string; day: number }>();
  const roomUse = new Map<string, { ids: string[]; day: number; period: number; room: string }>();
  for (const sl of slots) {
    const original = map.get(sl.card_id); if (!original) continue;
    const c = { ...original, teacher: sl.tt_teacher_id ?? original.teacher };
    addSubjectCell(subjectCells, c.subject, c.section, c.id, sl.day, sl.period);
    count.set(c.id, (count.get(c.id) ?? 0) + 1);
    if ((c.avoidFirst && sl.period === rules.periods[0]) || (c.avoidAfterBreak && rules.afterBreak?.includes(sl.period))) out.push({ kind: "undesirable", cardId: c.id, day: sl.day, period: sl.period, message: `${names.card(c.id)}: موقع غير مفضل ${sl.period === rules.periods[0] ? "في الحصة الأولى" : "بعد الفسحة مباشرة"}` });
    const sk = key(c.section, sl.day, sl.period);
    const occ = s.get(sk) ?? [];
    const hit = occ.find((o) => groupsClash([o.group], c.group ?? null));
    if (hit) out.push({ kind: "section", cardId: c.id, relatedCardId: hit.id, day: sl.day, period: sl.period, message: `تعارض فصل أو مجموعات: ${names.card(c.id)} مع ${names.card(hit.id)}` });
    s.set(sk, [...occ, { id: c.id, group: c.group ?? null }]);
    const room = sl.room_id ?? c.room;
    if (room) {
      const rk = key(room, sl.day, sl.period), use = roomUse.get(rk) ?? { ids: [], day: sl.day, period: sl.period, room };
      use.ids.push(c.id); roomUse.set(rk, use);
    }
    const sd = key(c.section, c.subject, sl.day), sub = subjectDaily.get(sd) ?? { n: 0, cap: Math.max(1, c.maxDaily ?? rules.periods.length), cardId: c.id, day: sl.day };
    sub.n++; subjectDaily.set(sd, sub);
    if (!c.teacher) continue;
    const tk = key(c.teacher, sl.day, sl.period);
    if (t.has(tk)) out.push({ kind: "teacher", cardId: c.id, relatedCardId: t.get(tk) ?? "", day: sl.day, period: sl.period, message: `المعلم مسند لفصلين في الوقت نفسه: ${names.card(c.id)} مع ${names.card(t.get(tk) ?? "")}` }); else t.set(tk, c.id);
    if (unavailable.has(tk)) out.push({ kind: "unavailable", cardId: c.id, day: sl.day, period: sl.period, message: `${names.card(c.id)} في وقت غير متاح للمعلم` });
    const dk = key(c.teacher, sl.day), item = daily.get(dk) ?? { n: 0, cap: rules.teachers?.[c.teacher]?.maxDaily ?? c.teacherMaxDaily ?? rules.maxDaily, cardId: c.id, day: sl.day };
    item.n++; item.cap = Math.min(item.cap, rules.teachers?.[c.teacher]?.maxDaily ?? c.teacherMaxDaily ?? rules.maxDaily); daily.set(dk, item);
  }
  roomUse.forEach((use, k) => {
    const room = k.split("|")[0] ?? "", cap = Math.max(1, rules.rooms?.[room] ?? 1);
    if (use.ids.length > cap) out.push({ kind: "room", cardId: use.ids[use.ids.length - 1] ?? "", day: use.day, period: use.period, message: `القاعة مزدوجة فوق سعتها (${use.ids.length}/${cap}): ${use.ids.map(names.card).join(" مع ")}` });
  });
  daily.forEach((v) => { if (v.n > v.cap) out.push({ kind: "daily", cardId: v.cardId, day: v.day, message: `معلم تجاوز الحد اليومي (${v.n}/${v.cap} حصص) في اليوم ${v.day + 1}` }); });
  subjectDaily.forEach((v) => { if (v.n > v.cap) out.push({ kind: "subject_daily", cardId: v.cardId, day: v.day, message: `${names.card(v.cardId)}: تكرار المادة ${v.n} مرات فوق الحد اليومي ${v.cap}` }); });
  const tCells = new Set(t.keys()), seen = new Set<string>();
  tCells.forEach((k) => {
    const [tid, d, p] = k.split("|"); if (!tid || !d || !p) return;
    if (tCells.has(key(tid, d, Number(p) - 1)) || seen.has(tid + d)) return;
    let n = 0; while (tCells.has(key(tid, d, Number(p) + n))) n++;
    const first = slots.find((sl) => (sl.tt_teacher_id ?? map.get(sl.card_id)?.teacher) === tid && sl.day === Number(d) && sl.period === Number(p));
    const cap = rules.teachers?.[tid]?.maxConsecutive ?? Math.min(rules.maxConsecutive, ...cards.filter((c) => c.teacher === tid).map((c) => c.teacherMaxConsecutive ?? rules.maxConsecutive));
    if (n > cap) { seen.add(tid + d); out.push({ kind: "consecutive", cardId: first?.card_id ?? "", day: Number(d), period: Number(p), message: `معلم لديه ${n} حصص متتالية فوق الحد ${cap} في اليوم ${Number(d) + 1}` }); }
  });
  const byTeacherDay = new Map<string, BuilderSlot[]>();
  slots.forEach((sl) => { const c = map.get(sl.card_id); if (!c?.teacher) return; const k = key(sl.tt_teacher_id ?? c.teacher, sl.day); byTeacherDay.set(k, [...(byTeacherDay.get(k) ?? []), sl]); });
  byTeacherDay.forEach((rows, k) => {
    const row = rows[0], c = map.get(row?.card_id ?? ""); if (!c || !row) return;
    const maxGaps = rules.teachers?.[row.tt_teacher_id ?? c.teacher ?? ""]?.maxGaps ?? c.teacherMaxGaps; if (maxGaps == null) return;
    const nums = rows.map((r) => r.period).sort((a, b) => a - b), first = nums[0], last = nums[nums.length - 1];
    if (first === undefined || last === undefined) return;
    const gaps = rules.periods.filter((p) => p > first && p < last && !nums.includes(p)).length;
    if (gaps > maxGaps) out.push({ kind: "gaps", cardId: row.card_id, day: row.day, period: first, message: `${names.card(c.id)}: ${gaps} حصص فارغة للمعلم فوق الحد ${maxGaps}` });
  });
  cards.forEach((c) => {
    const n = count.get(c.id) ?? 0;
    if (n < c.weekly) out.push({ kind: "unplaced", cardId: c.id, message: `نقص: ${names.card(c.id)} موزع ${n} من ${c.weekly}` });
    if (n > c.weekly) out.push({ kind: "quota", cardId: c.id, message: `زيادة: ${names.card(c.id)} موزع ${n} من ${c.weekly}` });
  });
  cards.filter((c) => (c.consecutive ?? 1) > 1 && count.get(c.id) === c.weekly).forEach((c) => {
    const size = c.consecutive ?? 1;
    const cells = new Set(slots.filter((s) => s.card_id === c.id).map((s) => key(s.day, s.period)));
    const runs: number[] = [];
    for (const s of slots.filter((s) => s.card_id === c.id)) {
      if (cells.has(key(s.day, s.period - 1))) continue;
      let length = 0; while (cells.has(key(s.day, s.period + length))) length++;
      const remainder = length % size; if (remainder) runs.push(remainder);
    }
    const first = slots.find((s) => s.card_id === c.id);
    const remainder = c.weekly % size;
    if (runs.length !== (remainder ? 1 : 0) || (remainder && runs[0] !== remainder)) out.push({ kind: "consecutive", cardId: c.id, ...(first ? { day: first.day, period: first.period } : {}), message: `${names.card(c.id)}: يلزم تجميع الحصص في مجموعات من ${size} حصص متتالية` });
  });
  out.push(...subjectConcurrencyIssues(subjectCells, rules.subjectConcurrency));
  out.push(...relationIssues(cards, slots, relations, names));
  return out;
}
