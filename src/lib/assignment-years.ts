// قرارات التكليف مرتبطة بعام دراسي: القرار بلا تاريخ انتهاء ينتهي سريانه بنهاية عامه في التقويم المدرسي،
// ويبقى end_date كما كُتب في القرار (المطبوع والنص المحفوظ لا يتغيران).
export const ASSIGNMENT_YEAR = 1448;
export type YearRange = { from: string; to: string };
export type AssignmentStatus = "active" | "ended" | "upcoming";
export const STATUS_LABEL: Record<AssignmentStatus, string> = { active: "ساري", ended: "منتهي", upcoming: "لم يبدأ بعد" };

export const assignmentExpiry = (endDate: string | null, range: YearRange) => endDate || range.to;

export function assignmentStatus(a: { start_date: string | null; expires_on: string | null }, today: string): AssignmentStatus {
  if (a.expires_on && a.expires_on < today) return "ended";
  if (a.start_date && a.start_date > today) return "upcoming";
  return "active";
}

export type TransferSource = { id: string; person_name: string; category: string; task: string; body: string; start_date: string | null; end_date: string | null; academic_year: number };
export type TransferDraft = { person_name: string; category: string; task: string; decision_no: string; decision_date: string; start_date: string; end_date: string; academic_year: number; expires_on: string; body: string };
export type TransferItem = { source: TransferSource; duplicate: boolean; customBody: boolean; draft: TransferDraft };

const key = (a: { person_name: string; category: string; task: string }) => `${a.person_name.trim()}|${a.category.trim()}|${a.task.trim()}`;

/** يجهّز قرارات العام الجديد من تكليفات العام المصدر دون المساس بالقديمة؛ ما سبق نقله يُعلَّم مكررًا.
 * النص المكتوب يدويًا يُنسخ مع استبدال تاريخ البداية/النهاية القديم المكتوب فيه بتاريخ العام الجديد؛ customBody = نص يدوي لم يُعثر فيه على تاريخ. */
export function planTransfer(rows: TransferSource[], sourceYear: number, targetYear: number, range: YearRange, today: string, autoText: (a: { person_name: string; category: string; task: string; start_date: string | null; end_date: string | null }) => string, fmtDate: (iso: string) => string = (x) => x): TransferItem[] {
  const existing = new Set(rows.filter((r) => r.academic_year === targetYear).map(key));
  return rows.filter((r) => r.academic_year === sourceYear).map((source) => {
    const manual = !!source.body.trim() && source.body.trim() !== autoText(source).trim();
    const base = { person_name: source.person_name.trim(), category: source.category, task: source.task.trim(), start_date: range.from, end_date: range.to };
    let body = manual ? source.body : autoText(base);
    if (manual && range.from && range.to) {
      for (const [old, next] of [[source.start_date, range.from], [source.end_date, range.to]] as const) {
        const text = old ? fmtDate(old) : "";
        if (text) body = body.split(text).join(fmtDate(next));
      }
    }
    return { source, duplicate: existing.has(key(source)), customBody: manual && body === source.body, draft: { ...base, decision_no: "", decision_date: today, academic_year: targetYear, expires_on: range.to, body } };
  });
}

/** القرارات التي يجب تحديث انتهاء سريانها بعد تعديل التقويم: عام التقويم نفسه فقط، بلا تاريخ انتهاء، ولم تنتهِ بعد.
 * قرارات الأعوام الأخرى والمنتهية لا تُمَس، فتحديث التقويم لعام جديد لا يعيد تفعيل قرارات عام سابق. */
export function staleExpiryIds(rows: { id: string; end_date: string | null; expires_on: string | null; academic_year: number }[], calendarYear: number, yearEnd: string, today: string) {
  return rows.filter((r) => !r.end_date && r.academic_year === calendarYear && r.expires_on !== yearEnd && (!r.expires_on || r.expires_on >= today)).map((r) => r.id);
}
