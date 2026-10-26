import { useEffect, useRef, useState } from "react";

/** Renders every PDF page as a canvas so it works on mobile browsers (iframes show only a blank "open" stub there). */
export function PdfPages({ url, title }: { url: string; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
        const data = await (await fetch(url)).arrayBuffer();
        const doc = await pdfjs.getDocument({ data }).promise;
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
          el.appendChild(c);
          await page.render({ canvasContext: c.getContext("2d")!, viewport: vp, canvas: c } as never).promise;
        }
        if (!cancelled) setState("ok");
      } catch { if (!cancelled) setState("error"); }
    })();
    return () => { cancelled = true; };
  }, [url]);
  return (
    <div className="mt-4">
      {state === "loading" && <p className="text-center text-sm text-muted-foreground">جارٍ تحميل {title}…</p>}
      {state === "error" && <a href={url} target="_blank" rel="noreferrer" className="block rounded-lg border border-border p-3 text-center text-sm text-primary underline">تعذر العرض — افتح {title}</a>}
      <div ref={box} />
    </div>
  );
}
