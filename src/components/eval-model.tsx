import { useEffect, useRef, useState } from "react";
import { Eye, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { openPreparedUrl } from "@/lib/print";
import { evalModelUpdate, readEvalModel, type EvalModel } from "@/lib/eval-model";

export function EvalRequirementModel({ requirement, isAdmin, onSaved }: { requirement: { id: string; updated_at: string; model_file?: unknown }; isAdmin: boolean; onSaved: () => Promise<void> }) {
  const [model, setModel] = useState(() => readEvalModel(requirement.model_file));
  const [version, setVersion] = useState(requirement.updated_at);
  const [kind, setKind] = useState<EvalModel["kind"]>("model");
  const [busy, setBusy] = useState(false);
  const working = useRef(false), input = useRef<HTMLInputElement>(null);
  useEffect(() => { setModel(readEvalModel(requirement.model_file)); setVersion(requirement.updated_at); }, [requirement.model_file, requirement.updated_at]);
  const save = async (next: EvalModel | null) => {
    const { data, error } = await supabase.from("eval_requirements").update(evalModelUpdate(next)).eq("id", requirement.id).eq("updated_at", version).select("updated_at").maybeSingle();
    if (error) throw new Error("تعذّر حفظ النموذج؛ حاول مجددًا");
    if (!data) throw new Error("تغيّر المتطلب؛ أعد فتحه قبل إرفاق النموذج");
    setModel(next); setVersion(data.updated_at);
  };
  const cleanup = async (path: string) => {
    const { error } = await supabase.storage.from("eval-models").remove([path]);
    if (error) toast.warning("تعذّر إزالة الملف غير المستخدم من التخزين");
  };
  const upload = async (file: File | undefined) => {
    if (!file || !isAdmin || working.current) return;
    if (file.size > 20 * 1024 * 1024) { toast.error("حجم النموذج يتجاوز ٢٠ ميجابايت"); return; }
    working.current = true; setBusy(true);
    const path = `${requirement.id}/${crypto.randomUUID()}/${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    let uploaded = false, saved = false;
    const old = model;
    try {
      const { error } = await supabase.storage.from("eval-models").upload(path, file);
      if (error) throw new Error("تعذّر رفع النموذج؛ تحقق من نوع الملف وحجمه");
      uploaded = true;
      await save({ path, name: file.name, kind }); saved = true;
      if (old) await cleanup(old.path);
      toast.success("حُفظ النموذج دون تغيير الشواهد أو الحالة"); await onSaved();
    } catch (e) {
      if (uploaded && !saved) await cleanup(path);
      toast.error(e instanceof Error ? e.message : "تعذّر حفظ النموذج");
    } finally { working.current = false; setBusy(false); }
  };
  const remove = async () => {
    if (!model || !isAdmin || working.current || !confirm("إزالة النموذج؟ لا تتغير الشواهد المرفوعة.")) return;
    working.current = true; setBusy(true);
    try { const old = model; await save(null); await cleanup(old.path); toast.success("أُزيل النموذج"); await onSaved(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "تعذّر إزالة النموذج"); }
    finally { working.current = false; setBusy(false); }
  };
  if (!isAdmin && !model) return null;
  return <section aria-label="نموذج المتطلب" className="mt-4 space-y-2 rounded-xl border border-primary/20 bg-primary/5 p-3">
    <b className="text-sm">نموذج أو مثال شاهد</b>
    <p className="text-xs text-muted-foreground">للتوضيح فقط؛ لا يُحتسب ضمن الشواهد ولا يؤثر في الحالة أو النسب.</p>
    {model && <div className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 break-all text-sm">{model.kind === "example" ? "مثال شاهد" : "نموذج"}: {model.name}</span><Button variant="outline" onClick={() => void openPreparedUrl(async () => { const { data, error } = await supabase.storage.from("eval-models").createSignedUrl(model.path, 600); if (error || !data) { toast.error("تعذّر فتح النموذج"); return null; } return data.signedUrl; })}><Eye className="size-4" />عرض النموذج</Button>{isAdmin && <Button variant="ghost" size="icon" disabled={busy} aria-label="إزالة النموذج" onClick={() => void remove()}><Trash2 className="size-4" /></Button>}</div>}
    {isAdmin && <div className="flex flex-wrap gap-2"><select aria-label="نوع الملف التوضيحي" disabled={busy} value={kind} onChange={(e) => setKind(e.target.value === "example" ? "example" : "model")} className="rounded-lg border border-border bg-background px-3 py-2 text-sm"><option value="model">نموذج</option><option value="example">مثال شاهد</option></select><Button variant="outline" disabled={busy} onClick={() => input.current?.click()}><Upload className="size-4" />{busy ? "جارٍ حفظ النموذج…" : model ? "استبدال النموذج" : "إرفاق النموذج"}</Button><input ref={input} hidden type="file" aria-label="ملف نموذج المتطلب" accept=".pdf,.doc,.docx,.xls,.xlsx,image/*" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} /><p className="w-full text-xs text-muted-foreground">يُحفظ المرفق مباشرة — PDF، Word، Excel أو صورة، حتى ٢٠ ميجابايت.</p></div>}
  </section>;
}
