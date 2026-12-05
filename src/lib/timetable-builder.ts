/** محرك توزيع بطاقات الحصص على الجدول — منطق خالص قابل للاختبار. */
export type BuilderCard = { id: string; teacher: string | null; section: string; subject: string; weekly: number; maxDaily?: number; group?: string | null; consecutive?: number };
export type BuilderSlot = { card_id: string; day: number; period: number; locked?: boolean };
export type BuilderRules = { days: number[]; periods: number[]; maxDaily: number; maxConsecutive: number; spreadSubjects: boolean };
export type Unavailable = Set<string>; // `${teacher}|${day}|${period}`
export type Conflict = { kind: "teacher" | "section" | "unavailable" | "daily" | "consecutive" | "unplaced"; message: string; cardId?: string };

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
  teacher = new Map<string, string>(); section = new Map<string, { id: string; group: string | null }[]>();
  tDay = new Map<string, number>(); subDay = new Map<string, number>(); tCells = new Set<string>();
  constructor(private cards: Map<string, BuilderCard>) {}
  add(s: BuilderSlot) {
    const c = this.cards.get(s.card_id); if (!c) return;
    if (c.teacher) { this.teacher.set(key(c.teacher, s.day, s.period), c.id); this.tCells.add(key(c.teacher, s.day, s.period)); this.tDay.set(key(c.teacher, s.day), (this.tDay.get(key(c.teacher, s.day)) ?? 0) + 1); }
    const sk = key(c.section, s.day, s.period); this.section.set(sk, [...(this.section.get(sk) ?? []), { id: c.id, group: c.group ?? null }]);
    this.subDay.set(key(c.section, c.subject, s.day), (this.subDay.get(key(c.section, c.subject, s.day)) ?? 0) + 1);
  }
  run(teacher: string, day: number, period: number) {
    let n = 1;
    for (let p = period - 1; this.tCells.has(key(teacher, day, p)); p--) n++;
    for (let p = period + 1; this.tCells.has(key(teacher, day, p)); p++) n++;
    return n;
  }
}

export function canPlace(g: Grid, c: BuilderCard, day: number, period: number, rules: BuilderRules, unavailable: Unavailable, subjectCap: number) {
  if (groupsClash((g.section.get(key(c.section, day, period)) ?? []).map((x) => x.group), c.group ?? null)) return false;
  if ((g.subDay.get(key(c.section, c.subject, day)) ?? 0) >= subjectCap) return false;
  if (!c.teacher) return true;
  if (g.teacher.has(key(c.teacher, day, period))) return false;
  if (unavailable.has(key(c.teacher, day, period))) return false;
  if ((g.tDay.get(key(c.teacher, day)) ?? 0) >= rules.maxDaily) return false;
  return g.run(c.teacher, day, period) <= rules.maxConsecutive;
}

/** يوزع البطاقات مع إبقاء الحصص المثبتة، ويجرب عدة محاولات ويعيد أفضلها. */
export function generateTimetable(cards: BuilderCard[], rules: BuilderRules, unavailable: Unavailable, locked: BuilderSlot[] = [], attempts = 30) {
  const map = new Map(cards.map((c) => [c.id, c]));
  const validLocked = locked.filter((s) => map.has(s.card_id));
  let best: { slots: BuilderSlot[]; unplaced: string[] } | null = null;
  for (let a = 0; a < attempts; a++) {
    const rnd = seeded(a + 7);
    const g = new Grid(map); validLocked.forEach((s) => g.add(s));
    const slots: BuilderSlot[] = validLocked.map((s) => ({ ...s, locked: true }));
    const placedCount = new Map<string, number>(); validLocked.forEach((s) => placedCount.set(s.card_id, (placedCount.get(s.card_id) ?? 0) + 1));
    const tLoad = new Map<string, number>(); cards.forEach((c) => c.teacher && tLoad.set(c.teacher, (tLoad.get(c.teacher) ?? 0) + c.weekly));
    const queue: { card: BuilderCard; size: number }[] = [];
    cards.forEach((c) => { const size = Math.max(1, c.consecutive ?? 1); for (let i = placedCount.get(c.id) ?? 0; i < c.weekly; i += size) queue.push({ card: c, size: Math.min(size, c.weekly - i) }); });
    queue.sort((x, y) => y.size - x.size || (tLoad.get(y.card.teacher ?? "") ?? 0) - (tLoad.get(x.card.teacher ?? "") ?? 0) + (rnd() - 0.5) * 6);
    const unplaced: string[] = [];
    for (const { card: c, size } of queue) {
      const cap = c.maxDaily ? c.maxDaily : rules.spreadSubjects ? Math.max(1, Math.ceil(c.weekly / rules.days.length)) : rules.periods.length;
      const cells: [number, number][] = [];
      rules.days.forEach((d) => rules.periods.forEach((p) => cells.push([d, p])));
      cells.sort(() => rnd() - 0.5);
      let done = false;
      for (const tryCap of c.maxDaily ? [cap] : [cap, rules.periods.length]) {
        const hit = cells.find(([d, p]) => {
          if (size === 1) return canPlace(g, c, d, p, rules, unavailable, tryCap);
          const trial = new Grid(map); slots.forEach((s) => trial.add(s));
          for (let i = 0; i < size; i++) {
            if (!rules.periods.includes(p + i) || !canPlace(trial, c, d, p + i, rules, unavailable, tryCap)) return false;
            trial.add({ card_id: c.id, day: d, period: p + i });
          }
          return true;
        });
        if (hit) { for (let i = 0; i < size; i++) { const s = { card_id: c.id, day: hit[0], period: hit[1] + i }; g.add(s); slots.push(s); } done = true; break; }
      }
      if (!done) for (let i = 0; i < size; i++) unplaced.push(c.id);
    }
    if (!best || unplaced.length < best.unplaced.length) best = { slots, unplaced };
    if (!unplaced.length) break;
  }
  return best ?? { slots: [], unplaced: [] };
}

/** اختبار الجدول: التعارضات والقيود والبطاقات الناقصة. */
export function testTimetable(cards: BuilderCard[], slots: BuilderSlot[], rules: BuilderRules, unavailable: Unavailable, names: { card: (id: string) => string } = { card: (id) => id }) {
  const map = new Map(cards.map((c) => [c.id, c]));
  const out: Conflict[] = [];
  const t = new Map<string, string>(), s = new Map<string, { id: string; group: string | null }[]>(), daily = new Map<string, number>(), count = new Map<string, number>();
  for (const sl of slots) {
    const c = map.get(sl.card_id); if (!c) continue;
    count.set(c.id, (count.get(c.id) ?? 0) + 1);
    const sk = key(c.section, sl.day, sl.period);
    const occ = s.get(sk) ?? [];
    const hit = occ.find((o) => groupsClash([o.group], c.group ?? null));
    if (hit) out.push({ kind: "section", cardId: c.id, message: `تعارض فصل: ${names.card(c.id)} مع ${names.card(hit.id)}` });
    s.set(sk, [...occ, { id: c.id, group: c.group ?? null }]);
    if (!c.teacher) continue;
    const tk = key(c.teacher, sl.day, sl.period);
    if (t.has(tk)) out.push({ kind: "teacher", cardId: c.id, message: `تعارض معلم: ${names.card(c.id)} مع ${names.card(t.get(tk) ?? "")}` }); else t.set(tk, c.id);
    if (unavailable.has(tk)) out.push({ kind: "unavailable", cardId: c.id, message: `${names.card(c.id)} في وقت غير متاح للمعلم` });
    daily.set(key(c.teacher, sl.day), (daily.get(key(c.teacher, sl.day)) ?? 0) + 1);
  }
  daily.forEach((n, k) => { if (n > rules.maxDaily) out.push({ kind: "daily", message: `معلم تجاوز الحد اليومي (${n} حصص) في اليوم ${Number(k.split("|")[1]) + 1}` }); });
  const tCells = new Set(t.keys()), seen = new Set<string>();
  tCells.forEach((k) => {
    const [tid, d, p] = k.split("|"); if (!tid) return;
    if (tCells.has(key(tid, d ?? "", Number(p) - 1)) || seen.has(tid + d)) return;
    let n = 0; while (tCells.has(key(tid, d ?? "", Number(p) + n))) n++;
    if (n > rules.maxConsecutive) { seen.add(tid + d); out.push({ kind: "consecutive", message: `معلم لديه ${n} حصص متتالية في اليوم ${Number(d) + 1}` }); }
  });
  cards.forEach((c) => { const n = count.get(c.id) ?? 0; if (n < c.weekly) out.push({ kind: "unplaced", cardId: c.id, message: `${names.card(c.id)}: موزع ${n} من ${c.weekly}` }); });
  cards.filter((c) => (c.consecutive ?? 1) > 1 && count.get(c.id) === c.weekly).forEach((c) => {
    const size = c.consecutive ?? 1;
    const cells = new Set(slots.filter((s) => s.card_id === c.id).map((s) => key(s.day, s.period)));
    const runs: number[] = [];
    for (const s of slots.filter((s) => s.card_id === c.id)) {
      if (cells.has(key(s.day, s.period - 1))) continue;
      let length = 0; while (cells.has(key(s.day, s.period + length))) length++;
      const remainder = length % size; if (remainder) runs.push(remainder);
    }
    const remainder = c.weekly % size;
    if (runs.length !== (remainder ? 1 : 0) || (remainder && runs[0] !== remainder)) out.push({ kind: "consecutive", cardId: c.id, message: `${names.card(c.id)}: يلزم تجميع الحصص في مجموعات من ${size} حصص متتالية` });
  });
  return out;
}
