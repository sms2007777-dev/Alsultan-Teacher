import { loadPdfjs } from './schedule-utils';
import { hadouriPageLines, type HadouriPdfCell, type HadouriPdfLine } from './hadouri-pdf-layout';
export async function readHadouriLines(file: File): Promise<HadouriPdfLine[]> {
  if (file.size > 20 * 1024 * 1024) throw new Error('حجم الكشف أكبر من ٢٠ ميجابايت');
  const pdfjs = await loadPdfjs();
  const loading = pdfjs.getDocument({ data: await file.arrayBuffer(), disableFontFace: true, useSystemFonts: false });
  const doc = await loading.promise;
  try {
    if (doc.numPages > 50) throw new Error('الكشف أكثر من ٥٠ صفحة؛ قسمه إلى ملفات يومية أصغر');
    const out: HadouriPdfLine[] = [];
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number);
      const text = await page.getTextContent();
      const cells: HadouriPdfCell[] = [];
      for (const item of text.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const y = item.transform[5] ?? 0, x = item.transform[4] ?? 0;
        cells.push({ x, y, width: item.width, text: item.str });
      }
      if (!cells.length) throw new Error(`الصفحة ${number} مصورة أو بلا نص مقروء؛ لا يمكن استخراجها بأمان، استخدم PDF نصيًا`);
      out.push(...hadouriPageLines(cells, number));
      if (out.length > 2000) throw new Error('الكشف يحتوي أسطرًا كثيرة؛ قسمه حسب اليوم');
    }
    return out;
  } finally { await loading.destroy(); }
}