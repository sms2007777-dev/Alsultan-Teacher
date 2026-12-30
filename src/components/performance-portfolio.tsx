import "@/lib/pdf-stream-polyfill";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Eye, FileDown, Loader2, Palette, Printer, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { openPreparedUrl } from "@/lib/print";
import moeLogo from "@/assets/moe-official-logo-transparent.png";
import geometricCover from "@/assets/portfolio-cover-geometric.svg";
import navyGoldCover from "@/assets/portfolio-cover-navy-gold.svg";
import wavesCover from "@/assets/portfolio-cover-waves.svg";
import { supabase } from "@/integrations/supabase/client";
import type { PerfItem } from "@/lib/performance-ai.functions";
import { capturePortfolioPage } from "@/lib/portfolio-capture";
import { Button } from "@/components/ui/button";

type Cover = "royal" | "classic" | "minimal" | "geometric" | "waves" | "navy-gold";
type CV = { display_name: string; school_name: string; national_id: string; qualification: string; specialization: string; subjects: string[]; hire_date: string; show_service: boolean; rank: string; vision: string; experience: string; courses?: { name: string; provider: string; date: string; hours: string }[]; portfolio_cover?: Cover };
type Evidence = { id: string; item_no: string; path: string; name: string; mime: string };
type Asset = Evidence & { pages: string[]; status: "loading" | "ready" | "error" };
type EvidenceTile = { key: string; src?: string; name: string; evidenceNo: number; pageNo: number; pageCount: number; status: Asset["status"]; evidenceId: string };

const COVERS: { key: Cover; label: string; note: string }[] = [
  { key: "royal", label: "الملكي", note: "أزرق ملكي وتفاصيل ذهبية" },
  { key: "classic", label: "الرسمي", note: "إطار هندسي هادئ" },
  { key: "minimal", label: "الحديث", note: "مساحات بيضاء أنيقة" },
  { key: "geometric", label: "الهندسي", note: "إطار رمادي وأزرق هادئ" },
  { key: "waves", label: "الأمواج", note: "تدرجات زرقاء عصرية" },
  { key: "navy-gold", label: "الكحلي والذهبي", note: "إطار رسمي بتفاصيل ذهبية" },
];
const IMAGE_COVERS: Partial<Record<Cover, string>> = {
  geometric: geometricCover,
  waves: wavesCover,
  "navy-gold": navyGoldCover,
};
const EMPTY_CV: CV = { display_name: "", school_name: "", national_id: "", qualification: "", specialization: "", subjects: [], hire_date: "", show_service: true, rank: "", vision: "", experience: "", portfolio_cover: "royal" };

function serviceText(value: string) {
  if (!value) return "";
  const start = new Date(`${value}T00:00:00`), now = new Date();
  if (Number.isNaN(start.getTime()) || start > now) return "";
  let years = now.getFullYear() - start.getFullYear(), months = now.getMonth() - start.getMonth();
  if (now.getDate() < start.getDate()) months--;
  if (months < 0) { years--; months += 12; }
  const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
  return [years ? `${ar(years)} سنة` : "", months ? `${ar(months)} شهر` : ""].filter(Boolean).join(" و") || "أقل من شهر";
}
const EVIDENCE_TIMEOUT_MS = 20_000;
function withTimeout<T>(promise: Promise<T>, ms = EVIDENCE_TIMEOUT_MS): Promise<T> {
  return Promise.race([promise, new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("انتهت مهلة تحميل الشاهد")), ms))]);
}
async function pdfToPages(blob: Blob) {
  // بعض المتصفحات (خاصة Safari على الجوال) لا تدعم دوال Map الحديثة التي تحتاجها مكتبة PDF
  for (const proto of [Map.prototype, WeakMap.prototype] as unknown as Record<string, unknown>[]) {
    if (!proto["getOrInsertComputed"]) Object.defineProperty(proto, "getOrInsertComputed", { configurable: true, writable: true, value(this: Map<unknown, unknown>, key: unknown, make: (k: unknown) => unknown) { if (!this.has(key)) this.set(key, make(key)); return this.get(key); } });
    if (!proto["getOrInsert"]) Object.defineProperty(proto, "getOrInsert", { configurable: true, writable: true, value(this: Map<unknown, unknown>, key: unknown, value: unknown) { if (!this.has(key)) this.set(key, value); return this.get(key); } });
  }
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const loading = pdfjs.getDocument({ data: await blob.arrayBuffer() });
  try {
    const doc = await loading.promise;
    const pages: string[] = [];
    for (let index = 1; index <= doc.numPages; index++) {
      const page = await doc.getPage(index), viewport = page.getViewport({ scale: 1.7 });
      const canvas = document.createElement("canvas"); canvas.width = viewport.width; canvas.height = viewport.height;
      try {
        const context = canvas.getContext("2d"); if (!context) continue;
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        pages.push(canvas.toDataURL("image/jpeg", 0.9));
      } finally { canvas.width = 0; canvas.height = 0; page.cleanup(); }
    }
    return pages;
  } finally { await loading.destroy().catch(() => undefined); }
}

function PortfolioPage({ children, className = "", no }: { children: React.ReactNode; className?: string; no: number }) {
  return <section className={`portfolio-page ${className}`}><div className="portfolio-page-body">{children}</div><footer><span className="portfolio-owner">جميع الحقوق محفوظة © سلطان الخيبري</span><span className="portfolio-page-number">{no.toLocaleString("ar-SA", { useGrouping: false })}</span></footer></section>;
}

export function PerformancePortfolio({ uid, name, role, cat, hidden }: { uid: string; name: string; role: string; cat: string; hidden: string[] }) {
  const [cv, setCv] = useState<CV>(EMPTY_CV), [items, setItems] = useState<PerfItem[]>([]), [assets, setAssets] = useState<Asset[]>([]);
  const [cover, setCover] = useState<Cover>("royal"), [showCovers, setShowCovers] = useState(false), [preview, setPreview] = useState(true);
  const [busy, setBusy] = useState<"load" | "pdf" | null>("load");
  const [metaReady, setMetaReady] = useState(false);
  const objectUrls = useRef<string[]>([]);
  const loadToken = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const totalEvidence = assets.length;
  const doneEvidence = assets.filter((a) => a.status !== "loading").length;
  const loadingEvidence = assets.some((a) => a.status === "loading");
  const failedFiles = assets.filter((a) => a.status === "error").map((a) => a.name);
  const fetchEvidence = async (evidence: Evidence, token: number) => {
    try {
      const file = await withTimeout(supabase.storage.from("perf-evidence").download(evidence.path));
      if (file.error || !file.data) throw new Error("تعذّر تنزيل الشاهد");
      let pages: string[];
      if ((evidence.mime || file.data.type).includes("pdf")) {
        pages = await withTimeout(pdfToPages(file.data), 60_000);
      } else {
        const url = URL.createObjectURL(new Blob([file.data], { type: evidence.mime || file.data.type }));
        objectUrls.current.push(url);
        pages = [url];
      }
      if (token !== loadToken.current) return;
      setAssets((prev) => prev.map((a) => a.id === evidence.id ? { ...a, pages, status: "ready" as const } : a));
    } catch (error) {
      console.error("portfolio evidence failed", evidence.name, error);
      if (token !== loadToken.current) return;
      setAssets((prev) => prev.map((a) => a.id === evidence.id ? { ...a, pages: [], status: "error" as const } : a));
    }
  };
  const retryEvidence = (id: string) => {
    const evidence = assets.find((a) => a.id === id);
    if (!evidence) return;
    setAssets((prev) => prev.map((a) => a.id === id ? { ...a, status: "loading" as const } : a));
    void fetchEvidence(evidence, loadToken.current);
  };
  const load = async (quiet = false) => {
    const token = ++loadToken.current;
    objectUrls.current.forEach((u) => URL.revokeObjectURL(u)); objectUrls.current = [];
    setBusy("load"); setMetaReady(false);
    try {
      const [c, t, e] = await Promise.all([
        supabase.from("perf_cv").select("data").eq("user_id", uid).maybeSingle(),
        supabase.from("perf_templates").select("items").eq("category", cat).maybeSingle(),
        supabase.from("perf_evidence").select("id,item_no,path,name,mime").eq("user_id", uid).eq("category", cat).order("created_at"),
      ]);
      if (c.error || t.error || e.error) throw new Error("تعذّر تحميل بيانات الملف");
      if (token !== loadToken.current) return;
      const next = { ...EMPTY_CV, ...((c.data?.data as Partial<CV>) ?? {}) }; setCv(next); setCover(next.portfolio_cover ?? "royal");
      setItems((t.data?.items as PerfItem[]) ?? []);
      const evidenceList = (e.data ?? []) as Evidence[];
      // الهيكل والسيرة والفهرس تظهر فورًا، والشواهد تصل تدريجيًا بتوازٍ محدود
      setAssets(evidenceList.map((evidence) => ({ ...evidence, pages: [], status: "loading" as const })));
      setMetaReady(true); setBusy(null);
      const queue = [...evidenceList];
      const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
        for (let evidence = queue.shift(); evidence; evidence = queue.shift()) await fetchEvidence(evidence, token);
      });
      await Promise.all(workers);
      if (token === loadToken.current && quiet) toast.success("تم تحديث ملف الإنجاز");
    } catch (error) { console.error("portfolio load failed", error); toast.error("تعذّر تجهيز ملف الإنجاز"); if (token === loadToken.current) setBusy(null); }
  };
  useEffect(() => { void load(); }, [uid, cat]);
  const previewRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1), [bookHeight, setBookHeight] = useState(0);
  useEffect(() => {
    const box = previewRef.current, book = rootRef.current;
    if (!box || !book) return;
    const measure = () => {
      const style = getComputedStyle(box);
      const available = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setScale(Math.min(1, available / book.offsetWidth));
      setBookHeight(book.offsetHeight);
    };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(box); observer.observe(book);
    return () => observer.disconnect();
  }, [busy, preview]);
  const byItem = useMemo(() => { const map = new Map<string, Asset[]>(); for (const a of assets) map.set(a.item_no, [...(map.get(a.item_no) ?? []), a]); return map; }, [assets]);
  const ownerName = cv.display_name || name || "—";
  const coverImage = IMAGE_COVERS[cover];
  const show = (key: string) => !hidden.includes(key);
  const experience = show("experience") ? cv.experience.trim() : "";
  const courses = show("courses") ? (cv.courses ?? []).filter((course) => course.name.trim()) : [];
  const cvExtraPageCount = (experience ? 1 : 0) + (courses.length ? 1 : 0);
  const indexedItems = items;
  const indexPages = Array.from({ length: Math.ceil(indexedItems.length / 11) }, (_, index) => indexedItems.slice(index * 11, index * 11 + 11));
  const evidencePages = items.flatMap((item) => {
    const tiles: EvidenceTile[] = (byItem.get(item.no) ?? []).flatMap((evidence, evidenceIndex) => evidence.status === "ready" && evidence.pages.length
      ? evidence.pages.map((src, pageIndex) => ({
        key: `${evidence.id}-${pageIndex}`, src, name: evidence.name, evidenceNo: evidenceIndex + 1,
        pageNo: pageIndex + 1, pageCount: evidence.pages.length, status: evidence.status, evidenceId: evidence.id,
      }))
      : [{ key: evidence.id, name: evidence.name, evidenceNo: evidenceIndex + 1, pageNo: 1, pageCount: 1, status: evidence.status, evidenceId: evidence.id }]);
    return Array.from({ length: Math.ceil(tiles.length / 4) }, (_, pageIndex) => ({
      key: `${item.no}-${pageIndex}`,
      item,
      pageIndex,
      tiles: tiles.slice(pageIndex * 4, pageIndex * 4 + 4),
    }));
  });
  const selectCover = async (next: Cover) => {
    setCover(next); setShowCovers(false); const data = { ...cv, portfolio_cover: next }; setCv(data);
    const result = await supabase.from("perf_cv").upsert({ user_id: uid, data, updated_at: new Date().toISOString() });
    result.error ? toast.error("تعذّر حفظ الغلاف") : toast.success("تم اعتماد الغلاف");
  };
  const waitFrames = () => new Promise<void>((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())));
  const renderPdf = async () => {
    if (failedFiles.length) throw new Error("تعذّر تحميل بعض الشواهد؛ حدّث الملف قبل الطباعة أو التصدير");
    if (!preview) { setPreview(true); await waitFrames(); }
    await waitFrames();
    const { jsPDF } = await import("jspdf");
    await document.fonts?.ready;
    const pages = Array.from(rootRef.current?.querySelectorAll<HTMLElement>(".portfolio-page") ?? []);
    if (!pages.length) throw new Error("لم تجهز صفحات الملف بعد");
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
    const capture = capturePortfolioPage;
    for (const [index, page] of pages.entries()) {
      const image = await capture(page);
      if (index) pdf.addPage("a4", "portrait");
      pdf.addImage(image.background, "JPEG", 0, 0, 210, 297, undefined, "FAST");
      for (const evidence of image.evidence) {
        pdf.addImage(evidence.src, /^data:image\/png;/i.test(evidence.src) ? "PNG" : "JPEG", evidence.x, evidence.y, evidence.width, evidence.height, undefined, "FAST");
      }
    }
    return pdf;
  };
  const printPortfolio = async () => {
    // Shared path: a tab reserved on the tap off phones; on phones the PDF is built here, then opened by a fresh tap.
    if (busy || loadingEvidence) { toast.info("انتظر اكتمال تحميل الشواهد"); return; } setBusy("pdf"); const tid = toast.loading("جارٍ تجهيز الطباعة…");
    try {
      await openPreparedUrl(async () => {
        if (!preview) { setPreview(true); await waitFrames(); }
        await waitFrames();
        return String((await renderPdf()).output("bloburl"));
      }, "فتح ملف PDF للطباعة");
      toast.success("ملف الطباعة جاهز", { id: tid });
    } catch (error) {
      console.error("portfolio print failed", error);
      toast.error("تعذّر تجهيز الطباعة", { id: tid });
    } finally { setBusy(null); }
  };
  const autoPrinted = useRef(false);
  useEffect(() => {
    if (busy || loadingEvidence || autoPrinted.current || new URLSearchParams(window.location.search).get("autoprint") !== "portfolio") return;
    autoPrinted.current = true;
    const url = new URL(window.location.href); url.searchParams.delete("autoprint"); window.history.replaceState(null, "", url.toString());
    setPreview(true);
    toast.info("المستند جاهز للمعاينة؛ اضغط زر طباعة لفتح ملف PDF.");
  }, [busy, loadingEvidence]);
  const exportPdf = async () => {
    if (busy || loadingEvidence) { toast.info("انتظر اكتمال تحميل الشواهد"); return; } setBusy("pdf"); const tid = toast.loading("جارٍ إعداد ملف PDF…");
    try {
      const pdf = await renderPdf();
      pdf.save(`ملف-الإنجاز-${name || "الموظف"}.pdf`); toast.success("تم تصدير ملف الإنجاز", { id: tid });
    } catch (error) { toast.error(error instanceof Error ? error.message : "تعذّر تصدير PDF", { id: tid }); } finally { setBusy(null); }
  };
  return <div className="grid gap-5">
    <div className="portfolio-tools flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-4 print:hidden">
      <Button disabled={!!busy} onClick={() => setPreview((v) => !v)}><Eye className="h-4 w-4" />معاينة</Button>
      <button onClick={() => setShowCovers((v) => !v)} className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm"><Palette className="h-4 w-4 text-gold" />اختيار الغلاف</button>
      <button onClick={() => void load(true)} disabled={!!busy} className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${busy === "load" ? "animate-spin" : ""}`} />تحديث</button>
      <button onClick={exportPdf} disabled={!!busy || loadingEvidence} title={loadingEvidence ? "انتظر اكتمال تحميل الشواهد" : undefined} className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm disabled:opacity-50">{busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}تصدير PDF</button>
      <button onClick={printPortfolio} disabled={!!busy || loadingEvidence} title={loadingEvidence ? "انتظر اكتمال تحميل الشواهد" : undefined} className="flex items-center gap-2 rounded-lg bg-gold px-4 py-2 text-sm font-bold text-foreground disabled:opacity-50"><Printer className="h-4 w-4" />طباعة</button>
      <span className="mr-auto text-xs text-muted-foreground">{loadingEvidence ? `جارٍ تحميل الشواهد: تم تحميل ${doneEvidence.toLocaleString("ar-SA", { useGrouping: false })} من ${totalEvidence.toLocaleString("ar-SA", { useGrouping: false })} — انتظر اكتمال تحميل الشواهد قبل الطباعة` : "مرتبط بالسيرة والشواهد المحفوظة مباشرة"}</span>
    </div>
    {loadingEvidence && <div className="grid gap-1 print:hidden" role="status"><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-gold transition-all" style={{ width: `${totalEvidence ? (doneEvidence / totalEvidence) * 100 : 100}%` }} /></div><p className="text-xs text-muted-foreground">تم تحميل {doneEvidence.toLocaleString("ar-SA", { useGrouping: false })} من {totalEvidence.toLocaleString("ar-SA", { useGrouping: false })} شاهدًا…</p></div>}
    {!!failedFiles.length && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">تعذّر تحميل {failedFiles.length} من الشواهد: {failedFiles.join("، ")}. أعد محاولة تحميلها من مكانها في الملف قبل الطباعة أو التصدير حتى لا يصدر ناقصًا.</p>}
    {showCovers && <div className="grid gap-3 sm:grid-cols-3 print:hidden">{COVERS.map((c) => <button key={c.key} onClick={() => void selectCover(c.key)} className={`cover-choice cover-${c.key} relative min-h-44 overflow-hidden border p-4 text-right ${cover === c.key ? "is-selected" : ""}`}>{IMAGE_COVERS[c.key] && <img src={IMAGE_COVERS[c.key]} alt="" className="absolute inset-0 h-full w-full object-cover" />}<span className={`relative z-10 block rounded-md p-2 ${IMAGE_COVERS[c.key] ? "cover-choice-label" : ""}`}><b className="block font-display text-lg">{c.label}</b><span className="mt-1 block text-xs opacity-75">{c.note}</span>{cover === c.key && <Check className="mt-3 h-5 w-5" />}</span></button>)}</div>}
    {!metaReady ? <div className="grid min-h-56 place-items-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div> : preview ? <div ref={previewRef} className="portfolio-preview overflow-hidden rounded-2xl border border-border bg-muted p-2 sm:p-6"><div className="portfolio-scale" style={{ width: bookHeight ? `${793.7 * scale}px` : undefined, height: bookHeight ? `${bookHeight * scale}px` : undefined }}><div ref={rootRef} className="portfolio-book" dir="rtl" style={{ transform: scale < 1 ? `scale(${scale})` : undefined }}>
      <PortfolioPage no={1} className={`portfolio-cover cover-${cover}`}>{coverImage && <img className="portfolio-cover-background" src={coverImage} alt="" />}<div className="cover-frame"><img src={moeLogo} alt="شعار وزارة التعليم" /><h2>ملف الإنجاز المهني</h2><div className="cover-rule" /><p className="cover-role">{role}</p><h3>{ownerName}</h3>{cv.school_name && <p className="cover-school">{cv.school_name}</p>}{cv.specialization && <p>{cv.specialization}</p>}<div className="cover-year">العام الدراسي ١٤٤٨هـ</div></div></PortfolioPage>
       <PortfolioPage no={2}><Header title="السيرة الذاتية" /><div className="portfolio-name"><h2>{ownerName}</h2><p>{role}{cv.rank && show("rank") ? ` — ${cv.rank}` : ""}</p>{cv.school_name && <p>{cv.school_name}</p>}</div>{cv.vision && show("vision") && <Section title="الرؤية المهنية">{cv.vision}</Section>}<div className="cv-grid">{show("national_id") && cv.national_id && <Cv label="السجل المدني" value={cv.national_id} />}{show("qualification") && cv.qualification && <Cv label="المؤهل" value={cv.qualification} />}{show("specialization") && cv.specialization && <Cv label="التخصص" value={cv.specialization} />}{show("subjects") && cv.subjects.length > 0 && <Cv label="مواد التدريس" value={cv.subjects.join("، ")} />}{show("hire_date") && cv.hire_date && <Cv label="تاريخ التعيين" value={cv.hire_date} />}{show("service") && cv.show_service && cv.hire_date && <Cv label="مدة الخدمة" value={serviceText(cv.hire_date)} />}</div></PortfolioPage>
       {experience && <PortfolioPage no={3} className={`portfolio-experience-page ${experience.length > 1400 ? "is-compact" : ""} ${experience.length > 2200 ? "is-dense" : ""}`}><Header title="الخبرات المهنية" /><Section title="الخبرات والمسؤوليات">{experience}</Section></PortfolioPage>}
       {courses.length > 0 && <PortfolioPage no={3 + (experience ? 1 : 0)} className="portfolio-courses-page"><Header title="الدورات التدريبية" /><div className={`portfolio-courses ${courses.length > 18 ? "is-compact" : ""} ${courses.length > 32 ? "is-dense" : ""} ${courses.length > 60 ? "is-ultra" : ""}`}>{courses.map((course, index) => <div key={`${course.name}-${index}`}><span>{(index + 1).toLocaleString("ar-SA", { useGrouping: false })}</span><b>{course.name}</b></div>)}</div></PortfolioPage>}
       {indexPages.map((pageItems, pageIndex) => <PortfolioPage key={`index-${pageIndex}`} no={3 + cvExtraPageCount + pageIndex}><Header title={pageIndex ? "فهرس المحتويات — تابع" : "فهرس المحتويات"} /><div className="portfolio-index">{pageItems.map((item) => <div key={item.no}><span>{item.no}</span><b>{item.text}</b><em className={(byItem.get(item.no)?.length ?? 0) ? "" : "is-empty"}>{(byItem.get(item.no)?.length ?? 0).toLocaleString("ar-SA", { useGrouping: false })} شواهد</em></div>)}</div></PortfolioPage>)}
       {evidencePages.map(({ key, item, pageIndex, tiles }, evidenceIndex) => <PortfolioPage key={key} no={3 + cvExtraPageCount + indexPages.length + evidenceIndex} className="portfolio-evidence-page"><div className="evidence-item"><span>البند {item.no}</span><h2>{item.text}{pageIndex > 0 && <small> — تابع</small>}</h2></div><EvidenceGrid itemText={item.text} tiles={tiles} onRetry={retryEvidence} /></PortfolioPage>)}
    </div></div></div> : <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">اضغط «معاينة» لعرض ملف الإنجاز.</div>}
    <PortfolioStyles />
  </div>;
}
function Header({ title }: { title: string }) { return <div className="portfolio-head"><img src={moeLogo} alt="" /><div><b>{title}</b><span>ملف الإنجاز المهني</span></div></div>; }
function Cv({ label, value }: { label: string; value: string }) { return <div><b>{label}</b><span>{value}</span></div>; }
function Section({ title, children }: { title: string; children: React.ReactNode }) { return <div className="portfolio-section"><h3>{title}</h3><p className="whitespace-pre-line">{children}</p></div>; }
function EvidenceGrid({ itemText, tiles, onRetry }: { itemText: string; tiles: EvidenceTile[]; onRetry: (id: string) => void }) { return <div className="evidence-grid">{tiles.map((tile) => <article key={tile.key} className="evidence-tile"><div className="evidence-head"><b>الشاهد {tile.evidenceNo.toLocaleString("ar-SA", { useGrouping: false })} — {tile.name}</b>{tile.pageCount > 1 && <em>صفحة {tile.pageNo.toLocaleString("ar-SA", { useGrouping: false })} من {tile.pageCount.toLocaleString("ar-SA", { useGrouping: false })}</em>}</div><div className="evidence-media">{tile.src ? <img src={tile.src} alt={`${itemText} — ${tile.name}`} loading="lazy" decoding="async" /> : tile.status === "error" ? <div className="grid place-items-center gap-3 p-4 text-center"><p>تعذّر تحميل هذا الشاهد</p><button type="button" onClick={() => onRetry(tile.evidenceId)} className="rounded-lg border border-border bg-card px-4 py-2 text-sm print:hidden">إعادة المحاولة</button></div> : <div className="grid place-items-center gap-2 p-4 text-center"><Loader2 className="h-6 w-6 animate-spin" /><p>جارٍ تحميل الشاهد…</p></div>}</div></article>)}</div>; }
function PortfolioStyles() { return <style>{`
.portfolio-book{width:210mm;margin:auto;color:var(--royal-700);background:var(--print-paper);font-family:var(--font-sans);counter-reset:portfolio-page}.portfolio-page{counter-increment:portfolio-page;position:relative;width:210mm;height:297mm;box-sizing:border-box;background:var(--print-paper);overflow:hidden;break-after:page}.portfolio-page-body{height:100%;box-sizing:border-box;padding:15mm 16mm 17mm}.portfolio-page footer{position:absolute;z-index:3;inset-inline:16mm;bottom:7mm;display:flex;justify-content:space-between;border-top:1px solid var(--royal-500);padding-top:2mm;font-size:7pt;color:var(--print-rule)}.portfolio-owner{font-weight:500}.portfolio-cover .portfolio-page-body{position:relative;padding:12mm}.portfolio-cover-background{position:absolute;z-index:1;inset:0;width:100%;height:100%;object-fit:fill}.cover-frame{position:relative;z-index:2;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;border:2px solid var(--accent-gold);padding:18mm}.cover-frame img{width:36mm;height:25mm;object-fit:contain;margin-bottom:24mm}.cover-frame h2{font-size:28pt;font-weight:800;margin:0}.cover-frame h3{font-size:19pt;margin:2mm 0}.cover-frame p{font-size:12pt;margin:1mm}.cover-frame .cover-role{font-size:14pt;font-weight:700;margin:7mm 0 1mm}.cover-rule{width:45mm;height:1.5mm;background:var(--accent-gold);margin:8mm auto}.cover-year{margin-top:28mm;font-weight:700}.cover-frame .cover-school{font-size:14pt;font-weight:600;margin:1mm 0}.cover-royal{background:var(--royal-700);color:var(--print-paper)}.cover-royal footer{color:var(--print-paper);border-color:color-mix(in srgb,var(--print-paper) 33.33%,transparent)}.cover-classic{background:var(--royal-100);color:var(--royal-700)}.cover-classic .cover-frame{outline:4px double var(--accent-gold);outline-offset:-7mm}.cover-minimal{background:var(--print-paper);color:var(--royal-700)}.cover-minimal .cover-frame{border:0;border-inline-start:8mm solid var(--accent-gold);align-items:flex-start;text-align:right}.cover-minimal .cover-frame img{align-self:center}.cover-geometric,.cover-waves,.cover-navy-gold{color:var(--royal-700)}.cover-geometric .cover-frame,.cover-waves .cover-frame,.cover-navy-gold .cover-frame{border:0}.cover-geometric footer,.cover-waves footer,.cover-navy-gold footer{border-color:var(--royal-500);color:var(--royal-700)}.cover-choice{border-radius:8px}.cover-choice-label{background:color-mix(in srgb,var(--print-paper) 90%,transparent);color:var(--royal-700)}.cover-choice.is-selected{outline:3px solid var(--gold);outline-offset:2px}.portfolio-head{display:flex;align-items:center;gap:5mm;border-bottom:2px solid var(--accent-gold);padding-bottom:4mm;margin-bottom:10mm}.portfolio-head img{width:24mm;height:16mm;object-fit:contain}.portfolio-head b{display:block;font-size:18pt;color:var(--royal-700)}.portfolio-head span{font-size:9pt;color:var(--print-rule)}.portfolio-name{padding:8mm;background:var(--royal-100);border-inline-start:2mm solid var(--royal-700)}.portfolio-name h2{font-size:22pt;margin:0}.portfolio-name p{margin:2mm 0 0}.portfolio-section{margin-top:8mm}.portfolio-section h3{color:var(--royal-700);border-bottom:1px solid var(--accent-gold);padding-bottom:2mm}.portfolio-section p{font-size:10.5pt;line-height:2}.portfolio-experience-page .portfolio-section{margin-top:0}.portfolio-experience-page .portfolio-section p{width:100%;margin:0;text-align:justify;text-justify:inter-word;font-size:10.5pt;line-height:1.8;white-space:pre-line}.portfolio-experience-page.is-compact .portfolio-head{margin-bottom:6mm}.portfolio-experience-page.is-compact .portfolio-section p{font-size:9pt;line-height:1.55}.portfolio-experience-page.is-dense .portfolio-page-body{padding-top:11mm;padding-bottom:15mm}.portfolio-experience-page.is-dense .portfolio-head{margin-bottom:4mm;padding-bottom:3mm}.portfolio-experience-page.is-dense .portfolio-section h3{margin:0 0 2mm}.portfolio-experience-page.is-dense .portfolio-section p{font-size:7.5pt;line-height:1.35}.portfolio-courses{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3mm 5mm}.portfolio-courses>div{min-width:0;display:grid;grid-template-columns:9mm minmax(0,1fr);align-items:center;gap:2mm;min-height:11mm;border:1px solid var(--royal-500);padding:2.5mm 3mm}.portfolio-courses span{display:grid;place-items:center;width:7mm;height:7mm;border-radius:50%;background:var(--royal-700);color:var(--print-paper);font-size:8pt}.portfolio-courses b{font-size:9.5pt;line-height:1.5;overflow-wrap:anywhere}.portfolio-courses.is-compact{gap:2mm 4mm}.portfolio-courses.is-compact>div{min-height:8mm;padding:1.5mm 2mm}.portfolio-courses.is-compact b{font-size:8pt}.portfolio-courses.is-dense{grid-template-columns:repeat(3,minmax(0,1fr));gap:1.5mm 2mm}.portfolio-courses.is-dense>div{grid-template-columns:7mm minmax(0,1fr);min-height:7mm;padding:1mm 1.5mm}.portfolio-courses.is-dense span{width:5.5mm;height:5.5mm;font-size:6.5pt}.portfolio-courses.is-dense b{font-size:7pt;line-height:1.35}.portfolio-courses.is-ultra{grid-template-columns:repeat(4,minmax(0,1fr));gap:1mm}.portfolio-courses.is-ultra>div{grid-template-columns:5mm minmax(0,1fr);min-height:6mm;padding:.8mm 1mm}.portfolio-courses.is-ultra span{width:4mm;height:4mm;font-size:5pt}.portfolio-courses.is-ultra b{font-size:6pt;line-height:1.25}.cv-grid{display:grid;grid-template-columns:1fr 1fr;gap:4mm;margin-top:8mm}.cv-grid>div{display:grid;gap:1mm;border:1px solid var(--royal-500);padding:4mm}.cv-grid b{font-size:8pt;color:var(--print-rule)}.cv-grid span{font-size:11pt}.portfolio-index{display:grid}.portfolio-index>div{display:grid;grid-template-columns:12mm 1fr 28mm;align-items:center;gap:3mm;border-bottom:1px solid var(--royal-500);padding:4mm 2mm}.portfolio-index>div>span{display:grid;place-items:center;width:9mm;height:9mm;border-radius:50%;background:var(--royal-700);color:var(--print-paper)}.portfolio-index b{font-size:9.5pt}.portfolio-index em{font-size:8pt;color:var(--print-rule);font-style:normal;text-align:center}.portfolio-evidence-page .portfolio-page-body{display:grid;grid-template-rows:auto minmax(0,1fr);gap:5mm}.portfolio-index-evidence-page .portfolio-page-body{display:grid;grid-template-rows:auto auto auto minmax(0,1fr);gap:4mm}.portfolio-index-evidence-page .portfolio-head{margin-bottom:0}.portfolio-index-evidence-page .evidence-grid{min-height:0}.evidence-item{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:4mm;border-inline-start:2mm solid var(--accent-gold);background:var(--royal-100);padding:4mm 5mm}.evidence-item span{border-radius:3mm;background:var(--royal-700);color:var(--print-paper);padding:2mm 4mm;font-size:9pt;font-weight:700;white-space:nowrap}.evidence-item h2{margin:0;font-size:14pt;font-weight:800;line-height:1.55;color:var(--royal-700)}.evidence-item h2 small{font-size:9pt;font-weight:700;color:var(--print-rule)}.evidence-grid{min-height:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:5mm}.evidence-tile{min-width:0;min-height:0;display:grid;grid-template-rows:auto minmax(0,1fr);border:1px solid var(--royal-500);background:var(--royal-100);overflow:hidden}.evidence-head{min-height:11mm;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:2mm;border-bottom:1px solid var(--accent-gold);padding:2mm 3mm;background:var(--print-paper)}.evidence-head b{min-width:0;font-size:8pt;line-height:1.45;overflow-wrap:anywhere}.evidence-head em{font-size:7pt;color:var(--print-rule);font-style:normal;white-space:nowrap}.evidence-media{min-height:0;display:grid;place-items:center;padding:3mm;overflow:hidden}.evidence-media img{display:block;width:100%;height:100%;object-fit:contain}.portfolio-scale{position:relative;margin-inline:auto;max-width:100%}.portfolio-book{transform-origin:top right}.portfolio-scale .portfolio-book{position:absolute;top:0;right:0}.portfolio-index em.is-empty{color:var(--border)}@media print{@page{size:A4 portrait;margin:0}html,body{margin:0!important;padding:0!important;background:var(--print-paper)!important}body *{visibility:hidden!important}.portfolio-book,.portfolio-book *{visibility:visible!important}.portfolio-book{position:absolute!important;inset:0!important;width:210mm!important;margin:0!important;transform:none!important}.portfolio-scale{width:auto!important;height:auto!important}.portfolio-page{height:296mm!important}.portfolio-preview{border:0!important;padding:0!important;overflow:visible!important;background:var(--print-paper)!important}.portfolio-page{display:block!important;break-after:page!important;page-break-after:always!important;break-inside:avoid!important;page-break-inside:avoid!important}.portfolio-page:last-child{break-after:auto!important;page-break-after:auto!important}.portfolio-tools{display:none!important}}
`}</style>; }
