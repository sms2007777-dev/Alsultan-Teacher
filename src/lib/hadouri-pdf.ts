import { normalizeHadouriName } from './hadouri';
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
// Excel reports: one row per person; the arrival time comes from the «حضور» column.
export async function readHadouriExcel(file: File): Promise<HadouriPdfLine[]> {
  if (file.size > 20 * 1024 * 1024) throw new Error('حجم الملف أكبر من ٢٠ ميجابايت');
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
  const out: HadouriPdfLine[] = [];
  wb.SheetNames.forEach((name, si) => {
    const sheet = wb.Sheets[name];
    if (!sheet) return;
    const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: '' });
    let arrivalCol = -1, departureCol = -1, departureDateCol = -1;
    for (const row of grid) {
      const cells = row.map(c => String(c ?? '').trim());
      if (!cells.some(Boolean)) continue;
      const header = cells.findIndex(c => /^(?:(?:وقت|توقيت)\s*)?(?:ال)?حضور$/.test(normalizeHadouriName(c)));
      if (header >= 0) { arrivalCol = header; departureCol = cells.findIndex(c => /^(?:(?:وقت|توقيت)\s*)?(?:ال)?انصراف$/.test(normalizeHadouriName(c))); departureDateCol = cells.findIndex(c => /^تاريخ (?:ال)?انصراف$/.test(normalizeHadouriName(c))); continue; }
      out.push({ source: cells.filter(Boolean).join(' '), page: si + 1, ...(arrivalCol >= 0 ? { arrival: cells[arrivalCol] ?? '' } : {}), ...(departureCol >= 0 ? { departure: [cells[departureCol], departureDateCol >= 0 ? cells[departureDateCol] : ''].filter(Boolean).join(' ') } : {}) });
    }
  });
  if (!out.length) throw new Error('لم أجد أسطرًا في ملف Excel');
  if (out.length > 2000) throw new Error('الملف يحتوي أسطرًا كثيرة؛ قسمه حسب اليوم');
  return out;
}
