type RequirementState = { status: string; due_date: string | null };
type EvidenceState = { req_id: string; superseded: boolean };

export function evalRequirementPage<T>(rows: T[], page: number, allRows = false) {
  return allRows ? rows : rows.slice(page * 9, page * 9 + 9);
}

/** Personal views never inherit global review from a role or another assignee. */
export function evalPersonalScope<R extends { id: string }, A extends { req_id: string; user_id: string }, E extends { req_id: string; user_id: string }>(requirements: R[], assignments: A[], evidence: E[], userId: string, isAdmin: boolean) {
  if (isAdmin) return { requirements, assignments, evidence };
  const ownAssignments = assignments.filter((a) => a.user_id === userId);
  const ids = new Set(ownAssignments.map((a) => a.req_id));
  return { requirements: requirements.filter((r) => ids.has(r.id)), assignments: ownAssignments, evidence: evidence.filter((e) => e.user_id === userId && ids.has(e.req_id)) };
}

/** Refreshes preserve the user's choice; only an access change invalidates a tab. */
export function evalVisibleTab(tab: string, isAdmin: boolean) {
  return isAdmin ? tab : "mine";
}

/** Presentation only: evidence never grants approval or suppresses overdue/review states. */
export function evalDisplayState(r: RequirementState, evidenceCount: number, date = new Date().toISOString().slice(0, 10)) {
  if (r.status !== "completed" && r.due_date && r.due_date < date) return "late";
  if (evidenceCount > 0 && ["not_started", "in_progress"].includes(r.status)) return "uploaded";
  return r.status;
}

export function currentEvidenceCount(evidence: EvidenceState[], reqId: string) {
  return evidence.filter((e) => e.req_id === reqId && !e.superseded).length;
}

/** Numeric legacy nodes have no descriptive title; use their saved requirements, never invent indicator text. */
export function evalNodeLabel(title: string, requirements: { title: string }[]) {
  if (!/^[\d٠-٩۰-۹\s.\-–—]+$/.test(title)) return title;
  const names = [...new Set(requirements.map((r) => r.title.trim()).filter(Boolean))];
  return names.length ? `${title} — ${names.join("؛ ")}` : `${title} — عنوان المؤشر غير مسجل`;
}