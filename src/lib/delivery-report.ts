export type DSt = "finished" | "delivered" | "not";
export type DRec = { title: string; followup_date: string; entries: { user_id: string; status: DSt; cols?: Record<string, DSt> }[]; columns?: { key: string; title: string }[] };

/** All delivery items (main item + extra columns) for one user across every follow-up record. */
export function teacherDeliveryItems(list: DRec[], userId: string) {
  const items: { title: string; date: string; status: DSt }[] = [];
  for (const r of list) {
    const e = r.entries.find((x) => x.user_id === userId);
    if (!e) continue;
    items.push({ title: r.title, date: r.followup_date, status: e.status });
    for (const c of r.columns ?? []) items.push({ title: c.title, date: r.followup_date, status: e.cols?.[c.key] ?? "not" });
  }
  const done = items.filter((i) => i.status !== "not").length;
  return { items, done, remaining: items.length - done, pct: items.length ? Math.round((done / items.length) * 100) : 0 };
}
