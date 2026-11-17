import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { acceptedMime, canSubmit, dedupeKey, MAX_FILE_BYTES, MAX_FILES, requestState, type DocFile, type DocRequest } from "./doc-requests";

const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
async function hash(token: string) { return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))), (x) => x.toString(16).padStart(2, "0")).join(""); }
async function admin() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin; }
async function requireAdmin(context: { supabase: { rpc: (...a: never[]) => unknown }; userId: string }) {
  const { data, error } = await (context.supabase as never as { rpc: (n: string, a: object) => Promise<{ data: boolean | null; error: unknown }> }).rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (error || !data) throw new Error("غير مصرح");
}
async function byToken(token: string) {
  const db = await admin();
  const { data } = await db.from("doc_requests").select("*").eq("token_hash", await hash(token)).maybeSingle();
  if (!data || (data.audience !== "parents" && data.audience !== "students")) throw new Error("الرابط غير صالح أو منتهي");
  return { db, req: data as unknown as DocRequest };
}

export type DocPerson = { user_id: string; name: string; group: "teachers" | "staff" };
/** قائمة المعلمين والإداريين أصحاب الحسابات (للمدير فقط) */
export const docRequestDirectory = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }): Promise<DocPerson[]> => {
  await requireAdmin(context as never);
  const db = await admin();
  const [t, s] = await Promise.all([
    db.from("teachers").select("user_id,full_name").not("user_id", "is", null),
    db.from("staff").select("user_id,full_name,is_active").not("user_id", "is", null),
  ]);
  if (t.error || s.error) throw new Error("تعذر تحميل القائمة");
  const out: DocPerson[] = [];
  for (const r of t.data ?? []) if (r.user_id) out.push({ user_id: r.user_id, name: r.full_name, group: "teachers" });
  for (const r of s.data ?? []) if (r.user_id && r.is_active !== false) out.push({ user_id: r.user_id, name: r.full_name, group: "staff" });
  return out.sort((a, b) => a.name.localeCompare(b.name, "ar"));
});

/** إنشاء رابط عام جديد (يبطل السابق) */
export const docRequestLink = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((x: { id: string }) => z.object({ id: z.string().uuid() }).parse(x)).handler(async ({ data, context }) => {
  await requireAdmin(context as never);
  const token = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
  const { error } = await context.supabase.from("doc_requests").update({ token_hash: await hash(token) }).eq("id", data.id);
  if (error) throw new Error("تعذر إنشاء الرابط");
  return { token };
});

export const docRequestPublicInfo = createServerFn({ method: "POST" }).inputValidator((x: { token: string }) => z.object({ token: tokenSchema }).parse(x)).handler(async ({ data }) => {
  const { req } = await byToken(data.token);
  return { title: req.title, description: req.description, audience: req.audience, start_date: req.start_date, due_date: req.due_date, allow_image: req.allow_image, allow_pdf: req.allow_pdf, allow_multiple: req.allow_multiple, allow_update: req.allow_update, state: requestState(req) };
});

const identity = z.object({ parentName: z.string().trim().max(120).default(""), studentName: z.string().trim().min(3, "اكتب اسم الطالب").max(120), grade: z.string().trim().min(1, "اختر الصف").max(20), section: z.string().trim().min(1, "اكتب الفصل").max(20) });

/** يتحقق من السماح ثم يعيد روابط رفع موقعة لكل ملف */
export const docRequestPublicUpload = createServerFn({ method: "POST" }).inputValidator((x: unknown) => z.object({ token: tokenSchema, identity, files: z.array(z.object({ name: z.string().max(200), type: z.string(), size: z.number().int().positive() })).min(1).max(MAX_FILES) }).parse(x)).handler(async ({ data }) => {
  const { db, req } = await byToken(data.token);
  if (req.audience === "parents" && data.identity.parentName.length < 3) throw new Error("اكتب اسم ولي الأمر");
  const { data: existing } = await db.from("doc_submissions").select("status").eq("request_id", req.id).eq("dedupe_key", dedupeKey(data.identity.studentName, data.identity.grade, data.identity.section)).maybeSingle();
  if (!canSubmit(req, existing as never)) throw new Error(requestState(req) !== "open" ? "الطلب مغلق" : "سبق رفع المستند لهذا الطالب");
  if (!req.allow_multiple && data.files.length > 1) throw new Error("يقبل الطلب ملفًا واحدًا");
  const ok = acceptedMime(req);
  const folder = `${req.id}/public/${crypto.randomUUID()}`;
  const uploads: { path: string; token: string; name: string; mime: string; size: number }[] = [];
  for (const [i, f] of data.files.entries()) {
    if (!ok.includes(f.type) || f.size > MAX_FILE_BYTES) throw new Error(`الملف «${f.name}» غير مقبول`);
    const ext = f.name.split(".").pop()?.replace(/[^a-z0-9]/gi, "").slice(0, 5) || "bin";
    const path = `${folder}/${i + 1}.${ext}`;
    const s = await db.storage.from("doc-requests").createSignedUploadUrl(path);
    if (s.error) throw new Error("تعذر تجهيز الرفع");
    uploads.push({ path, token: s.data.token, name: f.name, mime: f.type, size: f.size });
  }
  return { uploads };
});

export const docRequestPublicSubmit = createServerFn({ method: "POST" }).inputValidator((x: unknown) => z.object({ token: tokenSchema, identity, files: z.array(z.object({ path: z.string(), name: z.string(), mime: z.string(), size: z.number() })).min(1).max(MAX_FILES) }).parse(x)).handler(async ({ data }) => {
  const { db, req } = await byToken(data.token);
  const key = dedupeKey(data.identity.studentName, data.identity.grade, data.identity.section);
  const { data: existing } = await db.from("doc_submissions").select("id,status").eq("request_id", req.id).eq("dedupe_key", key).maybeSingle();
  if (!canSubmit(req, existing as never)) throw new Error("لا يمكن الرفع لهذا الطلب");
  const prefix = `${req.id}/public/`;
  if (data.files.some((f) => !f.path.startsWith(prefix) || f.path.includes(".."))) throw new Error("ملفات غير صالحة");
  const folder = data.files[0]!.path.split("/").slice(0, 3).join("/");
  const { data: listed } = await db.storage.from("doc-requests").list(folder.split("/").slice(0).join("/"));
  const names = new Set((listed ?? []).map((o) => `${folder}/${o.name}`));
  if (data.files.some((f) => !names.has(f.path))) throw new Error("لم يكتمل رفع الملفات");
  const row = { request_id: req.id, submitter_name: req.audience === "parents" ? data.identity.parentName : data.identity.studentName, student_name: data.identity.studentName, grade: data.identity.grade, section: data.identity.section, dedupe_key: key, files: data.files as DocFile[], status: "submitted", review_note: "", reviewed_at: null, submitted_at: new Date().toISOString() };
  const r = existing ? await db.from("doc_submissions").update(row as never).eq("id", existing.id) : await db.from("doc_submissions").insert(row as never);
  if (r.error) throw new Error("تعذر حفظ الرفع");
  return { saved: true };
});
