import { buildResults, type AnalysisLike } from './results-progress';
import { weightedAverage, overallRating, type PerfScores } from './teacher-performance';
export type LinkAnalysis = AnalysisLike & { teacher_ids?: string[]; exam_date?: string | null };
export type ResultGroup = { subject: string; grade: string; section: string; exam: string; date: string; count: number; missing: number; average: number | null; success: number | null; max: number; shared: boolean };
export type ProgressGroup = { subject: string; grade: string; section: string; before: string; after: string; count: number; change: number; improved: number; declined: number };
export type ImpactGroup = { title: string; subject: string; sessions: number; total: number; measured: number; improved: number; gain: number | null };
export type LinkData = { groups: ResultGroup[]; progress: ProgressGroup[]; impact: ImpactGroup[]; visits: { date: string; subject: string; grade: string; percent: number | null }[]; reviews: { period: string; status: string; average: number | null; rating: string }[]; sourceIds: string[]; warnings: string[] };
const normalizeYear = (v: unknown) => String(v ?? '').replace(/[^0-9٠-٩]/g, '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export function buildTeacherResultLink({ analyses, teacherId, year, term, visits, reviews }: { analyses: LinkAnalysis[]; teacherId: string; year: string; term: string; visits: { teacher_id: string; visit_date: string; subject: string; grade: string; total: number; max_total: number; info?: Record<string, unknown> }[]; reviews: { teacher_id: string; academic_year: string; period: string; status: string; scores: PerfScores }[] }): LinkData {
  const warnings = new Set<string>();
  const sources = analyses.filter(a => {
    const y = normalizeYear(a.wizard?.info?.year);
    if (!y) { warnings.add('استُبعدت نتائج غير محددة العام الدراسي.'); return false; }
    return y === normalizeYear(year) && (!term || String(a.wizard?.info?.term ?? '') === term) && a.teacher_ids?.includes(teacherId);
  });
  const groups: ResultGroup[] = [], progress: ProgressGroup[] = [], impact: ImpactGroup[] = [];
  const cohorts = new Map<string, { date: string; label: string; scores: Map<string, number>; subject: string; grade: string; section: string }[]>();
  for (const a of sources) {
    const rs = buildResults([a]).filter(r => r.score >= 0 && r.score <= r.max);
    const classes = [...new Set(rs.map(r => r.cls))];
    const shared = (a.teacher_ids?.length ?? 0) > 1;
    if (shared) warnings.add('نتائج مشتركة بين عدة معلمين معروضة بوصفها مشتركة، ولم تُنسب نسب التقدم لمعلم منفرد.');
    for (const cls of classes) {
      const rows = rs.filter(r => r.cls === cls), first = rows[0]; if (!first) continue;
      const rawClass = a.wizard?.classes?.find((c: { name: string }) => c.name === cls);
      const total = rawClass ? rawClass.st?.length ?? rows.length : a.students.length;
      const date = a.exam_date || a.created_at?.slice(0, 10) || '';
      groups.push({ subject: a.subject, grade: a.grade, section: cls || a.section, exam: a.exam_type, date, count: rows.length, missing: Math.max(0, total - rows.length), average: rows.reduce((s, r) => s + r.pct, 0) / rows.length, success: rows.filter(r => !r.fail).length / rows.length * 100, max: first.max, shared });
      const key = [a.subject, a.grade, cls || a.section, a.wizard?.info?.term ?? '', a.exam_type].join('|');
      const scores = new Map<string, number>(); const duplicate = new Set<string>();
      for (const r of rows) { if (scores.has(r.key)) duplicate.add(r.key); scores.set(r.key, r.pct); }
      duplicate.forEach(k => scores.delete(k));
      if (duplicate.size) warnings.add('استُبعدت الأسماء المتكررة داخل الفصل من مقارنة التقدم منعًا للربط الخاطئ.');
      if (!shared && date) cohorts.set(key, [...(cohorts.get(key) ?? []), { date, label: a.title || a.exam_type, scores, subject: a.subject, grade: a.grade, section: cls || a.section }]);
      if (a.wizard?.set?.mode === 'compare' && rawClass && !shared) {
        const paired = (rawClass.st ?? []).filter((s: { a?: number; b?: number }) => num(s.a) && num(s.b) && s.a >= 0 && s.a <= first.max && s.b >= 0 && s.b <= first.max);
        if (paired.length) progress.push({ subject: a.subject, grade: a.grade, section: cls, before: 'القياس الأول', after: 'القياس الثاني', count: paired.length, change: paired.reduce((s: number, r: { a: number; b: number }) => s + (r.b - r.a) / first.max * 100, 0) / paired.length, improved: paired.filter((r: { a: number; b: number }) => r.b > r.a).length, declined: paired.filter((r: { a: number; b: number }) => r.b < r.a).length });
      }
    }
    for (const p of a.wizard?.plans ?? []) {
      if (!['rem', 'sup'].includes(p.type)) continue;
      const sessions = Array.isArray(p.sessions) ? p.sessions.length : 0;
      const names = Array.isArray(p.students) ? p.students : [];
      const max = Number(a.wizard?.set?.max ?? a.max_score);
      const beforeRows = a.wizard?.classes?.flatMap((c: { st: { n: string; a?: number; b?: number }[] }) => c.st ?? []) ?? a.students.map(s => ({ n: s.name, a: s.score }));
      const pairs = names.flatMap((name: string) => { const candidates = beforeRows.filter((s: { n: string }) => s.n === name); const row = candidates.length === 1 ? candidates[0] : undefined; const before = a.wizard?.set?.mode === 'compare' ? row?.b : row?.a; const after = p.post?.[name]; return sessions > 0 && max > 0 && num(before) && num(after) && before >= 0 && before <= max && after >= 0 && after <= max ? [{ gain: (after - before) / max * 100 }] : []; });
      impact.push({ title: p.title || 'خطة علاجية أو دعم', subject: a.subject, sessions, total: names.length, measured: pairs.length, improved: pairs.filter((r: { gain: number }) => r.gain > 0).length, gain: pairs.length ? pairs.reduce((s: number, r: { gain: number }) => s + r.gain, 0) / pairs.length : null });
    }
  }
  for (const seq of cohorts.values()) {
    seq.sort((a, b) => a.date.localeCompare(b.date)); const first = seq[0], last = seq[seq.length - 1];
    if (!first || !last || first.date === last.date) continue;
    const pairs = [...first.scores].flatMap(([key, before]) => { const after = last.scores.get(key); return after === undefined ? [] : [after - before]; });
    if (!pairs.length) continue;
    progress.push({ subject: first.subject, grade: first.grade, section: first.section, before: `${first.label} (${first.date})`, after: `${last.label} (${last.date})`, count: pairs.length, change: pairs.reduce((s, n) => s + n, 0) / pairs.length, improved: pairs.filter(n => n > 0).length, declined: pairs.filter(n => n < 0).length });
  }
  const linkedVisits = visits.filter(v => v.teacher_id === teacherId && normalizeYear(v.info?.['year'] || v.info?.['academic_year']) === normalizeYear(year));
  if (visits.some(v => v.teacher_id === teacherId && !normalizeYear(v.info?.['year'] || v.info?.['academic_year']))) warnings.add('الزيارات غير محددة العام لم تُضم تلقائيًا؛ يمكن تحديد نطاق تواريخ الزيارات في التقرير.');
  return { groups, progress, impact, visits: linkedVisits.map(v => ({ date: v.visit_date, subject: v.subject, grade: v.grade, percent: v.max_total > 0 ? v.total / v.max_total * 100 : null })), reviews: reviews.filter(r => r.teacher_id === teacherId && r.status === 'approved' && normalizeYear(r.academic_year) === normalizeYear(year)).map(r => ({ period: r.period, status: r.status, average: weightedAverage(r.scores), rating: overallRating(weightedAverage(r.scores)) })), sourceIds: sources.flatMap(a => a.id ? [a.id] : []), warnings: [...warnings] };
}
export function canReadLinkedReport(admin: boolean, own: boolean, status: string) { return admin || (own && status === 'approved'); }