import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { prepareQuestionImage } from '@/lib/omr-question-image';
import type { EssayImage } from '@/lib/omr-layout';

export async function questionImageUrl(path: string) {
  if (path.startsWith('data:image/png;base64,')) return path;
  const { data, error } = await supabase.storage.from('omr-questions').createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) throw new Error('تعذر تحميل صورة السؤال؛ أعد المحاولة قبل الطباعة.');
  return data.signedUrl;
}

export function QuestionImageEditor({ image, number, onChange, onBusy }: { image: EssayImage | undefined; number: number; onChange: (image: EssayImage | undefined) => void; onBusy: (busy: boolean) => void }) {
  const [preview, setPreview] = useState('');
  const [variants, setVariants] = useState<Awaited<ReturnType<typeof prepareQuestionImage>> | null>(null);
  const [cleaned, setCleaned] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setPreview('');
    if (image) void questionImageUrl(image.path).then((url) => { if (active) setPreview(url); }).catch((e: unknown) => { if (active) toast.error(e instanceof Error ? e.message : 'تعذر تحميل الصورة.'); });
    return () => { active = false; };
  }, [image?.path]);
  async function upload(file: File) {
    setBusy(true); onBusy(true);
    try {
      const next = await prepareQuestionImage(file);
      setVariants(next); setCleaned(true);
      onChange({ path: next.cleaned, width: next.width, height: next.height });
    } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر قراءة الصورة.'); }
    finally { setBusy(false); onBusy(false); }
  }
  return <div className="space-y-2 rounded-lg border border-border p-3">
    <label className="block text-sm font-bold">صورة السؤال (اختياري)<input aria-label={`صورة السؤال المقالي ${number}`} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} className="mt-2 block w-full min-w-0 text-sm" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} /></label>
    <p className="text-xs text-muted-foreground">PNG أو JPG أو WebP حتى ١٠ ميجابايت. تنقية محلية للخلفية والتباين دون تغيير النص أو الرسوم. الصورة الصغيرة أو غير الواضحة لا تُستعاد تفاصيلها المفقودة.</p>
    {busy && <p role="status" className="text-sm">جارٍ تنقية صورة السؤال…</p>}
    {variants && <label className="flex items-center gap-2 text-sm"><input aria-label={`تنقية صورة السؤال المقالي ${number}`} type="checkbox" checked={cleaned} onChange={(e) => { setCleaned(e.target.checked); onChange({ path: e.target.checked ? variants.cleaned : variants.original, width: variants.width, height: variants.height }); }} />تنقية الخلفية وتحسين التباين (ألغِ الخيار لاستخدام الأصل)</label>}
    {image && <>
      <div className="grid min-h-24 place-items-center overflow-hidden rounded-lg bg-white" style={{ aspectRatio: `${image.width}/${image.height}`, maxHeight: 280 }}>
        {preview ? <img src={preview} alt={`معاينة صورة السؤال المقالي ${number}`} width={image.width} height={image.height} className="h-full max-h-64 w-full object-contain" /> : <span className="text-sm text-muted-foreground">جارٍ تحميل المعاينة…</span>}
      </div>
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => { onChange(undefined); setVariants(null); }}>إزالة صورة السؤال</Button>
    </>}
  </div>;
}