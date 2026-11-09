import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FileSearch, FileUp, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { extractSchoolPlan } from "@/lib/school-plan-import.functions";
import { reportPdfPages } from "@/lib/performance-reports";
import { mergePlanRows, type ImportedPlan, type SchoolPlanItem } from "@/lib/school-plan-import";
import { supabase } from "@/integrations/supabase/client";

export function SchoolPlanPdf({ planId, items, savedPath, onReviewed, onBusy, initialFile, onInitialUsed }: { planId: string; items: SchoolPlanItem[]; savedPath: string | null; onReviewed: (items: SchoolPlanItem[], file?: File) => void; onBusy: (busy: boolean) => void; initialFile: File | null; onInitialUsed: () => void }) {
  const extract = useServerFn(extractSchoolPlan);
  const [busy, setBusy] = useState("");
  const [review, setReview] = useState<{ rows: SchoolPlanItem[]; file?: File | undefined; hasFollowup: boolean } | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (!initialFile || started.current) return;
    started.current = true;
    onInitialUsed();
    void analyze(initialFile);
  }, [initialFile]);
  const analyze = async (file?: File) => {
    onBusy(true); setBusy("جارٍ تجهيز صفحات الخطة…");
    try {
      let blob: Blob;
      if (file) blob = file;
      else {
        if (!savedPath) return;
        const { data, error } = await supabase.storage.from("school-plans").download(savedPath);
        if (error || !data) throw new Error("تعذّر فتح ملف الخطة المحفوظ");
        blob = data;
      }
      const pages = await reportPdfPages(blob, 1.4);
      const rows: ImportedPlan["rows"] = []; let hasFollowup = false;
      for (let i = 0; i < pages.length; i += 4) {
        setBusy(`قراءة الصفحات ${i + 1}–${Math.min(i + 4, pages.length)} من ${pages.length}…`);
        const result = await extract({ data: { planId, images: pages.slice(i, i + 4) } });
        if (result.error) throw new Error(result.error);
        rows.push(...result.rows); hasFollowup ||= result.has_followup;
      }
      if (!rows.length) throw new Error("لم تظهر بنود قابلة للاستخراج؛ بقيت خطتك محفوظة دون تغيير.");
      setReview({ rows: mergePlanRows(items, rows), file, hasFollowup });
    } catch (error) { toast.error(error instanceof Error ? error.message : "تعذّر قراءة الخطة"); }
    finally { onBusy(false); setBusy(""); }
  };
  return <>
    <div className="flex flex-wrap items-center gap-2">
      {savedPath && <Button variant="outline" size="sm" disabled={!!busy} onClick={() => void analyze()}><FileSearch />استخراج بنود الملف المحفوظ</Button>}
      <Button asChild size="sm" disabled={!!busy}><label className={busy ? "pointer-events-none opacity-60" : "cursor-pointer"}>{busy ? <Loader2 className="animate-spin" /> : <FileUp />}رفع PDF وتحليل البنود<input type="file" hidden accept="application/pdf" disabled={!!busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void analyze(f); }} /></label></Button>
      {busy && <span role="status" className="text-xs text-muted-foreground">{busy}</span>}
    </div>
    {review && <div role="dialog" aria-modal="true" aria-label="مراجعة بنود الخطة" className="fixed inset-0 z-50 overflow-auto bg-overlay p-3 sm:p-8">
      <div className="mx-auto max-w-4xl rounded-lg border border-border bg-card p-4" dir="rtl">
        <div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-display text-lg font-bold">مراجعة بنود الخطة</h2><Button variant="ghost" size="icon" aria-label="إلغاء المراجعة" onClick={() => setReview(null)}><X /></Button></div>
        <div className="mb-4 border-s-4 border-gold bg-muted p-3 text-sm">{review.rows.length} بند · {review.hasFollowup ? "استُخرجت بيانات استمارة المتابعة" : "استمارة متابعة مرتبطة بهذه البنود، دون بيانات تنفيذ مفترضة"}<span className="mt-1 block text-xs text-muted-foreground">البنود والمتابعة السابقة محفوظة. لن تُحفظ التغييرات حتى تضغط حفظ في الخطة.</span></div>
        <div className="max-h-[60vh] space-y-3 overflow-auto">{review.rows.map((row, i) => <div key={row.id} className="border-b border-border pb-3"><label className="text-xs font-bold">البند {i + 1}<textarea aria-label={`نص البند ${i + 1}`} value={row.text} rows={2} className="mt-1 w-full rounded-md border border-input bg-background p-2 text-sm" onChange={(e) => setReview((v) => v ? { ...v, rows: v.rows.map((r) => r.id === row.id ? { ...r, text: e.target.value } : r) } : v)} /></label><div className="grid gap-2 sm:grid-cols-3">{([['owner','المسؤول'],['target_group','الفئة المستهدفة'],['due','الموعد'],['indicator','مؤشر التحقق'],['evidence','الشاهد'],['note','ملاحظات']] as const).map(([field, label]) => <label key={field} className="text-xs">{label}<input value={row[field] ?? ""} className="mt-1 w-full rounded-md border border-input bg-background p-2 text-sm" onChange={(e) => setReview((v) => v ? { ...v, rows: v.rows.map((r) => r.id === row.id ? { ...r, [field]: e.target.value } : r) } : v)} /></label>)}</div></div>)}</div>
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setReview(null)}>إلغاء</Button><Button disabled={review.rows.some((r) => !r.text.trim())} onClick={() => { onReviewed(review.rows, review.file); setReview(null); }}>إدراج البنود بعد المراجعة</Button></div>
      </div>
    </div>}
  </>;
}