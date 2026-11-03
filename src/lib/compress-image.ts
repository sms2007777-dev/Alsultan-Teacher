export const MAX_UPLOAD = 10 * 1024 * 1024;

/** Downscale large photos to ≤1600px JPEG before upload; other files pass through. */
export async function compressImage(f: File): Promise<Blob> {
  if (!f.type.startsWith("image/") || f.size < 250_000) return f;
  let img: ImageBitmap;
  try { img = await createImageBitmap(f); } catch { return f; }
  const s = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  const out = await new Promise<Blob>((r) => c.toBlob((b) => r(b ?? f), "image/jpeg", 0.75));
  return out.size < f.size ? out : f;
}
