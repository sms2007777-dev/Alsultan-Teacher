import { z } from "zod";

export const GRADES = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"];
export const SUBJECTS = ["لغتي", "الرياضيات", "العلوم", "الدراسات الإسلامية", "الدراسات الاجتماعية", "اللغة الإنجليزية", "المهارات الرقمية", "التربية الفنية", "التربية البدنية"];
export type LibraryKind = "strategy" | "worksheet";
export type LibraryReadingMode = "local" | "smart";
export type Region = { page: number; x: number; y: number; width: number; height: number };
export const detectedSheetSchema = z.object({
  title: z.string(), subject: z.string().nullable(),
  grade: z.number().int().min(1).max(6).nullable(),
  semester: z.number().int().min(1).max(2).nullable(),
  x: z.number().min(0).max(1), y: z.number().min(0).max(1),
  width: z.number().positive().max(1), height: z.number().positive().max(1),
  continuation: z.boolean(),
}).refine(s => s.x + s.width <= 1.005 && s.y + s.height <= 1.005, "حدود الورقة خارج الصفحة");
export const detectionSchema = z.object({ cover: z.boolean(), sheets: z.array(detectedSheetSchema) });
export type DraftSheet = { id: string; title: string; subject: string | null; grade: number | null; semester: number | null; regions: Region[]; thumbnail: string; selected: boolean; saved?: boolean; warning?: string };
export type LibraryDraft = { id: string; file: File; sourceHash: string; kind: LibraryKind; subject: string | null; grade: number | null; semester: number | null; processed: number; total: number; sheets: DraftSheet[]; readingError?: string; readingMode?: LibraryReadingMode };
export function libraryProcessingPages(draft: LibraryDraft, mode: LibraryReadingMode): number[] {
  if (mode === "smart") return libraryReadingPages(draft);
  const covered = new Set(draft.sheets.flatMap(sheet => sheet.regions.map(region => region.page)));
  return Array.from({length:draft.total}, (_, i) => i + 1).filter(page => !covered.has(page));
}
export function validClassification(kind: LibraryKind, subject: string | null, grade: number | null, semester: number | null) {
  return kind === "strategy" || (subject !== null && SUBJECTS.includes(subject) && grade !== null && grade >= 1 && grade <= 6 && semester !== null && [1,2].includes(semester));
}
export function librarySaveIssues(kind: LibraryKind, sheets: DraftSheet[]) {
  const selected = sheets.map((sheet, index) => ({ sheet, number: index + 1 })).filter(({ sheet }) => sheet.selected && !sheet.saved);
  return {
    missingTitles: selected.filter(({ sheet }) => !sheet.title.trim()).map(({ number }) => number),
    missingClassification: selected.filter(({ sheet }) => !validClassification(kind, sheet.subject, sheet.grade, sheet.semester)).map(({ number }) => number),
  };
}
export function libraryDraftsForKind(drafts: LibraryDraft[], kind: LibraryKind) {
  return drafts.filter(draft => draft.kind === kind);
}
export function libraryReadingPages(draft: LibraryDraft): number[] {
  const pages = new Set(draft.sheets.filter(s => s.selected && !s.saved && !s.title.trim()).flatMap(s => s.regions.map(r => r.page)));
  for (let page = draft.processed + 1; page <= draft.total; page++) pages.add(page);
  return [...pages].sort((a, b) => a - b);
}
export function worksheetSelectionReady(grade: number | null, semester: number | null, subject: string | null) {
  return validClassification("worksheet", subject, grade, semester);
}
export function splitRegion(region: Region, axis: "horizontal" | "vertical"): [Region, Region] {
  return axis === "horizontal"
    ? [{ ...region, height: region.height / 2 }, { ...region, y: region.y + region.height / 2, height: region.height / 2 }]
    : [{ ...region, width: region.width / 2 }, { ...region, x: region.x + region.width / 2, width: region.width / 2 }];
}
export async function digest(data: ArrayBuffer | string) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2,"0")).join("");
}
export async function draftStore(action: "read" | "write" | "delete", draft?: LibraryDraft): Promise<LibraryDraft[]> {
  const { supabase } = await import("@/integrations/supabase/client");
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("سجّل الدخول لاستعادة المراجعة");
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(`sultan-educational-library-${data.user.id}`, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts", { keyPath: "id" });
    request.onerror = () => reject(new Error("تعذر حفظ المراجعة على هذا الجهاز"));
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("drafts", action === "read" ? "readonly" : "readwrite");
      const store = tx.objectStore("drafts");
      let rows: LibraryDraft[] = [];
      if (action === "read") {
        const req: IDBRequest<LibraryDraft[]> = store.getAll();
        req.onsuccess = () => { rows = req.result; };
      } else if (action === "delete") store.delete(draft?.id ?? "");
      else store.put(draft);
      tx.oncomplete = () => { db.close(); resolve(rows); };
      tx.onerror = () => { db.close(); reject(new Error("تعذر حفظ المراجعة؛ تحقق من مساحة الجهاز")); };
    };
  });
}