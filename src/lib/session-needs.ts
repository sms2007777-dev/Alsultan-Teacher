import { buildPlans, buildResults, type AnalysisLike } from './results-progress';
import { normName } from './schedule-utils';
import { supportCeiling } from './individual-plans';
import { compareGradeLabels } from './grade-order';

export type NeedKind = 'remedial' | 'support' | 'enrichment';
export type NeedStudent = { name: string; score: number | null; max: number; sourceId: string; included: boolean };
export type NeedGroup = { id: string; subject: string; grade: string; section: string; kind: NeedKind; teacher: string; students: NeedStudent[]; sessions: number; weeks: number; skills: string; reason: string; decision: 'pending' | 'approved' | 'modified' | 'deferred' | 'rejected'; committeeNotes: string };
export type NeedsData = { sourceIds: string[]; gap: number; groups: NeedGroup[] };
export const NEED_LABELS: Record<NeedKind, string> = { remedial: 'علاجية', support: 'دعم', enrichment: 'إثرائية' };
export const DECISIONS = { pending: 'بانتظار اللجنة', approved: 'موافقة', modified: 'تعديل', deferred: 'تأجيل', rejected: 'عدم موافقة' } as const;

/** Project actual plans of the selected kind; scores alone never create a candidate. */
export function buildRemedialNeedGroups(analyses: AnalysisLike[], previous: NeedGroup[] = []): NeedGroup[] {
  return buildLinkedNeedGroups(analyses, 'remedial', previous);
}

export function buildSupportNeedGroups(analyses: AnalysisLike[], previous: NeedGroup[] = []): NeedGroup[] {
  return buildLinkedNeedGroups(analyses, 'support', previous);
}

function buildLinkedNeedGroups(analyses: AnalysisLike[], kind: 'remedial' | 'support', previous: NeedGroup[]): NeedGroup[] {
  const groups = new Map<string, NeedGroup>();
  const plans = buildPlans(analyses).filter(p => p.type === 'rem' && p.status !== 'done' && p.title.trim().startsWith('خطة دعم') === (kind === 'support'));
  for (const plan of plans) {
    const a = analyses.find(source => source.id === plan.aid);
    if (!a) continue;
    const results = buildResults([a]);
    for (const name of plan.students.filter(n => n.trim())) {
      const result = results.find(r => r.key === normName(name));
      const classes = (a.wizard?.classes ?? []) as { name: string; st?: { n: string }[] }[];
      const section = result?.cls ?? classes.find(c => c.st?.some(s => normName(s.n) === normName(name)))?.name ?? a.section;
      const id = JSON.stringify([plan.subject, plan.grade, section, kind]);
      const group = groups.get(id) ?? { id, subject: plan.subject, grade: plan.grade, section, kind, teacher: '', students: [], sessions: 0, weeks: 0, skills: '', reason: '', decision: 'pending' as const, committeeNotes: '' };
      group.teacher = [...new Set([...group.teacher.split('، ').filter(Boolean), ...plan.teachers])].join('، ');
      group.skills = [...new Set([...group.skills.split('\n').filter(Boolean), plan.skills].filter(Boolean))].join('\n');
      if (!group.students.some(s => normName(s.name) === normName(name))) group.students.push({ name, score: result?.score ?? plan.base[name] ?? null, max: plan.max, sourceId: plan.aid, included: true });
      groups.set(id, group);
    }
  }
  return [...groups.values()].map(group => {
    const saved = previous.find(g => g.id === group.id && g.kind === kind);
    if (!saved) return group;
    return { ...group, teacher: saved.teacher ?? group.teacher, sessions: saved.sessions, weeks: saved.weeks, skills: saved.skills || group.skills, reason: saved.reason, decision: saved.decision, committeeNotes: saved.committeeNotes, students: group.students.map(s => ({ ...s, included: saved.students.find(old => normName(old.name) === normName(s.name))?.included ?? true })) };
  }).sort((a, b) => compareGradeLabels(a.grade, b.grade) || a.subject.localeCompare(b.subject, 'ar') || compareGradeLabels(a.section, b.section));
}

export function filterNeedGroups(groups: NeedGroup[], kind: NeedKind | 'all', search = ''): NeedGroup[] {
  return groups.filter(g => (kind === 'all' || g.kind === kind) && `${g.subject} ${g.grade} ${g.section} ${g.teacher} ${g.students.map(s => s.name).join(' ')}`.includes(search.trim()));
}

export function needPrintRows(groups: NeedGroup[]) {
  return groups.flatMap(group => group.students.filter(student => student.included).map(student => ({ group, student, decision: '' })));
}

export function classifyNeed(score: number, max: number, pass: number, gap: number): NeedKind | null {
  if (!Number.isFinite(score) || !Number.isFinite(max) || max <= 0 || score < 0 || score > max) return null;
  if (score < (max === 60 ? 35 : pass)) return 'remedial';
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
  return [...groups.values()].sort((a, b) => compareGradeLabels(a.grade, b.grade) || a.subject.localeCompare(b.subject, 'ar') || compareGradeLabels(a.section, b.section));
}