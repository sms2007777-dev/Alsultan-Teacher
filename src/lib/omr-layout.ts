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
/** صيغة v3 بأحرف كبيرة وأرقام فقط (ترميز QR الأبجدي الرقمي) فتقل كثافة الرمز وتكبر مربعاته. v4 = صفحة الأسئلة المقالية. */
export type SheetKind = "mcq" | "essay";
export function pageSheetCode(examId: string, contactId: string | "KEY", pageIndex: number, kind: SheetKind = "mcq") { return `SLTN:${compact(examId)}:${compact(contactId)}:${pageIndex}:${kind === "essay" ? 4 : 3}`; }
export function parseSheetCode(text: string) {
  const t = text.trim();
  const v3 = /^SLTN:([0-9A-F]{32}):([0-9A-F]{32}|KEY):\d+:[34]$/i.exec(t);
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
/**
 * الأسئلة المقالية: تُطبع في صفحات مستقلة بعد صفحات التظليل، بمساحة أسطر للكتابة
 * وbox درجة لكل سؤال. لا يقرأها المحرك آليًا (رمزها v4)، فتُصحح يدويًا.
 */
export type EssayImage = { path: string; width: number; height: number };
export type EssayItem = { id: string; number: number; text: string; points: number; subject: string; lines: number; image?: EssayImage };
export const ESSAY = { top: 66, bottom: 276, lineH: 8, textH: 5, scoreH: 9, gap: 5, charsPerLine: 46 } as const;
export const essayLines = (q: EssayItem) => Math.max(1, Math.floor(Number(q.lines) || 1));
/** السطر كما يُطبع فعليًا: رقم السؤال ونصه ودرجته، وهو ما يُقاس عليه عدد الأسطر. */
export const essayCaption = (q: EssayItem) => `س${q.number}. ${q.text} (${q.subject || "بدون مادة"} · ${q.points} درجة)`;
export const essayTextLines = (q: EssayItem) => Math.max(1, Math.ceil(essayCaption(q).trim().length / ESSAY.charsPerLine));
export const essayImageHeight = (q: EssayItem) => q.image ? Math.min(65, 166 * q.image.height / Math.max(1, q.image.width)) : 0;
export const essayHeight = (q: EssayItem) => essayTextLines(q) * ESSAY.textH + (q.image ? essayImageHeight(q) + 4 : 0) + ESSAY.scoreH + essayLines(q) * ESSAY.lineH + ESSAY.gap;
export const essayTotal = (essays: EssayItem[]) => Math.round(essays.reduce((s, q) => s + (Number(q.points) || 0), 0) * 1000) / 1000;

/**
 * خانات الدرجة: عشرات ثم آحاد (كل منها ٠–٩) ثم خانة النصف، من اليمين إلى اليسار.
 * الطابعة ترسمها ومحرك القراءة يقرأها من نفس هذه الإحداثيات.
 */
export const GRADE = { bubble: 4.6, gap: 6.8, label: 12 } as const;
export type GradeGroup = "tens" | "units" | "half";
export type GradeBubble = { x: number; y: number; digit: number | null; group: GradeGroup };
export function essayGradeBubbles(top: number): GradeBubble[] {
  const cy = top + 1.2 + GRADE.bubble / 2;
  const x0 = PAGE.w - 22 - GRADE.label - GRADE.bubble / 2;
  const at = (i: number) => x0 - i * GRADE.gap;
  return [
    ...Array.from({ length: 10 }, (_, i) => ({ x: at(i), y: cy, digit: i, group: "tens" as const })),
    ...Array.from({ length: 10 }, (_, i) => ({ x: at(11 + i), y: cy, digit: i, group: "units" as const })),
    { x: at(22), y: cy, digit: null, group: "half" as const },
  ];
}

export type EssayBlock = { essay: EssayItem; index: number; y: number; height: number; textTop: number; imageTop: number; linesTop: number; gradeTop: number; bubbles: GradeBubble[] };
/** موضع نص السؤال وأسطر الكتابة وخانات الدرجة داخل الصفحة، من نفس حساب الارتفاع. */
export function essayBlock(essay: EssayItem, y: number, index: number): EssayBlock {
  const textTop = y;
  const imageTop = textTop + essayTextLines(essay) * ESSAY.textH;
  const linesTop = imageTop + (essay.image ? essayImageHeight(essay) + 4 : 0);
  const gradeTop = linesTop + essayLines(essay) * ESSAY.lineH + 1;
  return { essay, index, y, height: essayHeight(essay), textTop, imageTop, linesTop, gradeTop, bubbles: essayGradeBubbles(gradeTop) };
}

export type EssayPage = { pageIndex: number; items: EssayBlock[] };
/** توزيع الأسئلة على صفحات A4: لا يبدأ سؤال في صفحة وهو لا يسعها، وسؤال واحد أطول من صفحة يبقى في صفحته. */
export function paginateEssays(essays: EssayItem[]): EssayPage[] {
  const pages: EssayPage[] = [];
  let items: EssayBlock[] = [], y = ESSAY.top;
  essays.forEach((essay, index) => {
    let block = essayBlock(essay, y, index);
    if (items.length && y + block.height > ESSAY.bottom) { pages.push({ pageIndex: pages.length, items }); items = []; y = ESSAY.top; }
    block = essayBlock(essay, y, index);
    items.push(block); y += block.height;
  });
  if (items.length) pages.push({ pageIndex: pages.length, items });
  return pages;
}

/** v1 is the existing printed geometry; keep its coordinates stable for locked exams. */
export type EssayPageMap = { version: 1; mcqPageCount: number; essayPages: { pageIndex: number; blocks: { index: number; y: number }[] }[] };
export function buildEssayPageMap(parts: ExamPart[], options: number, restart: boolean, essays: EssayItem[]): EssayPageMap {
  const mcqPageCount = paginateParts(parts, options, restart).length;
  return { version: 1, mcqPageCount, essayPages: paginateEssays(essays).map((p) => ({ pageIndex: mcqPageCount + p.pageIndex, blocks: p.items.map((b) => ({ index: b.index, y: b.y })) })) };
}
export function resolveEssayPages(essays: EssayItem[], map: EssayPageMap): EssayPage[] {
  if (map.version !== 1) throw new Error("إصدار توزيع صفحات المقالي غير مدعوم؛ لا تُعد طباعة الاختبار بتوزيع مختلف.");
  const seen = new Set<number>();
  const pages = map.essayPages.map((p, local) => {
    if (p.pageIndex !== map.mcqPageCount + local || !p.blocks.length) throw new Error("توزيع صفحات المقالي غير صالح.");
    return { pageIndex: local, items: p.blocks.map((b) => {
      const q = essays[b.index];
      if (!q || seen.has(b.index) || b.index !== seen.size || !Number.isFinite(b.y)) throw new Error("أسئلة صفحة المقالي غير مطابقة للاختبار.");
      seen.add(b.index); return essayBlock(q, b.y, b.index);
    }) };
  });
  if (seen.size !== essays.length) throw new Error("توزيع صفحات المقالي غير مكتمل.");
  return pages;
}

/** أخطاء تمنع الحفظ أو القفل: نص فارغ، درجة غير محددة، رقم ناقص أو مكرر. */
export function essayIssues(essays: EssayItem[]) {
  const seen = new Set<number>();
  return essays.flatMap((q, i) => {
    const n = Math.floor(Number(q.number) || 0), bad: string[] = [];
    if (!q.text.trim() && !q.image?.path) bad.push(`السؤال ${n || i + 1}: النص فارغ`);
    if (q.image && (!(q.image.width > 0) || !(q.image.height > 0))) bad.push(`السؤال ${n || i + 1}: أبعاد الصورة غير صالحة`);
    if (q.image && essayHeight(q) > ESSAY.bottom - ESSAY.top) bad.push(`السؤال ${n || i + 1}: قلّل أسطر الإجابة أو طول النص ليكتمل في صفحة واحدة`);
    if (!(Number(q.points) > 0)) bad.push(`السؤال ${n || i + 1}: الدرجة غير محددة`);
    if (n < 1) bad.push(`السؤال ${i + 1}: رقم السؤال غير صحيح`);
    else if (seen.has(n)) bad.push(`السؤال ${n}: رقم مكرر`);
    else seen.add(n);
    return bad;
  });
}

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
