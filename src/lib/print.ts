/**
 * طباعة آمنة: داخل نافذة المعاينة المضمّنة (خاصة على الجوال) يتجاهل المتصفح window.print،
 * لذا نفتح الصفحة في تبويب مستقل مع معامل autoprint لتُطبع هناك تلقائيًا.
 */
export function safePrint(autoprint?: string) {
  let embedded = false;
  try { embedded = window.self !== window.top; } catch { embedded = true; }
  if (embedded && autoprint) {
    const u = new URL(window.location.href);
    u.searchParams.set("autoprint", autoprint);
    const w = window.open(u.toString(), "_blank");
    if (w) return;
  }
  try { window.print(); } catch { /* ignore */ }
}
