type PdfEvidenceImage = { src: string; x: number; y: number; width: number; height: number };

/** Evidence is embedded as independent PDF images, never inside Safari's DOM screenshot. */
export async function capturePortfolioPage(page: HTMLElement): Promise<{ background: string; evidence: PdfEvidenceImage[] }> {
  const images = Array.from(page.querySelectorAll("img"));
  await Promise.all(images.map(async (img) => {
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("تعذّر تجهيز إحدى صور الملف؛ حدّث الملف ثم أعد المحاولة");
  }));
  const bounds = page.getBoundingClientRect();
  const evidence: PdfEvidenceImage[] = [];
  for (const img of images.filter((image) => image.closest(".evidence-media"))) {
    const media = img.parentElement;
    if (!media) throw new Error("تعذّر تحديد موضع الشاهد");
    const box = media.getBoundingClientRect();
    const style = getComputedStyle(media);
    const scale = bounds.width / page.offsetWidth;
    const left = parseFloat(style.paddingLeft) * scale;
    const right = parseFloat(style.paddingRight) * scale;
    const top = parseFloat(style.paddingTop) * scale;
    const bottom = parseFloat(style.paddingBottom) * scale;
    const fit = Math.min((box.width - left - right) / img.naturalWidth, (box.height - top - bottom) / img.naturalHeight);
    const width = img.naturalWidth * fit, height = img.naturalHeight * fit;
    if (width <= 0 || height <= 0) throw new Error("لم يجهز موضع الشاهد بعد؛ أعد المحاولة");
    let src = img.currentSrc || img.src;
    if (!/^data:image\/(jpeg|png);/i.test(src)) {
      const buffer = document.createElement("canvas");
      const ratio = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      buffer.width = Math.round(img.naturalWidth * ratio); buffer.height = Math.round(img.naturalHeight * ratio);
      const context = buffer.getContext("2d");
      if (!context) throw new Error("تعذّر تجهيز صورة الشاهد");
      context.drawImage(img, 0, 0, buffer.width, buffer.height);
      src = buffer.toDataURL("image/png");
      buffer.width = 0; buffer.height = 0;
    }
    evidence.push({ src, x: (box.left - bounds.left + left + (box.width - left - right - width) / 2) / bounds.width * 210,
      y: (box.top - bounds.top + top + (box.height - top - bottom - height) / 2) / bounds.height * 297,
      width: width / bounds.width * 210, height: height / bounds.height * 297 });
  }
  const { toCanvas } = await import("html-to-image");
  const canvas = await toCanvas(page, { pixelRatio: 1.6, width: page.offsetWidth, height: page.offsetHeight,
    filter: (node) => !(node instanceof HTMLImageElement && node.closest(".evidence-media")) });
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذّر تجهيز صفحة الملف");
  const sx = canvas.width / bounds.width, sy = canvas.height / bounds.height;
  for (const img of images.filter((image) => !image.closest(".evidence-media"))) {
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
  const background = canvas.toDataURL("image/jpeg", 0.92);
  canvas.width = 0; canvas.height = 0;
  return { background, evidence };
}