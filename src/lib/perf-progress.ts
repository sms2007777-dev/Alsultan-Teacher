// مؤشر إنجاز شواهد الأداء: حسابات بحتة من عدد الشواهد الفعلية في كل بند.
export const REQ_PER_ITEM = 3;

export type Level = { key: "start" | "bronze" | "silver" | "gold" | "diamond"; min: number; name: string; title: string; message: string };

export const LEVELS: Level[] = [
  { key: "start", min: 0, name: "البداية", title: "خطوة الألف ميل", message: "كل إنجاز عظيم بدأ بشاهد واحد. ابدأ الآن وستُدهش نفسك." },
  { key: "bronze", min: 25, name: "البرونزي", title: "انطلاقة واثقة", message: "ربع الطريق خلفك! أثرك بدأ يظهر، واصل بنفس الهمّة." },
  { key: "silver", min: 50, name: "الفضي", title: "في منتصف المجد", message: "نصف ملفك مكتمل. أنت تصنع فرقًا حقيقيًا في مدرستك." },
  { key: "gold", min: 75, name: "الذهبي", title: "على أعتاب القمة", message: "ثلاثة أرباع الإنجاز! القمة تناديك باسمك." },
  { key: "diamond", min: 100, name: "الماسي", title: "ملف إنجاز مكتمل", message: "اكتمل ملفك بالكامل. عطاؤك قدوة، وإنجازك وسام فخر للمدرسة." },
];

export function levelFor(pct: number): Level {
  let l: Level = LEVELS[0]!;
  for (const x of LEVELS) if (pct >= x.min) l = x;
  return l;
}

export type Progress = { total: number; done: number; pct: number; counts: Record<string, number> };

/** النسبة: كل بند يحتاج ٣ شواهد، ويُحتسب جزئيًا حتى اكتماله. */
export function computeProgress(itemNos: string[], evidenceItemNos: string[]): Progress {
  const counts: Record<string, number> = {};
  for (const n of itemNos) counts[n] = 0;
  for (const n of evidenceItemNos) if (n in counts) counts[n] = (counts[n] ?? 0) + 1;
  const total = itemNos.length;
  const done = itemNos.filter((n) => (counts[n] ?? 0) >= REQ_PER_ITEM).length;
  const credit = itemNos.reduce((s, n) => s + Math.min(counts[n] ?? 0, REQ_PER_ITEM) / REQ_PER_ITEM, 0);
  const pct = total ? Math.round((credit / total) * 100) : 0;
  return { total, done, pct, counts };
}

export type CelebrationKind = "evidence" | "item" | "level" | "all";

/** يحدد نوع الاحتفال بمقارنة الحالة قبل الرفع وبعده. */
export function celebrationFor(before: Progress, after: Progress): CelebrationKind | null {
  if (after.total && after.done === after.total && before.done < before.total) return "all";
  if (levelFor(after.pct).min > levelFor(before.pct).min) return "level";
  if (after.done > before.done) return "item";
  const added = Object.keys(after.counts).some((k) => (after.counts[k] ?? 0) > (before.counts[k] ?? 0));
  return added ? "evidence" : null;
}

const EVIDENCE_LINES = ["شاهد جديد يضيء ملفك ✨", "خطوة رائعة! ملفك يكبر بإنجازك", "أحسنت، كل شاهد قصة نجاح", "رائع! اقتربت من اكتمال البند"];
const ITEM_LINES = ["بند مكتمل! وسام جديد على صدرك 🏅", "ما شاء الله! أنجزت البند بإتقان", "بند آخر يكتمل.. أنت مبدع"];

export function lineFor(kind: CelebrationKind, seed: number): string {
  if (kind === "all") return "مبارك! اكتمل ملف إنجازك بالكامل 🏆";
  const arr = kind === "evidence" ? EVIDENCE_LINES : ITEM_LINES;
  return arr[Math.abs(seed) % arr.length] ?? arr[0]!;
}

/** تذكير لطيف بالبند الأقرب للاكتمال. */
export function nearestItem(itemNos: string[], counts: Record<string, number>): { no: string; left: number } | null {
  let best: { no: string; left: number } | null = null;
  for (const n of itemNos) {
    const left = REQ_PER_ITEM - Math.min(counts[n] ?? 0, REQ_PER_ITEM);
    if (left > 0 && (!best || left < best.left)) best = { no: n, left };
  }
  return best;
}

export type PerfCat = "principal" | "deputy" | "counselor" | "activity" | "teacher";
export function detectPerfCat(position: string): PerfCat | null {
  if (/مدير/.test(position)) return "principal";
  if (/وكيل/.test(position)) return "deputy";
  if (/موجه|مرشد/.test(position)) return "counselor";
  if (/رائد/.test(position)) return "activity";
  return null;
}
