/** Only signature headings, never narrative mentions or addressee lines. */
export function isPrincipalSignatureLabel(value: string) {
  const text = value.replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/\s+/g, ' ').trim();
  return text.length <= 140 && /^(?:(?:يعتمد|اعتماد|اسم|توقيع)[،,:\s]*)?مدير(?: المدرسة)?(?:\s*[:/،]\s*.*|\s*)$/.test(text);
}

export function hasPrintDocumentContent(target: HTMLElement) {
  const walker = target.ownerDocument.createTreeWalker(target, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.textContent?.trim() && !node.parentElement?.closest('style,script,.no-print,.school-document-stamp,.school-document-signature')) return true;
  }
  return false;
}

/** Find the existing principal area, including plain text, name siblings and table columns. */
export function principalSignatureAnchor(target: HTMLElement): HTMLElement | null {
  const explicit = target.querySelector<HTMLElement>('[data-principal-signature]');
  if (explicit) return explicit;
  const labels: HTMLElement[] = [];
  const walker = target.ownerDocument.createTreeWalker(target, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode, element = node.parentElement;
    if (element && !element.closest('style,script,.no-print,.school-document-stamp,.school-document-signature') && isPrincipalSignatureLabel(node.textContent ?? '')) labels.push(element);
  }
  const label = labels.at(-1);
  if (!label) return null;
  const header = label.closest('th');
  if (header) {
    const row = header.parentElement, table = header.closest('table');
    if (row && table) {
      const index = Array.from(row.children).indexOf(header);
      const rows = Array.from(table.querySelectorAll('tbody tr'));
      // A separate signature row beneath the names already reserves space for the image.
      const last = rows.at(-1)?.children[index];
      if (last instanceof HTMLElement) return last;
    }
  }
  const next = label.nextElementSibling;
  if (next instanceof HTMLElement && next.tagName === 'TD' && !/التوقيع|التاريخ/.test(next.textContent ?? '')) return next;
  const parent = label.parentElement;
  const otherSigner = parent && /(?:المعلم|الوكيل|المتابع|المسؤول|المكلف|المناوب)\s*[:：]/.test(parent.textContent ?? '');
  const area = label.children.length > 0 || otherSigner ? label : parent && parent !== target && parent.textContent && parent.textContent.length < 220 && !parent.matches('tr,table,tbody,thead') ? parent : label;
  // Reuse the existing handwritten-signature line, below the saved name, without adding height.
  const placeholders = Array.from(area.querySelectorAll<HTMLElement>('p,div,span')).filter(el => !el.children.length && /^(?:التوقيع\s*[:：]?\s*)?[.\s…ـ_\-]+(?:\s*\(معتمد\))?$/.test(el.textContent ?? ''));
  if (placeholders.length) return placeholders.at(-1) ?? area;
  const name = Array.from(area.children).filter((el): el is HTMLElement => el instanceof HTMLElement && !el.matches('br,img,style,script') && !!el.textContent?.trim() && !el.contains(label) && !/التوقيع|الختم/.test(el.textContent ?? '')).at(-1);
  return name ?? area;
}
