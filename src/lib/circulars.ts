import { safeSpreadsheetCell } from './spreadsheet-security';
export type CircularAttachment = { path: string; name: string; mime: string };
export function circularAttachments(value: unknown): CircularAttachment[] {
  if (!Array.isArray(value)) return [];
  return value.filter((a): a is CircularAttachment => Boolean(a && typeof a === "object" && typeof a.path === "string" && typeof a.name === "string" && typeof a.mime === "string"));
}
export type Circular = { id: string; title: string; content?: string; attachments?: CircularAttachment[]; circular_no?: number | null; circular_ref?: string | null; circular_date: string; file_path: string; file_name: string; audience: string; created_at: string; internal_letter?: boolean | null; letter_stamp?: boolean | null };
export function hasCircularContent(draft: { content?: string; file_path?: string; file?: unknown; attachments?: CircularAttachment[]; newFiles?: unknown[] }) {
  return Boolean(draft.content?.trim() || draft.file_path || draft.file || draft.attachments?.length || draft.newFiles?.length);
}
export type Recipient = { id: string; circular_id: string; user_id: string; person_name: string; person_kind: string };
export type CEvent = { id: string; circular_id: string; user_id: string; actor_name: string; event: string; created_at: string; signature?: string | null; verify_code?: string | null };

export const shareUrl = (id: string) => `${typeof window === "undefined" ? "" : window.location.origin}/c/${id}`;
export const whatsappUrl = (title: string, id: string) =>
  `https://wa.me/?text=${encodeURIComponent(`تعميم: ${title}\nيرجى الدخول والتوقيع:\n${shareUrl(id)}`)}`;
export const fmtDT = (s?: string | null) => (s ? new Date(s).toLocaleString("ar-SA", { dateStyle: "medium", timeStyle: "short" }) : "—");
export const fmtNo = (n?: number | string | null) => (n == null || n === "" ? "" : String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)] ?? d));

export function statusOf(evs: CEvent[], userId: string) {
  const signed = evs.find((e) => e.user_id === userId && e.event === "signed");
  return { signed, done: Boolean(signed) };
}

/** الاسم الأول والأخير فقط للعرض المختصر. */
export const shortName = (full: string) => {
  const p = full.trim().split(/\s+/);
  return p.length <= 2 ? full.trim() : `${p[0]} ${p[p.length - 1]}`;
};

/** تحميل ملف على الجهاز؛ وعلى الجوال يعرض مشاركة/حفظ في الملفات. */
export async function deliverFile(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: blob.type });
  const touch = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; }
    catch (e) { if ((e as DOMException).name === "AbortError") return; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function exportCsv(name: string, rows: string[][]) {
  const csv = "\uFEFF" + rows.map((r) => r.map((c) => `"${String(safeSpreadsheetCell(c)).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `${name}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
