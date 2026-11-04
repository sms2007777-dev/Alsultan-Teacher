/**
 * School-day correction: if the end time is not after the start and falls in
 * the morning (e.g. "12:00 ص" = 00:00 picked instead of noon), shift it by 12h.
 */
export function fixEndTime(start: string, end: string): string {
  if (!start || !end || end > start) return end;
  const [hRaw, m] = end.split(":").map(Number);
  const h = hRaw ?? NaN;
  if (Number.isNaN(h) || h >= 12) return end;
  const shifted = `${String(h + 12).padStart(2, "0")}:${String(m ?? 0).padStart(2, "0")}`;
  return shifted > start ? shifted : end;
}
