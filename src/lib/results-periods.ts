import { buildResults, explicitPeriod, type AnalysisLike, type PeriodKey } from "@/lib/results-progress";
import { supportCeiling } from "@/lib/individual-plans";

export type AssessmentKind = "exam" | "continuous";
export type PeriodInfo = { year: string; term: string; period: PeriodKey; assessment: AssessmentKind };
export function periodInfo(a: AnalysisLike): PeriodInfo {
  const w = a.wizard;
  return {
    year: String(w?.info?.year ?? "").trim(), term: String(w?.info?.term ?? "").trim(),
    period: w?.info?.period || explicitPeriod(`${a.exam_type} ${a.title ?? ""}`) || "other",
    assessment: w?.set?.assessment ?? (a.max_score === 60 || a.max_score === 40 ? "exam" : "continuous"),
  };
}
export type WeightedResult = {
  key: string; name: string; subject: string; grade: string; cls: string; year: string; term: string;
  score: number | null; max: number; pass: number; complete: boolean; missing: string[];
  need: "remedial" | "support" | "none" | "pending"; sourceIds: string[];
};
/** Missing periods are never silently treated as zero; a final total is not added twice. */
export function weightedResults(list: AnalysisLike[]): WeightedResult[] {
  const records = buildResults(list);
  const analyses = new Map(list.map((a) => [a.id ?? "", a]));
  const groups = new Map<string, typeof records>();
  for (const r of records) {
    const info = periodInfo(analyses.get(r.aid) ?? { subject: r.subject, grade: r.grade, section: r.cls, exam_type: r.type, max_score: r.max, thresholds: {}, students: [] });
    if (r.period === "other" || !info.year || !info.term) continue;
    const key = [r.key, r.subject, r.grade, r.cls, info.year, info.term].join("|");
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.entries()].flatMap(([key, rows]) => {
    const by = new Map<PeriodKey, (typeof rows)[number]>();
    [...rows].sort((a, b) => a.date.localeCompare(b.date)).forEach((r) => by.set(r.period, r));
    const first = by.get("p1"), second = by.get("p2"), final = by.get("final");
    const anchor = second ?? first ?? final;
    if (!anchor) return [];
    const info = periodInfo(analyses.get(anchor.aid) ?? list[0] ?? { subject: "", grade: "", section: "", exam_type: "", max_score: 100, thresholds: {}, students: [] });
    const exam = info.assessment === "exam";
    const missing = [!first && "الفترة الأولى", !second && "الفترة الثانية"].filter((x): x is string => Boolean(x));
    const max = exam && !final ? 60 : 100;
    const pass = max === 60 ? 35 : (final?.pass ?? anchor.pass) / (final?.max ?? anchor.max) * max;
    let score: number | null = null;
    if (!missing.length && first && second) {
      const average = (first.pct + second.pct) / 2;
      score = exam ? average * 0.6 : average;
      if (exam && final) score = final.max === 100 ? final.score : score + final.pct * 0.4;
    }
    if (score != null) score = Math.round(score * 10000) / 10000;
    const need = score == null ? "pending" : score < pass ? "remedial" : score <= supportCeiling(max, pass) ? "support" : "none";
    return [{ key, name: anchor.name, subject: anchor.subject, grade: anchor.grade, cls: anchor.cls, year: info.year, term: info.term, score, max, pass, complete: score != null, missing, need, sourceIds: [...by.values()].map((r) => r.aid) }];
  });
}

export function weightedForAnalysis(list: AnalysisLike[], current: AnalysisLike) {
  const id = current.id ?? "current-draft";
  return weightedResults([...list.filter((a) => a.id !== id), { ...current, id, created_at: new Date().toISOString() }]).filter((r) => r.sourceIds.includes(id));
}