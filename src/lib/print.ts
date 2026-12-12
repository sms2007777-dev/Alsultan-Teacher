/**
 * طباعة آمنة: داخل نافذة المعاينة المضمّنة (خاصة على الجوال) يتجاهل المتصفح window.print،
 * لذا ننسخ الصفحة الحالية بحالتها إلى نافذة مستقلة ونطبع منها.
 * اسم المنصة لا يظهر أعلى الورقة (عنوان الصفحة يُفرَّغ قبل الطباعة) بل يُطبع تذييلًا صغيرًا أسفل كل ورقة.
 */
import { addSchoolStamp, chooseSchoolStamp } from './school-stamp';
import { loadSignatureUrl } from './school-signature';
import { leafStampTargets, SCHOOL_STAMP_TARGETS } from './school-stamp-targets';

function isEmbedded() {
  try { return window.self !== window.top; } catch { return true; }
}

const BRAND = "منصة السلطان المدرسية";
const FOOTER_ID = "sultan-print-footer";

function footerHtml() {
  return `<div id="${FOOTER_ID}">${BRAND}</div><style>#${FOOTER_ID}{display:block!important;position:fixed;bottom:2mm;left:0;right:0;text-align:center;font-size:7.5pt;font-weight:500;color:var(--print-rule);direction:rtl;line-height:1.2;pointer-events:none}@media print{@page{@top-left{content:""}@top-center{content:""}@top-right{content:""}@bottom-left{content:""}@bottom-center{content:""}@bottom-right{content:""}}}</style>`;
}

function withPrintFooter() {
  if (document.getElementById(FOOTER_ID)) return;
  document.body.insertAdjacentHTML("beforeend", footerHtml());
}

function clearPrintFooter() {
  document.getElementById(FOOTER_ID)?.remove();
}

export async function printPage() { return printPageWithOptions(); }

export async function printPageWithOptions(options?: { separateWindow?: boolean; beforePrint?: () => Promise<void> }) {
  let printWindow: Window | null = null;
  // Reserve only on the confirmation tap, before any asynchronous fitting/loading.
  const reserveWindow = () => { if (options?.separateWindow) printWindow = window.open("", "_blank"); };
  const targets = leafStampTargets(Array.from(document.querySelectorAll<HTMLElement>(SCHOOL_STAMP_TARGETS)).filter(target => !target.closest('.no-print')));
  let cleanup = () => {};
  if (targets.length) {
    const choice = await chooseSchoolStamp(reserveWindow);
    if (choice === null) return;
    const signatureUrl = choice.signature ? await loadSignatureUrl() : null;
    if (choice.stamp || signatureUrl) {
      const cleanups = targets.map(target => addSchoolStamp(target, { stamp: choice.stamp, signatureUrl }));
      cleanup = () => cleanups.forEach(clear => clear());
      await Promise.all(targets.flatMap(target => Array.from(target.querySelectorAll('img'))).map(img => img.decode().catch(() => undefined)));
      window.dispatchEvent(new Event('school-stamp-ready'));
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      for (const target of targets) {
        if (!target.matches('.cf-content')) continue;
        const sheet = target.closest<HTMLElement>('.cf-print');
        if (!sheet) continue;
        const height = target.getBoundingClientRect().height;
        const available = sheet.clientHeight - 2;
        if (height > available && available > 0) {
          const oldZoom = target.style.getPropertyValue('zoom');
          target.style.setProperty('zoom', String((Number(oldZoom) || 1) * available / height));
          const clearSeal = cleanup;
          cleanup = () => { clearSeal(); if (oldZoom) target.style.setProperty('zoom', oldZoom); else target.style.removeProperty('zoom'); };
        }
      }
    }
  }
  if (!targets.length) reserveWindow();
  try { await options?.beforePrint?.(); await printCurrentPage(printWindow); } finally { cleanup(); }
}

async function printCurrentPage(reservedWindow: Window | null = null) {
  if (!reservedWindow && !isEmbedded()) {
    const oldTitle = document.title;
    // A blank title can make browsers substitute the current URL; retain an invisible title instead.
    try { document.title = "\u200b"; withPrintFooter(); } catch { /* ignore */ }
    const done = () => { try { document.title = oldTitle; clearPrintFooter(); } catch { /* ignore */ } };
    window.addEventListener("afterprint", done, { once: true });
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map(img => img.decode().catch(() => undefined)));
    try { window.print(); } catch { /* ignore */ }
    setTimeout(done, 5000);
    return;
  }
  const w = reservedWindow || window.open("", "_blank");
  if (!w) { try { window.print(); } catch { /* ignore */ } return; }
  // حفظ قيم الحقول قبل النسخ
  document.querySelectorAll("input,textarea,select").forEach((el) => {
    if (el instanceof HTMLInputElement) {
      if (el.type === "checkbox" || el.type === "radio") el.toggleAttribute("checked", el.checked);
      else el.setAttribute("value", el.value);
    } else if (el instanceof HTMLTextAreaElement) el.textContent = el.value;
    else if (el instanceof HTMLSelectElement) Array.from(el.options).forEach((o) => o.toggleAttribute("selected", o.selected));
  });
  const head = Array.from(document.querySelectorAll('link[rel="stylesheet"],style')).map((n) => n.outerHTML).join("");
  const html = document.documentElement;
  w.document.open();
  w.document.write(`<!doctype html><html lang="${html.lang || "ar"}" dir="${html.dir || "rtl"}" class="${html.className}"><head><meta charset="utf-8"><base href="${location.origin}/"><title>\u200b</title>${head}</head><body class="${document.body.className}">${document.body.innerHTML}${footerHtml()}</body></html>`);
  w.document.close();
  await new Promise<void>(resolve => {
    const go = async () => {
      await w.document.fonts.ready;
      await Promise.all(Array.from(w.document.images).map(img => img.decode().catch(() => undefined)));
      setTimeout(() => { try { w.focus(); w.print(); } catch { /* ignore */ } resolve(); }, 600);
    };
    if (w.document.readyState === "complete") void go(); else w.addEventListener("load", () => void go(), { once: true });
  });
}

export function safePrint(autoprint?: string) {
  if (isEmbedded() && autoprint) {
    const u = new URL(window.location.href);
    u.searchParams.set("autoprint", autoprint);
    const w = window.open(u.toString(), "_blank");
    if (w) return;
  }
  printPage();
}
