import { useState } from "react";
import { CheckCircle2, FileUp, Loader2, Paperclip, Save, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { supabase } from "@/integrations/supabase/client";
import { executionPatch, type PlanTask } from "@/lib/plan-execution";
import type { PlanAttachment, SchoolPlanItem } from "@/lib/school-plan-import";

export function PlanEvidence({ planId, item, onChange }: { planId: string; item: SchoolPlanItem; onChange: (files: PlanAttachment[]) => void }) {
  const [busy, setBusy] = useState(false);
  async function upload(files: File[]) {
    setBusy(true);
    const added: PlanAttachment[] = [];
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("سجّل الدخول لرفع الشاهد");
      for (const file of files) {
        if (!file.type.startsWith("image/") && file.type !== "application/pdf") throw new Error("الشواهد صور أو ملفات PDF");
        const ext = file.type === "application/pdf" ? "pdf" : file.type.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "jpg";
        const path = `${planId}/execution/${item.id}/${data.user.id}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage.from("school-plans").upload(path, file);
        if (error) throw new Error("تعذّر رفع الشاهد؛ حاول بملف أصغر أو أعد المحاولة");
        added.push({ path, name: file.name });
      }
      onChange([...(item.attachments ?? []), ...added]);
      toast.success("رُفعت الشواهد؛ احفظ لتثبيتها مع التنفيذ");
    } catch (e) {
      if (added.length) await supabase.storage.from("school-plans").remove(added.map((a) => a.path));
      toast.error(e instanceof Error ? e.message : "تعذّر الرفع");
    } finally { setBusy(false); }
  }
  async function open(a: PlanAttachment) {
    const tab = window.open("", "_blank");
    const { data, error } = await supabase.storage.from("school-plans").createSignedUrl(a.path, 600);
    if (error || !data) { tab?.close(); toast.error("احفظ التنفيذ أولًا أو أعد فتح الخطة"); return; }
    if (tab) tab.location.href = data.signedUrl;
    else window.location.href = data.signedUrl;
  }
  return <div className="space-y-2">
    <Button asChild variant="outline" size="sm" disabled={busy}><label className="cursor-pointer">{busy ? <Loader2 className="animate-spin" /> : <FileUp />}رفع شواهد التنفيذ<input type="file" hidden multiple accept="image/*,application/pdf" disabled={busy} onChange={(e) => { void upload(Array.from(e.target.files ?? [])); e.target.value = ""; }} /></label></Button>
    {(item.attachments ?? []).map((a) => <div key={a.path} className="flex min-w-0 items-center gap-1"><Button variant="ghost" className="h-auto min-w-0 justify-start whitespace-normal break-words text-start" onClick={() => void open(a)}><Paperclip className="shrink-0" />{a.name}</Button><Button variant="ghost" size="icon" aria-label={`إزالة ${a.name}`} onClick={() => onChange((item.attachments ?? []).filter((f) => f.path !== a.path))}><X /></Button></div>)}
  </div>;
}

function ExecutionCard({ task, onSaved }: { task: PlanTask; onSaved: () => void }) {
  const [item, setItem] = useState(task.item);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(item) !== JSON.stringify(task.item);
  const field = (patch: Partial<SchoolPlanItem>) => setItem((v) => ({ ...v, ...patch }));
  async function save() {
    setSaving(true);
    const { error } = await supabase.rpc("save_plan_execution", { _plan: task.plan_id, _item: item.id, _expected: task.item as never, _patch: executionPatch(item) as never });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("حُفظ التنفيذ والشواهد، وتظهر في متابعة الخطة"); onSaved();
  }
  return <article className="rounded-lg border border-border bg-card p-4">
    <p className="mb-1 text-xs font-bold text-primary">{task.title}</p><h3 className="mb-3 text-base font-bold leading-7">{item.text}</h3>
    <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">{item.due && <div>الموعد: {item.due}</div>}{item.target_group && <div>الفئة: {item.target_group}</div>}{item.indicator && <div>مؤشر التحقق: {item.indicator}</div>}</dl>
    <div className="mb-3 grid gap-3 sm:grid-cols-3">
      <label className="text-xs">حالة التنفيذ<select aria-label="حالة التنفيذ" value={item.status ?? ""} onChange={(e) => field({ status: (e.target.value || null) as SchoolPlanItem["status"], ...(e.target.value === "done" ? { progress: 100 } : {}) })} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2"><option value="">لم يُسجّل</option><option value="not">غير منجز</option><option value="progress">جاري التنفيذ</option><option value="done">منجز</option></select></label>
      <label className="text-xs">نسبة التنفيذ ٪<input aria-label="نسبة التنفيذ" type="number" min={0} max={100} value={item.progress ?? ""} onChange={(e) => { const n = e.target.value === "" ? undefined : Math.max(0, Math.min(100, Number(e.target.value))); field({ progress: n, status: n == null ? item.status : n === 100 ? "done" : n > 0 ? "progress" : "not" }); }} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2" /></label>
      <label className="text-xs">تاريخ التنفيذ<input aria-label="تاريخ التنفيذ" type="date" value={item.done_on ?? ""} onChange={(e) => field({ done_on: e.target.value })} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2" /></label>
      <label className="text-xs sm:col-span-3">ملاحظات التنفيذ<textarea aria-label="ملاحظات التنفيذ" value={item.note ?? ""} maxLength={2000} rows={2} onChange={(e) => field({ note: e.target.value })} className="mt-1 w-full rounded-md border border-input bg-background p-2" /></label>
    </div>
    <PlanEvidence planId={task.plan_id} item={item} onChange={(attachments) => field({ attachments })} />
    <div className="mt-3 flex justify-end"><Button disabled={!dirty || saving} onClick={() => void save()}>{saving ? <Loader2 className="animate-spin" /> : <Save />}حفظ التنفيذ</Button></div>
  </article>;
}

export function MyPlanExecution({ tasks, onSaved }: { tasks: PlanTask[]; onSaved: () => void }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const visible = tasks.filter((t) => `${t.title} ${t.item.text}`.includes(search) && (filter === "all" || (filter === "pending" ? t.item.status !== "done" : t.item.status === "done")));
  return <section className="mb-6 border-b border-border pb-6">
    <div className="mb-3 flex items-center gap-2"><CheckCircle2 className="text-primary" /><h2 className="text-lg font-bold">مسؤولياتي في تنفيذ الخطط</h2><span className="text-sm text-muted-foreground">{tasks.length}</span></div>
    <div className="mb-3 flex flex-wrap gap-2"><input aria-label="البحث في مسؤولياتي" placeholder="بحث في بنود الخطط" value={search} onChange={(e) => setSearch(e.target.value)} className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm" /><select aria-label="تصفية التنفيذ" value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded-md border border-input bg-background px-2 text-sm"><option value="all">جميع البنود</option><option value="pending">بانتظار الإنجاز</option><option value="done">منجز</option></select></div>
    <div className="space-y-3">{visible.map((t) => <ExecutionCard key={`${t.plan_id}:${t.item.id}:${JSON.stringify(t.item)}`} task={t} onSaved={onSaved} />)}{!visible.length && <p className="py-5 text-center text-sm text-muted-foreground">لا توجد بنود مطابقة.</p>}</div>
  </section>;
}