import { buildPlans, buildResults, type AnalysisLike } from './results-progress';
import { attendanceRate } from './attendance-rate';
import { countedAbsences } from './absence-accountability';
import type { SchoolCalendar } from './school-weeks';

export type FollowupTeacher = { id: string; full_name: string; specialization: string };
export type FollowupAnalysis = AnalysisLike & { teacher_ids: string[] };
export type FollowupAbsence = { teacher_id: string; absence_date: string; excused: boolean; excuse_note: string; leave_uploaded: boolean };
export function normalizeFollowupYear(value: unknown) {
  return String(value ?? '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^0-9]/g, '');
}

/** Stable teacher IDs authorize attribution; the stored plans, not scores, determine plan counts. */
export function teacherFollowupRows(teachers: FollowupTeacher[], analyses: FollowupAnalysis[], absences: FollowupAbsence[], calendar: SchoolCalendar, year: string, from: string, to: string, asOf: string, approved: Set<string> = new Set()) {
  return teachers.map(teacher => {
    const sources = analyses.filter(a => a.teacher_ids.includes(teacher.id) && (year === 'all' || normalizeFollowupYear(a.wizard?.info?.year) === year));
    const all = buildPlans(sources).map(p => ({ ...p, approved: approved.has(`${p.originAnalysisId || p.aid}:${p.id}`) }));
    const plans = all.filter(p => p.type === 'rem');
    const enrichment = all.filter(p => p.type === 'enr' && p.approved);
    const subjects = [...new Set(sources.map(a => (a.subject ?? '').trim()).filter(Boolean))];
    const remedial = plans.filter(p => !p.title.trim().startsWith('خطة دعم'));
    const support = plans.filter(p => p.title.trim().startsWith('خطة دعم'));
    const results = sources.map(a => {
      const scores = buildResults([a]).filter(r => Number.isFinite(r.score) && r.score >= 0 && r.score <= r.max);
      return { id: a.id, title: a.title || a.exam_type, subject: a.subject, grade: a.grade, section: a.section, count: scores.length, average: scores.length ? scores.reduce((s, r) => s + r.pct, 0) / scores.length : null, shared: a.teacher_ids.length > 1 };
    });
    const datedAbsences = countedAbsences(absences).filter(a => a.teacher_id === teacher.id && a.absence_date >= from && a.absence_date <= to && a.absence_date <= asOf);
    const rate = attendanceRate(calendar, from, to, asOf, datedAbsences);
    return { ...teacher, remedial, support, enrichment, subjects, results, absences: datedAbsences, attendance: rate };
  });
}
export type TeacherFollowupRow = ReturnType<typeof teacherFollowupRows>[number];