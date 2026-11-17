export type DocAudience = "teachers" | "staff" | "parents" | "students";
export type DocFile = { path: string; name: string; mime: string; size: number };
export type DocStatus = "submitted" | "approved" | "returned";
export type DocRequest = {
  id: string; title: string; description: string; audience: DocAudience; target_all: boolean; targets: string[];
  expected_count: number | null; start_date: string; due_date: string; allow_image: boolean; allow_pdf: boolean;
  allow_multiple: boolean; allow_update: boolean; closed: boolean; reminder_at: string | null; reminder_targets: string[]; token_hash: string | null; created_at: string;
};
export type DocSubmission = {
  id: string; request_id: string; user_id: string | null; submitter_name: string; student_name: string; grade: string; section: string;
  files: DocFile[]; status: DocStatus; review_note: string; reviewed_at: string | null; submitted_at: string;
};

export const AUDIENCES: Record<DocAudience, string> = { teachers: "المعلمون", staff: "المستخدمون والإداريون", parents: "أولياء الأمور", students: "الطلاب" };
export const STATUS_LABEL: Record<DocStatus | "none", string> = { none: "لم يتم الرفع", submitted: "تم الرفع", approved: "معتمد", returned: "يحتاج إلى تعديل" };
export const GRADES = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"];
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_FILES = 10;
export const isPublicAudience = (a: DocAudience) => a === "parents" || a === "students";

export function todayISO(now = new Date()) {
  const d = new Date(now.getTime() + 3 * 3600000); // توقيت الرياض
  return d.toISOString().slice(0, 10);
}
/** حالة الطلب: يُغلق تلقائيًا بعد آخر موعد، ويُفتح مجددًا بالتمديد */
export function requestState(r: Pick<DocRequest, "closed" | "start_date" | "due_date">, today = todayISO()): "scheduled" | "open" | "closed" {
  if (r.closed || today > r.due_date) return "closed";
  if (today < r.start_date) return "scheduled";
  return "open";
}
export function acceptedMime(r: Pick<DocRequest, "allow_image" | "allow_pdf">) {
  return [...(r.allow_image ? ["image/jpeg", "image/png", "image/webp", "image/heic"] : []), ...(r.allow_pdf ? ["application/pdf"] : [])];
}
export function fileIssue(r: Pick<DocRequest, "allow_image" | "allow_pdf" | "allow_multiple">, files: { name: string; type: string; size: number }[]): string | null {
  if (!files.length) return "اختر ملفًا واحدًا على الأقل";
  if (!r.allow_multiple && files.length > 1) return "هذا الطلب يقبل ملفًا واحدًا فقط";
  if (files.length > MAX_FILES) return `الحد الأعلى ${MAX_FILES} ملفات`;
  const ok = acceptedMime(r);
  for (const f of files) {
    if (!ok.includes(f.type)) return `نوع الملف «${f.name}» غير مسموح`;
    if (f.size > MAX_FILE_BYTES) return `الملف «${f.name}» أكبر من 10 ميجابايت`;
  }
  return null;
}
/** هل يستطيع المستفيد الرفع الآن؟ يمنع التكرار إلا عند السماح بالتحديث أو إعادة الطلب للاستكمال */
export function canSubmit(r: Pick<DocRequest, "closed" | "start_date" | "due_date" | "allow_update">, existing: Pick<DocSubmission, "status"> | null, today = todayISO()) {
  if (requestState(r, today) !== "open") return false;
  if (!existing) return true;
  if (existing.status === "returned") return true;
  if (existing.status === "approved") return false;
  return r.allow_update;
}
export const normText = (s: string) => s.trim().replace(/\s+/g, " ").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
export const dedupeKey = (student: string, grade: string, section: string) => `${normText(student)}|${normText(grade)}|${normText(section)}`;

export function requestStats(r: Pick<DocRequest, "audience" | "targets" | "expected_count">, subs: Pick<DocSubmission, "status">[]) {
  const total = isPublicAudience(r.audience) ? Math.max(r.expected_count ?? 0, subs.length) : r.targets.length;
  const done = subs.length;
  const approved = subs.filter((s) => s.status === "approved").length;
  const returned = subs.filter((s) => s.status === "returned").length;
  const pending = Math.max(total - done, 0);
  const rate = total ? Math.round((done / total) * 100) : 0;
  return { total, done, approved, returned, review: done - approved - returned, pending, rate };
}

export type DocLinkScope = "all" | "targets";
export type DocLink = { active: boolean; expires_on: string | null; scope: DocLinkScope };
/** الرابط يعمل فقط إذا كان مفعّلًا وضمن صلاحيته والطلب نفسه مفتوح */
export function linkState(link: DocLink, r: Pick<DocRequest, "closed" | "start_date" | "due_date">, today = todayISO()): "stopped" | "expired" | "scheduled" | "open" | "closed" {
  if (!link.active) return "stopped";
  if (link.expires_on && today > link.expires_on) return "expired";
  return requestState(r, today);
}
/** المعلم/الإداري: المستهدف دائمًا، وعند «متاح للجميع» أي منسوب من الفئة نفسها */
export function memberEligible(r: Pick<DocRequest, "audience" | "targets">, scope: DocLinkScope, userId: string, group: "teachers" | "staff" | null) {
  if (isPublicAudience(r.audience)) return false;
  if (r.targets.includes(userId)) return true;
  return scope === "all" && group === r.audience;
}
export const whatsappShare = (title: string, url: string) => `https://wa.me/?text=${encodeURIComponent(`${title}\nرابط رفع المستند:\n${url}`)}`;
