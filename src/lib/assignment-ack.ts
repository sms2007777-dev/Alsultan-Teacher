// حالة إقرار قرار التكليف: المكلَّف يقرّ من حسابه (يُسجَّل التاريخ والوقت)، والمدير يوقّع يدويًا دون تاريخ إقرار.
export type AckFields = { person_name: string; signed: boolean; acknowledged_at: string | null };
export type AckState = "pending" | "acknowledged" | "manual";

export const ackState = (a: Pick<AckFields, "signed" | "acknowledged_at">): AckState =>
  !a.signed ? "pending" : a.acknowledged_at ? "acknowledged" : "manual";

/** أصحاب القرارات التي لم يُقرّ بها بعد، كل اسم مرة واحدة مع عدد قراراته. */
export function pendingPeople(rows: AckFields[]) {
  const map = new Map<string, number>();
  for (const r of rows) if (ackState(r) === "pending") { const n = r.person_name.trim(); map.set(n, (map.get(n) ?? 0) + 1); }
  return [...map].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

const fmt = (o: Intl.DateTimeFormatOptions, locale: string) => new Intl.DateTimeFormat(locale, { timeZone: "Asia/Riyadh", ...o });
/** تاريخ الإقرار هجريًا وميلاديًا مع الوقت بتوقيت الرياض. */
export function ackDateText(at: string) {
  const d = new Date(at);
  const h = fmt({ day: "numeric", month: "numeric", year: "numeric" }, "ar-SA-u-ca-islamic-umalqura").format(d).replace(/\s*هـ/, "");
  const g = fmt({ day: "numeric", month: "numeric", year: "numeric" }, "ar-SA-u-ca-gregory").format(d);
  const t = fmt({ hour: "numeric", minute: "2-digit", hour12: true }, "ar-SA").format(d);
  return `${h} هـ الموافق ${g} م، الساعة ${t}`;
}
