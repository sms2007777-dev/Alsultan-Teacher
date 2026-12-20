import { compressImage } from "@/lib/compress-image";

/** Every photo gets its own fitted A4 page, in the supplied order. */
export async function assemblePhotoPdf(images: Uint8Array[]): Promise<Uint8Array> {
  if (!images.length) throw new Error("أضف صورة واحدة على الأقل");
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  for (const bytes of images) {
    const image = await pdf.embedJpg(bytes);
    const page = pdf.addPage(image.width > image.height ? [841.89, 595.28] : [595.28, 841.89]);
    const { width, height } = page.getSize();
    const scale = Math.min((width - 48) / image.width, (height - 48) / image.height);
    const w = image.width * scale, h = image.height * scale;
    page.drawImage(image, { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h });
  }
  return pdf.save();
}

/** Uses the existing compression unchanged; normalize any camera image to JPEG. */
export async function photosToEvidencePdf(files: File[]): Promise<File> {
  const images: Uint8Array[] = [];
  for (const file of files) {
    const blob = await compressImage(file);
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image(); image.src = url; await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("تعذّر تجهيز الصورة");
      ctx.fillStyle = "white"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0);
      const jpg = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error("تعذّر تجهيز الصورة")), "image/jpeg", 0.9));
      images.push(new Uint8Array(await jpg.arrayBuffer()));
    } finally { URL.revokeObjectURL(url); }
  }
  const bytes = await assemblePhotoPdf(images);
  return new File([new Uint8Array(bytes)], "شاهد-مصوّر.pdf", { type: "application/pdf" });
}
