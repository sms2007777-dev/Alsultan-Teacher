export type AssignmentReq = {
  id: string;
  title: string;
  role_id: string | null;
  updated_at: string;
};
export type AssignmentPerson = { user_id: string | null; name: string; title: string };
export type AssignmentMember = { role_id: string; user_id: string; name: string };
export type AssignmentRow = { id: string; req_id: string; user_id: string; is_primary: boolean };
export type AssignmentChoice = { primary: string; helpers: string[] };
export function evalUnassigned<R extends { id: string }>(
  reqs: R[],
  assignments: { req_id: string }[],
) {
  const assigned = new Set(assignments.map((a) => a.req_id));
  return reqs.filter((r) => !assigned.has(r.id));
}
const norm = (s: string) => s.replace(/[أإآ]/g, "ا").replace(/\s+/g, " ").trim();
export function evalAssignmentSuggestion(
  req: AssignmentReq,
  roles: { id: string; name: string }[],
  members: AssignmentMember[],
  people: AssignmentPerson[],
) {
  const role = roles.find((r) => r.id === req.role_id);
  if (!role) return { primary: "", reason: "لا يوجد دور مرتبط؛ اختر المسؤول يدويًا" };
  const ids = [
    ...new Set(
      members
        .filter((m) => m.role_id === role.id && people.some((p) => p.user_id === m.user_id))
        .map((m) => m.user_id),
    ),
  ];
  if (ids.length === 1) return { primary: ids[0] ?? "", reason: `عضو الدور: ${role.name}` };
  if (ids.length > 1)
    return { primary: "", reason: `للدور ${role.name} عدة أعضاء؛ اختر المسؤول الأساسي` };
  const matches = people.filter((p) => norm(p.title) === norm(role.name));
  if (matches.length === 1 && matches[0]) {
    const p = matches[0];
    return {
      primary: p.user_id ?? "",
      reason: p.user_id
        ? `المسمى الوظيفي: ${role.name}`
        : `${p.name} — ${role.name}؛ لا يوجد حساب مرتبط، اختر حسابًا مسؤولًا أو اربط حسابه أولًا`,
    };
  }
  return { primary: "", reason: `لا يوجد حساب واحد مطابق للدور ${role.name}؛ اختر المسؤول يدويًا` };
}
export function evalAssignmentPlan(
  reqs: AssignmentReq[],
  picked: ReadonlySet<string>,
  choices: Record<string, AssignmentChoice>,
  assignments: AssignmentRow[],
) {
  return reqs
    .filter((r) => picked.has(r.id))
    .map((r) => {
      const choice = choices[r.id] ?? { primary: "", helpers: [] };
      return {
        req_id: r.id,
        updated_at: r.updated_at,
        primary: choice.primary,
        helpers: [...new Set(choice.helpers)].filter((id) => id !== choice.primary),
        expected: assignments
          .filter((a) => a.req_id === r.id)
          .map((a) => ({ id: a.id, user_id: a.user_id, is_primary: a.is_primary }))
          .sort((a, b) => a.id.localeCompare(b.id)),
      };
    });
}
