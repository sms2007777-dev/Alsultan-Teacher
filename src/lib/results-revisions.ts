import { resultsFolderRows } from './results-folders';
import { specificSectionKey, type AnalysisLike } from './results-progress';
import { gradeRank } from './grade-order';
import { canonicalSubject } from './results-teacher-scope';

export type RevisionChoice = { choice: 'keep' | 'delete'; previous: { id: string; updated_at: string | null }[] };
export function previousResults<T extends AnalysisLike>(list: T[], info: { grade: string; subject: string; year: string; term: string; period?: string | undefined }): T[] {
  const section = specificSectionKey(info.grade);
  if (!section || !info.subject || !info.year || !info.term || !info.period) return [];
  return resultsFolderRows(list).filter(({ analysis: a, scope }) =>
    scope.grade === gradeRank(info.grade) && specificSectionKey(a.grade) === section &&
    canonicalSubject(a.subject) === canonicalSubject(info.subject) && scope.year === info.year &&
    scope.term === info.term && scope.period === info.period).map(r => r.analysis);
}