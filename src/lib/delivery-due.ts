// حساب حالة «آخر موعد للتسليم» لبند المتابعة
export type DueState = "ok" | "soon" | "today" | "over";
export type DueInfo = { state: DueState; label: string; days: number };

const ar = (n: number) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));
const daysWord = (n: number) => (n === 1 ? "يوم واحد" : n === 2 ? "يومين" : n <= 10 ? `${ar(n)} أيام` : `${ar(n)} يومًا`);

/** days بين تاريخين على مستوى اليوم (بدون ساعات) */
const dayDiff = (a: string, b: string) => Math.round((new Date(a + "T12:00:00").getTime() - new Date(b + "T12:00:00").getTime()) / 86400000);

export function dueInfo(due: string | null | undefined, now = new Date()): DueInfo | null {
  if (!due) return null;
  const days = dayDiff(due, now.toISOString().slice(0, 10));
  if (days > 0) return { state: days <= 3 ? "soon" : "ok", label: `متبقٍ ${daysWord(days)}`, days };
  if (days === 0) return { state: "today", label: "اليوم آخر موعد", days: 0 };
  return { state: "over", label: `انتهى الموعد قبل ${daysWord(-days)}`, days };
}
