import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Stamp, Printer } from 'lucide-react';
import asset from '@/assets/school-stamp-clear.png.asset.json';
import { stampDecision, type StampChoice } from './school-stamp-choice';

export function chooseSchoolStamp(): Promise<boolean | null> {
  return new Promise(resolve => {
    const host = document.createElement('div');
    host.className = 'school-stamp-dialog-host';
    document.body.append(host);
    const root = createRoot(host);
    let settled = false;
    const finish = (choice: StampChoice) => {
      if (settled) return;
      settled = true;
      flushSync(() => root.unmount());
      host.remove();
      resolve(stampDecision(choice));
    };
    root.render(<Dialog open onOpenChange={open => { if (!open) finish('cancel'); }}>
      <DialogContent dir="rtl" className="school-stamp-dialog z-[300] max-w-[calc(100%-2rem)] sm:max-w-md">
        <style>{`.school-stamp-dialog{z-index:301!important;width:calc(100% - 32px)!important;max-width:448px!important;background:var(--surface)!important;opacity:1!important;visibility:visible!important;color:var(--foreground)!important}.school-stamp-dialog *{visibility:visible!important}.school-stamp-dialog~*{pointer-events:auto}[data-state=open][class*="bg-overlay"]:has(+.school-stamp-dialog){z-index:300!important}@media print{.school-stamp-dialog{display:none!important}}`}</style>
        <DialogHeader><DialogTitle>ختم المدرسة</DialogTitle><DialogDescription>هل تريد إضافة ختم المدرسة إلى هذه النسخة؟</DialogDescription></DialogHeader>
        <div className="flex justify-center rounded-lg border border-border bg-print-paper p-4"><img src={asset.url} alt="ختم المدرسة المعتمد" className="h-28 w-52 object-contain" /></div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button onClick={() => finish('with-stamp')}><Stamp />إضافة ختم المدرسة</Button>
          <Button variant="outline" onClick={() => finish('without-stamp')}><Printer />بدون ختم</Button>
        </div>
        <Button variant="ghost" onClick={() => finish('cancel')}>إلغاء</Button>
      </DialogContent>
    </Dialog>);
  });
}

export function addSchoolStamp(target: HTMLElement): () => void {
  const block = document.createElement('div');
  block.className = 'school-document-stamp';
  const img = document.createElement('img');
  img.src = asset.url;
  img.alt = 'ختم المدرسة';
  block.append(img);
  const css = document.createElement('style');
  css.textContent = '.school-document-stamp{display:flex;justify-content:flex-end;clear:both;margin-top:3mm;break-inside:avoid;page-break-inside:avoid}.school-document-stamp img{display:block;width:43mm!important;height:27mm!important;max-height:none!important;object-fit:contain;border:0!important;filter:none!important}.cert-page{position:relative}.cert-page>.school-document-stamp{position:absolute;left:120mm;bottom:13mm;margin:0}.cert-page>.school-document-stamp img{width:38mm!important;height:24mm!important}';
  target.append(css, block);
  return () => { block.remove(); css.remove(); };
}

export async function prepareStampedDocument(target: HTMLElement): Promise<(() => void) | null> {
  const choice = await chooseSchoolStamp();
  if (choice === null) return null;
  const cleanup = choice ? addSchoolStamp(target) : () => undefined;
  await Promise.all(Array.from(target.querySelectorAll('img')).map(img => img.decode().catch(() => undefined)));
  return cleanup;
}