export type Dir = "up" | "down";
export type Thresholds = { high: number; mid: number };
export const DEFAULT_TH: Thresholds = { high: 15, mid: 5 };

export const pct = (n: number, total: number) => (total > 0 ? (n / total) * 100 : 0);
export const r1 = (x: number) => Math.round(x * 10) / 10;

/** يُعيد التحسّن بالنقاط في الاتجاه المرغوب، ونسبة التغيّر منسوبة للقبلي */
export function change(pre: number, post: number, dir: Dir = "up") {
  const points = dir === "up" ? post - pre : pre - post;
  const rel = pre !== 0 ? (points / pre) * 100 : 0;
  return { points: r1(points), rel: r1(rel) };
}

export function level(points: number, th: Thresholds = DEFAULT_TH) {
  if (points >= th.high) return "أثر مرتفع";
  if (points >= th.mid) return "أثر متوسط";
  if (points > 0) return "أثر محدود";
  if (points === 0) return "دون تغيير";
  return "أثر عكسي";
}

export function targetMet(post: number, target: number | null, dir: Dir) {
  if (target == null || Number.isNaN(target)) return null;
  return dir === "up" ? post >= target : post <= target;
}

/** الكسب المعدّل (هيك): (البعدي − القبلي) ÷ (100 − القبلي) */
export function normalizedGain(pre: number, post: number) {
  return pre >= 100 ? 0 : r1(((post - pre) / (100 - pre)) * 100);
}

/** حجم الأثر (كوهين d) للعينات المترابطة */
export function cohenD(pairs: [number, number][]) {
  if (pairs.length < 2) return 0;
  const diffs = pairs.map(([a, b]) => b - a);
  const m = diffs.reduce((s, x) => s + x, 0) / diffs.length;
  const sd = Math.sqrt(diffs.reduce((s, x) => s + (x - m) ** 2, 0) / (diffs.length - 1));
  return sd === 0 ? 0 : Math.round((m / sd) * 100) / 100;
}
export const dLabel = (d: number) => (Math.abs(d) >= 0.8 ? "كبير" : Math.abs(d) >= 0.5 ? "متوسط" : Math.abs(d) >= 0.2 ? "صغير" : "ضئيل");

export function mastery(p: number, master: number, remedial: number) {
  return p >= master ? "متقن" : p >= remedial ? "يحتاج دعمًا" : "يحتاج علاجًا";
}
