import "@/lib/pdf-stream-polyfill";
import type { Database } from '@/integrations/supabase/types';

export type ReportSection = { id: string; title: string; body: string };
export type ReportItem = { id: string; title: string; sections: ReportSection[] };
export type Report = Omit<Database['public']['Tables']['performance_reports']['Row'], 'outline'> & { outline: ReportItem[] };
export type ReportFile = Database['public']['Tables']['performance_report_files']['Row'];
export const reportNumber = (n: number) => n.toLocaleString('ar-SA', { useGrouping: false });
export function moveReportEntry<T>(entries: T[], index: number, direction: number): T[] {
  const next = [...entries], target = index + direction;
  if (target < 0 || target >= next.length) return entries;
  const current = next[index], other = next[target];
  if (current === undefined || other === undefined) return entries;
  next[index] = other; next[target] = current; return next;
}
export function mergeReportOutline(existing: ReportItem[], incoming: ReportItem[]): ReportItem[] {
  const next = existing.map(item => ({ ...item, sections: [...item.sections] }));
  for (const item of incoming) {
    const match = next.find(row => row.title.trim() === item.title.trim());
    if (!match) next.push(item);
    else for (const section of item.sections) if (!match.sections.some(row => row.title.trim() === section.title.trim())) match.sections.push(section);
  }
  return next;
}

/** All PDF pages are rendered, including scanned pages; callers batch OCR, never truncate. */
export async function reportPdfPages(blob: Blob, scale = 1.5) {
  for (const proto of [Map.prototype, WeakMap.prototype] as unknown as Record<string, unknown>[]) {
    if (!proto['getOrInsertComputed']) Object.defineProperty(proto, 'getOrInsertComputed', { configurable: true, value(this: Map<unknown, unknown>, key: unknown, make: (k: unknown) => unknown) { if (!this.has(key)) this.set(key, make(key)); return this.get(key); } });
    if (!proto['getOrInsert']) Object.defineProperty(proto, 'getOrInsert', { configurable: true, value(this: Map<unknown, unknown>, key: unknown, value: unknown) { if (!this.has(key)) this.set(key, value); return this.get(key); } });
  }
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
  const loading = pdfjs.getDocument({ data: await blob.arrayBuffer() });
  const doc = await loading.promise;
  const pages: string[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas'); canvas.width = viewport.width; canvas.height = viewport.height;
      const context = canvas.getContext('2d'); if (!context) throw new Error('تعذّر تجهيز صفحة PDF');
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      pages.push(canvas.toDataURL('image/jpeg', 0.88)); page.cleanup();
    }
    return pages;
  } finally { await loading.destroy(); }
}