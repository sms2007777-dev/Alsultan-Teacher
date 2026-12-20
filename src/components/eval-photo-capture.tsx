import { useEffect, useRef, useState } from "react";
import { Camera, ArrowUp, ArrowDown, Trash2, Images } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { photosToEvidencePdf } from "@/lib/eval-photo-pdf";

function PhotoPreview({ file, index }: { file: File; index: number }) {
  const [url, setUrl] = useState("");
  useEffect(() => { const next = URL.createObjectURL(file); setUrl(next); return () => URL.revokeObjectURL(next); }, [file]);
  return <img src={url || undefined} alt={`الصورة ${index + 1}`} width={120} height={160} className="h-32 w-full rounded-md bg-muted object-contain" />;
}

export function EvalPhotoCapture({ disabled, beforeCapture, onUpload }: { disabled: boolean; beforeCapture: () => boolean; onUpload: (file: File) => Promise<boolean> }) {
  const camera = useRef<HTMLInputElement>(null), gallery = useRef<HTMLInputElement>(null);
  const working = useRef(false);
  const [photos, setPhotos] = useState<File[]>([]);
  const [pdf, setPdf] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = busy || disabled;
  const change = (next: File[]) => { setPhotos(next); setPdf(null); };
  const add = (files: FileList | null) => {
    const next = Array.from(files ?? []).filter((f) => f.type.startsWith("image/"));
    if (next.length) change([...photos, ...next]);
  };
  const move = (index: number, offset: number) => {
    const next = [...photos], photo = next[index], other = next[index + offset];
    if (!photo || !other) return;
    next[index] = other; next[index + offset] = photo; change(next);
  };
  const generate = async () => {
    if (working.current) return;
    working.current = true; setBusy(true);
    try { setPdf(await photosToEvidencePdf(photos)); }
    catch { toast.error("تعذّر دمج الصور؛ جرّب صورة أخرى أو أعد التصوير"); }
    finally { working.current = false; setBusy(false); }
  };
  const upload = async () => {
    if (!pdf || working.current || !beforeCapture()) return;
    working.current = true; setBusy(true);
    try { if (await onUpload(pdf)) { setPhotos([]); setPdf(null); } }
    catch { toast.error("تعذّر رفع الشاهد؛ الصور باقية لإعادة المحاولة"); }
    finally { working.current = false; setBusy(false); }
  };
  return <section aria-label="تصوير الشاهد" className="space-y-2 text-start" dir="rtl">
    <input ref={camera} type="file" accept="image/*" capture="environment" hidden disabled={locked} aria-label="كاميرا الشاهد" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
    <input ref={gallery} type="file" accept="image/*" multiple hidden disabled={locked} aria-label="صور الشاهد" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
    <Button type="button" variant="outline" className="w-full" disabled={locked} onClick={() => { if (beforeCapture()) camera.current?.click(); }}><Camera className="size-4" />{photos.length ? "تصوير صورة أخرى" : "تصوير شاهد"}</Button>
    {photos.length > 0 && <div className="space-y-3 rounded-lg border border-border bg-background p-3">
      <p className="text-xs font-bold" aria-live="polite">{photos.length} صور — رتّبها قبل الرفع، كل صورة في صفحة مستقلة</p>
      <ol className="grid grid-cols-2 gap-2">{photos.map((file, i) => <li key={`${file.name}-${file.lastModified}-${i}`} className="min-w-0 rounded-lg border border-border p-2">
        <PhotoPreview file={file} index={i} /><p className="mt-1 text-center text-xs">الصفحة {i + 1}</p>
        <div className="flex justify-center gap-1">
          <Button type="button" size="icon" variant="ghost" aria-label={`تقديم الصورة ${i + 1}`} disabled={locked || i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></Button>
          <Button type="button" size="icon" variant="ghost" aria-label={`تأخير الصورة ${i + 1}`} disabled={locked || i === photos.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></Button>
          <Button type="button" size="icon" variant="ghost" aria-label={`حذف الصورة ${i + 1}`} disabled={locked} onClick={() => change(photos.filter((_, n) => n !== i))}><Trash2 className="size-4 text-destructive" /></Button>
        </div>
      </li>)}</ol>
      <Button type="button" variant="outline" className="w-full" disabled={locked} onClick={() => gallery.current?.click()}><Images className="size-4" />إضافة صور من الجهاز</Button>
      {pdf ? <><p className="text-xs text-primary" role="status">ملف PDF جاهز: {photos.length} صفحات — {(pdf.size / 1024 / 1024).toFixed(2)} م.ب</p><Button type="button" className="w-full" disabled={locked} onClick={() => void upload()}>رفع ملف PDF</Button></> : <Button type="button" className="w-full" disabled={locked} onClick={() => void generate()}>{busy ? "جارٍ دمج الصور…" : "دمج الصور في PDF"}</Button>}
      <Button type="button" variant="ghost" className="w-full" disabled={locked} onClick={() => change([])}>إلغاء الصور</Button>
      <p className="text-[11px] text-muted-foreground">لا تُرفع الصور حتى تضغط «رفع ملف PDF». تبقى الصور عند فشل الرفع لإعادة المحاولة.</p>
    </div>}
  </section>;
}
