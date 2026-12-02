export type GradingType = "books" | "notebooks" | "both";
export type GradingResult = "committed" | "partial" | "not";
export type GradingVisit = { id: string; teacher_id: string; visit_date: string; follow_type: GradingType; result: GradingResult; notes: string; feedback: string; photos: string[]; observer_name: string; created_at: string };

export const GRADING_TYPES: Record<GradingType, string> = { books: "الكتب الدراسية", notebooks: "دفاتر الواجبات", both: "الكتب والدفاتر" };
export const GRADING_RESULTS: Record<GradingResult, { label: string; cls: string; score: number }> = {
  committed: { label: "ملتزم بالتصحيح", cls: "border-status/50 bg-status/15 text-status", score: 1 },
  partial: { label: "ملتزم جزئياً", cls: "border-gold/50 bg-gold/15 text-gold", score: 0.5 },
  not: { label: "غير ملتزم بالتصحيح", cls: "border-destructive/50 bg-destructive/10 text-destructive", score: 0 },
};

/** Latest visit per teacher (by visit date, then creation time). */
export function latestByTeacher(visits: GradingVisit[]): Map<string, GradingVisit> {
  const m = new Map<string, GradingVisit>();
  for (const v of visits) {
    const cur = m.get(v.teacher_id);
    if (!cur || v.visit_date > cur.visit_date || (v.visit_date === cur.visit_date && v.created_at > cur.created_at)) m.set(v.teacher_id, v);
  }
  return m;
}

/** Percentage fully committed; partial commitment remains a separate status. */
export function commitmentPct(visits: Pick<GradingVisit, "result">[]): number | null {
  if (!visits.length) return null;
  return Math.round(visits.filter((v) => v.result === "committed").length / visits.length * 100);
}

/** School summary based on each teacher's latest visit; a teacher needs follow-up when the latest result is not full commitment. */
export function gradingSummary(teacherIds: string[], visits: GradingVisit[]) {
  const ids = new Set(teacherIds);
  const latest = latestByTeacher(visits.filter((v) => ids.has(v.teacher_id)));
  const last = [...latest.values()];
  const count = (r: GradingResult) => last.filter((v) => v.result === r).length;
  return {
    total: ids.size, followed: latest.size, remaining: ids.size - latest.size,
    committed: count("committed"), partial: count("partial"), not: count("not"),
    pct: commitmentPct(last),
    needsFollowup: last.filter((v) => v.result !== "committed").map((v) => v.teacher_id),
    latest,
  };
}

/** Change between a teacher's two most recent visits: +1 improved, -1 declined, 0 same, null if fewer than two. */
export function trend(visits: GradingVisit[]): -1 | 0 | 1 | null {
  const s = [...visits].sort((a, b) => (b.visit_date + b.created_at).localeCompare(a.visit_date + a.created_at));
  const first = s[0]; const previous = s[1];
  if (!first || !previous) return null;
  const d = GRADING_RESULTS[first.result].score - GRADING_RESULTS[previous.result].score;
  return d > 0 ? 1 : d < 0 ? -1 : 0;
}
