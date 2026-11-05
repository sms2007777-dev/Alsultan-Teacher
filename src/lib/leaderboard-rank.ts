export type RankRow = { uid: string; pct: number; count?: number; last?: string | undefined };

/** ترتيب المتميزين: النسبة ثم أسبقية الإكمال (أقدم آخر شاهد) لمن بلغ ١٠٠٪، ثم عدد الشواهد. التساوي التام = مرتبة مشتركة. */
export function rankRows<T extends RankRow>(rows: T[]): (T & { rank: number; tied: boolean })[] {
  const list = rows.filter((r) => r.pct > 0 || (r.count ?? 0) > 0);
  const key = (r: T) => `${r.pct}|${r.pct >= 100 ? r.last ?? "" : ""}|${r.count ?? 0}`;
  list.sort((a, b) => b.pct - a.pct
    || (a.pct >= 100 ? (a.last ?? "~").localeCompare(b.last ?? "~") : 0)
    || (b.count ?? 0) - (a.count ?? 0));
  const out: (T & { rank: number; tied: boolean })[] = [];
  list.forEach((r, i) => {
    const prev = out[i - 1];
    const rank = prev && key(list[i - 1]!) === key(r) ? prev.rank : i + 1;
    out.push({ ...r, rank, tied: false });
  });
  for (const r of out) r.tied = out.filter((x) => x.rank === r.rank).length > 1;
  return out;
}
