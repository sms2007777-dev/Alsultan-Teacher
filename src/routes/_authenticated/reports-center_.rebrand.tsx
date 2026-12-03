import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, Printer, Upload } from "lucide-react";
import { toast } from "sonner";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { fileToPages } from "@/lib/report-rebrand";

export const Route = createFileRoute("/_authenticated/reports-center_/rebrand")({ component: Rebrand });

function Rebrand() {
  const [pages, setPages] = useState<string[]>([]);
  const [cut, setCut] = useState(15);
  const [allPages, setAllPages] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ratio, setRatio] = useState<Record<number, number>>({});
  const load = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try { const all: string[] = []; for (const f of Array.from(files)) all.push(...await fileToPages(f)); setPages(all); }
    catch { toast.error("تعذر قراءة الملف، ارفع PDF أو صورة"); }
    finally { setBusy(false); }
  };
  return (
    <main className="mx-auto max-w-4xl p-4" dir="rtl">
      <style>{`.rb-sheet{background:#fff;width:100%;max-width:210mm;margin:0 auto 16px;box-shadow:0 1px 4px #0002;padding:6mm 8mm;overflow:hidden}
        .rb-crop{overflow:hidden;position:relative}.rb-crop img{display:block;width:100%}
        @media print{body *{visibility:hidden}.rb-print,.rb-print *{visibility:visible}.rb-print{position:absolute;inset:0 0 auto 0}.rb-sheet{box-shadow:none;margin:0;max-width:none;break-after:page;padding:5mm 8mm}@page{size:A4 portrait;margin:6mm}}`}</style>
      <div className="mb-4 flex items-center gap-2 print:hidden">
        <Link to="/reports-center" className="rounded-lg border border-border p-2" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></Link>
        <h1 className="text-xl font-extrabold">تغيير هوية التقرير</h1>
      </div>
      <div className="mb-4 space-y-3 rounded-xl border border-border bg-card p-4 print:hidden">
        <p className="text-sm text-muted-foreground">ارفع التقرير (PDF أو صور)، ثم حرّك المؤشر حتى تختفي الكليشة القديمة؛ يبقى بقية التقرير كما هو وتظهر كليشة المنصة مكانها.</p>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">
          <Upload className="h-4 w-4" />{busy ? "جارٍ التحميل…" : "رفع التقرير"}
          <input type="file" accept="application/pdf,image/*" multiple className="hidden" onChange={(e) => void load(e.target.files)} />
        </label>
        {pages.length > 0 && <>
          <label className="block text-sm font-bold">ارتفاع الكليشة القديمة المحذوفة: {cut}٪
            <input type="range" min={0} max={40} value={cut} onChange={(e) => setCut(Number(e.target.value))} className="mt-1 w-full" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allPages} onChange={(e) => setAllPages(e.target.checked)} />تغيير الكليشة في جميع الصفحات (وليس الأولى فقط)</label>
          <button onClick={() => void printPage()} className="inline-flex items-center gap-2 rounded-lg border border-primary px-4 py-2 text-sm font-bold text-primary"><Printer className="h-4 w-4" />طباعة / حفظ PDF</button>
        </>}
      </div>
      <div className="rb-print">
        {pages.map((src, i) => {
          const brand = i === 0 || allPages;
          return <section key={i} className="rb-sheet" data-school-stamp-target={i === pages.length - 1 ? "" : undefined}>
            {brand && <PrintHeader />}
            <div className="rb-crop"><img src={src} alt={`صفحة ${i + 1}`} onLoad={(e) => { const im = e.currentTarget; setRatio((r) => ({ ...r, [i]: im.naturalHeight / im.naturalWidth })); }} style={brand ? { marginTop: `-${cut * (ratio[i] ?? 1.414)}%` } : undefined} /></div>
          </section>;
        })}
      </div>
    </main>
  );
}
