export type ReviewAction = "completed" | "needs_completion";
type QueueReq = { id: string; status: string; archived: boolean; due_date: string | null; title: string };

/** Only requirements still waiting for approval; nearest due date first, undated last. */
export function evalReviewQueue<R extends QueueReq>(reqs: R[]) {
  return reqs
    .filter((r) => r.status === "submitted" && !r.archived)
    .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.title.localeCompare(b.title, "ar"));
}

/** Selection survives refreshes only for requirements still in the queue. */
export function evalReviewSelection(picked: Iterable<string>, queue: { id: string }[]) {
  const live = new Set(queue.map((r) => r.id));
  return [...new Set(picked)].filter((id) => live.has(id));
}

export function evalReviewProblem(action: ReviewAction, ids: string[], note: string) {
  if (!ids.length) return "اختر متطلبًا واحدًا على الأقل";
  if (action === "needs_completion" && !note.trim()) return "اكتب ملاحظة الاستكمال قبل الإعادة";
  return null;
}

export function evalIsImage(mime: string, fileName: string) {
  return mime.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(fileName);
}
