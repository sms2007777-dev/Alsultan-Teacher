import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, FileText, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { openPreparedUrl } from "@/lib/open-prepared-url";
import { evalIsImage, evalReviewProblem, evalReviewQueue, evalReviewSelection, type ReviewAction } from "@/lib/eval-review-queue";

type Req = { id: string; title: string; status: string; archived: boolean; due_date: string | null };
type Ev = { id: string; req_id: string; path: string; file_name: string; mime: string; superseded: boolean; uploader_name: string };
type Asg = { req_id: string; name: string; is_primary: boolean };
type Props = { reqs: Req[]; evs: Ev[]; asg: Asg[]; onOpen: (id: string) => void; onDone: () => Promise<void> | void };

const MAX_THUMBS = 6;

export function EvalReviewQueue({ reqs, evs, asg, onOpen, onDone }: Props) {
  const queue = useMemo(() => evalReviewQueue(reqs), [reqs]);
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const selected = evalReviewSelection(picked, queue);
  const filesOf = (id: string) => evs.filter((e) => e.req_id === id && !e.superseded);
  const imagePaths = useMemo(() => [...new Set(queue.flatMap((r) => evs.filter((e) => e.req_id === r.id && !e.superseded).slice(0, MAX_THUMBS)).filter((e) => evalIsImage(e.mime, e.file_name)).map((e) => e.path))].sort(), [queue, evs]);
  const pathsKey = imagePaths.join("|");

  useEffect(() => {
    if (!pathsKey) return;
    let live = true;
    void supabase.storage.from("external-eval").createSignedUrls(pathsKey.split("|"), 900).then(({ data }) => {
      if (!live || !data) return;
      setThumbs(Object.fromEntries(data.flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : []))));
    });
    return () => { live = false; };
  }, [pathsKey]);

  const view = (e: Ev) => openPreparedUrl(async () => {
    const { data, error } = await supabase.storage.from("external-eval").createSignedUrl(e.path, 600);
    if (error || !data) { toast.error("تعذّر فتح الملف"); return null; }
    return data.signedUrl;
  });
  const toggle = (id: string) => setPicked(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const all = queue.length > 0 && selected.length === queue.length;

  const act = async (action: ReviewAction) => {
    const problem = evalReviewProblem(action, selected, note);
    if (problem) { toast.error(problem); return; }
    const n = selected.length.toLocaleString("ar-SA");
    if (!confirm(action === "completed" ? `اعتماد ${n} متطلبًا محددًا؟` : `إعادة ${n} متطلبًا محددًا للاستكمال؟`)) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("eval_review_many", { _ids: selected, _status: action, _note: note.trim() });
    setBusy(false);
    if (error) { toast.error(/[\u0600-\u06FF]/.test(error.message) ? error.message : "تعذّر حفظ المراجعة؛ لم يتغير شيء"); await onDone(); return; }
    toast.success(action === "completed" ? `اعتُمد ${(data ?? 0).toLocaleString("ar-SA")} متطلبًا وأُشعر المكلفون` : `أُعيد ${(data ?? 0).toLocaleString("ar-SA")} متطلبًا للاستكمال وأُشعر المكلفون`);
    setPicked([]); setNote("");
    await onDone();
  };

  if (!queue.length) return <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">لا توجد متطلبات بانتظار المراجعة حاليًا.</p>;

  return (
    <section aria-label="بانتظار المراجعة">
      <div className="sticky top-32 z-10 mb-4 rounded-xl border border-border bg-card p-3 shadow-sm">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <label className="flex min-w-0 items-center gap-2 text-sm font-bold"><input type="checkbox" className="size-4 shrink-0 accent-primary" checked={all} onChange={() => setPicked(all ? [] : queue.map((r) => r.id))} />تحديد الكل</label>
          <span data-testid="review-count" className="text-xs text-muted-foreground">{selected.length.toLocaleString("ar-SA")} محدد من {queue.length.toLocaleString("ar-SA")}</span>
        </div>
        <textarea aria-label="ملاحظة المراجعة" rows={2} className="mt-3 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="ملاحظة المراجعة (إلزامية عند الإعادة للاستكمال، واختيارية عند الاعتماد)" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={busy || !selected.length} onClick={() => void act("completed")}><Check className="h-4 w-4" />اعتماد المحدد</Button>
          <Button variant="outline" disabled={busy || !selected.length} onClick={() => void act("needs_completion")}><RotateCcw className="h-4 w-4" />إعادة المحدد للاستكمال</Button>
        </div>
      </div>
      <ul className="grid gap-3 lg:grid-cols-2">
        {queue.map((r) => {
          const files = filesOf(r.id); const names = asg.filter((a) => a.req_id === r.id).sort((a, b) => Number(b.is_primary) - Number(a.is_primary)).map((a) => a.name);
          const on = selected.includes(r.id);
          return (
            <li key={r.id} data-testid="review-item" data-picked={on} className={`rounded-xl border bg-card p-3 ${on ? "border-primary ring-1 ring-primary" : "border-border"}`}>
              <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
                <input type="checkbox" aria-label={`تحديد: ${r.title}`} className="mt-1 size-4 accent-primary" checked={on} onChange={() => toggle(r.id)} />
                <div className="min-w-0">
                  <button className="block w-full break-words text-start text-sm font-bold hover:text-primary" onClick={() => onOpen(r.id)}>{r.title}</button>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>👤 {names.length ? names.join("، ") : "بلا مسؤول"}</span>
                    <span>📅 {r.due_date ?? "بلا موعد"}</span>
                    <span>📎 {files.length.toLocaleString("ar-SA")} شاهد</span>
                  </div>
                </div>
              </div>
              <ul aria-label={`شواهد: ${r.title}`} className="mt-3 flex flex-wrap gap-2">
                {files.slice(0, MAX_THUMBS).map((e) => {
                  const src = thumbs[e.path];
                  return <li key={e.id}><button title={e.file_name} aria-label={`فتح الشاهد ${e.file_name}`} onClick={() => void view(e)} className="grid size-16 place-items-center overflow-hidden rounded-lg border border-border bg-muted text-center hover:border-gold">
                    {src ? <img src={src} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid justify-items-center gap-0.5 px-1"><FileText className="h-5 w-5 text-primary" /><span className="w-14 truncate text-[10px] text-muted-foreground" dir="ltr">{e.file_name.split(".").pop()?.toUpperCase() ?? "ملف"}</span></span>}
                  </button></li>;
                })}
                {files.length > MAX_THUMBS && <li><button onClick={() => onOpen(r.id)} className="grid size-16 place-items-center rounded-lg border border-dashed border-border text-xs font-bold text-muted-foreground">+{(files.length - MAX_THUMBS).toLocaleString("ar-SA")}</button></li>}
                {!files.length && <li className="text-xs text-destructive">لا توجد شواهد حالية</li>}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
