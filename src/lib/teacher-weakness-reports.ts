import { byGrade, gradeRank } from './grade-order';
import { buildResults, buildTracks, periodLabel, specificSectionKey, type AnalysisLike, type PRes } from './results-progress';

export type WeaknessAnalysis = AnalysisLike & { teacher_ids?: string[] };
export type WeaknessPeriod = 'p1' | 'p2' | 'final';
export const WEAKNESS_PERIODS: WeaknessPeriod[] = ['p1', 'p2', 'final'];

/** Report-only thresholds; they never change the saved remedial-plan limits. */
export function weaknessLimit(max: number): number | null {
  if (max === 60) return 40;
  if (max === 100) return 50;
  if (max === 40) return 20;
  return null;
}

export function isWeaknessResult(result: Pick<PRes, 'score' | 'max'>): boolean {
  const limit = weaknessLimit(result.max);
  return limit !== null && result.score >= 0 && result.score <= result.max && result.score < limit;
}

export type WeaknessStudentRow = {
  key: string;
  studentKey: string;
  name: string;
  subject: string;
  grade: string;
  cls: string;
  results: Partial<Record<WeaknessPeriod, PRes>>;
  periods: WeaknessPeriod[];
  count: number;
};
export type WeaknessSubjectSummary = { subject: string; students: number };
export type TeacherWeaknessReport = {
  teacherId: string;
  teacherName: string;
  rows: WeaknessStudentRow[];
  studentCount: number;
  resultCount: number;
  repeatedCount: number;
  periodCounts: Record<WeaknessPeriod, number>;
  subjects: WeaknessSubjectSummary[];
};

const clean = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();
const rowOrder = byGrade<WeaknessStudentRow>(row => row.grade, row => row.cls);

function summarize(teacherId: string, teacherName: string, results: PRes[]): TeacherWeaknessReport {
  const rows: WeaknessStudentRow[] = [];
  for (const track of buildTracks(results)) {
    const weakResults: Partial<Record<WeaknessPeriod, PRes>> = {};
    const periods: WeaknessPeriod[] = [];
    for (const period of WEAKNESS_PERIODS) {
      const result = track.by[period];
      if (!result || !isWeaknessResult(result)) continue;
      weakResults[period] = result;
      periods.push(period);
    }
    if (!periods.length) continue;
    const section = specificSectionKey(track.cls) || clean(track.cls);
    const studentKey = `${track.key}|${gradeRank(track.grade)}|${section}`;
    rows.push({
      key: `${studentKey}|${track.subject}`,
      studentKey,
      name: track.name,
      subject: track.subject,
      grade: track.grade,
      cls: track.cls,
      results: weakResults,
      periods,
      count: periods.length,
    });
  }
  rows.sort((a, b) => rowOrder(a, b) || a.subject.localeCompare(b.subject, 'ar') || a.name.localeCompare(b.name, 'ar'));

  const students = new Set(rows.map(row => row.studentKey));
  const repeated = new Set(rows.filter(row => row.count > 1).map(row => row.studentKey));
  const subjectStudents = new Map<string, Set<string>>();
  const periodStudents: Record<WeaknessPeriod, Set<string>> = { p1: new Set(), p2: new Set(), final: new Set() };
  for (const row of rows) {
    subjectStudents.set(row.subject, subjectStudents.get(row.subject) ?? new Set());
    subjectStudents.get(row.subject)!.add(row.studentKey);
    for (const period of row.periods) periodStudents[period].add(row.studentKey);
  }
  return {
    teacherId,
    teacherName,
    rows,
    studentCount: students.size,
    resultCount: rows.reduce((total, row) => total + row.count, 0),
    repeatedCount: repeated.size,
    periodCounts: { p1: periodStudents.p1.size, p2: periodStudents.p2.size, final: periodStudents.final.size },
    subjects: [...subjectStudents.entries()].map(([subject, names]) => ({ subject, students: names.size })).sort((a, b) => a.subject.localeCompare(b.subject, 'ar')),
  };
}

/** Stable teacher IDs restrict attribution; shared periodic inference stays identical to the other result reports. */
export function teacherWeaknessReports(list: WeaknessAnalysis[], teachers: { id: string; full_name: string }[], year: string, term: string): TeacherWeaknessReport[] {
  const analyses = new Map(list.flatMap(analysis => analysis.id ? [[analysis.id, analysis] as const] : []));
  const roster = new Set(teachers.map(teacher => teacher.id));
  const byTeacher = new Map<string, PRes[]>();
  const results = buildResults(list).filter(result => result.year === year && result.term === term && result.period !== 'other');
  for (const result of results) {
    const analysis = analyses.get(result.aid);
    for (const teacherId of new Set(analysis?.teacher_ids ?? [])) {
      if (!roster.has(teacherId)) continue;
      byTeacher.set(teacherId, [...(byTeacher.get(teacherId) ?? []), result]);
    }
  }
  return teachers.map(teacher => summarize(teacher.id, teacher.full_name, byTeacher.get(teacher.id) ?? []));
}

export function weaknessPeriodText(row: WeaknessStudentRow): string {
  return row.periods.map(period => periodLabel(period)).join('، ');
}
