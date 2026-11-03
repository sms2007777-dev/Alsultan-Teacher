/** إجازة: بدون end = أسبوع كامل يبدأ من start (الأحد)؛ مع end = أيام من start إلى end. */
export type Holiday = { start: string; end?: string; label: string };
/** تعديل يدوي لأسبوع: رقم مخصص (تتابع بعده الأرقام) وملاحظة. */
export type WeekOverride = { number?: number; note?: string };
export type SchoolCalendar = { first_week_start: string; total_weeks: number; holidays: Holiday[]; second_semester_start?: string | null; week_overrides?: Record<string, WeekOverride> };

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

export type OffDay = { date: string; label: string };
export type CalWeek = { start: string; number: number | null; holiday?: string; fromDays?: boolean; offDays?: OffDay[]; note?: string; manual?: boolean };

const addDays = (s: string, n: number) => { const d = parseDate(s); d.setDate(d.getDate() + n); return isoDate(d); };

/** خريطة (تاريخ → اسم الإجازة) لكل أيام الإجازات المحددة بنطاق أيام. */
export function dayOffMap(cal: SchoolCalendar): Map<string, string> {
  const m = new Map<string, string>();
  for (const h of cal.holidays) {
    if (!h.end) continue;
    let d = h.start;
    for (let g = 0; d <= h.end && g < 400; g++) { if (!m.has(d)) m.set(d, h.label || "إجازة"); d = addDays(d, 1); }
  }
  return m;
}

/** كل الأسابيع من أول أسبوع؛ أسابيع الإجازة الكاملة لا تُحتسب في الترقيم. */
export function buildWeeks(cal: SchoolCalendar): CalWeek[] {
  const out: CalWeek[] = [];
  const hol = new Map(cal.holidays.filter((h) => !h.end).map((h) => [h.start, h.label]));
  const off = dayOffMap(cal);
  const d = parseDate(cal.first_week_start);
  let n = 0;
  for (let guard = 0; n < cal.total_weeks && guard < 90; guard++) {
    const s = isoDate(d);
    const days = [0, 1, 2, 3, 4].map((i) => addDays(s, i));
    const offDays = days.filter((x) => off.has(x)).map((x) => ({ date: x, label: off.get(x) ?? "إجازة" }));
    if (hol.has(s)) out.push({ start: s, number: null, holiday: hol.get(s) ?? "إجازة" });
    else if (offDays.length === 5) out.push({ start: s, number: null, holiday: offDays[0]?.label ?? "إجازة", fromDays: true, offDays });
    else {
      const ov = cal.week_overrides?.[s];
      n = ov?.number && ov.number > 0 ? ov.number : n + 1;
      out.push({ start: s, number: n, ...(offDays.length ? { offDays } : {}), ...(ov?.number ? { manual: true } : {}) });
    }
    const ovn = cal.week_overrides?.[s]?.note;
    if (ovn) { const last = out[out.length - 1]; if (last) last.note = ovn; }
    d.setDate(d.getDate() + 7);
  }
  return out;
}

export function weekInfo(cal: SchoolCalendar, weekStart: string): CalWeek | null {
  return buildWeeks(cal).find((w) => w.start === weekStart) ?? null;
}

/** رقم الفصل الدراسي للأسبوع (2 إذا بدأ الفصل الثاني وإلا 1). */
export function semesterOf(cal: SchoolCalendar, weekStart: string): 1 | 2 {
  return cal.second_semester_start && weekStart >= cal.second_semester_start ? 2 : 1;
}

/** نطاق الفصل الدراسي الذي يقع فيه التاريخ (من/إلى) حسب التقويم المدرسي. */
export async function fetchSemesterRange(date: string): Promise<{ from: string; to: string; label: string }> {
  const { supabase } = await import("@/integrations/supabase/client");
  const { data } = await supabase.from("school_calendar").select("first_week_start,total_weeks,second_semester_start,holidays,week_overrides").eq("id", 1).maybeSingle();
  const first = data?.first_week_start ?? DEFAULT_CALENDAR.first_week_start;
  const total = data?.total_weeks ?? DEFAULT_CALENDAR.total_weeks;
  const second = data?.second_semester_start ?? null;
  const weeks = buildWeeks({ first_week_start: first, total_weeks: total, holidays: (data?.holidays as Holiday[]) ?? [], week_overrides: (data?.week_overrides as SchoolCalendar["week_overrides"]) ?? {} });
  const end = addDays(weeks.at(-1)?.start ?? first, 4);
  if (second && date >= second) return { from: second, to: end, label: "الفصل الدراسي الثاني" };
  if (second) return { from: first, to: addDays(second, -1), label: "الفصل الدراسي الأول" };
  return { from: first, to: end, label: "الفصل الدراسي" };
}
