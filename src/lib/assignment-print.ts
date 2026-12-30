/** Fit each sheet independently, at print width, after the optional signature is ready. */
export async function fitAssignmentPages(root: HTMLElement) {
  await document.fonts.ready;
  await Promise.all(Array.from(root.querySelectorAll('img')).map(img => img.decode().catch(() => undefined)));
  const host = root.closest<HTMLElement>('.print-doc');
  if (!host) return;
  const previous = host.style.cssText;
  host.style.cssText = 'display:block!important;position:fixed;left:0;top:0;width:182mm;visibility:hidden;pointer-events:none';
  root.classList.add('ad-fitting');
  try {
    for (const sheet of root.querySelectorAll<HTMLElement>('.ad-page')) {
      const content = sheet.querySelector<HTMLElement>('.ad-page-content');
      if (!content) continue;
      const css = getComputedStyle(sheet);
      const available = sheet.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - 4;
      // Keep full-width text and margins: never scale or zoom the whole document.
      let size = 9.5;
      content.style.fontSize = `${size}pt`;
      while (content.getBoundingClientRect().height > available && size > 7) {
        size = Math.max(7, size - .1);
        content.style.fontSize = `${size.toFixed(1)}pt`;
      }
      if (content.getBoundingClientRect().height > available) {
        throw new Error('المهام أطول من مساحة صفحة واحدة؛ اختصر نصها قبل الطباعة حتى لا تُقصّ أو تتداخل.');
      }
    }
  } finally { root.classList.remove('ad-fitting'); host.style.cssText = previous; }
}