import '@/lib/pdf-stream-polyfill';
import type { Raster } from './omr-reader';
export function rasterCanvas(im:Raster) {const c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(im.data),im.width,im.height),0,0);return c;}
export async function* fileRasters(file:File):AsyncGenerator<Raster> {
 if(file.size>50*1024*1024)throw new Error('الحد الأقصى للملف ٥٠ ميجابايت.');
 if(file.type.startsWith('image/')) {
  const image=await createImageBitmap(file);try{const ratio=Math.min(1,3500/Math.max(image.width,image.height));const c=document.createElement('canvas');c.width=Math.round(image.width*ratio);c.height=Math.round(image.height*ratio);const ctx=c.getContext('2d')!;ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height);yield ctx.getImageData(0,0,c.width,c.height);}finally{image.close();}
 } else if(file.type==='application/pdf') {
  const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs');pdf.GlobalWorkerOptions.workerSrc=(await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
  const doc=await pdf.getDocument({data:await file.arrayBuffer(),disableFontFace:true,useSystemFonts:false}).promise;
  try{if(doc.numPages>200)throw new Error('قسّم الملف إلى دفعات لا تتجاوز ٢٠٠ صفحة.');for(let n=1;n<=doc.numPages;n++){const p=await doc.getPage(n),vp=p.getViewport({scale:300/72});if(vp.width*vp.height>15_000_000)throw new Error('صفحة PDF كبيرة جدًا؛ استخدم أوراق A4.');const c=document.createElement('canvas');c.width=Math.round(vp.width);c.height=Math.round(vp.height);const ctx=c.getContext('2d')!;await p.render({canvas:c,canvasContext:ctx,viewport:vp}).promise;yield ctx.getImageData(0,0,c.width,c.height);p.cleanup();}}finally{await doc.destroy();}
 } else throw new Error('اختر صورة أو ملف PDF.');
}
export async function jpegBlob(im:Raster){return new Promise<Blob>((resolve,reject)=>rasterCanvas(im).toBlob(b=>b?resolve(b):reject(new Error('تعذر تجهيز الصورة.')),'image/jpeg',.94));}
