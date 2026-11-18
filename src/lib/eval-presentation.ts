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

/** Numeric legacy nodes have no descriptive title; use their saved requirements, never invent indicator text. */
export function evalNodeLabel(title: string, requirements: { title: string }[]) {
  if (!/^[\d٠-٩۰-۹\s.\-–—]+$/.test(title)) return title;
  const names = [...new Set(requirements.map((r) => r.title.trim()).filter(Boolean))];
  return names.length ? `${title} — ${names.join("؛ ")}` : `${title} — عنوان المؤشر غير مسجل`;
}