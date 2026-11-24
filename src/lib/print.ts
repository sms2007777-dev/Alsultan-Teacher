/**
 * طباعة آمنة: داخل نافذة المعاينة المضمّنة (خاصة على الجوال) يتجاهل المتصفح window.print،
 * لذا ننسخ الصفحة الحالية بحالتها إلى نافذة مستقلة ونطبع منها.
 * اسم المنصة لا يظهر أعلى الورقة (عنوان الصفحة يُفرَّغ قبل الطباعة) بل يُطبع تذييلًا صغيرًا أسفل كل ورقة.
 */
function isEmbedded() {
  try { return window.self !== window.top; } catch { return true; }
}

const BRAND = "منصة السلطان المدرسية";
const FOOTER_ID = "sultan-print-footer";

function footerHtml() {
  return `<div id="${FOOTER_ID}">${BRAND}</div><style>#${FOOTER_ID}{position:fixed;bottom:2mm;left:0;right:0;text-align:center;font-size:7.5pt;font-weight:500;color:#4a5568;direction:rtl;line-height:1.2;pointer-events:none}</style>`;
}

function withPrintFooter() {
  if (document.getElementById(FOOTER_ID)) return;
  document.body.insertAdjacentHTML("beforeend", footerHtml());
}

function clearPrintFooter() {
  document.getElementById(FOOTER_ID)?.remove();
}

export function printPage() {
  if (!isEmbedded()) {
    const oldTitle = document.title;
    try { document.title = " "; withPrintFooter(); } catch { /* ignore */ }
    const done = () => { try { document.title = oldTitle; clearPrintFooter(); } catch { /* ignore */ } };
    window.addEventListener("afterprint", done, { once: true });
    try { window.print(); } catch { /* ignore */ }
    setTimeout(done, 5000);
    return;
  }
  const w = window.open("", "_blank");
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
  w.document.write(`<!doctype html><html lang="${html.lang || "ar"}" dir="${html.dir || "rtl"}" class="${html.className}"><head><meta charset="utf-8"><base href="${location.origin}/"><title></title>${head}</head><body class="${document.body.className}">${document.body.innerHTML}${footerHtml()}</body></html>`);
  w.document.close();
  const go = () => { setTimeout(() => { try { w.focus(); w.print(); } catch { /* ignore */ } }, 600); };
  if (w.document.readyState === "complete") go(); else w.addEventListener("load", go);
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
