import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState, type FormEvent } from "react";
import { ArrowRight, Download, Eye, FileText, Loader2, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PdfPages } from "@/components/pdf-pages";
import { GROWTH_FORM_ACCEPT, growthFormCanPreview, growthFormExtension, growthFormFileProblem, growthFormMime } from "@/lib/growth-forms";

const BUCKET = "growth-forms";
const CATEGORIES = ["التخطيط للتدريب", "تنفيذ البرامج", "تقييم الأثر", "مجتمعات التعلم المهنية", "الرخص المهنية", "أخرى"];
type GrowthForm = Database["public"]["Tables"]["pd_forms"]["Row"];

const formsQuery = queryOptions({
  queryKey: ["professional-growth-forms"],
  queryFn: async () => {
    const { data, error } = await supabase.from("pd_forms").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    return data;
  },
});

export const Route = createFileRoute("/_authenticated/growth_/forms")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher && !context.isStaff) throw redirect({ to: "/dashboard" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(formsQuery),
  head: () => ({
    meta: [
      { title: "نماذج النمو المهني | منصة السلطان المدرسية" },
      { name: "description", content: "رفع وحفظ نماذج النمو المهني والبحث فيها ومعاينتها وتحميلها." },
      { property: "og:title", content: "نماذج النمو المهني | منصة السلطان المدرسية" },
      { property: "og:description", content: "مكتبة نماذج النمو المهني المحفوظة لمنسوبي المدرسة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: GrowthFormsPage,
});

const input = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm";
const arabicNumber = (value: number) => value.toLocaleString("ar-SA", { useGrouping: false });

function GrowthFormsPage() {
  const { isAdmin } = Route.useRouteContext();
  const { data: forms, refetch } = useSuspenseQuery(formsQuery);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<GrowthForm | null>(null);
  const [title, setTitle] = useState("");
  const [formCategory, setFormCategory] = useState(CATEGORIES[0]!);
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ form: GrowthForm; url: string } | null>(null);

  const categories = useMemo(() => [...new Set([...CATEGORIES, ...forms.map((form) => form.category)])], [forms]);
  const shown = useMemo(() => forms.filter((form) =>
    (!category || form.category === category) &&
    (!search.trim() || `${form.title} ${form.category} ${form.notes} ${form.file_name}`.includes(search.trim())),
  ), [forms, category, search]);

  function openAdd() {
    setEditing(null);
    setTitle("");
    setFormCategory(CATEGORIES[0]!);
    setNotes("");
    setFile(null);
    setDialogOpen(true);
  }

  function openEdit(form: GrowthForm) {
    setEditing(form);
    setTitle(form.title);
    setFormCategory(form.category);
    setNotes(form.notes);
    setFile(null);
    setDialogOpen(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) { toast.error("أدخل اسم النموذج"); return; }
    if (!formCategory.trim()) { toast.error("أدخل تصنيف النموذج"); return; }
    if (!editing && !file) { toast.error("اختر ملف النموذج"); return; }
    if (file) {
      const problem = growthFormFileProblem(file);
      if (problem) { toast.error(problem); return; }
    }
    setBusy(true);
    let uploadedPath: string | null = null;
    try {
      const patch: Database["public"]["Tables"]["pd_forms"]["Update"] = {
        title: title.trim(),
        category: formCategory.trim(),
        notes: notes.trim(),
      };
      if (file) {
        uploadedPath = `${crypto.randomUUID()}.${growthFormExtension(file.name)}`;
        const mime = growthFormMime(file);
        const upload = await supabase.storage.from(BUCKET).upload(uploadedPath, file, { contentType: mime });
        if (upload.error) throw upload.error;
        Object.assign(patch, { file_path: uploadedPath, file_name: file.name, mime_type: mime, file_size: file.size });
      }
      if (editing) {
        const { data, error } = await supabase.from("pd_forms").update(patch).eq("id", editing.id).eq("updated_at", editing.updated_at).select("id");
        if (error) throw error;
        if (!data.length) throw new Error("تغيّر النموذج أثناء التعديل؛ افتحه مجددًا");
        if (uploadedPath && editing.file_path !== uploadedPath) await supabase.storage.from(BUCKET).remove([editing.file_path]);
      } else {
        const { error } = await supabase.from("pd_forms").insert({
          title: patch.title!, category: patch.category!, notes: patch.notes!, file_path: uploadedPath!, file_name: file!.name,
          mime_type: growthFormMime(file!), file_size: file!.size,
        });
        if (error) throw error;
      }
      await refetch();
      setDialogOpen(false);
      setFile(null);
      toast.success(editing ? "حُفظت تعديلات النموذج" : "رُفع النموذج وحُفظ في المنصة");
    } catch (error) {
      if (uploadedPath) await supabase.storage.from(BUCKET).remove([uploadedPath]);
      toast.error(error instanceof Error ? error.message : "تعذّر حفظ النموذج؛ أعد المحاولة");
    } finally {
      setBusy(false);
    }
  }

  async function signedUrl(form: GrowthForm, download = false) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(form.file_path, 600, download ? { download: form.file_name } : undefined);
    if (error || !data) throw new Error("تعذّر الوصول إلى ملف النموذج");
    return data.signedUrl;
  }

  async function openPreview(form: GrowthForm) {
    try {
      setPreview({ form, url: await signedUrl(form) });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذّر فتح النموذج");
    }
  }

  async function download(form: GrowthForm) {
    try {
      const anchor = document.createElement("a");
      anchor.href = await signedUrl(form, true);
      anchor.download = form.file_name;
      anchor.click();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذّر تحميل النموذج");
    }
  }

  async function remove(form: GrowthForm) {
    if (!confirm(`حذف نموذج «${form.title}» وملفه نهائيًا؟`)) return;
    setBusy(true);
    const { error } = await supabase.from("pd_forms").delete().eq("id", form.id);
    if (error) {
      toast.error("تعذّر حذف النموذج");
    } else {
      const cleanup = await supabase.storage.from(BUCKET).remove([form.file_path]);
      await refetch();
      if (cleanup.error) toast.warning("حُذف النموذج من القائمة، وتعذّر حذف نسخة الملف من التخزين");
      else toast.success("حُذف النموذج وملفه");
    }
    setBusy(false);
  }

  return (
    <div className="min-h-screen bg-background text-foreground" dir="rtl">
      <header className="border-b border-border bg-card">
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-8">
          <Link to="/growth" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary"><ArrowRight className="h-4 w-4" />العودة إلى النمو المهني</Link>
          <div className="mt-5 flex items-center gap-4">
            <div className="section-nav-glyph grid h-14 w-14 shrink-0 place-items-center"><FileText className="h-7 w-7" /></div>
            <div><h1 className="font-display text-2xl sm:text-3xl">نماذج النمو المهني</h1><p className="mt-1 text-sm text-muted-foreground">النماذج المحفوظة متاحة للمعاينة والتحميل</p></div>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-8">
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4">
          <div className="relative min-w-56 flex-1"><Search className="absolute right-3 top-3.5 h-4 w-4 text-muted-foreground" /><Input aria-label="البحث في النماذج" className="pr-10" placeholder="ابحث باسم النموذج أو الملف" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
          <select aria-label="تصفية حسب التصنيف" className={`${input} w-auto min-w-44`} value={category} onChange={(event) => setCategory(event.target.value)}><option value="">كل التصنيفات</option>{categories.map((item) => <option key={item}>{item}</option>)}</select>
          {isAdmin && <Button onClick={openAdd} disabled={busy}><Plus />رفع نموذج</Button>}
        </div>
        <div className="flex items-center justify-between border-b border-border pb-3"><h2 className="font-display text-lg">النماذج المحفوظة</h2><span className="text-sm text-muted-foreground">{arabicNumber(shown.length)} نموذج</span></div>
        {!shown.length ? <div className="rounded-2xl border border-dashed border-border bg-card px-5 py-16 text-center text-muted-foreground"><FileText className="mx-auto mb-4 h-12 w-12 text-gold" /><p>{forms.length ? "لا توجد نماذج تطابق البحث" : isAdmin ? "لا توجد نماذج بعد؛ ابدأ برفع أول نموذج" : "لم تُرفع نماذج بعد"}</p></div> : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((form) => <article key={form.id} className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-4 shadow-sm">
              <div className="flex items-start gap-3"><div className="section-nav-glyph grid h-11 w-11 shrink-0 place-items-center"><FileText className="h-5 w-5" /></div><div className="min-w-0"><h3 className="break-words font-bold leading-7">{form.title}</h3><span className="mt-1 inline-block rounded-full bg-primary/10 px-2.5 py-1 text-xs text-primary">{form.category}</span></div></div>
              {form.notes && <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{form.notes}</p>}
              <div className="mt-3 break-all text-xs text-muted-foreground" dir="auto">{form.file_name}</div>
              <div className="mt-auto flex flex-wrap gap-2 border-t border-border pt-4">
                {growthFormCanPreview(form.mime_type) && <Button size="sm" variant="outline" onClick={() => void openPreview(form)}><Eye />معاينة</Button>}
                <Button size="sm" variant="outline" onClick={() => void download(form)}><Download />تحميل</Button>
                {isAdmin && <><Button size="icon" variant="ghost" aria-label={`تعديل ${form.title}`} title="تعديل" disabled={busy} onClick={() => openEdit(form)}><Pencil /></Button><Button size="icon" variant="ghost" className="text-destructive" aria-label={`حذف ${form.title}`} title="حذف" disabled={busy} onClick={() => void remove(form)}><Trash2 /></Button></>}
              </div>
            </article>)}
          </div>
        )}
      </main>

      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!busy) setDialogOpen(open); }}>
        <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? "تعديل النموذج" : "رفع نموذج نمو مهني"}</DialogTitle></DialogHeader>
          <form className="space-y-4" onSubmit={(event) => void save(event)}>
            <label className="block space-y-2 text-sm font-medium"><span>اسم النموذج *</span><Input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="مثال: نموذج تحليل الاحتياج التدريبي" /></label>
            <label className="block space-y-2 text-sm font-medium"><span>التصنيف *</span><input list="growth-form-categories" className={input} value={formCategory} onChange={(event) => setFormCategory(event.target.value)} /><datalist id="growth-form-categories">{CATEGORIES.map((item) => <option key={item} value={item} />)}</datalist></label>
            <label className="block space-y-2 text-sm font-medium"><span>{editing ? "استبدال الملف (اختياري)" : "ملف النموذج *"}</span><input type="file" accept={GROWTH_FORM_ACCEPT} className="w-full rounded-lg border border-dashed border-input bg-background p-3 text-sm" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /><span className="block text-xs font-normal text-muted-foreground">PDF أو Word أو Excel أو صورة — بحد أقصى ٢٠ ميجابايت</span></label>
            <label className="block space-y-2 text-sm font-medium"><span>ملاحظات (اختياري)</span><textarea rows={3} className="w-full resize-y rounded-lg border border-input bg-background p-3 text-sm" value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
            <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Upload />}{editing ? "حفظ التعديلات" : "رفع وحفظ"}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setDialogOpen(false)}>إلغاء</Button></div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!preview} onOpenChange={(open) => { if (!open) setPreview(null); }}>
        <DialogContent dir="rtl" className="max-h-[92dvh] max-w-5xl overflow-y-auto">
          <DialogHeader><DialogTitle>{preview?.form.title}</DialogTitle></DialogHeader>
          {preview?.form.mime_type === "application/pdf" ? <PdfPages url={preview.url} title={preview.form.title} /> : preview ? <img src={preview.url} alt={preview.form.title} className="mx-auto max-h-[75dvh] w-auto max-w-full object-contain" /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
