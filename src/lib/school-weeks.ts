export type Holiday = { start: string; label: string };
export type SchoolCalendar = { first_week_start: string; total_weeks: number; holidays: Holiday[] };

export const DEFAULT_CALENDAR: SchoolCalendar = { first_week_start: "2026-08-23", total_weeks: 36, holidays: [] };

const ORD = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
export function weekOrdinal(n: number): string {
  if (n <= 10) return ORD[n - 1] ?? String(n);
  if (n === 11) return "الحادي عشر";
  if (n === 12) return "الثاني عشر";
  if (n < 20) return `${ORD[n - 11]} عشر`;
  const tens = ["", "", "العشرون", "الثلاثون", "الأربعون"][Math.floor(n / 10)] ?? String(n);
  const u = n % 10;
  if (!u) return tens;
  const unit = u === 1 ? "الحادي" : ORD[u - 1];
  return `${unit} و${tens}`;
}

export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parseDate = (s: string) => { const [y = 1970, m = 1, d = 1] = s.split("-").map(Number); return new Date(y, m - 1, d); };

export type CalWeek = { start: string; number: number | null; holiday?: string };

/** كل الأسابيع من أول أسبوع؛ أسابيع الإجازة لا تُحتسب في الترقيم. */
export function buildWeeks(cal: SchoolCalendar): CalWeek[] {
  const out: CalWeek[] = [];
  const hol = new Map(cal.holidays.map((h) => [h.start, h.label]));
  const d = parseDate(cal.first_week_start);
  let n = 0;
  for (let guard = 0; n < cal.total_weeks && guard < 80; guard++) {
    const s = isoDate(d);
    if (hol.has(s)) out.push({ start: s, number: null, holiday: hol.get(s) ?? "إجازة" });
    else { n++; out.push({ start: s, number: n }); }
    d.setDate(d.getDate() + 7);
  }
  return out;
}

export function weekInfo(cal: SchoolCalendar, weekStart: string): CalWeek | null {
  return buildWeeks(cal).find((w) => w.start === weekStart) ?? null;
}
