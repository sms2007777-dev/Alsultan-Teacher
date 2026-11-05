export type DSt = "finished" | "delivered" | "not" | "not_delivered" | "no_students" | "excellent" | "very_good" | "good";
export type DRec = { title: string; followup_date: string; entries: { user_id: string; status: DSt; cols?: Record<string, DSt> }[]; columns?: { key: string; title: string }[] };
/** حالات تُحسب منجزة؛ «لا يوجد طلاب» تُستبعد من الحساب كليًا */
export const isDone = (s: DSt) => s === "finished" || s === "delivered" || s === "excellent" || s === "very_good" || s === "good";
export const isCounted = (s: DSt) => s !== "no_students";

/** All delivery items (main item + extra columns) for one user across every follow-up record. */
export function teacherDeliveryItems(list: DRec[], userId: string) {
  const items: { title: string; date: string; status: DSt }[] = [];
  for (const r of list) {
    const e = r.entries.find((x) => x.user_id === userId);
    if (!e) continue;
    items.push({ title: r.title, date: r.followup_date, status: e.status });
    for (const c of r.columns ?? []) items.push({ title: c.title, date: r.followup_date, status: e.cols?.[c.key] ?? "not" });
  }
  const counted = items.filter((i) => isCounted(i.status)).length;
  const done = items.filter((i) => isDone(i.status)).length;
  return { items, done, remaining: counted - done, pct: counted ? Math.round((done / counted) * 100) : 0 };
}
