export type PerfNotice = { id: string; kind: "delete" | "move"; item_no: string; to_item: string | null; name: string; seen: boolean; created_at: string; path?: string | null; mime?: string | null };

export const DELETE_LINES = [
  "كل شاهد يُراجع هو خطوة نحو ملف أقوى — ارفع بديلًا يليق بتميزك ✨",
  "الجودة قبل العدد، وأنت أهلٌ للأفضل — شاهدك القادم سيكون أوضح وأقوى 💪",
  "المراجعة دليل اهتمام بملفك؛ اجعلها فرصة لشاهد يعكس أثرك الحقيقي 🌟",
  "ملفك يُصقل كما تُصقل الجواهر — أضف شاهدًا مطابقًا للبند وتألّق 💎",
  "لا تتوقف هنا؛ خطوة واحدة وتعيد البند أجمل مما كان 🚀",
];

export const MOVE_LINES = [
  "شاهدك في مكانه الصحيح الآن، فصار ملفك أدق وأرتب 🎯",
  "رتّبنا لك الشاهد في البند الأنسب ليُحسب لك كما يجب ✅",
  "نقلة صغيرة تصنع فرقًا كبيرًا في دقة ملفك — استمر في التميز 🌟",
];

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Stable motivational line per notice so it never changes between visits. */
export const noticeLine = (n: Pick<PerfNotice, "id" | "kind">) => {
  const list = n.kind === "delete" ? DELETE_LINES : MOVE_LINES;
  return list[hash(n.id) % list.length]!;
};
