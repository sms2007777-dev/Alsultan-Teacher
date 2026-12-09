/** Local, non-generative cleanup: keep every source pixel's position and dark detail. */
export function cleanQuestionPixels(data: Uint8ClampedArray) {
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const alpha = (data[i + 3] ?? 255) / 255;
    const gray = ((data[i] ?? 0) * .299 + (data[i + 1] ?? 0) * .587 + (data[i + 2] ?? 0) * .114) * alpha + 255 * (1 - alpha);
    // Gentle white-point correction, not a binary threshold: pencil detail survives.
    const value = Math.round(Math.min(255, Math.max(0, (gray - 8) * 255 / 232)));
    out[i] = out[i + 1] = out[i + 2] = value; out[i + 3] = 255;
  }
  return out;
}

export async function prepareQuestionImage(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('اختر صورة PNG أو JPG أو WebP.');
  if (file.size > 10 * 1024 * 1024) throw new Error('الحد الأقصى لصورة السؤال ١٠ ميجابايت.');
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 2400 / Math.max(image.width, image.height));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(image.width * scale)); c.height = Math.max(1, Math.round(image.height * scale));
    const ctx = c.getContext('2d'); if (!ctx) throw new Error('تعذر تجهيز الصورة.');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(image, 0, 0, c.width, c.height);
    const original = c.toDataURL('image/png');
    const pixels = ctx.getImageData(0, 0, c.width, c.height);
    pixels.data.set(cleanQuestionPixels(pixels.data)); ctx.putImageData(pixels, 0, 0);
    return { original, cleaned: c.toDataURL('image/png'), width: c.width, height: c.height };
  } finally { image.close(); }
}