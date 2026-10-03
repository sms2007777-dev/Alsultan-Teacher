/**
 * طباعة آمنة: داخل نافذة المعاينة المضمّنة (خاصة على الجوال) يتجاهل المتصفح window.print،
 * لذا ننسخ الصفحة الحالية بحالتها إلى نافذة مستقلة ونطبع منها.
 */
function isEmbedded() {
  try { return window.self !== window.top; } catch { return true; }
}

export function printPage() {
  if (!isEmbedded()) { try { window.print(); } catch { /* ignore */ } return; }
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
  w.document.write(`<!doctype html><html lang="${html.lang || "ar"}" dir="${html.dir || "rtl"}" class="${html.className}"><head><meta charset="utf-8"><base href="${location.origin}/"><title>${document.title}</title>${head}</head><body class="${document.body.className}">${document.body.innerHTML}</body></html>`);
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
