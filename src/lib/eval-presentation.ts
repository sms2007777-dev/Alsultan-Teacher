type RequirementState = { status: string; due_date: string | null };
type EvidenceState = { req_id: string; superseded: boolean };

/** Presentation only: evidence never grants approval or suppresses overdue/review states. */
export function evalDisplayState(r: RequirementState, evidenceCount: number, date = new Date().toISOString().slice(0, 10)) {
  if (r.status !== "completed" && r.due_date && r.due_date < date) return "late";
  if (evidenceCount > 0 && ["not_started", "in_progress"].includes(r.status)) return "uploaded";
  return r.status;
}

export function currentEvidenceCount(evidence: EvidenceState[], reqId: string) {
  return evidence.filter((e) => e.req_id === reqId && !e.superseded).length;
}