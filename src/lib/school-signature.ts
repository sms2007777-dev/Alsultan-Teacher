import { supabase } from '@/integrations/supabase/client';

/** Single current principal signature; replacing it overwrites this path so every later print uses the new one. */
export const SIGNATURE_BUCKET = 'school-signature';
export const SIGNATURE_PATH = 'principal/signature.png';
let cached: Promise<string | null> | null = null;

export function loadSignatureUrl(): Promise<string | null> {
  cached ??= supabase.storage.from(SIGNATURE_BUCKET).download(SIGNATURE_PATH).then(({ data, error }) => error || !data ? null : URL.createObjectURL(data)).catch(() => null);
  return cached;
}
export function resetSignatureCache() { cached = null; }

/** Turns the paper background transparent and crops to the ink, so the signature sits cleanly on documents. */
export async function cleanSignature(file: File): Promise<Blob> {
  const img = new Image(); const url = URL.createObjectURL(file);
  try { img.src = url; await img.decode(); } finally { URL.revokeObjectURL(url); }
  const k = Math.min(1, 1200 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height); const p = d.data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let i = 0; i < p.length; i += 4) {
    const lum = 0.299 * p[i]! + 0.587 * p[i + 1]! + 0.114 * p[i + 2]!;
    const a = lum > 200 ? 0 : lum < 140 ? 255 : Math.round((200 - lum) / 60 * 255);
    p[i + 3] = a;
    if (a > 60) { const n = i / 4, x = n % c.width, y = (n / c.width) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  ctx.putImageData(d, 0, 0);
  if (x1 < 0) throw new Error('لم يظهر توقيع واضح في الصورة.');
  const pad = 10, w = Math.min(c.width, x1 + pad) - Math.max(0, x0 - pad), h = Math.min(c.height, y1 + pad) - Math.max(0, y0 - pad);
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  out.getContext('2d')!.drawImage(c, Math.max(0, x0 - pad), Math.max(0, y0 - pad), w, h, 0, 0, w, h);
  return new Promise((res, rej) => out.toBlob(b => b ? res(b) : rej(new Error('تعذر تجهيز التوقيع')), 'image/png'));
}
