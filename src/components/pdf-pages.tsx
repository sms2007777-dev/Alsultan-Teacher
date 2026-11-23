import "@/lib/pdf-stream-polyfill";
import { useEffect, useRef, useState } from "react";

/** Renders every PDF page as a canvas so it works on mobile browsers (iframes show only a blank "open" stub there). */
export function PdfPages({ url, title, stamp }: { url: string; title: string; stamp?: string | undefined }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  useEffect(() => {
    let cancelled = false;
    let loadingTask: import("pdfjs-dist/legacy/build/pdf.mjs").PDFDocumentLoadingTask | undefined;
    const abort = new AbortController();
    setState("loading");
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
        const response = await fetch(url, { signal: abort.signal });
        if (!response.ok) throw new Error("تعذر تحميل الملف");
        const data = await response.arrayBuffer();
        if (cancelled) return;
        // Draw embedded glyph outlines directly: browser font conversion can
        // corrupt Arabic glyphs in official PDFs even when native viewers work.
        loadingTask = pdfjs.getDocument({ data, disableFontFace: true, useSystemFonts: false });
        const doc = await loadingTask.promise;
        const el = box.current;
        if (!el || cancelled) return;
        el.innerHTML = "";
        const width = el.clientWidth || 800;
        for (let i = 1; i <= doc.numPages; i++) {
          if (cancelled) return;
          const page = await doc.getPage(i);
          const base = page.getViewport({ scale: 1 });
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const vp = page.getViewport({ scale: (width / base.width) * dpr });
          const c = document.createElement("canvas");
          c.width = vp.width; c.height = vp.height;
          c.style.width = "100%"; c.className = "mb-3 rounded-lg border border-border bg-card";
          if (i === 1 && stamp) {
            // ختم أحمر يظهر أعلى الصفحة الأولى (لتعاميم الخطابات الداخلية)
            const wrap = document.createElement("div");
            wrap.style.cssText = "position:relative";
            const s = document.createElement("div");
            s.setAttribute("dir", "rtl");
            s.textContent = stamp;
            const fs = Math.max(14, Math.round(c.width * 0.028));
            s.style.cssText = `position:absolute;top:3.8%;left:42%;transform:translateX(-50%) rotate(-2deg);border:${Math.max(2, Math.round(fs / 7))}px double var(--destructive);border-radius:10px;color:var(--destructive);font-weight:800;font-size:${fs}px;letter-spacing:.5px;padding:${Math.round(fs / 6)}px ${Math.round(fs / 0.75)}px;background:transparent;opacity:.92;white-space:nowrap`;
            wrap.appendChild(c); wrap.appendChild(s); el.appendChild(wrap);
          } else {
            el.appendChild(c);
          }
          const context = c.getContext("2d");
          if (!context) throw new Error("تعذر عرض الصفحة");
          await page.render({ canvasContext: context, viewport: vp, canvas: c }).promise;
        }
        if (!cancelled) setState("ok");
      } catch { if (!cancelled) setState("error"); }
    })();
    return () => { cancelled = true; abort.abort(); void loadingTask?.destroy(); };
  }, [url]);
  return (
    <div className="mt-4">
      {state === "loading" && <p className="text-center text-sm text-muted-foreground">جارٍ تحميل {title}…</p>}
      {state === "error" && <a href={url} target="_blank" rel="noreferrer" className="block rounded-lg border border-border p-3 text-center text-sm text-primary underline">تعذر العرض — افتح {title}</a>}
      <div ref={box} />
    </div>
  );
}
