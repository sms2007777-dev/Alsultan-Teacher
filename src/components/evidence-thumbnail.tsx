import "@/lib/pdf-stream-polyfill";
import { useEffect, useRef, useState } from "react";
import { FileText, Loader2, Maximize2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

// حدّ تنزيلات المصغّرات المتزامنة حتى لا يتراكم الحمل على الجوال
let activeThumbs = 0;
const thumbQueue: (() => void)[] = [];
async function withThumbSlot<T>(run: () => Promise<T>): Promise<T> {
  if (activeThumbs >= 3) await new Promise<void>((resolve) => thumbQueue.push(resolve));
  activeThumbs++;
  try { return await run(); } finally { activeThumbs--; thumbQueue.shift()?.(); }
}
function withTimeout<T>(promise: Promise<T>, ms = 20_000): Promise<T> {
  return Promise.race([promise, new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("timeout")), ms))]);
}

/** Private, viewport-loaded previews; PDFs render only their first page. */
export function EvidenceThumbnail({ bucket, path, mime, name, onOpen }: {
  bucket: string; path: string; mime: string; name: string; onOpen: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "file">("loading");
  const isPdf = mime.includes("pdf") || /\.pdf$/i.test(path);
  const isImage = mime.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(path);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "200px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    if (!isPdf && !isImage) { setState("file"); return; }
    let cancelled = false;
    let objectUrl: string | undefined;
    let loading: import("pdfjs-dist/legacy/build/pdf.mjs").PDFDocumentLoadingTask | undefined;
    setPreview(null); setState("loading");
    void (async () => {
      try {
        const { data, error } = await withThumbSlot(() => withTimeout(supabase.storage.from(bucket).download(path)));
        if (cancelled) return;
        if (error || !data) throw new Error("preview");
        if (isPdf) {
          const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
          pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
          if (cancelled) return;
          loading = pdfjs.getDocument({ data: await data.arrayBuffer(), disableFontFace: true, useSystemFonts: false });
          const doc = await loading.promise;
          if (cancelled) return;
          const page = await doc.getPage(1);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(640 / base.width, 900 / base.height) });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext("2d");
          if (!context || cancelled) return;
          await page.render({ canvas, canvasContext: context, viewport }).promise;
          if (!cancelled) { setPreview(canvas.toDataURL("image/png")); setState("ready"); }
          canvas.width = 0; canvas.height = 0;
          page.cleanup();
        } else {
          objectUrl = URL.createObjectURL(new Blob([data], { type: mime || data.type }));
          if (!cancelled) setPreview(objectUrl);
        }
      } catch { if (!cancelled) setState("error"); }
      finally { if (loading && !cancelled) { await loading.destroy(); loading = undefined; } }
    })();
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); void loading?.destroy(); };
  }, [visible, bucket, path, mime, isPdf, isImage]);

  return <div ref={box} className="relative min-w-0">
    <Button variant="ghost" onClick={onOpen} aria-label={`تكبير الشاهد: ${name}`} title="تكبير الشاهد"
      className="relative flex aspect-[4/3] h-auto w-full overflow-hidden rounded-md border border-border bg-muted/40 p-2 hover:bg-muted focus-visible:ring-primary">
      {preview && state !== "error" ? <img src={preview} alt={name} loading="lazy" decoding="async" onLoad={() => setState("ready")} onError={() => setState("error")} className="h-full w-full object-contain" /> :
        <span className="flex flex-col items-center gap-2 text-xs text-muted-foreground">
          {state === "loading" ? <Loader2 className="size-6 animate-spin" /> : <FileText className="size-8 text-primary" />}
          {state === "error" ? "تعذّرت المعاينة" : state === "file" ? (name.split(".").pop()?.toUpperCase() || "ملف") : "جارٍ التحميل…"}
        </span>}
      <span className="absolute bottom-2 end-2 rounded border border-border bg-background/90 p-1 text-primary"><Maximize2 className="size-4" /></span>
      {isPdf && <span className="absolute start-2 top-2 rounded border border-border bg-background/90 px-1.5 py-0.5 text-[10px] text-muted-foreground">PDF · الصفحة الأولى</span>}
    </Button>
  </div>;
}