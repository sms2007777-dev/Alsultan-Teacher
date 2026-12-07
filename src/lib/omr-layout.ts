/**
 * هندسة ورقة التظليل A4 (بالملّيمتر). هذا الملف هو المرجع الوحيد للإحداثيات:
 * مولد الأوراق يرسم منه، ومحرك القراءة (المرحلة الثانية) يقرأ منه، فلا يختلفان.
 */
export const PAGE = { w: 210, h: 297 } as const;
export const FIDUCIAL = { size: 8, margin: 10 } as const;
/** QR الحالي أكبر وبترميز مضغوط ليُقرأ من تصوير الجوال؛ LEGACY_QR لأوراق طُبعت قبل ذلك. */
export const QR = { x: 20, y: 24, size: 30 } as const;
export const LEGACY_QR = { x: 20, y: 24, size: 26 } as const;
export const GRID = { left: 18, right: 192, top: 96, rowH: 8.8, bubble: 5.2, gap: 7.4, numW: 9 } as const;
export const OPTION_LABELS = ["A", "B", "C", "D", "E"] as const;

export type KeyItem = { answer: number | null; points: number; skill: string; outcome: string };
export type ExamPart = { id: string; subject: string; question_count: number; answer_key: KeyItem[] };

/**
 * مراكز العلامات المرجعية الأربع بالترتيب: أعلى يسار، أعلى يمين، أسفل يمين، أسفل يسار.
 * عند تمرير عدد صفوف الصفحة (أوراق v3) ترتفع العلامتان السفليتان إلى ما بعد آخر صف،
 * فتصغر المساحة المطلوب تصويرها بالجوال. دون تمريره تبقى مواضع الأوراق القديمة.
 */
export function fiducialCenters(rows?: number) {
  const { size, margin } = FIDUCIAL; const c = size / 2;
  const bottom = rows && rows > 0 ? Math.min(PAGE.h - margin - c, GRID.top + rows * GRID.rowH + 5 + c) : PAGE.h - margin - c;
  return [
    { x: margin + c, y: margin + c },
    { x: PAGE.w - margin - c, y: margin + c },
    { x: PAGE.w - margin - c, y: bottom },
    { x: margin + c, y: bottom },
  ];
}
/** أكبر عدد صفوف أسئلة في الصفحة (لتحديد موضع العلامتين السفليتين). */
export function pageRows(page: { items: { layout: { y: number } }[] } | undefined) {
  if (!page?.items.length) return 20;
  return Math.max(...page.items.map((i) => Math.round((i.layout.y - GRID.top - GRID.rowH / 2) / GRID.rowH) + 1));
}

export function columnsFor(count: number) { return Math.max(1, Math.ceil(count / 20)); }

/** موضع رقم السؤال ومركز كل فقاعة. الأعمدة من اليمين لليسار، والخيارات A→ من يمين الرقم نحو اليسار */
export function questionLayout(q: number, count: number, options: number) {
  const cols = columnsFor(count);
  const col = Math.floor(q / 20); const row = q % 20;
  const colW = (GRID.right - GRID.left) / cols;
  const blockW = GRID.numW + options * GRID.gap;
  const colRight = GRID.right - col * colW - (colW - blockW) / 2;
  const cy = GRID.top + row * GRID.rowH + GRID.rowH / 2;
  const numX = colRight - GRID.numW / 2;
  const bubbles = Array.from({ length: options }, (_, o) => ({ x: colRight - GRID.numW - GRID.gap / 2 - o * GRID.gap, y: cy }));
  return { numX, y: cy, bubbles };
}

export function sheetCode(examId: string, contactId: string | "KEY") { return `SLTN|${examId}|${contactId}`; }
const compact = (id: string) => (id === "KEY" ? "KEY" : id.replace(/-/g, "").toUpperCase());
const dashed = (hex: string) => (hex.toUpperCase() === "KEY" ? "KEY" : hex.toLowerCase().replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5"));
/** صيغة v3 بأحرف كبيرة وأرقام فقط (ترميز QR الأبجدي الرقمي) فتقل كثافة الرمز وتكبر مربعاته. */
export function pageSheetCode(examId: string, contactId: string | "KEY", pageIndex: number) { return `SLTN:${compact(examId)}:${compact(contactId)}:${pageIndex}:3`; }
export function parseSheetCode(text: string) {
  const t = text.trim();
  const v3 = /^SLTN:([0-9A-F]{32}):([0-9A-F]{32}|KEY):\d+:3$/i.exec(t);
  if (v3) return { examId: dashed(v3[1]!), contactId: dashed(v3[2]!) };
  const m = /^SLTN\|([0-9a-f-]{36})\|([0-9a-f-]{36}|KEY)(?:\|\d+\|2)?$/i.exec(t);
  return m ? { examId: m[1]!, contactId: m[2]! } : null;
}
export function parsePageSheetCode(text: string) {
  const identity = parseSheetCode(text);
  if (!identity) return null;
  const fields = text.trim().split(/[|:]/);
  return { ...identity, pageIndex: fields.length === 5 ? Number(fields[3]) : 0, version: fields.length === 5 ? Number(fields[4]) : 1 };
}

export function blankKey(count: number): KeyItem[] { return Array.from({ length: Math.max(0, count) }, () => ({ answer: null, points: 1, skill: "", outcome: "" })); }
export function resizeKey(key: KeyItem[], count: number): KeyItem[] { return blankKey(count).map((b, i) => key[i] ?? b); }
export function keyTotal(key: KeyItem[]) { return Math.round(key.reduce((s, k) => s + (Number(k.points) || 0), 0) * 1000) / 1000; }
export function keyMissing(key: KeyItem[], options: number) { return key.flatMap((k, i) => (k.answer === null || k.answer >= options || !(k.points > 0) ? [i + 1] : [])); }

/** توزيع درجة المادة بالتساوي مع بقاء مجموع الدرجات مطابقًا تمامًا للدرجة المطلوبة. */
export function distributePoints(key: KeyItem[], total: number): KeyItem[] {
  if (!key.length || !(total > 0)) return key.map((k) => ({ ...k, points: 0 }));
  const each = Math.floor((total / key.length) * 1000) / 1000;
  return key.map((k, i) => ({ ...k, points: i === key.length - 1 ? Math.round((total - each * (key.length - 1)) * 1000) / 1000 : each }));
}

export function resizePartQuestions(part: ExamPart, count: number): ExamPart {
  const safe = Math.max(0, Math.floor(count));
  return { ...part, question_count: safe, answer_key: distributePoints(resizeKey(part.answer_key, safe), keyTotal(part.answer_key)) };
}

/** توزيع الإجمالي بالتساوي عند تغييره أو إضافة مادة، ثم يمكن للمستخدم ضبط كل مادة يدويًا. */
export function rebalanceParts(parts: ExamPart[], total: number): ExamPart[] {
  if (!parts.length) return parts;
  const base = Math.floor(total / parts.length);
  return parts.map((part, i) => resizePartQuestions(part, base + (i < total % parts.length ? 1 : 0)));
}

export function partsTotal(parts: ExamPart[]) { return Math.round(parts.reduce((sum, p) => sum + keyTotal(p.answer_key), 0) * 1000) / 1000; }
export function partsMissing(parts: ExamPart[], options: number) {
  let offset = 0;
  return parts.flatMap((part) => {
    const missing = keyMissing(part.answer_key, options).map((n) => n + offset);
    offset += part.question_count;
    return missing;
  });
}

export function partRanges(parts: ExamPart[], restartNumbering = false) {
  let offset = 0;
  return parts.map((part) => {
    const start = restartNumbering ? 1 : offset + 1;
    offset += part.question_count;
    return { ...part, start, end: restartNumbering ? part.question_count : offset, total: keyTotal(part.answer_key) };
  });
}

/** فصل المواد بصريًا مستقل عن الترقيم؛ إعادة الترقيم خيار خاص بالاختبار. */
export function paginateParts(parts: ExamPart[], options: number, restartNumbering = false) {
  if (restartNumbering || parts.length > 1) {
    let offset = 0;
    const columns = parts.flatMap((part, partIndex) => {
      const chunks = [];
      for (let start = 0; start < part.answer_key.length; start += 20) {
        chunks.push(part.answer_key.slice(start, start + 20).map((key, i) => ({ partIndex, localIndex: start + i, number: (restartNumbering ? 0 : offset) + start + i + 1, key })));
      }
      offset += part.question_count;
      return chunks;
    });
    const pages = [];
    for (let start = 0; start < columns.length; start += 3) {
      const group = columns.slice(start, start + 3);
      pages.push({ pageIndex: pages.length, items: group.flatMap((column, col) => column.map((item, row) => ({
        ...item, layout: questionLayout(col * 20 + row, group.length * 20, options),
      }))) });
    }
    return pages;
  }
  const all = parts.flatMap((part, partIndex) => part.answer_key.map((key, localIndex) => ({ partIndex, localIndex, key })));
  const pages: typeof all[] = [];
  for (let i = 0; i < all.length; i += 60) pages.push(all.slice(i, i + 60));
  return pages.map((items, pageIndex) => ({
    pageIndex,
    items: items.map((item, localIndex) => ({ ...item, number: pageIndex * 60 + localIndex + 1, layout: questionLayout(localIndex, items.length, options) })),
  }));
}
