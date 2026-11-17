import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { acceptedMime, canSubmit, dedupeKey, isPublicAudience, linkState, MAX_FILE_BYTES, MAX_FILES, memberEligible, type DocFile, type DocLink, type DocRequest } from "./doc-requests";

const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
async function hash(token: string) { return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))), (x) => x.toString(16).padStart(2, "0")).join(""); }
async function admin() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin; }
async function requireAdmin(context: { supabase: SupabaseClient<Database>; userId: string }) {
  const { data, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (error || !data) throw new Error("غير مصرح");
}
async function byToken(token: string) {
  const db = await admin();
  const { data: link } = await db.from("doc_request_links").select("*").eq("token_hash", await hash(token)).maybeSingle();
  if (!link) throw new Error("الرابط غير صالح أو منتهي");
  const { data } = await db.from("doc_requests").select("*").eq("id", link.request_id).maybeSingle();
  if (!data) throw new Error("الرابط غير صالح أو منتهي");
  const req = data as unknown as DocRequest;
  return { db, req, link: link as unknown as DocLink, state: linkState(link as unknown as DocLink, req) };
}
async function byPublicToken(token: string) {
  const x = await byToken(token);
  if (!isPublicAudience(x.req.audience)) throw new Error("هذا الرابط يتطلب تسجيل الدخول");
  return x;
}
type Db = Awaited<ReturnType<typeof admin>>;
const fileMeta = z.array(z.object({ name: z.string().max(200), type: z.string(), size: z.number().int().positive() })).min(1).max(MAX_FILES);
const savedFiles = z.array(z.object({ path: z.string(), name: z.string(), mime: z.string(), size: z.number() })).min(1).max(MAX_FILES);
async function signUploads(db: Db, req: DocRequest, folder: string, files: z.infer<typeof fileMeta>) {
  if (!req.allow_multiple && files.length > 1) throw new Error("يقبل الطلب ملفًا واحدًا");
  const ok = acceptedMime(req);
  const uploads: { path: string; token: string; name: string; mime: string; size: number }[] = [];
  for (const [i, f] of files.entries()) {
    if (!ok.includes(f.type) || f.size > MAX_FILE_BYTES) throw new Error(`الملف «${f.name}» غير مقبول`);
    const ext = f.name.split(".").pop()?.replace(/[^a-z0-9]/gi, "").slice(0, 5) || "bin";
    const path = `${folder}/${i + 1}.${ext}`;
    const s = await db.storage.from("doc-requests").createSignedUploadUrl(path);
    if (s.error) throw new Error("تعذر تجهيز الرفع");
    uploads.push({ path, token: s.data.token, name: f.name, mime: f.type, size: f.size });
  }
  return uploads;
}
/** يتأكد أن الملفات داخل مجلد صاحبها لهذا الطلب وأنها رُفعت فعلًا */
async function verifyFiles(db: Db, prefix: string, files: z.infer<typeof savedFiles>) {
  if (files.some((f) => !f.path.startsWith(prefix) || f.path.includes(".."))) throw new Error("ملفات غير صالحة");
  const folder = files[0]!.path.split("/").slice(0, -1).join("/");
  if (files.some((f) => f.path.split("/").slice(0, -1).join("/") !== folder)) throw new Error("ملفات غير صالحة");
  const { data: listed } = await db.storage.from("doc-requests").list(folder);
  const names = new Set((listed ?? []).map((o) => `${folder}/${o.name}`));
  if (files.some((f) => !names.has(f.path))) throw new Error("لم يكتمل رفع الملفات");
}
const stateError = (st: string) => st === "stopped" ? "الرابط موقوف حاليًا" : st === "expired" ? "انتهت صلاحية الرابط" : st === "scheduled" ? "لم يبدأ استقبال الملفات" : "الطلب مغلق";

export type DocPerson = { user_id: string; name: string; group: "teachers" | "staff" };
/** قائمة المعلمين والإداريين أصحاب الحسابات (للمدير فقط) */
export const docRequestDirectory = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }): Promise<DocPerson[]> => {
  await requireAdmin(context);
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

const newToken = () => crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
/** الرابط المستقل للطلب: يُنشأ تلقائيًا مرة واحدة ويبقى ثابتًا إلا عند التجديد */
export const docRequestLink = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((x: unknown) => z.object({
  id: z.string().uuid(), regenerate: z.boolean().optional(), active: z.boolean().optional(),
  expires_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), scope: z.enum(["all", "targets"]).optional(),
}).parse(x)).handler(async ({ data, context }) => {
  await requireAdmin(context);
  const db = context.supabase;
  const { data: cur } = await db.from("doc_request_links").select("*").eq("request_id", data.id).maybeSingle();
  const patch: Record<string, unknown> = {};
  if (data.active !== undefined) patch.active = data.active;
  if (data.expires_on !== undefined) patch.expires_on = data.expires_on;
  if (data.scope !== undefined) patch.scope = data.scope;
  if (!cur || data.regenerate) { const t = newToken(); patch.token = t; patch.token_hash = await hash(t); }
  let row = cur;
  if (!cur) { const r = await db.from("doc_request_links").insert({ request_id: data.id, ...patch } as never).select("*").single(); if (r.error) throw new Error("تعذر إنشاء الرابط"); row = r.data; }
  else if (Object.keys(patch).length) { const r = await db.from("doc_request_links").update(patch as never).eq("request_id", data.id).select("*").single(); if (r.error) throw new Error("تعذر تحديث الرابط"); row = r.data; }
  return { token: row!.token, active: row!.active, expires_on: row!.expires_on, scope: row!.scope as "all" | "targets" };
});

export const docRequestPublicInfo = createServerFn({ method: "POST" }).inputValidator((x: { token: string }) => z.object({ token: tokenSchema }).parse(x)).handler(async ({ data }) => {
  const { req, state } = await byToken(data.token);
  return { title: req.title, description: req.description, audience: req.audience, start_date: req.start_date, due_date: req.due_date, allow_image: req.allow_image, allow_pdf: req.allow_pdf, allow_multiple: req.allow_multiple, allow_update: req.allow_update, state };
});

const identity = z.object({ parentName: z.string().trim().max(120).default(""), studentName: z.string().trim().min(3, "اكتب اسم الطالب").max(120), grade: z.string().trim().min(1, "اختر الصف").max(20), section: z.string().trim().min(1, "اكتب الفصل").max(20) });

/** يتحقق من السماح ثم يعيد روابط رفع موقعة لكل ملف */
export const docRequestPublicUpload = createServerFn({ method: "POST" }).inputValidator((x: unknown) => z.object({ token: tokenSchema, identity, files: fileMeta }).parse(x)).handler(async ({ data }) => {
  const { db, req, state } = await byPublicToken(data.token);
  if (state !== "open") throw new Error(stateError(state));
  if (req.audience === "parents" && data.identity.parentName.length < 3) throw new Error("اكتب اسم ولي الأمر");
  const { data: existing } = await db.from("doc_submissions").select("status").eq("request_id", req.id).eq("dedupe_key", dedupeKey(data.identity.studentName, data.identity.grade, data.identity.section)).maybeSingle();
  if (!canSubmit(req, existing as never)) throw new Error("سبق رفع المستند لهذا الطالب");
  return { uploads: await signUploads(db, req, `${req.id}/public/${crypto.randomUUID()}`, data.files) };
});

export const docRequestPublicSubmit = createServerFn({ method: "POST" }).inputValidator((x: unknown) => z.object({ token: tokenSchema, identity, files: savedFiles }).parse(x)).handler(async ({ data }) => {
  const { db, req, state } = await byPublicToken(data.token);
  if (state !== "open") throw new Error(stateError(state));
  if (req.audience === "parents" && data.identity.parentName.length < 3) throw new Error("اكتب اسم ولي الأمر");
  const key = dedupeKey(data.identity.studentName, data.identity.grade, data.identity.section);
  const { data: existing } = await db.from("doc_submissions").select("id,status").eq("request_id", req.id).eq("dedupe_key", key).maybeSingle();
  if (!canSubmit(req, existing as never)) throw new Error("لا يمكن الرفع لهذا الطلب");
  await verifyFiles(db, `${req.id}/public/`, data.files);
  const row = { request_id: req.id, submitter_name: req.audience === "parents" ? data.identity.parentName : data.identity.studentName, student_name: data.identity.studentName, grade: data.identity.grade, section: data.identity.section, dedupe_key: key, files: data.files as DocFile[], status: "submitted", review_note: "", reviewed_at: null, submitted_at: new Date().toISOString() };
  const r = existing ? await db.from("doc_submissions").update(row as never).eq("id", existing.id) : await db.from("doc_submissions").insert(row as never);
  if (r.error) throw new Error("تعذر حفظ الرفع");
  return { saved: true };
});

/* ---------- المعلمون والإداريون عبر الرابط (بعد تسجيل الدخول) ---------- */
async function memberContext(db: Db, token: string, userId: string) {
  const x = await byToken(token);
  if (isPublicAudience(x.req.audience)) throw new Error("الرابط غير صالح");
  const table = x.req.audience === "teachers" ? "teachers" : "staff";
  const { data: me } = await db.from(table).select("full_name").eq("user_id", userId).maybeSingle();
  const eligible = memberEligible(x.req, x.link.scope, userId, me ? x.req.audience as "teachers" | "staff" : null);
  const { data: sub } = await db.from("doc_submissions").select("id,status,review_note,submitted_at,files").eq("request_id", x.req.id).eq("user_id", userId).maybeSingle();
  return { ...x, name: me?.full_name ?? "", eligible, sub };
}
const authed = (s: z.ZodTypeAny) => (x: unknown) => s.parse(x);
export const docRequestMemberInfo = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(authed(z.object({ token: tokenSchema }))).handler(async ({ data, context }) => {
  const c = await memberContext(await admin(), (data as { token: string }).token, context.userId);
  return { name: c.name, eligible: c.eligible, status: (c.sub?.status ?? "none") as string, review_note: c.sub?.review_note ?? "", submitted_at: c.sub?.submitted_at ?? null, can: c.eligible && c.state === "open" && canSubmit(c.req, c.sub as never) };
});
export const docRequestMemberUpload = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((x: unknown) => z.object({ token: tokenSchema, files: fileMeta }).parse(x)).handler(async ({ data, context }) => {
  const db = await admin(); const c = await memberContext(db, data.token, context.userId);
  if (!c.eligible) throw new Error("هذا الطلب غير موجه إليك");
  if (c.state !== "open") throw new Error(stateError(c.state));
  if (!canSubmit(c.req, c.sub as never)) throw new Error("سبق رفع المستند لهذا الطلب");
  return { uploads: await signUploads(db, c.req, `${c.req.id}/${context.userId}/${crypto.randomUUID()}`, data.files) };
});
export const docRequestMemberSubmit = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((x: unknown) => z.object({ token: tokenSchema, files: savedFiles }).parse(x)).handler(async ({ data, context }) => {
  const db = await admin(); const c = await memberContext(db, data.token, context.userId);
  if (!c.eligible) throw new Error("هذا الطلب غير موجه إليك");
  if (c.state !== "open") throw new Error(stateError(c.state));
  if (!canSubmit(c.req, c.sub as never)) throw new Error("لا يمكن الرفع لهذا الطلب");
  await verifyFiles(db, `${c.req.id}/${context.userId}/`, data.files);
  if (!c.req.targets.includes(context.userId)) {
    const r = await db.from("doc_requests").update({ targets: [...c.req.targets, context.userId] }).eq("id", c.req.id);
    if (r.error) throw new Error("تعذر ربط الرفع بالطلب");
  }
  const row = { request_id: c.req.id, user_id: context.userId, submitter_name: c.name, files: data.files as DocFile[], status: "submitted", review_note: c.sub?.review_note ?? "", reviewed_at: null, submitted_at: new Date().toISOString() };
  const r = c.sub ? await db.from("doc_submissions").update(row as never).eq("id", c.sub.id) : await db.from("doc_submissions").insert(row as never);
  if (r.error) throw new Error("تعذر حفظ الرفع");
  return { saved: true };
});
