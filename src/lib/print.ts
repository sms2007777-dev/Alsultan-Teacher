/** Shared print delivery: prepare first, then print from a fresh user tap on mobile. */
import { addSchoolStamp, chooseSchoolStamp } from './school-stamp';
import { loadSignatureUrl } from './school-signature';
import { leafStampTargets, SCHOOL_STAMP_TARGETS } from './school-stamp-targets';
import { toast } from 'sonner';

function isEmbedded() {
  try { return window.self !== window.top; } catch { return true; }
}
function isMobilePrint() {
  return window.matchMedia('(pointer: coarse)').matches || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
}
const BRAND = 'منصة السلطان المدرسية';
const ROOT_ID = 'sultan-print-root';
/** Never let a paused promise (hidden tab, broken image) hold the document back. */
function settle(promise: Promise<unknown>, ms = 1500) {
  return Promise.race([promise.catch(() => undefined), new Promise(resolve => setTimeout(resolve, ms))]);
}
function nextFrames() {
  return settle(new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))), 120);
}
const FOOTER_ID = 'sultan-print-footer';
function footerHtml() {
  return `<div id="${FOOTER_ID}">${BRAND}</div><style>#${FOOTER_ID}{display:block!important;position:fixed;bottom:2mm;left:0;right:0;text-align:center;font-size:7.5pt;font-weight:500;color:var(--print-rule,#555);direction:rtl;line-height:1.2;pointer-events:none}@media print{@page{@top-left{content:""}@top-center{content:""}@top-right{content:""}@bottom-left{content:""}@bottom-center{content:""}@bottom-right{content:""}}}</style>`;
}

/** A visible retry button is necessary: Safari can silently ignore an async print(). */
export async function readyPrintDocument(target: Window, automatic = !isMobilePrint(), onClose?: () => void) {
  if (target.document.readyState !== 'complete') await new Promise<void>(resolve => target.addEventListener('load', () => resolve(), { once: true }));
  await settle(target.document.fonts.ready, 3000);
  await Promise.all(Array.from(target.document.images).map(img => settle(img.decode(), 3000)));
  target.document.getElementById('sultan-print-controls')?.remove();
  const bar = target.document.createElement('div');
  bar.id = 'sultan-print-controls';
  bar.className = 'no-print';
  bar.setAttribute('dir', 'rtl');
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'الطباعة الجاهزة');
  const style = target.document.createElement('style');
  style.textContent = '#sultan-print-controls{display:flex!important;visibility:visible!important;position:fixed!important;inset:0 0 auto!important;z-index:2147483647!important;align-items:center;gap:12px;flex-wrap:wrap;padding:12px;background:#fff;color:#14254a;font:16px sans-serif;box-shadow:0 2px 10px #0003;pointer-events:auto!important}#sultan-print-controls *{visibility:visible!important;pointer-events:auto!important}#sultan-print-controls button{padding:12px 20px;border:1px solid #14254a;border-radius:8px;background:#14254a;color:#fff;font:700 16px sans-serif} @media print{#sultan-print-controls{display:none!important}}';
  const hint = target.document.createElement('span');
  hint.textContent = 'المستند جاهز. اضغط «طباعة الآن»، ثم اختر الطابعة أو حفظ PDF. إذا لم تفتح النافذة استخدم مشاركة المتصفح ← طباعة.';
  const button = target.document.createElement('button');
  button.type = 'button'; button.textContent = 'طباعة الآن';
  // Deliberately synchronous: no promises, timers or fetching between tap and print.
  button.onclick = () => { try { target.focus(); target.print(); } catch { hint.textContent = 'تعذرت الطباعة المباشرة؛ استخدم مشاركة المتصفح ثم طباعة.'; } };
  const close = target.document.createElement('button');
  close.type = 'button'; close.textContent = 'إغلاق الطباعة';
  close.onclick = () => { bar.remove(); style.remove(); onClose?.(); if (target !== window) target.close(); };
  bar.append(button, close, hint); target.document.head.append(style); target.document.body.append(bar);
  if (automatic) button.click();
}

/** Phones (outside the preview frame) prepare and print in this visible page, never a hidden one. */
export function printsInSamePage() { return !isEmbedded() && isMobilePrint(); }
/** Call on the tap: a tab off phones, undefined on phones (print in this page), null when blocked. */
export function reservePrintWindow(): Window | null | undefined {
  return printsInSamePage() ? undefined : window.open('', '_blank');
}

/** Custom HTML reports use the same ready/retry controls as page printing. */
export async function printHtmlDocument(html: string, reservedWindow?: Window | null) {
  if (!reservedWindow && printsInSamePage()) {
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const css = Array.from(parsed.querySelectorAll('style')).map(node => node.textContent ?? '').join('\n');
    parsed.querySelectorAll('script,style').forEach(node => node.remove());
    await printHere(`<div dir="${parsed.documentElement.getAttribute('dir') || 'rtl'}">${parsed.body.innerHTML}</div>`, css);
    return;
  }
  const target = reservedWindow ?? window.open('', '_blank');
  if (!target) throw new Error('اسمح بفتح نافذة الطباعة في المتصفح ثم أعد المحاولة.');
  target.document.open(); target.document.write(html); target.document.close();
  await readyPrintDocument(target);
}

/** Print markup (or the whole page) from this page, isolated from the app, after a visible tap. */
async function printHere(markup?: string, css = '', cleanup = () => {}) {
  const oldTitle = document.title;
  document.title = '\u200b';
  // A chosen section prints alone: a copy sits directly under <body> and everything else is hidden.
  let isolated: HTMLElement | null = null;
  if (markup !== undefined) {
    isolated = document.createElement('div');
    isolated.id = ROOT_ID;
    isolated.setAttribute('dir', document.documentElement.dir || 'rtl');
    isolated.innerHTML = `<style>@media screen{#${ROOT_ID}{display:none!important}}@media print{body>*:not(#${ROOT_ID}):not(#${FOOTER_ID}){display:none!important}#${ROOT_ID}{display:block!important}${css}}</style>${markup}`;
    document.body.append(isolated);
  }
  if (!document.getElementById(FOOTER_ID)) document.body.insertAdjacentHTML('beforeend', footerHtml());
  let done = false;
  let resolvePrint = () => {};
  const finished = new Promise<void>(resolve => { resolvePrint = resolve; });
  const finish = () => { if (done) return; done = true; document.title = oldTitle; document.getElementById(FOOTER_ID)?.remove(); document.getElementById('sultan-print-controls')?.remove(); isolated?.remove(); cleanup(); resolvePrint(); };
  window.addEventListener('afterprint', finish, { once: true });
  await readyPrintDocument(window, !isMobilePrint(), finish);
  await finished;
}

/**
 * Open a file that must be fetched or generated first (signed link, generated PDF).
 * Off phones a tab is reserved on the tap. On phones the work runs in this visible page and a
 * "open" button then gives the fresh tap Safari needs, so the file never opens blank or blocked.
 */
export async function openPreparedUrl(prepare: () => Promise<string | null>, label = 'فتح الملف') {
  if (!printsInSamePage()) {
    const tab = window.open('', '_blank');
    try {
      const url = await prepare();
      if (!url) { tab?.close(); return; }
      if (tab) tab.location.href = url; else window.location.href = url;
    } catch (error) { tab?.close(); throw error; }
    return;
  }
  const url = await prepare();
  if (url) showOpenFileBar(url, label);
}
function showOpenFileBar(url: string, label: string) {
  document.getElementById('sultan-open-file')?.remove();
  const bar = document.createElement('div');
  bar.id = 'sultan-open-file'; bar.className = 'no-print'; bar.setAttribute('dir', 'rtl'); bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'الملف الجاهز');
  bar.style.cssText = 'position:fixed;inset:0 0 auto;z-index:2147483647;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px;background:#fff;color:#14254a;font:16px sans-serif;box-shadow:0 2px 10px #0003';
  const css = 'padding:12px 20px;border:1px solid #14254a;border-radius:8px;font:700 16px sans-serif';
  const open = document.createElement('button');
  open.type = 'button'; open.textContent = label; open.style.cssText = `${css};background:#14254a;color:#fff`;
  // Deliberately synchronous so the tap still counts as the user's own action.
  open.onclick = () => { bar.remove(); if (!window.open(url, '_blank')) window.location.href = url; };
  const close = document.createElement('button');
  close.type = 'button'; close.textContent = 'إغلاق'; close.style.cssText = `${css};background:#fff;color:#14254a`;
  close.onclick = () => bar.remove();
  const hint = document.createElement('span');
  hint.textContent = 'الملف جاهز. افتحه ثم استخدم مشاركة المتصفح ← طباعة أو حفظ.';
  bar.append(open, close, hint); document.body.append(bar);
}

export function printPage() {
  return printPageWithOptions().catch(error => { toast.error(error instanceof Error ? error.message : 'تعذرت الطباعة؛ أعد المحاولة.'); });
}
export async function printPageWithOptions(options?: { separateWindow?: boolean; beforePrint?: () => Promise<void>; source?: HTMLElement; printCss?: string }) {
  let printWindow: Window | null = null;
  // Phones print in this same, visible page: a new tab hides this one, and Safari then pauses the
  // preparation (frames, image decoding), leaving the new tab blank. Only the preview iframe needs a tab.
  const separate = isEmbedded() || (!!options?.separateWindow && !isMobilePrint());
  const reserveWindow = () => { if (separate) printWindow = window.open('', '_blank'); };
  const targets = leafStampTargets(Array.from((options?.source ?? document).querySelectorAll<HTMLElement>(SCHOOL_STAMP_TARGETS)).filter(target => !target.closest('.no-print')));
  if (options?.source?.matches(SCHOOL_STAMP_TARGETS) && !targets.length) targets.push(options.source);
  let cleanup = () => {};
  try {
    if (targets.length) {
      const choice = await chooseSchoolStamp(reserveWindow);
      if (choice === null) return;
      const signatureUrl = choice.signature ? await loadSignatureUrl() : null;
      if (choice.stamp || signatureUrl) {
        const cleanups = targets.map(target => addSchoolStamp(target, { stamp: choice.stamp, signatureUrl }));
        cleanup = () => cleanups.forEach(clear => clear());
        await Promise.all(targets.flatMap(target => Array.from(target.querySelectorAll('img'))).map(img => settle(img.decode())));
        window.dispatchEvent(new Event('school-stamp-ready'));
        await nextFrames();
        for (const target of targets) {
          if (!target.matches('.cf-content')) continue;
          const sheet = target.closest<HTMLElement>('.cf-print');
          if (!sheet) continue;
          const height = target.getBoundingClientRect().height, available = sheet.clientHeight - 2;
          if (height > available && available > 0) {
            const oldZoom = target.style.getPropertyValue('zoom');
            target.style.setProperty('zoom', String((Number(oldZoom) || 1) * available / height));
            const previous = cleanup;
            cleanup = () => { previous(); if (oldZoom) target.style.setProperty('zoom', oldZoom); else target.style.removeProperty('zoom'); };
          }
        }
      }
    } else reserveWindow();
    if (separate && !printWindow) throw new Error('حجب المتصفح نافذة الطباعة. اسمح بالنوافذ المنبثقة لهذا الموقع ثم أعد الطباعة.');
    await options?.beforePrint?.();
    if (printWindow) {
      const clone = (options?.source ?? document.body).cloneNode(true) as HTMLElement;
      clone.querySelectorAll('script,.school-stamp-dialog-host,#sultan-print-controls').forEach(node => node.remove());
      const original = options?.source ?? document.body;
      const sourceFields = original.querySelectorAll('input,textarea,select');
      clone.querySelectorAll('input,textarea,select').forEach((el, index) => {
        const source = sourceFields[index];
        if (el instanceof HTMLInputElement && source instanceof HTMLInputElement) {
          if (el.type === 'checkbox' || el.type === 'radio') el.toggleAttribute('checked', source.checked); else el.setAttribute('value', source.value);
        } else if (el instanceof HTMLTextAreaElement && source instanceof HTMLTextAreaElement) el.textContent = source.value;
        else if (el instanceof HTMLSelectElement && source instanceof HTMLSelectElement) Array.from(el.options).forEach((o, i) => o.toggleAttribute('selected', source.options[i]?.selected ?? false));
      });
      const canvases = original.querySelectorAll('canvas');
      clone.querySelectorAll('canvas').forEach((canvas, index) => {
        const source = canvases[index]; if (!source) return;
        const img = document.createElement('img'); img.src = source.toDataURL(); img.className = canvas.className; img.style.cssText = canvas.style.cssText; img.width = source.width; img.height = source.height; canvas.replaceWith(img);
      });
      const head = Array.from(document.querySelectorAll('link[rel="stylesheet"],style')).map(n => n.outerHTML).join('');
      const html = document.documentElement;
      await printHtmlDocument(`<!doctype html><html lang="${html.lang || 'ar'}" dir="${html.dir || 'rtl'}" class="${html.className}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="${location.origin}/"><title>\u200b</title>${head}<style>${options?.printCss ?? ''}</style></head><body class="${document.body.className}" style="pointer-events:auto">${options?.source ? clone.outerHTML : clone.innerHTML}${footerHtml()}</body></html>`, printWindow);
      cleanup();
    } else {
      await printHere(options?.source?.outerHTML, options?.printCss ?? '', cleanup);
      // Do not remove seals on return: mobile/desktop browsers may capture later.
    }
  } catch (error) { cleanup(); (printWindow as Window | null)?.close(); throw error; }
}

export function safePrint(_autoprint?: string) { void printPage(); }
