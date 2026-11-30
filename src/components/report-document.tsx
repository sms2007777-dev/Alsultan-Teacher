import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { PrintHeader } from '@/components/print-header';
import { BrandPrintHeader } from '@/components/brand-print-header';
import { printPage } from '@/lib/print';
import { reportNumber, reportPdfPages, type Report, type ReportFile } from '@/lib/performance-reports';
import navy from '@/assets/portfolio-cover-navy-gold.jpeg.asset.json';
import waves from '@/assets/portfolio-cover-waves.jpeg.asset.json';
import geometric from '@/assets/portfolio-cover-geometric.jpeg.asset.json';

export const REPORT_COVERS = [{ key: 'navy-gold', label: 'الكحلي والذهبي', url: navy.url }, { key: 'waves', label: 'الأمواج', url: waves.url }, { key: 'geometric', label: 'الهندسي', url: geometric.url }];
type Img = { src: string; caption: string };
const blobUrl = (blob: Blob) => new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = reject; r.readAsDataURL(blob); });

/** تقرير مختصر بلا غلاف، بالترويسة الرسمية، وبترتيب الإدخال نفسه. */
export function ReportDocument({ report, files, selected, onClose }: { report: Report; files: ReportFile[]; selected: string[]; onClose: () => void }) {
  const [images, setImages] = useState<Record<string, Img[]> | null>(null), [error, setError] = useState('');
  const items = useMemo(() => report.outline.filter(i => selected.includes(i.id)), [report.outline, selected]);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const out: Record<string, Img[]> = {};
        for (const file of files) {
          const res = await supabase.storage.from('performance-reports').download(file.path);
          if (res.error || !res.data) throw new Error(`تعذّر تحميل «${file.name}»`);
          const list = (out[file.section_id] ??= []);
          const name = file.name.replace(/\.[^.]+$/, '');
          if (file.mime === 'application/pdf') (await reportPdfPages(res.data, 1.4)).forEach(src => list.push({ src, caption: name }));
          else list.push({ src: await blobUrl(res.data), caption: name });
        }
        if (active) setImages(out);
      } catch (e) { if (active) setError(e instanceof Error ? e.message : 'تعذّر تجهيز التقرير'); }
    })();
    return () => { active = false; };
  }, [files]);
  const gallery = (list?: Img[]) => list?.length ? <div className="rep-grid">{list.map((p, i) => <figure key={i}><img src={p.src} alt="" /><figcaption>{p.caption}</figcaption></figure>)}</div> : null;
  const meta = [['اسم التقرير', report.title], ['إعداد', report.teacher_name], ['الصف والفصل', report.grade_class], ['تاريخ التنفيذ', report.exec_date ? new Date(report.exec_date).toLocaleDateString('ar-SA-u-ca-islamic-umalqura') : ''], ['عدد المستهدفين', report.target_count != null ? reportNumber(report.target_count) : ''], ['العام الدراسي', report.academic_year ? `${report.academic_year} هـ` : '']].filter(([, v]) => v);
  const goals = report.goals.split('\n').map(l => l.replace(/^\s*[\d٠-٩]+[.)\-–]\s*|^\s*[-•]\s*/, '').trim()).filter(Boolean);
  const doc = images && <section className="rep-doc" data-school-stamp-target dir="rtl">
    <BrandPrintHeader />
    <PrintHeader title={report.title} />
    <table className="rep-meta"><tbody>{meta.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
    {goals.length > 0 && <><h3>أهداف التقرير</h3><ol>{goals.map((g, i) => <li key={i}>{g}</li>)}</ol></>}
    {images['report-photos']?.length ? <><h3>صور التقرير</h3>{gallery(images['report-photos'])}</> : null}
    {items.map((item, n) => <div key={item.id}><h3>{reportNumber(n + 1)}. {item.title}</h3>{item.sections.map(s => <div key={s.id} className="rep-sec"><h4>{s.title}</h4>{s.body.trim() && <p>{s.body}</p>}{gallery(images[s.id])}</div>)}</div>)}
  </section>;
  const css = `.rep-doc{background:var(--print-paper);color:var(--print-ink);font-size:11pt;line-height:1.8}.rep-doc h3{color:var(--royal-700);font-weight:700;font-size:13pt;margin:12px 0 6px;border-bottom:1px solid var(--accent-gold);break-after:avoid}.rep-doc h4{font-weight:700;margin:8px 0 4px;break-after:avoid}.rep-doc p{white-space:pre-wrap;text-align:justify;margin:0 0 6px}.rep-doc ol{padding-inline-start:22px;list-style:decimal}.rep-meta{width:100%;border-collapse:collapse;margin:6px 0}.rep-meta th,.rep-meta td{border:1px solid var(--print-ink);padding:3px 8px;text-align:right}.rep-meta th{background:var(--royal-100);color:var(--royal-700);width:28%}.rep-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0}.rep-grid figure{break-inside:avoid;margin:0;text-align:center}.rep-grid img{width:100%;max-height:85mm;object-fit:contain;border:1px solid var(--border)}.rep-grid figcaption{font-size:9pt}.rep-print{display:none}@media print{@page{size:A4 portrait;margin:12mm}body *{visibility:hidden}.rep-print,.rep-print *{visibility:visible}.rep-print{display:block;position:absolute;inset:0;background:var(--print-paper)}}`;
  return <><style>{css}</style><Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="flex max-h-[92vh] max-w-3xl flex-col" dir="rtl"><DialogHeader><DialogTitle>معاينة التقرير</DialogTitle></DialogHeader>
    <Button className="self-start" disabled={!images} onClick={() => printPage()}><Printer />طباعة</Button>
    {error ? <p role="alert" className="text-destructive">{error}</p> : images ? <div className="min-h-0 flex-1 overflow-y-auto rounded border border-border bg-background p-4">{doc}</div> : <div className="flex items-center justify-center gap-3 p-8"><Loader2 className="animate-spin" />جارٍ تجهيز التقرير…</div>}
  </DialogContent></Dialog>{doc && createPortal(<div className="rep-print">{doc}</div>, document.body)}</>;
}
