/** مواعيد التقويم الخارجي: العد التنازلي للزيارة وقواعد التحديد بالجملة. */
export type DueRow = { id: string; due_date: string | null; due_manual: boolean };

export function localDate(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const dayNumber = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1) / 86_400_000);
};

export function daysText(n: number) {
  if (n === 1) return "يوم واحد";
  if (n === 2) return "يومان";
  return n >= 3 && n <= 10 ? `${n} أيام` : `${n} يومًا`;
}

/** الأيام المتبقية حتى الزيارة: موجبة قبلها، صفر في يومها، سالبة بعدها. */
export function evalVisitCountdown(visit: string | null, today: string) {
  if (!visit || !/^\d{4}-\d{2}-\d{2}$/.test(visit)) return null;
  const days = dayNumber(visit) - dayNumber(today);
  const text = days > 0 ? `باقي ${daysText(days)}` : days === 0 ? "الزيارة اليوم" : `مضى على الزيارة ${daysText(-days)}`;
  return { days, text };
}

/** الاختيار الافتراضي: كل ما ليس له موعد يدوي. */
export function evalBulkDueDefault(rows: DueRow[]) {
  return rows.filter((r) => !r.due_manual).map((r) => r.id);
}

/** ما يُرسل للحفظ: الموعد اليدوي لا يدخل إلا إذا اختاره المدير صراحة. */
export function evalBulkDuePlan(rows: DueRow[], picked: ReadonlySet<string>, date: string) {
  const chosen = rows.filter((r) => picked.has(r.id));
  return {
    ids: chosen.map((r) => r.id),
    manualIds: chosen.filter((r) => r.due_manual).map((r) => r.id),
    changes: chosen.filter((r) => r.due_date !== date).length,
  };
}
