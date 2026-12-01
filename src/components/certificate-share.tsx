import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Download, MessageCircle, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { displayPhone, normalizeWhatsAppPhone, preferWhatsAppWeb, whatsAppLink } from '@/lib/communication';

export function CertificateShare({ name, serial, phone, children, onClose, onNext, position }: { name: string; serial: number; phone: string; children: ReactNode; onClose: () => void; onNext?: () => void; position: string }) {
  const capture = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [number, setNumber] = useState(displayPhone(phone));
  const [sharing, setSharing] = useState(false);
  const message = `السلام عليكم ورحمة الله وبركاته\nالأستاذ ${name}\nيسرنا إهداؤكم شهادة الشكر والتقدير المرفقة، شاكرين جهودكم وعطاءكم.\nرقم الشهادة: ${serial}`;
  useEffect(() => {
    let cancelled = false;
    async function prepare() {
      try {
        await document.fonts.ready;
        const node = capture.current;
        if (!node) return;
        await Promise.all(Array.from(node.querySelectorAll('img')).map(img => img.decode().catch(() => { throw new Error('تعذّر تحميل شعار الشهادة؛ أعد فتح النافذة.'); })));
        const { toBlob } = await import('html-to-image');
        const certificate = node.firstElementChild;
        if (!(certificate instanceof HTMLElement)) throw new Error('تعذّر العثور على الشهادة.');
        const blob = await toBlob(certificate, { pixelRatio: 2, width: 1123, height: 794 });
        if (!blob) throw new Error('تعذّر تجهيز صورة الشهادة.');
        if (!cancelled) setFile(new File([blob], `شهادة-${name.replace(/[/\\:*?"<>|]/g, '-')}-${serial}.png`, { type: 'image/png' }));
      } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : 'تعذّر تجهيز الشهادة.'); }
    }
    void prepare();
    return () => { cancelled = true; };
  }, [name, serial]);
  function download() {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement('a'); a.href = url; a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function share() {
    if (!file) return;
    if (!navigator.canShare?.({ files: [file] })) { download(); toast.info('نُزّلت الشهادة؛ افتح محادثة واتساب وأرفق الصورة.'); return; }
    setSharing(true);
    try { await navigator.share({ files: [file], title: 'شهادة شكر وتقدير', text: message }); }
    catch (e) { if (!(e instanceof Error && e.name === 'AbortError')) toast.error('تعذّرت المشاركة؛ نزّل الشهادة وأرفقها في واتساب.'); }
    finally { setSharing(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent dir="rtl" className="max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg! overflow-y-auto">
    <DialogTitle className="pe-5 text-start">إرسال شهادة التكريم</DialogTitle>
    <DialogDescription className="text-start">{name} · {position}</DialogDescription>
    <div ref={capture} aria-hidden="true" className="pointer-events-none fixed left-[-12000px] top-0 h-[794px] w-[1123px]">{children}</div>
    <p className="text-sm text-muted-foreground">اختر واتساب من نافذة المشاركة ثم المستلم الصحيح؛ على الكمبيوتر نزّل الشهادة وأرفقها بالمحادثة. فتح المحادثة وحده لا يُرسل الشهادة.</p>
    <label className="space-y-2 text-sm">رقم واتساب<input aria-label="رقم واتساب" dir="ltr" value={number} onChange={e => setNumber(e.target.value)} placeholder="05xxxxxxxx" className="w-full rounded-lg border border-input bg-background px-3 py-2" /></label>
    {!file && <p role="status" className="text-sm text-muted-foreground">{error || 'جارٍ تجهيز الشهادة…'}</p>}
    <div className="flex flex-wrap gap-2">
      <Button disabled={!file || sharing} onClick={() => void share()}><Share2 />مشاركة الشهادة</Button>
      <Button variant="outline" disabled={!file} onClick={download}><Download />تنزيل الشهادة</Button>
      <Button variant="outline" disabled={!file || !normalizeWhatsAppPhone(number)} onClick={() => window.open(whatsAppLink(number, message, '966', preferWhatsAppWeb()), '_blank', 'noopener,noreferrer')}><MessageCircle />فتح محادثة واتساب</Button>
    </div>
    {onNext && <Button variant="secondary" onClick={onNext}>الشهادة التالية</Button>}
  </DialogContent></Dialog>;
}