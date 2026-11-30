import "@/lib/pdf-stream-polyfill";
export const DAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس"] as const;
export const PERIODS = [1, 2, 3, 4, 5, 6, 7] as const;
export const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });

/** يعرض الصف بدون كلمة «ابتدائي» لأنها واضحة وتأخذ مساحة. */
export const shortGrade = (g: string) => g.replace(/الابتدائي|ابتدائي/g, "").replace(/\s+/g, " ").trim();

/** تحويل الأرقام الغربية إلى أرقام عربية-هندية. */
export const arDigits = (s: string) => String(s).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));

/** توحيد اسم الفصل: «أ» و«1» و«١» كلها تصبح «١». */
const SECTION_LETTERS: Record<string, string> = {
  "أ": "١", "ا": "١", "ب": "٢", "ج": "٣", "د": "٤", "ه": "٥", "هـ": "٥", "و": "٦", "ز": "٧", "ح": "٨", "ط": "٩", "ي": "١٠", "ى": "١٠",
};
export const normSection = (s: string) => {
  const t = s.trim().replace(/هـ/g, "ه").replace(/[\u064B-\u0652\u0640]/g, "").replace(/\s+/g, "");
  if (!t) return "";
  return SECTION_LETTERS[t] ?? (/^[0-9]+$/.test(t) ? arDigits(t) : t);
};

/** ترتيب الفصول رقميًا مهما كان أسلوب تسميتها (أ، 1، ١). */
export const sectionIndex = (s: string) => {
  const n = normSection(s).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const num = parseInt(n, 10);
  return Number.isNaN(num) ? 99 : num;
};

const GRADE_ORD: Record<string, number> = { اول: 1, ثاني: 2, ثالث: 3, رابع: 4, خامس: 5, سادس: 6, سابع: 7, ثامن: 8, تاسع: 9 };

/** ترتيب الصف حسب الترتيب الدراسي: أول ١ ثم أول ٢ … ثاني ١ … حتى سادس ٢. */
export const gradeIndex = (g: string) => {
  const t = shortGrade(g || "").replace(/^(ال)/, "").replace(/أ/g, "ا").trim();
  return GRADE_ORD[t] ?? GRADE_ORD[t.split(" ")[0] ?? ""] ?? 99;
};

/** ترتيب فصلين: الصف أولًا ثم الشعبة. */
export const compareClasses = (a: { grade: string; section: string }, b: { grade: string; section: string }) =>
  gradeIndex(a.grade) - gradeIndex(b.grade) || sectionIndex(a.section) - sectionIndex(b.section);
export const classLabel = (grade: string, section: string) => {
  const g = shortGrade(grade).replace(/^ال(?=\S)/, "");
  const s = normSection(section);
  return s ? (g ? `${g} ${s}` : s) : g;
};

export const normName = (s: string) =>
  s.replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .replace(/[^\u0600-\u06FFa-zA-Z ]/g, " ").replace(/\s+/g, " ").trim();

export function matchTeacher<T extends { id: string; full_name: string }>(name: string, teachers: T[]): T | null {
  const n = normName(name);
  if (!n) return null;
  const exact = teachers.find((t) => normName(t.full_name) === n);
  if (exact) return exact;
  const inc = teachers.find((t) => { const m = normName(t.full_name); return m.includes(n) || n.includes(m); });
  if (inc) return inc;
  const parts = n.split(" ");
  const first = parts[0], last = parts[parts.length - 1];
  const fl = teachers.filter((t) => { const p = normName(t.full_name).split(" "); return p[0] === first && p[p.length - 1] === last; });
  return fl.length === 1 ? fl[0] ?? null : null;
}

/** Sunday=0 … Thursday=4; null for weekend. */
export function schoolDay(dateStr: string): number | null {
  const d = new Date(dateStr + "T12:00:00").getDay();
  return d <= 4 ? d : null;
}

const TONES = [
  "bg-primary/10 border-primary/30 text-primary",
  "bg-gold/15 border-gold/40 text-foreground",
  "bg-accent border-border text-accent-foreground",
  "bg-primary/5 border-primary/20 text-foreground",
  "bg-secondary border-border text-secondary-foreground",
];
export function toneFor(key: string) {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length] ?? TONES[0] ?? "";
}

/** pdfjs الحديث يستخدم Map.getOrInsertComputed غير المدعوم في كثير من المتصفحات. */
function polyfillMaps() {
  for (const C of [Map, WeakMap] as any[]) {
    const p = C.prototype;
    if (!p.getOrInsert) p.getOrInsert = function (k: any, v: any) { if (!this.has(k)) this.set(k, v); return this.get(k); };
    if (!p.getOrInsertComputed) p.getOrInsertComputed = function (k: any, f: (k: any) => any) { if (!this.has(k)) this.set(k, f(k)); return this.get(k); };
  }
  // Safari/iOS lacks async iteration of ReadableStream, used by pdf.js getTextContent.
  const RS = (globalThis as any).ReadableStream;
  if (RS && !RS.prototype[Symbol.asyncIterator]) {
    RS.prototype[Symbol.asyncIterator] = async function* (this: ReadableStream) {
      const reader = this.getReader();
      try { for (;;) { const { done, value } = await reader.read(); if (done) return; yield value; } }
      finally { reader.releaseLock(); }
    };
  }
}

export async function loadPdfjs() {
  polyfillMaps();
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  return pdfjs;
}

export async function pdfToImages(file: File, maxPages = 12): Promise<string[]> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  if (doc.numPages > maxPages) throw new Error(`الملف يحتوي أكثر من ${maxPages} صفحة؛ قسمه إلى ملفات أصغر حتى لا تُفقد حصص`);
  const out: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = vp.width; canvas.height = vp.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("تعذر تجهيز صفحات الملف");
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    out.push(canvas.toDataURL("image/jpeg", 0.85));
  }
  return out;
}
