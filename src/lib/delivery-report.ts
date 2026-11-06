export type DSt = "finished" | "delivered" | "not" | "not_delivered" | "no_students" | "excellent" | "very_good" | "good";
export type DRec = { title: string; followup_date: string; entries: { user_id: string; status: DSt; cols?: Record<string, DSt> }[]; columns?: { key: string; title: string }[] };
/** حالات تُحسب منجزة؛ «لا يوجد طلاب» تُحسب منجزة لأنها لا تحتاج عملاً من المعلم */
export const isDone = (s: DSt) => s === "finished" || s === "delivered" || s === "excellent" || s === "very_good" || s === "good" || s === "no_students";

/** أسماء مستثناة في بند: المستثناة منه + المستثناة دائمًا */
export const hiddenIds = (rec: { excluded?: string[] | null }, global: Iterable<string>) =>
  new Set<string>([...(rec.excluded ?? []), ...global]);

/** صفوف البند كما تُعرض: تُخفي المستبعدين دون المساس ببياناتهم المحفوظة */
export const visibleEntries = <T extends { user_id: string }>(
  rec: { entries: T[]; excluded?: string[] | null },
  global: Iterable<string>,
) => {
  const h = hiddenIds(rec, global);
  return rec.entries.filter((e) => !h.has(e.user_id));
};

/** عند الحفظ: يُعيد صفوف المستبعدين دائمًا كما كانت، دون تكرار */
export const mergeEntries = <T extends { user_id: string }>(cur: T[], orig: T[], global: Iterable<string>) => {
  const g = new Set(global);
  const have = new Set(cur.map((e) => e.user_id));
  return [...cur, ...orig.filter((e) => g.has(e.user_id) && !have.has(e.user_id))];
};

/** All delivery items (main item + extra columns) for one user across every follow-up record. */
export function teacherDeliveryItems(list: DRec[], userId: string) {
  const items: { title: string; date: string; status: DSt }[] = [];
  for (const r of list) {
    if ((r as { excluded?: string[] | null }).excluded?.includes(userId)) continue;
    const e = r.entries.find((x) => x.user_id === userId);
    if (!e) continue;
    items.push({ title: r.title, date: r.followup_date, status: e.status });
    for (const c of r.columns ?? []) items.push({ title: c.title, date: r.followup_date, status: e.cols?.[c.key] ?? "not" });
  }
  const counted = items.length;
  const done = items.filter((i) => isDone(i.status)).length;
  return { items, done, remaining: counted - done, pct: counted ? Math.round((done / counted) * 100) : 0 };
}
