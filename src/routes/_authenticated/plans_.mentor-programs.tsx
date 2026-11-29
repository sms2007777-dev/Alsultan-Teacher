import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Loader2, Pencil, Plus, Printer, Search, Trash2, X } from "lucide-react";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { markMentorProgram, mentorProgramStats, mentorTitles, programIssues, type MentorCategory, type MentorProgram } from "@/lib/mentor-programs";

export const Route = createFileRoute("/_authenticated/plans_/mentor-programs")({
  head: () => ({ meta: [{ title: "متابعة برامج الموجهين | منصة السلطان المدرسية" }, { name: "description", content: "برامج التوجيه الطلابي والصحي في نور مع مواعيد وحالة التنفيذ." }] }),
  component: MentorProgramsPage,
});

type Row = { id: string; category: string; title: string; items: MentorProgram[]; updated_at: string };
const ad = (v: string | number) => String(v).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));
const today = () => new Date().toISOString().slice(0, 10);

function MentorProgramsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [cat, setCat] = useState<MentorCategory>("counselor");
  const [q, setQ] = useState("");
  const [newText, setNewText] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState({ text: "", owner: "", target_group: "" });
  const load = async () => {
    const { data, error } = await supabase.from("school_plans").select("id,category,title,items,updated_at").eq("plan_kind", "noor_programs");
    if (error) toast.error("تعذّر تحميل البرامج");
    const list = (data ?? []).map((r) => ({ ...r, items: (r.items as unknown as MentorProgram[]) ?? [] }));
    setRows(list); setLoading(false);
    if (list.length && !list.some((r) => r.category === cat)) setCat(list[0]!.category as MentorCategory);
  };
  useEffect(() => { void load(); }, []);
  const plan = rows.find((r) => r.category === cat);
  const items = plan?.items ?? [];
  const stats = mentorProgramStats(items, today());
  const shown = useMemo(() => items.filter((i) => !q.trim() || `${i.text} ${i.owner ?? ""} ${i.target_group ?? ""}`.includes(q.trim())), [items, q]);

  const save = async (next: MentorProgram[]) => {
    if (!plan) return;
    const prev = plan.items;
    setRows((l) => l.map((r) => r.id === plan.id ? { ...r, items: next } : r));
    const { error } = await supabase.from("school_plans").update({ items: next as never }).eq("id", plan.id);
    if (error) { setRows((l) => l.map((r) => r.id === plan.id ? { ...r, items: prev } : r)); toast.error("لم يُحفظ التعديل"); }
  };
  const patch = (id: string, p: Partial<MentorProgram>) => save(items.map((i) => i.id === id ? { ...i, ...p } : i));
  const setStatus = (i: MentorProgram, s: "done" | "not") => {
    if (i.status === s) return patch(i.id, { status: null, progress: 0 });
    const m = markMentorProgram(i, s);
    return patch(i.id, { status: m.status, progress: m.progress, ...(s === "done" ? { done_on: i.done_on || today() } : {}) });
  };
  const remove = (i: MentorProgram) => { if (confirm(`حذف البرنامج «${i.text}» نهائيًا؟`)) void save(items.filter((x) => x.id !== i.id)); };
  const startEdit = (i: MentorProgram) => { setEditId(i.id); setDraft({ text: i.text, owner: i.owner ?? "", target_group: i.target_group ?? "" }); };
  const saveEdit = async () => {
    if (!draft.text.trim()) { toast.error("اسم البرنامج مطلوب"); return; }
    await patch(editId!, { text: draft.text.trim(), owner: draft.owner.trim(), target_group: draft.target_group.trim() }); setEditId(null);
  };
  const statusLabel = (i: MentorProgram) => i.status === "done" ? "نُفذ" : i.status === "not" ? "لم ينفذ" : "بانتظار";
  const add = async () => {
    const row = { text: newText.trim(), status: null } as MentorProgram;
    if (programIssues(row).length) { toast.error("اكتب اسم البرنامج"); return; }
    await save([...items, { ...row, id: crypto.randomUUID() }]); setNewText("");
  };

  return (
    <><div dir="rtl" className="mx-auto max-w-5xl px-4 py-6 sm:px-6 print:hidden">
      <div className="mb-5 flex min-w-0 items-center gap-3">
        <Link to="/plans" className="rounded-lg border border-border p-2 hover:border-primary" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></Link>
        <h1 className="min-w-0 flex-1 truncate text-xl font-extrabold">متابعة برامج الموجهين في نور</h1>
        {plan && <Button variant="outline" onClick={() => printPage()}><Printer className="h-4 w-4" />طباعة</Button>}
      </div>
      {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : !rows.length ? <p className="py-16 text-center text-muted-foreground">لا توجد برامج متاحة لحسابك.</p> : <>
        <div className="mb-4 grid grid-cols-2 gap-2" role="tablist">
          {(["counselor", "health"] as const).filter((c) => rows.some((r) => r.category === c)).map((c) => (
            <button key={c} role="tab" aria-selected={cat === c} onClick={() => setCat(c)} className={`rounded-xl border p-3 font-bold ${cat === c ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>{mentorTitles[c]}</button>
          ))}
        </div>
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {([["الإجمالي", stats.total], ["نُفذ", stats.done], ["لم ينفذ", stats.not], ["بانتظار", stats.pending], ["متأخر", stats.overdue]] as const).map(([l, v]) => (
            <div key={l} className="rounded-xl border border-border p-3 text-center"><div className="text-xs text-muted-foreground">{l}</div><div className="text-xl font-extrabold">{ad(v)}</div></div>
          ))}
        </div>
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-border px-3"><Search className="h-4 w-4 shrink-0" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث باسم البرنامج أو الموجه" className="min-w-0 flex-1 bg-transparent py-2 outline-hidden" /></div>
        <ul className="space-y-2">
          {shown.map((i, n) => {
            const late = i.status !== "done" && !!i.due_on && i.due_on < today();
            return <li key={i.id} className={`rounded-xl border p-3 ${late ? "border-destructive/60" : "border-border"}`}>
              {editId === i.id ? <div className="grid gap-2">
                <input aria-label="اسم البرنامج" value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} className="rounded-md border border-border bg-background px-2 py-1 font-bold" />
                <div className="grid gap-2 sm:grid-cols-2">
                  <input aria-label="الموجه المسؤول" placeholder="الموجه المسؤول" value={draft.owner} onChange={(e) => setDraft({ ...draft, owner: e.target.value })} className="rounded-md border border-border bg-background px-2 py-1" />
                  <input aria-label="المستهدفون" placeholder="المستهدفون" value={draft.target_group} onChange={(e) => setDraft({ ...draft, target_group: e.target.value })} className="rounded-md border border-border bg-background px-2 py-1" />
                </div>
                <div className="flex gap-2"><Button size="sm" onClick={saveEdit}><Check className="h-4 w-4" />حفظ</Button><Button size="sm" variant="outline" onClick={() => setEditId(null)}><X className="h-4 w-4" />إلغاء</Button></div>
              </div> : <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <div className="min-w-0 font-bold">{ad(n + 1)}. {i.text}</div>
                <div className="flex shrink-0 gap-1"><Button size="icon" variant="ghost" aria-label="تعديل" onClick={() => startEdit(i)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label="حذف" onClick={() => remove(i)}><Trash2 className="h-4 w-4 text-destructive" /></Button></div>
              </div>}
              <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                {i.owner && <span>الموجه: {i.owner}</span>}{i.target_group && <span>المستهدفون: {i.target_group}</span>}{i.due && <span>الفترة: {ad(i.due)}</span>}{i.note && <span>{i.note}</span>}{late && <span className="font-bold text-destructive">متأخر</span>}
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-[auto_auto_1fr_1fr] sm:items-end">
                <Button size="sm" variant={i.status === "done" ? "default" : "outline"} onClick={() => setStatus(i, "done")}>نُفذ</Button>
                <Button size="sm" variant={i.status === "not" ? "destructive" : "outline"} onClick={() => setStatus(i, "not")}>لم ينفذ</Button>
                <label className="text-xs">موعد التنفيذ<input type="date" defaultValue={i.due_on ?? ""} onBlur={(e) => e.target.value !== (i.due_on ?? "") && patch(i.id, { due_on: e.target.value })} className="mt-1 block w-full rounded-md border border-border bg-background px-2 py-1" /></label>
                <label className="text-xs">تاريخ التنفيذ الفعلي<input type="date" defaultValue={i.done_on ?? ""} key={i.done_on} onBlur={(e) => e.target.value !== (i.done_on ?? "") && patch(i.id, { done_on: e.target.value })} className="mt-1 block w-full rounded-md border border-border bg-background px-2 py-1" /></label>
              </div>
            </li>;
          })}
        </ul>
        <div className="mt-4 flex gap-2"><input value={newText} onChange={(e) => setNewText(e.target.value)} placeholder="إضافة برنامج يدويًا" className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2" /><Button onClick={add}><Plus className="h-4 w-4" />إضافة</Button></div>
      </>}
    </div>
    {plan && <div dir="rtl" className="mentor-print hidden print:block">
      <style>{`@media print{@page{size:A4 portrait;margin:10mm}.mentor-print table{width:100%;border-collapse:collapse;font-size:10pt}.mentor-print th,.mentor-print td{border:1px solid #888;padding:4px;text-align:right;vertical-align:top}.mentor-print th{background:#eee}.mentor-print tr{break-inside:avoid}}`}</style>
      <PrintHeader title={`متابعة ${plan.title}`} />
      <p className="my-2 text-sm">الإجمالي {ad(stats.total)} · نُفذ {ad(stats.done)} · لم ينفذ {ad(stats.not)} · بانتظار {ad(stats.pending)} · متأخر {ad(stats.overdue)}</p>
      <table><thead><tr><th>م</th><th>البرنامج</th>{cat === "counselor" ? <th>الموجه</th> : <th>الفترة</th>}<th>المستهدفون</th><th>موعد التنفيذ</th><th>تاريخ التنفيذ</th><th>الحالة</th></tr></thead>
        <tbody>{items.map((i, n) => <tr key={i.id}><td>{ad(n + 1)}</td><td>{i.text}</td><td>{cat === "counselor" ? i.owner : ad(i.due ?? "")}</td><td>{i.target_group}</td><td>{ad(i.due_on ?? "")}</td><td>{ad(i.done_on ?? "")}</td><td>{statusLabel(i)}</td></tr>)}</tbody></table>
    </div>}
    </>
  );
}
