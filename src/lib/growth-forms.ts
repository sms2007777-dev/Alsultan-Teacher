export const GROWTH_FORM_MAX_BYTES = 20 * 1024 * 1024;

export const GROWTH_FORM_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.gif";

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

export function growthFormExtension(name: string): string {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

export function growthFormMime(file: Pick<File, "name" | "type">): string {
  return MIME_BY_EXTENSION[growthFormExtension(file.name)] ?? file.type;
}

export function growthFormFileProblem(file: Pick<File, "name" | "size" | "type">): string | null {
  if (!MIME_BY_EXTENSION[growthFormExtension(file.name)]) return "اختر ملف PDF أو Word أو Excel أو صورة";
  if (file.size <= 0) return "الملف فارغ؛ اختر ملفًا آخر";
  if (file.size > GROWTH_FORM_MAX_BYTES) return "حجم الملف يتجاوز ٢٠ ميجابايت";
  return null;
}

export function growthFormCanPreview(mime: string): boolean {
  return mime === "application/pdf" || mime.startsWith("image/");
}
