/**
 * هندسة ورقة التظليل A4 (بالملّيمتر). هذا الملف هو المرجع الوحيد للإحداثيات:
 * مولد الأوراق يرسم منه، ومحرك القراءة (المرحلة الثانية) يقرأ منه، فلا يختلفان.
 */
export const PAGE = { w: 210, h: 297 } as const;
export const FIDUCIAL = { size: 8, margin: 10 } as const;
export const QR = { x: 20, y: 24, size: 26 } as const;
export const GRID = { left: 18, right: 192, top: 96, rowH: 8.8, bubble: 5.2, gap: 7.4, numW: 9 } as const;
export const OPTION_LABELS = ["A", "B", "C", "D", "E"] as const;
export type QuestionCount = 20 | 40 | 60;

export type KeyItem = { answer: number | null; points: number; skill: string; outcome: string };

/** مراكز العلامات المرجعية الأربع بالترتيب: أعلى يسار، أعلى يمين، أسفل يمين، أسفل يسار */
export function fiducialCenters() {
  const { size, margin } = FIDUCIAL; const c = size / 2;
  return [
    { x: margin + c, y: margin + c },
    { x: PAGE.w - margin - c, y: margin + c },
    { x: PAGE.w - margin - c, y: PAGE.h - margin - c },
    { x: margin + c, y: PAGE.h - margin - c },
  ];
}

export function columnsFor(count: QuestionCount) { return count / 20; }

/** موضع رقم السؤال ومركز كل فقاعة. الأعمدة من اليمين لليسار، والخيارات A→ من يمين الرقم نحو اليسار */
export function questionLayout(q: number, count: QuestionCount, options: number) {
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
export function parseSheetCode(text: string) {
  const m = /^SLTN\|([0-9a-f-]{36})\|([0-9a-f-]{36}|KEY)$/i.exec(text.trim());
  return m ? { examId: m[1]!, contactId: m[2]! } : null;
}

export function blankKey(count: number): KeyItem[] { return Array.from({ length: count }, () => ({ answer: null, points: 1, skill: "", outcome: "" })); }
export function resizeKey(key: KeyItem[], count: number): KeyItem[] { return blankKey(count).map((b, i) => key[i] ?? b); }
export function keyTotal(key: KeyItem[]) { return key.reduce((s, k) => s + (Number(k.points) || 0), 0); }
export function keyMissing(key: KeyItem[], options: number) { return key.flatMap((k, i) => (k.answer === null || k.answer >= options || !(k.points > 0) ? [i + 1] : [])); }
