import { buildResults, type AnalysisLike } from './results-progress';
import { supportCeiling } from './individual-plans';

export type NeedKind = 'remedial' | 'support' | 'enrichment';
export type NeedStudent = { name: string; score: number | null; max: number; sourceId: string; included: boolean };
export type NeedGroup = { id: string; subject: string; grade: string; section: string; kind: NeedKind; teacher: string; students: NeedStudent[]; sessions: number; weeks: number; skills: string; reason: string; decision: 'pending' | 'approved' | 'modified' | 'deferred' | 'rejected'; committeeNotes: string };
export type NeedsData = { sourceIds: string[]; gap: number; groups: NeedGroup[] };
export const NEED_LABELS: Record<NeedKind, string> = { remedial: 'علاجية', support: 'دعم', enrichment: 'إثرائية' };
export const DECISIONS = { pending: 'بانتظار اللجنة', approved: 'موافقة', modified: 'تعديل', deferred: 'تأجيل', rejected: 'عدم موافقة' } as const;

export function filterNeedGroups(groups: NeedGroup[], kind: NeedKind | 'all', search = ''): NeedGroup[] {
  return groups.filter(g => (kind === 'all' || g.kind === kind) && `${g.subject} ${g.grade} ${g.section} ${g.teacher} ${g.students.map(s => s.name).join(' ')}`.includes(search.trim()));
}

export function needPrintRows(groups: NeedGroup[]) {
  return groups.flatMap(group => group.students.filter(student => student.included).map(student => ({ group, student, decision: '' })));
}

export function classifyNeed(score: number, max: number, pass: number, gap: number): NeedKind | null {
  if (!Number.isFinite(score) || !Number.isFinite(max) || max <= 0 || score < 0 || score > max) return null;
  if (score < pass) return 'remedial';
  if (score <= supportCeiling(max, pass)) return 'support';
  return max - score <= gap ? 'enrichment' : null;
}

/** Only the latest selected valid result per student, subject, grade and class is counted. */
export function buildNeedGroups(analyses: AnalysisLike[], gap = 5): NeedGroup[] {
  const latest = new Map<string, ReturnType<typeof buildResults>[number]>();
  for (const r of buildResults(analyses).sort((a, b) => a.date.localeCompare(b.date) || a.aid.localeCompare(b.aid))) {
    if (!Number.isFinite(r.score) || r.score < 0 || r.score > r.max) continue;
    latest.set(JSON.stringify([r.key, r.subject, r.grade, r.cls]), r);
  }
  const groups = new Map<string, NeedGroup>();
  for (const r of latest.values()) {
    const kind = classifyNeed(r.score, r.max, r.pass, gap);
    if (!kind) continue;
    const id = JSON.stringify([r.subject, r.grade, r.cls, kind]);
    const group = groups.get(id) ?? { id, subject: r.subject, grade: r.grade, section: r.cls, kind, teacher: '', students: [], sessions: 0, weeks: 0, skills: '', reason: '', decision: 'pending', committeeNotes: '' };
    group.teacher = [...new Set([...group.teacher.split('، ').filter(Boolean), ...r.teachers])].join('، ');
    group.students.push({ name: r.name, score: r.score, max: r.max, sourceId: r.aid, included: true });
    groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) => a.grade.localeCompare(b.grade, 'ar') || a.subject.localeCompare(b.subject, 'ar') || a.section.localeCompare(b.section, 'ar'));
}