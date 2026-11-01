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
}export type WholeSubject = { subject: string; score: number; max: number; missing: number; aid: string };
export type WholeStar = { key: string; name: string; grade: string; section: string; year: string; term: string; subjects: WholeSubject[]; expected: string[]; score: number; max: number; missing: number; pct: number; aid: string };
/** Real excellence: one row per student across ALL subjects of their class; total deficit summed over every subject; a missing subject result disqualifies. */
export function wholeStudentExcellence(tracks: SuccessTrack[], mode: 'latest' | 'period' | 'total', period: string, deficit = 5): WholeStar[] {
  const classKey = (t: SuccessTrack) => JSON.stringify([successGrade(t.grade), successSection(t.section), t.year, t.term]);
  const classSubjects = new Map<string, Set<string>>(); const students = new Map<string, SuccessTrack[]>();
  for (const t of tracks) {
    const ck = classKey(t); (classSubjects.get(ck) ?? classSubjects.set(ck, new Set()).get(ck)!).add(t.subject);
    const sk = JSON.stringify([ck, t.name]); (students.get(sk) ?? students.set(sk, []).get(sk)!).push(t);
  }
  const out: WholeStar[] = [];
  for (const [sk, list] of students) {
    const t0 = list[0]; if (!t0) continue; const expected = [...(classSubjects.get(classKey(t0)) ?? [])].sort((a, b) => a.localeCompare(b, 'ar'));
    if (list.some(t => t.ambiguous)) continue;
    const subjects: WholeSubject[] = [];
    for (const t of list) {
      const available = mode === 'period' ? t.points.filter(p => p.label === period) : t.points;
      const pts = mode === 'total' ? available : available.slice(-1);
      if (!pts.length) continue;
      const score = pts.reduce((n, p) => n + p.score, 0), max = pts.reduce((n, p) => n + p.max, 0);
      subjects.push({ subject: t.subject, score, max, missing: Math.round((max - score) * 1000) / 1000, aid: pts.at(-1)!.aid });
    }
    if (!expected.length || !expected.every(s => subjects.some(x => x.subject === s))) continue;
    const score = subjects.reduce((n, s) => n + s.score, 0), max = subjects.reduce((n, s) => n + s.max, 0);
    const missing = Math.round((max - score) * 1000) / 1000;
    if (max <= 0 || missing > deficit) continue;
    out.push({ key: sk, name: t0.name, grade: t0.grade, section: t0.section, year: t0.year, term: t0.term, subjects: subjects.sort((a, b) => a.subject.localeCompare(b.subject, 'ar')), expected, score, max, missing, pct: score / max * 100, aid: subjects[0]?.aid ?? "" });
  }
  return out.sort((a, b) => a.missing - b.missing || b.pct - a.pct || a.name.localeCompare(b.name, 'ar'));
}
