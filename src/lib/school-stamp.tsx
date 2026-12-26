import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useState } from 'react';
import { Printer } from 'lucide-react';
import { loadSignatureUrl } from './school-signature';
import asset from '@/assets/school-stamp-clear.png.asset.json';
import { sealDecision, type SealOptions } from './school-stamp-choice';
import { hasPrintDocumentContent, principalSignatureAnchor } from './school-signature-placement';

const STYLE = `.school-stamp-dialog{z-index:301!important;width:calc(100% - 32px)!important;max-width:448px!important;background:var(--surface)!important;opacity:1!important;visibility:visible!important;color:var(--foreground)!important}.school-stamp-dialog *{visibility:visible!important}.school-stamp-dialog~*{pointer-events:auto}[data-state=open][class*="bg-overlay"]:has(+.school-stamp-dialog){z-index:300!important}@media print{.school-stamp-dialog{display:none!important}}`;

export function chooseSchoolStamp(onConfirm?: () => void): Promise<SealOptions | null> {
  return loadSignatureUrl().then(signatureUrl => new Promise(resolve => {
    const host = document.createElement('div');
    host.className = 'school-stamp-dialog-host';
    document.body.append(host);
    const root = createRoot(host);
    let settled = false;
    const finish = (choice: SealOptions | 'cancel') => {
      if (settled) return;
      if (choice !== 'cancel') onConfirm?.();
      settled = true;
      flushSync(() => root.unmount());
      host.remove();
      resolve(sealDecision(choice, !!signatureUrl));
    };
    function Body() {
      const [stamp, setStamp] = useState(false); const [signature, setSignature] = useState(false);
      return <Dialog open onOpenChange={open => { if (!open) finish('cancel'); }}>
      <DialogContent dir="rtl" className="school-stamp-dialog z-[300] max-w-[calc(100%-2rem)] sm:max-w-md">
        <style>{STYLE}</style>
        <DialogHeader><DialogTitle>الختم والتوقيع</DialogTitle><DialogDescription>اختر ما تريد إرفاقه بهذه النسخة.</DialogDescription></DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={stamp} onClick={() => setStamp(v => !v)} className={`rounded-lg border-2 bg-print-paper p-2 text-sm font-bold ${stamp ? 'border-primary' : 'border-border opacity-60'}`}><img src={asset.url} alt="ختم المدرسة المعتمد" className="mx-auto h-20 w-full object-contain" />{stamp ? '✓ ' : ''}ختم المدرسة</button>
          {signatureUrl ? <button type="button" aria-pressed={signature} onClick={() => setSignature(v => !v)} className={`rounded-lg border-2 bg-print-paper p-2 text-sm font-bold ${signature ? 'border-primary' : 'border-border opacity-60'}`}><img src={signatureUrl} alt="توقيع مدير المدرسة" className="mx-auto h-20 w-full object-contain" />{signature ? '✓ ' : ''}توقيع المدير</button>
            : <div className="grid place-items-center rounded-lg border border-dashed border-border p-2 text-center text-xs text-muted-foreground">لا يوجد توقيع محفوظ؛ ارفعه من الإعدادات</div>}
        </div>
        <Button onClick={() => finish({ stamp, signature })}><Printer />{stamp || signature ? 'متابعة مع المحدد' : 'متابعة بدون ختم أو توقيع'}</Button>
        <Button variant="ghost" onClick={() => finish('cancel')}>إلغاء</Button>
      </DialogContent>
    </Dialog>;
    }
    root.render(<Body />);
  }));
}

export function addSchoolStamp(target: HTMLElement, opts: { stamp: boolean; signatureUrl?: string | null } = { stamp: true }): () => void {
  if (!hasPrintDocumentContent(target)) return () => undefined;
  const cleanups: (() => void)[] = [];
  const position = (element: HTMLElement) => {
    const old = element.style.position;
    if (!old || old === 'static') element.style.position = 'relative';
    cleanups.push(() => { element.style.position = old; });
  };
  const css = document.createElement('style');
  css.textContent = '.school-document-signature{margin:0!important;position:absolute!important;inset-inline-start:50%;transform:translateX(50%);top:0;width:40mm;height:14mm;pointer-events:none;visibility:visible!important;break-inside:avoid}.school-document-signature img{display:block!important;width:100%!important;height:100%!important;max-height:none!important;object-fit:contain!important;border:0!important;filter:none!important;visibility:visible!important}.school-document-stamp{display:flex;align-items:center;justify-content:flex-end;clear:both;margin-top:3mm;break-inside:avoid;page-break-inside:avoid}.school-document-stamp img{display:block;width:43mm!important;height:27mm!important;max-height:none!important;object-fit:contain;border:0!important;filter:none!important}.cert-page>.school-document-stamp{position:absolute;left:120mm;bottom:13mm;margin:0}.cert-page>.school-document-stamp img{width:38mm!important;height:24mm!important}';
  target.append(css); cleanups.push(() => css.remove());
  if (opts.signatureUrl) {
    const sig = document.createElement('figure'); sig.className = 'school-document-signature';
    const image = document.createElement('img'); image.src = opts.signatureUrl; image.alt = 'توقيع مدير المدرسة'; sig.append(image);
    const anchor = principalSignatureAnchor(target);
    if (anchor) {
      position(anchor);
      const placeholder = /^(?:التوقيع\s*[:：]?\s*)?[.\s…ـ_\-]+(?:\s*\(معتمد\))?$/.test(anchor.textContent ?? '');
      if (anchor.hasAttribute('data-principal-signature') || placeholder) {
        const old = anchor.style.color; anchor.style.color = 'transparent'; cleanups.push(() => { anchor.style.color = old; });
      } else sig.style.top = '100%';
      anchor.append(sig);
    } else {
      // No principal text exists: keep the image inside the document, never on an appended page.
      position(target); sig.style.top = 'auto'; sig.style.bottom = '3mm'; sig.style.insetInlineStart = 'auto'; sig.style.insetInlineEnd = '3mm'; sig.style.transform = 'none'; target.append(sig);
    }
    cleanups.push(() => sig.remove());
  }
  if (opts.stamp) {
    const block = document.createElement('div'); block.className = 'school-document-stamp';
    const image = document.createElement('img'); image.src = asset.url; image.alt = 'ختم المدرسة'; block.append(image);
    if (opts.signatureUrl && !target.matches('.cert-page')) { position(target); block.style.cssText = 'position:absolute;inset-inline-end:46mm;bottom:3mm;margin:0'; }
    target.append(block); cleanups.push(() => block.remove());
  }
  return () => { cleanups.reverse().forEach(clear => clear()); };
}

export async function prepareStampedDocument(target: HTMLElement): Promise<(() => void) | null> {
  const choice = await chooseSchoolStamp();
  if (choice === null) return null;
  const signatureUrl = choice.signature ? await loadSignatureUrl() : null;
  const cleanup = choice.stamp || signatureUrl ? addSchoolStamp(target, { stamp: choice.stamp, signatureUrl }) : () => undefined;
  await Promise.all(Array.from(target.querySelectorAll('img')).map(img => img.decode().catch(() => undefined)));
  return cleanup;
}