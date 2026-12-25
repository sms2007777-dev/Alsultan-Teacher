import { resultsFolderRows } from './results-folders';
import { baseGrade, unifiedClassName } from './grade-order';
import { specificSectionKey, type AnalysisLike, type PeriodKey } from './results-progress';
import { followupSubject } from './results-subject-followup';
import { resultDirectoryName } from './results-distribution-names';

export type MissingGradeRow = { key: string; name: string; grade: number; cls: string; year: string; term: string; period: PeriodKey; subjects: string[]; count: number };
const nameKey = (s: string) => s.replace(/\s+/g, ' ').trim();
const valid = (s: unknown) => typeof s === 'number' && Number.isFinite(s);

/** Only saved, accessible analyses define expected subjects; unanalysed subjects are tracked separately. */
export function resultsMissingGrades(list: AnalysisLike[]): MissingGradeRow[] {
  type Snapshot = { subject: string; students: { name: string; score: unknown }[] };
  type Bucket = { grade: number; cls: string; year: string; term: string; period: PeriodKey; subjects: Map<string, Snapshot> };
  const buckets = new Map<string, Bucket>();
  const ordered = resultsFolderRows(list).sort((a, b) => (a.analysis.created_at ?? '').localeCompare(b.analysis.created_at ?? '') || (a.analysis.id ?? '').localeCompare(b.analysis.id ?? ''));
  for (const { analysis: a, scope } of ordered) {
    const w = a.wizard;
    const classes: { name: string; students: { name: string; score: unknown }[] }[] = w?.classes
      ? w.classes.slice(0, w.set?.count ?? w.classes.length).map((c: { name: string; st?: { n: string; a: unknown; b: unknown }[] }) => ({ name: c.name, students: (c.st ?? []).map(s => ({ name: s.n, score: w.set?.mode === 'compare' ? s.b : s.a })) }))
      : [{ name: a.section, students: a.students }];
    for (const c of classes) {
      const section = specificSectionKey(c.name);
      const rawClass = nameKey(c.name);
      const allClass = !rawClass || rawClass === nameKey(a.grade) || rawClass === baseGrade(a.grade) || /(^|\s|\/)الكل$/.test(rawClass);
      const classKey = section || (allClass ? '' : rawClass);
      const cls = section || allClass ? unifiedClassName(baseGrade(a.grade), section || 'الكل') : rawClass;
      const key = JSON.stringify([scope.grade, classKey, scope.year, scope.term, scope.period]);
      const bucket = buckets.get(key) ?? { ...scope, cls, subjects: new Map<string, Snapshot>() };
      // A newer saved class snapshot supersedes the old one, including removed/cleared grades.
      if (a.subject.trim()) bucket.subjects.set(followupSubject(a.subject), { subject: a.subject.trim(), students: c.students.filter(s => nameKey(s.name)).map(s=>({...s,name:resultDirectoryName(a,s.name)})) });
      buckets.set(key, bucket);
    }
  }
  const out: MissingGradeRow[] = [];
  for (const [key, b] of buckets) {
    const names = new Set([...b.subjects.values()].flatMap(s => s.students.map(r => nameKey(r.name))));
    for (const name of names) {
      const subjects = [...b.subjects.values()].filter(s => !s.students.some(r => nameKey(r.name) === name && valid(r.score))).map(s => s.subject).sort((a, b) => a.localeCompare(b, 'ar'));
      if (subjects.length) out.push({ key: `${key}|${name}`, name, grade: b.grade, cls: b.cls, year: b.year, term: b.term, period: b.period, subjects, count: subjects.length });
    }
  }
  return out.sort((a, b) => a.grade - b.grade || a.cls.localeCompare(b.cls, 'ar', { numeric: true }) || a.name.localeCompare(b.name, 'ar'));
}