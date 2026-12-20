type RequirementState = { status: string; due_date: string | null };
type EvidenceState = { req_id: string; superseded: boolean };

/** Dates take precedence; status breaks ties and orders undated requirements. */
export function evalMyRequirementOrder<T extends RequirementState & { id: string }>(rows: T[]) {
  const rank = (status: string) => status === "needs_completion" ? 0 : status === "not_started" ? 1 : 2;
  return [...rows].sort((a, b) => (a.due_date ?? "9999-12-31").localeCompare(b.due_date ?? "9999-12-31") || rank(a.status) - rank(b.status) || a.id.localeCompare(b.id));
}

export function evalCanSubmit(status: string) {
  return ["not_started", "in_progress", "needs_completion"].includes(status);
}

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

/** مسار الحالة الأساسي؛ «يحتاج إلى استكمال» حالة جانبية و«متأخر» مشتق من الموعد. */
export const EVAL_STATUS_PATH = ["not_started", "in_progress", "submitted", "completed"] as const;
export const EVAL_STATUS_LABELS: Record<string, string> = { not_started: "لم يبدأ", in_progress: "قيد التنفيذ", submitted: "بانتظار الاعتماد", needs_completion: "يحتاج إلى استكمال", completed: "معتمد", late: "متأخر" };

/** Timeline notes store raw status keys; show them with the current labels without rewriting history. */
export function evalStatusNote(note: string) {
  return note.replace(/\b(not_started|in_progress|submitted|needs_completion|completed)\b/g, (k) => EVAL_STATUS_LABELS[k] ?? k);
}

/** Presentation only: evidence never changes the shown state; only overdue is derived. */
export function evalDisplayState(r: RequirementState, _evidenceCount: number, date = new Date().toISOString().slice(0, 10)) {
  if (r.status !== "completed" && r.due_date && r.due_date < date) return "late";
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
/** متطلبات يصح ربط شاهد المستخدم بها: مسندة إليه هو، غير المتطلب الحالي، غير معتمدة أو مؤرشفة. */
export function evalLinkTargets<R extends { id: string; status: string; archived: boolean; title: string }>(requirements: R[], assignments: { req_id: string; user_id: string }[], userId: string, currentId: string) {
  const mine = new Set(assignments.filter((a) => a.user_id === userId).map((a) => a.req_id));
  return requirements
    .filter((r) => r.id !== currentId && mine.has(r.id) && r.status !== "completed" && !r.archived)
    .sort((a, b) => a.title.localeCompare(b.title, "ar", { numeric: true }));
}

/** المتطلبات الأخرى التي ما زال الملف نفسه ظاهرًا فيها؛ سحبه من متطلب لا يمس البقية. */
export function evalSharedRequirements(evidence: { req_id: string; path: string; superseded: boolean }[], item: { req_id: string; path: string }) {
  return [...new Set(evidence.filter((e) => e.path === item.path && e.req_id !== item.req_id && !e.superseded).map((e) => e.req_id))];
}

/** صفوف الحفظ: ملف واحد وسجل لكل متطلب؛ الاستبدال يخص المتطلب الأصلي فقط. */
export function evalEvidenceRows<T extends { req_id: string; replaces_id: string | null; item_id?: string | null }>(base: T, linkIds: string[]) {
  const links = base.replaces_id ? [] : [...new Set(linkIds)].filter((id) => id !== base.req_id);
  // العنصر يخص قائمة المتطلب الأصلي وحده، فلا ينتقل إلى المتطلبات المرتبطة.
  return [base, ...links.map((req_id) => ({ ...base, req_id, replaces_id: null, ...("item_id" in base ? { item_id: null } : {}) }))];
}

export type EvalEvidenceItem = { id: string; title: string };

/** تقسيم النص إلى عناصر حسب الأسطر، مع إزالة علامات التعداد والأسطر الفارغة. */
export function splitEvidenceText(text: string) {
  return text.split(/\r?\n/).map((l) => l.replace(/^\s*[-•*·▪●]+\s*/, "").trim()).filter(Boolean);
}

/** قراءة آمنة لقائمة العناصر المحفوظة؛ أي قيمة غير صالحة تُهمل. */
export function readEvidenceItems(value: unknown): EvalEvidenceItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((v) => {
    const o = v as { id?: unknown; title?: unknown } | null;
    if (!o || typeof o.id !== "string" || typeof o.title !== "string" || !o.id || !o.title.trim() || seen.has(o.id)) return [];
    seen.add(o.id);
    return [{ id: o.id, title: o.title.trim() }];
  });
}

/** العنصر مكتمل ما دام له شاهد حالي في المتطلب نفسه؛ سحب الشاهد يلغي التأشير. */
export function evalItemProgress(items: EvalEvidenceItem[], evidence: { req_id: string; superseded: boolean; item_id?: string | null }[], reqId: string) {
  const counts = new Map<string, number>();
  for (const e of evidence) if (e.req_id === reqId && !e.superseded && e.item_id) counts.set(e.item_id, (counts.get(e.item_id) ?? 0) + 1);
  const rows = items.map((i) => ({ ...i, count: counts.get(i.id) ?? 0 }));
  return { rows, total: rows.length, done: rows.filter((r) => r.count > 0).length };
}

/** Two independent rates: coverage counts requirements holding at least one current evidence; approval stays completed/total. */
export function evalRates(rows: { id: string; status: string }[], evidence: EvidenceState[]) {
  const held = new Set(evidence.filter((e) => !e.superseded).map((e) => e.req_id));
  const total = rows.length;
  const covered = rows.filter((r) => held.has(r.id)).length;
  const approved = rows.filter((r) => r.status === "completed").length;
  const rate = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  return { total, covered, approved, coverage: rate(covered), approval: rate(approved) };
}
