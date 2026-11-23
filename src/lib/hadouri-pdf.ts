import { loadPdfjs } from './schedule-utils';
export async function readHadouriLines(file: File): Promise<{ source: string; page: number }[]> {
  if (file.size > 20 * 1024 * 1024) throw new Error('حجم الكشف أكبر من ٢٠ ميجابايت');
  const pdfjs = await loadPdfjs();
  const loading = pdfjs.getDocument({ data: await file.arrayBuffer(), disableFontFace: true, useSystemFonts: false });
  const doc = await loading.promise;
  try {
    if (doc.numPages > 50) throw new Error('الكشف أكثر من ٥٠ صفحة؛ قسمه إلى ملفات يومية أصغر');
    const out: { source: string; page: number }[] = [];
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number);
      const text = await page.getTextContent();
      const lines: { y: number; cells: { x: number; text: string }[] }[] = [];
      for (const item of text.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const y = item.transform[5] ?? 0, x = item.transform[4] ?? 0;
        let line = lines.find(l => Math.abs(l.y - y) < 3);
        if (!line) { line = { y, cells: [] }; lines.push(line); }
        line.cells.push({ x, text: item.str });
      }
      if (!lines.length) throw new Error(`الصفحة ${number} مصورة أو بلا نص مقروء؛ لا يمكن استخراجها بأمان، استخدم PDF نصيًا`);
      out.push(...lines.sort((a, b) => b.y - a.y).map(l => ({ page: number, source: l.cells.sort((a, b) => b.x - a.x).map(c => c.text).join(' ').trim() })));
      if (out.length > 2000) throw new Error('الكشف يحتوي أسطرًا كثيرة؛ قسمه حسب اليوم');
    }
    return out;
  } finally { await loading.destroy(); }
}