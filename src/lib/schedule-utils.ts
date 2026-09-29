export const DAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس"] as const;
export const PERIODS = [1, 2, 3, 4, 5, 6, 7] as const;
export const ar = (n: number) => n.toLocaleString("ar-SA");

/** يعرض الصف بدون كلمة «ابتدائي» لأنها واضحة وتأخذ مساحة. */
export const shortGrade = (g: string) => g.replace(/الابتدائي|ابتدائي/g, "").replace(/\s+/g, " ").trim();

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
  return fl.length === 1 ? fl[0]! : null;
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
  return TONES[h % TONES.length]!;
}

export async function pdfToImages(file: File, maxPages = 12): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const out: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = vp.width; canvas.height = vp.height;
    await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp }).promise;
    out.push(canvas.toDataURL("image/jpeg", 0.85));
  }
  return out;
}
