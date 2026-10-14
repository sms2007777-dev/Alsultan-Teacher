import { useEffect, useMemo, useRef, useState } from 'react';
import { FileDown, Loader2, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { reportNumber, reportPdfPages, type Report, type ReportFile } from '@/lib/performance-reports';
import moeLogo from '@/assets/moe-official-logo-transparent.png';
import navy from '@/assets/portfolio-cover-navy-gold.jpeg.asset.json';
import waves from '@/assets/portfolio-cover-waves.jpeg.asset.json';
import geometric from '@/assets/portfolio-cover-geometric.jpeg.asset.json';
import './report-document.css';

export const REPORT_COVERS = [{ key: 'navy-gold', label: 'الكحلي والذهبي', url: navy.url }, { key: 'waves', label: 'الأمواج', url: waves.url }, { key: 'geometric', label: 'الهندسي', url: geometric.url }];
type ContentPage = { main: string; section: string; sectionId: string; body?: string; src?: string; caption?: string };
function chunks(text: string) {
  const parts: string[] = []; let remaining = text.trim();
  while (remaining) { let end = Math.min(850, remaining.length); if (end < remaining.length) { const space = remaining.lastIndexOf(' ', end); if (space > 600) end = space; } parts.push(remaining.slice(0, end)); remaining = remaining.slice(end).trimStart(); }
  return parts;
}
const blobUrl = (blob: Blob) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(blob); });

export function ReportDocument({ report, files, selected, onClose }: { report: Report; files: ReportFile[]; selected: string[]; onClose: () => void }) {
  const [pages, setPages] = useState<ContentPage[]>([]), [busy, setBusy] = useState(true), [error, setError] = useState(''), [url, setUrl] = useState('');
  const root = useRef<HTMLDivElement>(null); const pdfBlob = useRef<Blob | null>(null);
  const items = useMemo(() => report.outline.filter(item => selected.includes(item.id)), [report.outline, selected]);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const output: ContentPage[] = [];
        for (const item of items) {
          if (!item.sections.length) output.push({ main: item.title, section: '', sectionId: item.id, body: 'لا توجد أقسام فرعية.' });
          for (const section of item.sections) {
            const related = files.filter(file => file.section_id === section.id);
            const textPages = chunks(section.body);
            for (const body of textPages) output.push({ main: item.title, section: section.title, sectionId: section.id, body });
            for (const file of related) {
              const result = await supabase.storage.from('performance-reports').download(file.path);
              if (result.error || !result.data) throw new Error(`تعذّر تحميل الشاهد «${file.name}»؛ لم يُصدر تقرير ناقص.`);
              const images = file.mime === 'application/pdf' ? await reportPdfPages(result.data, 1.7) : [await blobUrl(result.data)];
              for (const [i, src] of images.entries()) output.push({ main: item.title, section: section.title, sectionId: section.id, src, caption: `${file.name} — ${reportNumber(i + 1)} / ${reportNumber(images.length)}` });
            }
            if (!textPages.length && !related.length) output.push({ main: item.title, section: section.title, sectionId: section.id, body: 'لم ترفق شواهد لهذا القسم.' });
          }
        }
        if (active) { setPages(output); setBusy(false); }
      } catch (e) { if (active) { setError(e instanceof Error ? e.message : 'تعذّر تجهيز التقرير'); setBusy(false); } }
    })();
    return () => { active = false; };
  }, [items, files]);
  const entries = items.flatMap(item => [{ id: item.sections[0]?.id ?? item.id, title: item.title, child: false }, ...item.sections.map(section => ({ id: section.id, title: section.title, child: true }))]);
  const indexCount = Math.max(1, Math.ceil(entries.length / 5));
  const makePdf = async () => {
    if (!root.current) throw new Error('لا توجد صفحات');
    const [{ toJpeg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
    await document.fonts.ready;
    await Promise.all(Array.from(root.current.querySelectorAll('img')).map(image => image.decode()));
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    for (const [index, page] of Array.from(root.current.querySelectorAll<HTMLElement>('.report-sheet')).entries()) {
      if (page.scrollHeight > page.clientHeight + 1) throw new Error('محتوى إحدى الصفحات تجاوز المساحة؛ يرجى تقصير العنوان أو النص.');
      const src = await toJpeg(page, { quality: 0.94, pixelRatio: 1.7, width: 794, height: 1123, cacheBust: false });
      if (index) pdf.addPage(); pdf.addImage(src, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    }
    return pdf.output('blob');
  };
  useEffect(() => {
    if (busy || error || !pages.length) return;
    let active = true; let objectUrl = '';
    void makePdf().then(blob => { if (!active) return; pdfBlob.current = blob; objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); }).catch(e => { if (active) setError(e instanceof Error ? e.message : 'تعذّر إصدار PDF'); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [pages, busy, error]);
  const download = () => { if (!url) return; const a = document.createElement('a'); a.href = url; a.download = `${report.title}.pdf`; a.click(); };
  const print = () => { if (!url) return; const tab = window.open(url, '_blank'); if (!tab) { toast.error('اسمح بفتح نافذة التقرير للطباعة'); return; } tab.addEventListener('load', () => { try { tab.print(); } catch { /* PDF viewer has native print */ } }, { once: true }); };
  const footer = (no: number) => <footer><span>{report.teacher_name}</span><span>{reportNumber(no)}</span></footer>;
  const header = (title: string) => <header><img src={moeLogo} alt="وزارة التعليم" /><strong>{title}</strong></header>;
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent className="report-preview-dialog" dir="rtl"><DialogHeader><DialogTitle>{report.title}</DialogTitle></DialogHeader><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!url} onClick={download}><FileDown />تصدير PDF</Button><Button disabled={!url} onClick={print}><Printer />طباعة</Button></div>{error ? <p role="alert" className="text-destructive">{error}</p> : url ? <iframe title="معاينة التقرير" src={url} /> : <div className="flex flex-1 items-center justify-center gap-3"><Loader2 className="animate-spin" />جارٍ تجهيز جميع صفحات التقرير…</div>}
    {!busy && !error && <div ref={root} className="report-capture" aria-hidden="true"><section className="report-sheet report-cover"><img src={REPORT_COVERS.find(c => c.key === report.cover)?.url ?? navy.url} className="report-cover-bg" alt="" /><div className="report-cover-content"><img src={moeLogo} alt="" /><h1 className={report.title.length > 85 ? 'is-long' : ''}>{report.title}</h1><p>إعداد</p><h2>{report.teacher_name}</h2><p>{report.school_name}</p><p className="report-cover-year">العام الدراسي {report.academic_year} هـ</p></div>{footer(1)}</section>
      {Array.from({ length: indexCount }, (_, n) => <section key={`index-${n}`} className="report-sheet">{header(n ? 'فهرس المحتويات — تابع' : 'فهرس المحتويات')}{entries.slice(n * 5, n * 5 + 5).map((entry, i) => <div key={`${entry.id}-${i}`} className={`report-index-row ${entry.child ? 'is-child' : ''}`}><span>{entry.title}</span><b>{reportNumber(indexCount + 2 + Math.max(0, pages.findIndex(p => p.sectionId === entry.id)))}</b></div>)}{footer(n + 2)}</section>)}
      {pages.map((page, n) => <section key={n} className="report-sheet">{header(page.main)}{page.section && <h3>{page.section}</h3>}{page.src ? <><img src={page.src} alt="" className="report-image" /><p className="report-file-caption">{page.caption}</p></> : <p>{page.body}</p>}{footer(indexCount + 2 + n)}</section>)}
    </div>}
  </DialogContent></Dialog>;
}