export type AssignmentTeacher = { id: string; full_name: string; specialization: string; subject_ids: string[]; stage_ids: string[]; max_load: number; is_vacant: boolean };
export type AssignmentSubject = { id: string; name: string };
export type AssignmentSection = { id: string; grade_id: string; homeroom_teacher_id: string | null };
export type LessonCard = { id: string; subject_id: string; section_id: string; tt_teacher_id: string | null; weekly: number; class_group_id: string | null; room_id: string | null; consecutive: number };
export type AssignmentData = {
  teachers: AssignmentTeacher[]; subjects: AssignmentSubject[]; sections: AssignmentSection[];
  grades: { id: string; stage_id: string | null }[];
  roles: { tt_teacher_id: string; reduction: number }[];
  cards: LessonCard[]; quotas: { grade_id: string; subject_id: string; weekly: number }[];
};
const normalize = (s: string) => s.trim().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/\s+/g, " ");
export function netLoad(t: AssignmentTeacher, roles: AssignmentData["roles"]) {
  return Math.max(0, t.max_load - roles.filter((r) => r.tt_teacher_id === t.id).reduce((n, r) => n + r.reduction, 0));
}
export function teacherLoads(cards: LessonCard[]) {
  const loads = new Map<string, number>();
  for (const c of cards) if (c.tt_teacher_id) loads.set(c.tt_teacher_id, (loads.get(c.tt_teacher_id) ?? 0) + c.weekly);
  return loads;
}
export function qualified(t: AssignmentTeacher, c: Pick<LessonCard, "section_id" | "subject_id">, d: AssignmentData) {
  const subject = d.subjects.find((s) => s.id === c.subject_id);
  const section = d.sections.find((s) => s.id === c.section_id);
  const grade = d.grades.find((g) => g.id === section?.grade_id);
  if (!subject || !section || !grade) return false;
  if (t.stage_ids.length && (!grade.stage_id || !t.stage_ids.includes(grade.stage_id))) return false;
  if (t.subject_ids.length) return t.subject_ids.includes(subject.id);
  const spec = normalize(t.specialization), name = normalize(subject.name);
  return Boolean(spec && (spec === name || name.includes(spec) || spec.includes(name)));
}
export function missingQuotaCards(d: AssignmentData) {
  return d.sections.flatMap((s) => d.quotas.filter((q) => q.grade_id === s.grade_id && q.weekly > 0 && !d.cards.some((c) => c.section_id === s.id && c.subject_id === q.subject_id)).map((q) => ({ section_id: s.id, subject_id: q.subject_id, weekly: q.weekly, tt_teacher_id: null, room_id: null, class_group_id: null, consecutive: 1 })));
}
export function balancedAssignments(d: AssignmentData) {
  const loads = teacherLoads(d.cards);
  const updates: { id: string; tt_teacher_id: string }[] = [];
  const pending = d.cards.filter((c) => !c.tt_teacher_id).sort((a, b) => d.teachers.filter((t) => qualified(t, a, d)).length - d.teachers.filter((t) => qualified(t, b, d)).length || b.weekly - a.weekly || a.id.localeCompare(b.id));
  for (const c of pending) {
    const candidates = d.teachers.filter((t) => qualified(t, c, d) && (loads.get(t.id) ?? 0) + c.weekly <= netLoad(t, d.roles));
    candidates.sort((a, b) => Number(a.is_vacant) - Number(b.is_vacant) || (loads.get(a.id) ?? 0) / Math.max(1, netLoad(a, d.roles)) - (loads.get(b.id) ?? 0) / Math.max(1, netLoad(b, d.roles)) || a.id.localeCompare(b.id));
    const t = candidates[0];
    if (!t) continue;
    updates.push({ id: c.id, tt_teacher_id: t.id }); loads.set(t.id, (loads.get(t.id) ?? 0) + c.weekly);
  }
  return updates;
}
export function homeroomAssignments(d: AssignmentData) {
  return d.cards.flatMap((c) => {
    const id = d.sections.find((s) => s.id === c.section_id)?.homeroom_teacher_id;
    return id && d.teachers.some((t) => t.id === id) && id !== c.tt_teacher_id ? [{ id: c.id, tt_teacher_id: id }] : [];
  });
}