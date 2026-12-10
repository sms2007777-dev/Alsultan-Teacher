/** Fit typography, never scale the document width; include stamp/signature before the final measurement. */
export function fitHadouriPrint(sheet: HTMLElement) {
  const content = sheet.querySelector<HTMLElement>('.hadouri-print-content');
  if (!content) return;
  content.style.removeProperty('transform');
  content.style.removeProperty('zoom');
  const available = sheet.clientHeight - 3;
  const apply = (size: number) => {
    content.style.setProperty('--hadouri-font', `${size}pt`);
    content.style.setProperty('--hadouri-cell-pad', `${size / 12}mm`);
  };
  let low = 7, high = 10;
  apply(high);
  if (content.scrollHeight > available) {
    for (let i=0;i<10;i++) {
      const mid=(low+high)/2; apply(mid);
      if (content.scrollHeight <= available) low=mid; else high=mid;
    }
    apply(low);
  }
  // Exceptional long notes paginate rather than shrinking every column into an unreadable strip.
  sheet.classList.toggle('hadouri-print-long', content.scrollHeight > available);
}
