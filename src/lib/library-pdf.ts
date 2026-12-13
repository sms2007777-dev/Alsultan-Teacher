import "@/lib/pdf-stream-polyfill";
import { printHtmlDocument } from "./print";
import { digest, type Region } from "./educational-library";

export async function openLibraryPdf(file: File) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const workerSrc = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  if (!pdfjs.GlobalWorkerOptions.workerPort) pdfjs.GlobalWorkerOptions.workerPort = polyfilledWorker(workerSrc);
  return pdfjs.getDocument({ data: await file.arrayBuffer(), disableFontFace: true, useSystemFonts: false }).promise;
}
// iOS Safari workers lack ReadableStream async iteration; patch it inside the pdf.js worker too.
// Messages sent while the worker module is still importing are held and replayed, or the document never opens.
function polyfilledWorker(src: string) {
  const abs = new URL(src, location.href).href;
  const code = `if(typeof ReadableStream!=="undefined"&&!(Symbol.asyncIterator in ReadableStream.prototype)){Object.defineProperty(ReadableStream.prototype,Symbol.asyncIterator,{configurable:true,writable:true,value:async function*(){const r=this.getReader();try{for(;;){const {done,value}=await r.read();if(done)return;yield value;}}finally{r.releaseLock();}}});}\nconst queued=[];const hold=e=>queued.push(e.data);self.addEventListener("message",hold);\nawait import(${JSON.stringify(abs)});\nself.removeEventListener("message",hold);for(const data of queued)self.dispatchEvent(new MessageEvent("message",{data}));`;
  return new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })), { type: "module" });
}
export async function renderLibraryPage(doc: Awaited<ReturnType<typeof openLibraryPdf>>, pageNo: number, withText = true) {
  const page = await doc.getPage(pageNo);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 1600 / Math.max(base.width, base.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذر قراءة الصفحة");
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  const text = !withText ? "" : (await page.getTextContent()).items.flatMap(item => "str" in item ? [item.str] : []).join(" ");
  return { canvas, image: canvas.toDataURL("image/jpeg", .88), text };
}
export function cropThumbnail(canvas: HTMLCanvasElement, region: Region) {
  const out = document.createElement("canvas");
  out.width = 360; out.height = Math.max(1, Math.round(360 * canvas.height * region.height / (canvas.width * region.width)));
  out.getContext("2d")?.drawImage(canvas, region.x * canvas.width, region.y * canvas.height, region.width * canvas.width, region.height * canvas.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/jpeg", .7);
}
export async function exportLibrarySheet(file: File, regions: Region[]) {
  const { PDFDocument } = await import("pdf-lib");
  const source = await PDFDocument.load(await file.arrayBuffer());
  const visual = await openLibraryPdf(file);
  try {
    const out = await PDFDocument.create();
    const fingerprints: string[] = [];
    for (const r of regions) {
      const page = await visual.getPage(r.page);
      const vp = page.getViewport({ scale: 1 });
      const a = vp.convertToPdfPoint(r.x * vp.width, r.y * vp.height);
      const b = vp.convertToPdfPoint((r.x+r.width) * vp.width, (r.y+r.height) * vp.height);
      const [copy] = await out.copyPages(source, [r.page-1]);
      if (!copy) throw new Error("تعذر فصل الورقة");
      const x = Math.min(a[0],b[0]), y = Math.min(a[1],b[1]);
      copy.setCropBox(x,y,Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]));
      copy.setMediaBox(x,y,Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]));
      out.addPage(copy);
      const { canvas } = await renderLibraryPage(visual, r.page, false);
      fingerprints.push(await digest(cropThumbnail(canvas, r)));
      page.cleanup();
    }
    const bytes = await out.save();
    return { blob: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }), hash: await digest(fingerprints.join(":")) };
  } finally { await visual.loadingTask.destroy(); }
}

/** Render each page to an image here, then print through the shared path (same page on phones). */
export async function printLibraryPdf(blob: Blob, target?: Window | null) {
  const doc = await openLibraryPdf(new File([blob], "source.pdf", { type: "application/pdf" }));
  try {
    const sheets: string[] = [];
    for (let i=1;i<=doc.numPages;i++) {
      const { canvas } = await renderLibraryPage(doc,i);
      sheets.push(`<div class="sheet"><img alt="" src="${canvas.toDataURL("image/png")}"></div>`);
      (await doc.getPage(i)).cleanup();
    }
    const css = "@page{size:A4 portrait;margin:8mm}body{margin:0}.sheet{height:280mm;display:flex;align-items:center;justify-content:center;break-after:page}.sheet:last-child{break-after:auto}.sheet img{max-width:100%;max-height:100%;object-fit:contain}";
    await printHtmlDocument(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title> </title><style>${css}</style></head><body>${sheets.join("")}</body></html>`, target);
  } finally { await doc.loadingTask.destroy(); }
}
