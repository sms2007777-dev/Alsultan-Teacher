import type { WState } from "@/components/results-wizard";
import { baseGrade, gradeRank } from "@/lib/grade-order";
export function successGrade(g: string) { const rank=gradeRank(g); const stage=/متوسط/.test(g)?'المتوسط':/ثانوي/.test(g)?'الثانوي':'الابتدائي'; const words=['الأول','الثاني','الثالث','الرابع','الخامس','السادس']; return rank<=6 ? `${words[rank-1]} ${stage}` : baseGrade(g); }
export function successSection(s: string) { const parts=s.split('/').map(v=>v.trim()); const last=parts.at(-1) ?? ''; return !last || last==='الفصل' ? 'الكل' : last; }
export type SuccessAnalysis = { id?: string; title?: string; subject: string; grade: string; section: string; max_score: number; exam_type: string; exam_date?: string | null; created_at?: string; students: { name: string; score: number | null; unclear?: boolean }[]; wizard?: WState };
export type SuccessPoint = { aid: string; label: string; date: string; dated: boolean; score: number; max: number; pct: number; slot: string };
export type SuccessTrack = { key: string; name: string; subject: string; grade: string; section: string; year: string; term: string; points: SuccessPoint[]; ambiguous: boolean };
export function successTracks(list: SuccessAnalysis[]): SuccessTrack[] {
  const tracks = new Map<string, SuccessTrack>();
  for (const a of list) {
    const w = a.wizard; const max = Number(w?.set.max ?? a.max_score);
    if (!a.id || !Number.isFinite(max) || max <= 0) continue;
    const rows = w?.classes ? w.classes.slice(0, w.set.count).flatMap((c) => c.st.map((s) => ({ name: s.n, section: c.name, scores: w.set.mode === "compare" ? [s.a, s.b] : [s.a], unclear: false }))) : a.students.map((s) => ({ name: s.name, section: a.section, scores: [s.score], unclear: s.unclear ?? false }));
    const seen = new Set<string>();
    for (const row of rows) {
      const name = row.name.trim().replace(/\s+/g, " "); if (!name) continue;
      const context = { name, subject: a.subject, grade: successGrade(a.grade), section: successSection(row.section.trim()), year: w?.info.year ?? "", term: w?.info.term ?? "" };
      const key = JSON.stringify(context); const t = tracks.get(key) ?? { ...context, key, points: [], ambiguous: false };
      if (seen.has(key)) t.ambiguous = true; seen.add(key);
      row.scores.forEach((score, i) => {
        if (row.unclear || typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > max) return;
        t.points.push({ aid: a.id ?? "", label: row.scores.length === 2 ? (i === 0 ? w?.set.t1 : w?.set.t2) || a.exam_type : a.exam_type || a.title || "اختبار", date: a.exam_date || a.created_at || "", dated: Boolean(a.exam_date), score, max, pct: score / max * 100, slot: `${a.id}-${i}` });
      }); tracks.set(key, t);
    }
  }
  return [...tracks.values()].map((t) => ({ ...t, points: t.points.sort((a, b) => a.date.localeCompare(b.date) || a.slot.localeCompare(b.slot)) }));
}
export function excellenceRows(tracks: SuccessTrack[], analysisIds: string[], deficit = 5, count?: number) {
  if (!analysisIds.length || !Number.isFinite(deficit) || deficit < 0) return [];
  const rows = tracks.flatMap((t) => {
    const points = t.points.filter((p) => analysisIds.includes(p.aid));
    if (t.ambiguous || !analysisIds.every((id) => points.some((p) => p.aid === id))) return [];
    const score = points.reduce((v, p) => v + p.score, 0); const max = points.reduce((v, p) => v + p.max, 0); const missing = Math.round((max - score) * 1000) / 1000;
    return missing <= deficit ? [{ ...t, score, max, missing, pct: score / max * 100 }] : [];
  }).sort((a, b) => a.missing - b.missing || b.pct - a.pct || a.name.localeCompare(b.name, "ar"));
  return typeof count === "number" ? rows.slice(0, Math.max(0, Math.floor(count))) : rows;
}
export function quickExcellenceRows(tracks: SuccessTrack[], mode: 'latest' | 'period' | 'total', period: string, deficit = 5, count?: number) {
  const rows = tracks.flatMap(t => {
    const available = mode === 'period' ? t.points.filter(p => p.label === period) : t.points;
    const points = mode === 'total' ? available : available.slice(-1);
    if (t.ambiguous || !points.length) return [];
    const score = points.reduce((n,p) => n+p.score,0), max = points.reduce((n,p) => n+p.max,0);
    const missing = Math.round((max-score)*1000)/1000;
    return missing <= deficit ? [{ ...t, points, score, max, missing, pct: score/max*100 }] : [];
  }).sort((a,b) => a.missing-b.missing || b.pct-a.pct || a.name.localeCompare(b.name,'ar'));
  return count === undefined ? rows : rows.slice(0,Math.max(0,Math.floor(count)));
}