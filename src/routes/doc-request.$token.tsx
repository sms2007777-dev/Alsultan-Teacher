import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, FileUp, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { docRequestMemberInfo, docRequestMemberSubmit, docRequestMemberUpload, docRequestPublicInfo, docRequestPublicSubmit, docRequestPublicUpload } from "@/lib/doc-requests.functions";
import { acceptedMime, AUDIENCES, fileIssue, GRADES, STATUS_LABEL, type DocStatus } from "@/lib/doc-requests";
import { useEffect } from "react";
import { readPublicToken } from '@/lib/public-token';

const options = (token: string) => queryOptions({ queryKey: ["doc-request-public", token], queryFn: () => readPublicToken(token, () => docRequestPublicInfo({ data: { token } }), 'الرابط غير صالح أو منتهي') });
export const Route = createFileRoute("/doc-request/$token")({
  loader: ({ params, context }) => context.queryClient.ensureQueryData(options(params.token)),
  head: () => ({ meta: [
    { title: "رفع مستند مطلوب | منصة السلطان المدرسية" },
    { name: "description", content: "ارفع المستند المطلوب من المدرسة بأمان." },
    { property: "og:title", content: "رفع مستند مطلوب – منصة السلطان" },
    { property: "og:description", content: "نموذج آمن لرفع المستندات والصور المطلوبة من المدرسة." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  errorComponent: () => <main dir="rtl" className="p-10 text-center"><h1 className="text-xl font-bold">الرابط غير صالح أو منتهي</h1></main>,
  component: PublicUpload,
});
const input = "mt-2 w-full rounded-lg border border-input bg-background p-3 text-sm";

function PublicUpload() {
  const { token } = Route.useParams();
  const { data } = useSuspenseQuery(options(token));
  const prepare = useServerFn(docRequestPublicUpload), submit = useServerFn(docRequestPublicSubmit);
  const [form, setForm] = useState({ parentName: "", studentName: "", grade: "", section: "" });
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState(false);
  if (!data) return <main dir="rtl" className="p-10 text-center"><h1 className="text-xl font-bold">الرابط غير صالح أو منتهي</h1><p className="mt-3 text-muted-foreground">اطلب رابطًا جديدًا من المدرسة.</p></main>;
  const parents = data.audience === "parents";
  if (data.audience === "teachers" || data.audience === "staff") return <MemberUpload token={token} info={data} />;
  if (done) return <main dir="rtl" className="mx-auto max-w-xl px-6 py-20 text-center"><CheckCircle2 className="mx-auto mb-6 size-16 text-primary" /><h1 className="text-2xl font-bold">تم رفع المستند بنجاح</h1><p className="mt-3 text-muted-foreground">ستراجعه المدرسة، شكرًا لك.</p></main>;
  async function send(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (!data) return;
    if (parents && form.parentName.trim().length < 3) return setError("اكتب اسم ولي الأمر");
    if (form.studentName.trim().length < 3 || !form.grade || !form.section.trim()) return setError("أكمل اسم الطالب والصف والفصل");
    const issue = fileIssue(data, files); if (issue) return setError(issue);
    setBusy(true);
    try {
      const { uploads } = await prepare({ data: { token, identity: form, files: files.map((f) => ({ name: f.name, type: f.type, size: f.size })) } });
      for (const [i, u] of uploads.entries()) {
        const r = await supabase.storage.from("doc-requests").uploadToSignedUrl(u.path, u.token, files[i]!, { contentType: u.mime });
        if (r.error) throw new Error("تعذر رفع الملف");
      }
      await submit({ data: { token, identity: form, files: uploads.map(({ path, name, mime, size }) => ({ path, name, mime, size })) } });
      setDone(true);
    } catch (err) { setError(err instanceof Error ? err.message : "تعذر الرفع"); } finally { setBusy(false); }
  }
  return <main dir="rtl" className="mx-auto max-w-2xl px-4 py-10 sm:px-8">
    <FileUp className="mb-4 size-12 text-gold" />
    <p className="text-sm text-muted-foreground">منصة السلطان المدرسية · آخر موعد {data.due_date}</p>
    <h1 className="mt-2 text-3xl font-bold leading-10">{data.title}</h1>
    {data.description && <p className="mt-4 whitespace-pre-line leading-8 text-muted-foreground">{data.description}</p>}
    {data.state !== "open" ? <Closed info={data} /> :
    <form onSubmit={send} className="mt-8 space-y-5 rounded-2xl border border-border bg-card p-5 shadow-sm">
      {parents && <label className="block text-sm font-bold">اسم ولي الأمر<input className={input} maxLength={120} value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} /></label>}
      <label className="block text-sm font-bold">اسم الطالب<input className={input} maxLength={120} value={form.studentName} onChange={(e) => setForm({ ...form, studentName: e.target.value })} /></label>
      <div className="grid grid-cols-2 gap-4">
        <label className="text-sm font-bold">الصف<select className={input} value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })}><option value="">اختر</option>{GRADES.map((g) => <option key={g}>{g}</option>)}</select></label>
        <label className="text-sm font-bold">الفصل<input className={input} maxLength={20} placeholder="مثال: ١" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} /></label>
      </div>
      <label className="block cursor-pointer rounded-xl border-2 border-dashed border-primary/40 p-6 text-center hover:bg-muted">
        <Upload className="mx-auto mb-2 size-8 text-primary" />
        <span className="font-bold">{files.length ? files.map((f) => f.name).join("، ") : `اختر ${data.allow_multiple ? "الملفات" : "الملف"}`}</span>
        <span className="mt-1 block text-xs text-muted-foreground">{[data.allow_image && "صورة", data.allow_pdf && "PDF"].filter(Boolean).join(" أو ")} · حتى 10 ميجابايت</span>
        <input type="file" className="sr-only" multiple={data.allow_multiple} accept={acceptedMime(data).join(",")} onChange={(e) => setFiles([...(e.target.files ?? [])])} />
      </label>
      {error && <p role="alert" className="text-sm font-bold text-destructive">{error}</p>}
      <Button type="submit" disabled={busy} className="w-full"><Upload className="size-4" />{busy ? "جارٍ الرفع…" : "رفع المستند"}</Button>
    </form>}
  </main>;
}

type Info = Awaited<ReturnType<typeof docRequestPublicInfo>>;
function Closed({ info }: { info: Info }) {
  const msg = info.state === "scheduled" ? `يبدأ استقبال الملفات في ${info.start_date}` : info.state === "stopped" ? "الرابط موقوف حاليًا من إدارة المدرسة" : info.state === "expired" ? "انتهت صلاحية هذا الرابط" : "انتهت مهلة هذا الطلب";
  return <p className="mt-8 rounded-xl border border-border bg-muted p-5 text-center font-bold">{msg}</p>;
}

/** المعلم والإداري: يُطلب تسجيل الدخول ثم يظهر اسمه من المنصة للتحقق قبل الرفع */
function MemberUpload({ token, info }: { token: string; info: Info }) {
  const infoFn = useServerFn(docRequestMemberInfo), prepare = useServerFn(docRequestMemberUpload), submit = useServerFn(docRequestMemberSubmit);
  const [signed, setSigned] = useState<boolean | null>(null);
  const [me, setMe] = useState<Awaited<ReturnType<typeof docRequestMemberInfo>> | null>(null);
  const [files, setFiles] = useState<File[]>([]), [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState(false);
  async function load() { try { setMe(await infoFn({ data: { token } })); } catch (e) { setError(e instanceof Error ? e.message : "تعذر التحقق"); } }
  useEffect(() => { supabase.auth.getUser().then(({ data }) => { setSigned(!!data.user); if (data.user) void load(); }); }, []);
  async function send(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (!confirmed) return setError("أكّد أن الاسم الظاهر هو اسمك");
    const issue = fileIssue(info, files); if (issue) return setError(issue);
    setBusy(true);
    try {
      const { uploads } = await prepare({ data: { token, files: files.map((f) => ({ name: f.name, type: f.type, size: f.size })) } });
      for (const [i, u] of uploads.entries()) { const r = await supabase.storage.from("doc-requests").uploadToSignedUrl(u.path, u.token, files[i]!, { contentType: u.mime }); if (r.error) throw new Error("تعذر رفع الملف"); }
      await submit({ data: { token, files: uploads.map(({ path, name, mime, size }) => ({ path, name, mime, size })) } });
      setDone(true);
    } catch (err) { setError(err instanceof Error ? err.message : "تعذر الرفع"); } finally { setBusy(false); }
  }
  const head = <><FileUp className="mb-4 size-12 text-gold" /><p className="text-sm text-muted-foreground">منصة السلطان المدرسية · {AUDIENCES[info.audience]} · آخر موعد {info.due_date}</p><h1 className="mt-2 text-3xl font-bold leading-10">{info.title}</h1>{info.description && <p className="mt-4 whitespace-pre-line leading-8 text-muted-foreground">{info.description}</p>}</>;
  const box = "mt-8 rounded-2xl border border-border bg-card p-5 text-center shadow-sm";
  let body: React.ReactNode;
  if (done) body = <div className={box}><CheckCircle2 className="mx-auto mb-3 size-14 text-primary" /><p className="text-xl font-bold">تم رفع المستند بنجاح</p></div>;
  else if (info.state !== "open") body = <Closed info={info} />;
  else if (signed === null || (signed && !me && !error)) body = <p className={box}>جارٍ التحقق…</p>;
  else if (!signed) body = <div className={box}><p className="mb-4 font-bold">سجّل الدخول بحسابك في المنصة للتحقق من هويتك ثم ارفع المستند</p><Button asChild className="w-full"><a href={`/?redirect=${encodeURIComponent(`/doc-request/${token}`)}`}>تسجيل الدخول</a></Button></div>;
  else if (!me) body = <p role="alert" className={`${box} font-bold text-destructive`}>{error}</p>;
  else if (!me.eligible) body = <p className={`${box} font-bold`}>هذا الطلب غير موجه إلى حسابك.</p>;
  else if (!me.can) body = <div className={box}><p className="font-bold">حالة طلبك: {STATUS_LABEL[me.status as DocStatus]}</p><p className="mt-2 text-sm text-muted-foreground">سبق رفع المستند لهذا الطلب.</p></div>;
  else body = <form onSubmit={send} className="mt-8 space-y-5 rounded-2xl border border-border bg-card p-5 shadow-sm">
    {me.status !== "none" && <p className="rounded-lg bg-muted p-3 text-sm">الحالة: <b>{STATUS_LABEL[me.status as DocStatus]}</b>{me.review_note && <> · ملاحظة: {me.review_note}</>}</p>}
    <div className="rounded-xl bg-muted p-4"><p className="text-xs text-muted-foreground">الاسم المسجل في المنصة</p><p className="text-lg font-bold">{me.name || "—"}</p>
      <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />أؤكد أن هذا اسمي</label></div>
    <label className="block cursor-pointer rounded-xl border-2 border-dashed border-primary/40 p-6 text-center hover:bg-muted">
      <Upload className="mx-auto mb-2 size-8 text-primary" /><span className="font-bold">{files.length ? files.map((f) => f.name).join("، ") : `اختر ${info.allow_multiple ? "الملفات" : "الملف"}`}</span>
      <span className="mt-1 block text-xs text-muted-foreground">{[info.allow_image && "صورة", info.allow_pdf && "PDF"].filter(Boolean).join(" أو ")} · حتى 10 ميجابايت</span>
      <input type="file" className="sr-only" multiple={info.allow_multiple} accept={acceptedMime(info).join(",")} onChange={(e) => setFiles([...(e.target.files ?? [])])} /></label>
    {error && <p role="alert" className="text-sm font-bold text-destructive">{error}</p>}
    <Button type="submit" disabled={busy} className="w-full"><Upload className="size-4" />{busy ? "جارٍ الرفع…" : me.status !== "none" ? "تحديث الرفع" : "رفع المستند"}</Button>
  </form>;
  return <main dir="rtl" className="mx-auto max-w-2xl px-4 py-10 sm:px-8">{head}{body}</main>;
}
