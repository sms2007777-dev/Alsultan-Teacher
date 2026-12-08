import { useEffect, useRef, useState } from 'react';
import { Loader2, PenLine, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { cleanSignature, loadSignatureUrl, resetSignatureCache, SIGNATURE_BUCKET, SIGNATURE_PATH } from '@/lib/school-signature';

export function PrincipalSignatureSettings() {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { void loadSignatureUrl().then(u => { setUrl(u); setLoading(false); }); }, []);
  async function upload(file: File) {
    setBusy(true);
    try {
      const blob = await cleanSignature(file);
      const { error } = await supabase.storage.from(SIGNATURE_BUCKET).upload(SIGNATURE_PATH, blob, { upsert: true, contentType: 'image/png' });
      if (error) throw new Error('تعذر حفظ التوقيع');
      resetSignatureCache();
      setUrl(await loadSignatureUrl());
      toast.success('حُفظ توقيع المدير');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر حفظ التوقيع'); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  }
  return <section className="mb-8 border-b border-border pb-6" aria-label="توقيع مدير المدرسة">
    <h2 className="mb-4 flex items-center gap-2 font-display text-lg"><PenLine className="h-5 w-5 text-gold" />توقيع مدير المدرسة</h2>
    <div className="flex flex-wrap items-center gap-6">
      <div className="flex h-36 w-72 max-w-full items-center justify-center rounded-lg border border-border bg-print-paper p-4">
        {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : url ? <img src={url} alt="توقيع مدير المدرسة" className="h-full w-full object-contain" /> : <span className="text-sm text-muted-foreground">لم يُرفع توقيع بعد</span>}
      </div>
      <div className="space-y-2">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
        <Button onClick={() => input.current?.click()} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Upload />}{url ? 'تغيير التوقيع' : 'رفع التوقيع'}</Button>
        <p className="max-w-xs text-xs text-muted-foreground">صوّر التوقيع على ورقة بيضاء؛ تُزال الخلفية تلقائيًا. يُسأل قبل كل طباعة عن إرفاقه مثل الختم.</p>
      </div>
    </div>
  </section>;
}
