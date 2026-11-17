import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, FileUp, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { docRequestPublicInfo, docRequestPublicSubmit, docRequestPublicUpload } from "@/lib/doc-requests.functions";
import { acceptedMime, fileIssue, GRADES } from "@/lib/doc-requests";

const options = (token: string) => queryOptions({ queryKey: ["doc-request-public", token], queryFn: () => docRequestPublicInfo({ data: { token } }) });
export const Route = createFileRoute("/doc-request/$token")({
  loader: ({ params, context }) => context.queryClient.ensureQueryData(options(params.token)),
  head: () => ({ meta: [
    { title: "رفع مستند مطلوب | منصة السلطان الذكية" },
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
  const parents = data.audience === "parents";
  if (done) return <main dir="rtl" className="mx-auto max-w-xl px-6 py-20 text-center"><CheckCircle2 className="mx-auto mb-6 size-16 text-primary" /><h1 className="text-2xl font-bold">تم رفع المستند بنجاح</h1><p className="mt-3 text-muted-foreground">ستراجعه المدرسة، شكرًا لك.</p></main>;
  async function send(e: React.FormEvent) {
    e.preventDefault(); setError("");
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
    <p className="text-sm text-muted-foreground">منصة السلطان الذكية · آخر موعد {data.due_date}</p>
    <h1 className="mt-2 text-3xl font-bold leading-10">{data.title}</h1>
    {data.description && <p className="mt-4 whitespace-pre-line leading-8 text-muted-foreground">{data.description}</p>}
    {data.state !== "open" ? <p className="mt-8 rounded-xl border border-border bg-muted p-5 text-center font-bold">{data.state === "scheduled" ? `يبدأ استقبال الملفات في ${data.start_date}` : "انتهت مهلة هذا الطلب"}</p> :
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
