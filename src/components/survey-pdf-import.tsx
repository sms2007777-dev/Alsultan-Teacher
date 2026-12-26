import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { extractSurveyPdf } from "@/lib/survey-pdf.functions";
import { validateSurveyPdfFile, type SurveyPdfDraft } from "@/lib/survey-pdf";

export function SurveyPdfImport({ onApply }: { onApply: (draft: SurveyPdfDraft, replace: boolean) => void }) {
  const [draft, setDraft] = useState<SurveyPdfDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const extract = useServerFn(extractSurveyPdf);
  const mutation = useMutation({ mutationFn: extract });
  async function read(file: File) {
    setBusy(true);
    try {
      validateSurveyPdfFile(file);
      const { openLibraryPdf, renderLibraryPage } = await import("@/lib/library-pdf");
      const doc = await openLibraryPdf(file);
      try {
        if (doc.numPages > 12) throw new Error("الحد الأعلى ١٢ صفحة؛ ارفع صفحات الاستبانة فقط");
        const images: string[] = [];
        for (let page = 1; page <= doc.numPages; page++) {
          setProgress(`قراءة الصفحة ${page} من ${doc.numPages}`);
          const rendered = await renderLibraryPage(doc, page, false);
          images.push(rendered.image);
          rendered.canvas.width = 0; rendered.canvas.height = 0;
          (await doc.getPage(page)).cleanup();
        }
        setProgress("استخراج العنوان والبنود — انتظر حتى تكتمل القراءة");
        const result = await mutation.mutateAsync({ data: { images } });
        setDraft(result);
        toast.success("اكتمل الاستخراج؛ راجع البنود قبل إدراجها وحفظها");
      } finally { await doc.loadingTask.destroy(); }
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      toast.error(message && !message.includes('"code"') && !message.includes("Zod") ? message : "لم تُقرأ بنود واضحة أو تجاوزت الصفحات حد الحجم؛ ارفع ملفًا أوضح أو أقل حجمًا");
    } finally { setBusy(false); setProgress(""); }
  }
  const field = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
  return <section className="space-y-3 rounded-2xl border border-primary/30 bg-card p-4" aria-label="استيراد الاستبانة من PDF">
    <h2 className="font-bold text-primary">استبانة من ملف PDF</h2>
    <p className="text-xs leading-6 text-muted-foreground">ارفع ملف الاستبانة، ثم راجع العنوان والبنود وعدّلها أو احذفها. لا يُحفظ ولا يُنشر شيء تلقائيًا. الحد: ١٢ صفحة و١٢ ميجابايت. الاستخراج يستخدم الذكاء الاصطناعي.</p>
    <label className="block text-sm">رفع ملف PDF<input type="file" accept="application/pdf,.pdf" disabled={busy} className="mt-2 block w-full min-w-0 text-xs" onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file && !busy) void read(file); }} /></label>
    {busy && <p role="status" className="flex items-center gap-2 text-sm text-primary"><Loader2 className="h-4 w-4 animate-spin" />{progress}</p>}
    {draft && <div className="space-y-3" aria-label="مراجعة البنود المستخرجة">
      <label className="block text-xs">العنوان المستخرج<input className={`${field} mt-1`} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
      <label className="block text-xs">المقدمة المستخرجة<textarea className={`${field} mt-1`} value={draft.intro} onChange={e => setDraft({ ...draft, intro: e.target.value })} /></label>
      {draft.questions.map((q, i) => <div key={q.id} className="flex items-start gap-2">
        <label className="min-w-0 flex-1 text-xs">البند المستخرج {i + 1}<textarea className={`${field} mt-1`} value={q.text} onChange={e => setDraft({ ...draft, questions: draft.questions.map(item => item.id === q.id ? { ...item, text: e.target.value } : item) })} /></label>
        <button disabled={busy} aria-label={`حذف البند المستخرج ${i + 1}`} className="mt-6 text-destructive" onClick={() => setDraft({ ...draft, questions: draft.questions.filter(item => item.id !== q.id) })}><X className="h-4 w-4" /></button>
      </div>)}
      <p className="text-xs text-muted-foreground">يمكن تعديل المحاور وأنواع الإجابات والخيارات بعد الإدراج في المحرر.</p>
      <div className="flex flex-wrap gap-2">
        {[false, true].map(replace => <button key={String(replace)} disabled={busy || !draft.questions.length || draft.questions.some(q => !q.text.trim())} className="inline-flex items-center gap-2 rounded-lg border border-primary px-3 py-2 text-sm text-primary disabled:opacity-50" onClick={() => { onApply(draft, replace); setDraft(null); }}><Upload className="h-4 w-4" />{replace ? "استبدال البنود الحالية بالمستخرجة" : "إضافة المستخرج إلى البنود الحالية"}</button>)}
        <button disabled={busy} className="rounded-lg border border-border px-3 py-2 text-sm" onClick={() => setDraft(null)}>إلغاء الاستخراج</button>
      </div>
    </div>}
  </section>;
}