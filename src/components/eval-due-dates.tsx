import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarClock, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { evalBulkDueDefault, evalBulkDuePlan, evalVisitCountdown, localDate } from "@/lib/eval-due-dates";

type NodeRow = { id: string; parent_id: string | null; level: string; title: string; archived: boolean };
type ReqRow = { id: string; node_id: string | null; title: string; due_date: string | null; due_manual: boolean };

const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
const btn = "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-sm hover:border-gold";
const btnP = "inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50";

const fullDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return `${d.toLocaleDateString("ar-SA-u-ca-islamic-umalqura-nu-latn", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} — ${d.toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long", year: "numeric" })}م`;
};

/** موعد زيارة التقويم مع العد التنازلي؛ التعديل للمدير فقط. */
export function EvalVisitBanner({ visitDate, isAdmin, onSaved }: { visitDate: string | null; isAdmin: boolean; onSaved: (v: string | null) => void }) {
  const [today, setToday] = useState("");
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setToday(localDate()); }, []);
  const count = today ? evalVisitCountdown(visitDate, today) : null;
  if (!isAdmin && !count) return null;
  const save = async () => {
    setBusy(true);
    const next = value || null;
    const { data, error } = await supabase.from("eval_settings").update({ visit_date: next, updated_at: new Date().toISOString() }).eq("id", true).select("visit_date");
    setBusy(false);
    if (error || !data?.length) { toast.error("تعذر حفظ موعد الزيارة"); return; }
    onSaved(next); setEditing(false); toast.success(next ? "حُفظ موعد الزيارة" : "أُزيل موعد الزيارة");
  };
  return (
    <section aria-label="موعد زيارة التقويم" className="mb-5 rounded-2xl border border-gold/60 bg-card p-4 shadow-sm">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gold/15"><CalendarClock className="h-6 w-6 text-primary" /></div>
          <div className="min-w-0">
            <div className="text-xs text-muted-foreground">موعد الزيارة</div>
            {count && visitDate ? <>
              <div data-testid="visit-countdown" className={`font-display text-xl font-extrabold ${count.days < 0 ? "text-muted-foreground" : count.days <= 7 ? "text-destructive" : "text-primary"}`}>{count.text}</div>
              <div className="break-words text-xs text-muted-foreground">{fullDate(visitDate)}</div>
            </> : <div className="text-sm font-bold">لم يُحدد موعد الزيارة بعد</div>}
          </div>
        </div>
        {isAdmin && !editing && <button className={`${btn} shrink-0`} onClick={() => { setValue(visitDate ?? ""); setEditing(true); }}><Pencil className="h-4 w-4" />{visitDate ? "تعديل الموعد" : "تحديد الموعد"}</button>}
      </div>
      {isAdmin && editing && <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3">
        <label className="min-w-40 flex-1 text-sm">موعد الزيارة<input type="date" className={inp} value={value} onChange={(e) => setValue(e.target.value)} /></label>
        <button className={btnP} disabled={busy} onClick={save}>حفظ موعد الزيارة</button>
        <button className={btn} onClick={() => setEditing(false)}>إلغاء</button>
      </div>}
    </section>
  );
}

/** تحديد موعد واحد لمجال أو معيار أو مجموعة متطلبات. */
export function EvalBulkDueForm({ nodes, reqs, visitDate, onDone }: { nodes: NodeRow[]; reqs: ReqRow[]; visitDate: string | null; onDone: (changed: boolean) => void }) {
  const [domain, setDomain] = useState("");
  const [standard, setStandard] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const domains = nodes.filter((n) => !n.parent_id && !n.archived);
  const standards = nodes.filter((n) => n.parent_id === domain && !n.archived);
  const pathIds = useMemo(() => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    return (id: string | null) => { const out: string[] = []; let n = id ? byId.get(id) : undefined; while (n && !out.includes(n.id)) { out.push(n.id); n = n.parent_id ? byId.get(n.parent_id) : undefined; } return out; };
  }, [nodes]);
  const scope = useMemo(() => reqs.filter((r) => {
    const path = pathIds(r.node_id);
    if (domain === "unclassified") return !domains.some((d) => path.includes(d.id));
    if (standard) return path.includes(standard);
    return !domain || path.includes(domain);
  }), [reqs, domain, standard, pathIds, domains]);
  const scopeKey = `${domain}|${standard}|${scope.map((r) => r.id + (r.due_manual ? "m" : "")).join(",")}`;
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => { setPicked(new Set(evalBulkDueDefault(scope))); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [scopeKey]);
  const open = scope.filter((r) => !r.due_manual), manual = scope.filter((r) => r.due_manual);
  const plan = evalBulkDuePlan(scope, picked, date);
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const setOpenAll = (on: boolean) => setPicked((p) => { const n = new Set(p); for (const r of open) { if (on) n.add(r.id); else n.delete(r.id); } return n; });
  const today = localDate();
  const save = async () => {
    if (!date) { toast.error("اختر الموعد أولًا"); return; }
    if (!plan.ids.length) { toast.error("اختر متطلبًا واحدًا على الأقل"); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("eval_set_due_dates", { _ids: plan.ids, _date: date, _manual_ids: plan.manualIds });
    setBusy(false);
    if (error) { toast.error("تعذر حفظ المواعيد"); return; }
    toast.success(`حُدد الموعد لـ ${data ?? 0} متطلب`);
    onDone(true);
  };
  const row = (r: ReqRow) => (
    <label key={r.id} className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2 border-b border-border px-2 py-2 text-sm last:border-0 hover:bg-muted/50">
      <input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={picked.has(r.id)} onChange={() => toggle(r.id)} />
      <span className="min-w-0 break-words">{r.title}</span>
      <span className="shrink-0 text-xs text-muted-foreground">{r.due_date ?? "بلا موعد"}</span>
    </label>
  );
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">المجال<select className={inp} value={domain} onChange={(e) => { setDomain(e.target.value); setStandard(""); }}><option value="">كل المتطلبات</option>{domains.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}<option value="unclassified">غير مصنف</option></select></label>
        <label className="text-sm">المعيار<select className={inp} value={standard} disabled={!standards.length} onChange={(e) => setStandard(e.target.value)}><option value="">كل المعايير</option>{standards.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
        <label className="text-sm">موعد الاستحقاق<input type="date" className={inp} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      {date && date < today && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">هذا الموعد مضى؛ ستظهر المتطلبات غير المكتملة «متأخرة» فور الحفظ.</p>}
      {date && visitDate && date > visitDate && <p className="rounded-lg bg-gold/15 px-3 py-2 text-xs">تنبيه: هذا الموعد بعد موعد الزيارة ({visitDate}).</p>}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-bold">المتطلبات ({open.length})</h4><div className="flex gap-2"><button className={btn} onClick={() => setOpenAll(true)}>تحديد الكل</button><button className={btn} onClick={() => setOpenAll(false)}>إلغاء التحديد</button></div></div>
        <div className="max-h-64 overflow-auto rounded-lg border border-border">{open.map(row)}{!open.length && <p className="p-3 text-sm text-muted-foreground">لا توجد متطلبات في هذا الاختيار.</p>}</div>
      </div>
      {manual.length > 0 && <div>
        <h4 className="text-sm font-bold">متطلبات لها موعد يدوي ({manual.length})</h4>
        <p className="mb-2 text-xs text-muted-foreground">لن يتغير موعدها إلا إذا اخترتها هنا بنفسك.</p>
        <div className="max-h-48 overflow-auto rounded-lg border border-gold/60">{manual.map(row)}</div>
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <span data-testid="bulk-due-summary" className="text-sm">المختار: <b>{plan.ids.length}</b> متطلب{plan.manualIds.length > 0 && <span className="text-destructive"> · منها {plan.manualIds.length} بموعد يدوي سيتغير</span>}</span>
        <div className="flex gap-2"><button className={btn} onClick={() => onDone(false)}>إلغاء</button><button className={btnP} disabled={busy || !date || !plan.ids.length} onClick={save}>حفظ المواعيد</button></div>
      </div>
    </div>
  );
}
