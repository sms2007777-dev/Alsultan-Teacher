/** Draw images directly after the DOM capture: avoids foreignObject image loss in mobile browsers. */
export async function capturePortfolioPage(page: HTMLElement): Promise<string> {
  const images = Array.from(page.querySelectorAll("img"));
  await Promise.all(images.map(async (img) => {
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("تعذّر تجهيز إحدى صور الملف؛ حدّث الملف ثم أعد المحاولة");
  }));
  const { toCanvas } = await import("html-to-image");
  const canvas = await toCanvas(page, { pixelRatio: 1.6, width: page.offsetWidth, height: page.offsetHeight });
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذّر تجهيز صفحة الملف");
  const bounds = page.getBoundingClientRect();
  const sx = canvas.width / bounds.width, sy = canvas.height / bounds.height;
  for (const img of images) {
    const box = img.getBoundingClientRect();
    let x = (box.left - bounds.left) * sx, y = (box.top - bounds.top) * sy;
    let w = box.width * sx, h = box.height * sy;
    const fit = getComputedStyle(img).objectFit;
    if (fit === "contain") {
      const ratio = Math.min(w / img.naturalWidth, h / img.naturalHeight);
      const iw = img.naturalWidth * ratio, ih = img.naturalHeight * ratio;
      x += (w - iw) / 2; y += (h - ih) / 2; w = iw; h = ih;
    }
    ctx.drawImage(img, x, y, w, h);
  }
  return canvas.toDataURL("image/jpeg", 0.92);
}