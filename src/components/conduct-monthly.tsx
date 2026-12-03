import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, AlertTriangle, Download, Save, CheckCheck, Trash2, FileCheck, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { CONDUCT_ITEMS, SENSITIVE_ITEMS, SCORE_LABELS, conductMetrics, conductLevel, markRemainingCommitted, conductCsv, conductToday, noteOverdue, type ConductMarks, type ConductScore } from "@/lib/conduct-monthly";
import type { ConductOverview, ConductPerson, MonthlyEvaluation } from "@/lib/conduct-monthly.functions";

const input = "min-h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
const num = (n: number) => n.toLocaleString("ar-SA");
const percent = (n: number | null) => n === null ? "—" : `${num(n)}٪`;
const dateLabel = (s: string) => new Intl.DateTimeFormat("ar-SA", { dateStyle: "medium" }).format(new Date(s.slice(0, 10) + "T12:00:00"));
const statusLabel: Record<string, string> = { open: "مفتوحة", esc: "مرفوعة للإدارة", closed: "مغلقة" };
type Tab = "dashboard" | "evaluation" | "notes" | "declarations";
type Props = { data: ConductOverview; refresh: () => Promise<unknown> };

export function ConductMonthly({ data, refresh }: Props) {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [month, setMonth] = useState(conductToday().slice(0, 7));
  const [selected, setSelected] = useState("");
  const [marks, setMarks] = useState<ConductMarks>({});
  const [recommendations, setRecommendations] = useState("");
  const [revision, setRevision] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function allowLeave() { return !dirty || confirm("توجد تعديلات غير محفوظة. تجاهلها والمتابعة؟"); }
  function loadDraft(person: string, m: string) {
    const r = data.evaluations.find((e) => e.person_key === person && e.month === m);
    setSelected(person); setMonth(m); setMarks(r?.items ?? {}); setRecommendations(r?.recommendations ?? ""); setRevision(r?.revision ?? null); setDirty(false);
  }
  function openEvaluation(person: string) { if (!allowLeave()) return; loadDraft(person, month); setTab("evaluation"); }
  function changeTab(next: Tab) { if (next === tab || !allowLeave()) return; if (dirty) loadDraft(selected, month); setTab(next); }
  async function save(next = false) {
    if (!selected) { toast.error("اختر الموظف"); return; }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) { toast.error("حدد الشهر"); return; }
    if (busy) return;
    setBusy(true);
    const result = await supabase.rpc("save_conduct_month", { _person: selected, _month: month, _items: marks, _recommendations: recommendations, _expected: revision ?? 0 });
    if (result.error) { setBusy(false); toast.error(result.error.message); return; }
    const saved = result.data as unknown as MonthlyEvaluation;
    setRevision(saved.revision); setDirty(false); toast.success("تم الحفظ");
    try { await refresh(); } catch { toast.error("تم الحفظ؛ تعذر تحديث العرض"); }
    if (next) {
      const index = data.people.findIndex((p) => p.person_key === selected);
      const person = data.people[index + 1];
      if (person) loadDraft(person.person_key, month); else toast.info("وصلت إلى آخر موظف");
    }
    setBusy(false);
  }
  const m = conductMetrics(marks);
  return <div className="min-h-screen bg-background text-foreground" dir="rtl">
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex min-h-16 max-w-6xl items-center gap-3 px-5 py-3 sm:px-8">
        <Button asChild variant="outline" size="icon"><Link to="/discipline" aria-label="العودة إلى الانضباط" onClick={(e) => { if (!allowLeave()) e.preventDefault(); }}><ArrowRight className="h-5 w-5" /></Link></Button>
        <span className="text-sm text-muted-foreground">الانضباط <span className="mx-1">/</span> السلوك الوظيفي</span>
      </div>
    </header>
    <main className="mx-auto max-w-6xl space-y-6 px-5 pb-44 pt-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="font-display text-2xl font-extrabold sm:text-3xl">متابعة السلوك الوظيفي</h1><p className="mt-2 text-sm text-muted-foreground">{data.isAdmin ? "مدير المدرسة" : data.canEvaluate ? "مقيّم السلوك الوظيفي" : "نتائجي وإقراراتي"}</p></div>
        {data.canEvaluate && <label className="text-sm font-medium">الشهر<input aria-label="شهر المتابعة" type="month" className={input} value={month} disabled={busy} onChange={(e) => { if (e.target.value && allowLeave()) loadDraft(selected, e.target.value); }} /></label>}
      </div>
      {data.canEvaluate ? <>
        <FunctionGrid label="أقسام السلوك الوظيفي">
          <FunctionCard aria-current={tab === "dashboard" ? "page" : undefined} onClick={() => changeTab("dashboard")}>لوحة المؤشرات</FunctionCard>
          <FunctionCard aria-current={tab === "evaluation" ? "page" : undefined} onClick={() => changeTab("evaluation")}>استمارة المتابعة الشهرية</FunctionCard>
          <FunctionCard aria-current={tab === "notes" ? "page" : undefined} onClick={() => changeTab("notes")}>سجل الملاحظات السرية</FunctionCard>
          <FunctionCard aria-current={tab === "declarations" ? "page" : undefined} onClick={() => changeTab("declarations")}>الإقرارات والإفصاحات</FunctionCard>
        </FunctionGrid>
        {data.isAdmin && <Button asChild variant="outline"><Link to="/discipline/conduct/legacy" onClick={(e) => { if (!allowLeave()) e.preventDefault(); }}><FileCheck className="h-4 w-4" />السجلات السابقة</Link></Button>}
        {tab === "dashboard" && <Dashboard data={data} month={month} evaluate={openEvaluation} />}
        {tab === "evaluation" && <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-xl">استمارة المتابعة الشهرية</h2><Button variant="outline" disabled={!selected || busy} onClick={() => { setMarks(markRemainingCommitted(marks)); setDirty(true); }}><CheckCheck className="h-4 w-4" />تأشير غير المقيّم ملتزم</Button></div>
          <PersonSelect people={data.people} value={selected} disabled={busy} onChange={(p) => { if (allowLeave()) loadDraft(p, month); }} />
          {selected && <>
            <p className="text-sm text-muted-foreground">{data.people.find((p) => p.person_key === selected)?.job_title} · {month}</p>
            <div className="space-y-3">{CONDUCT_ITEMS.map((it, index) => <div key={it.id}>
              {index === 0 || CONDUCT_ITEMS[index - 1]?.group !== it.group ? <h3 className="mb-3 mt-6 border-b border-border pb-2 font-bold text-primary">{it.group}</h3> : null}
              <article className="rounded-lg border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><h4 className="font-medium">{num(index + 1)}. {it.text}{SENSITIVE_ITEMS.includes(it.id) && <span className="ms-2 text-xs font-bold text-destructive">حساس</span>}</h4><span className="text-xs text-muted-foreground">{it.reference}</span></div>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={marks[it.id]?.v ?? false} disabled={busy} onChange={(e) => { setMarks({ ...marks, [it.id]: { ...marks[it.id], v: e.target.checked, n: marks[it.id]?.n ?? "" } }); setDirty(true); }} />تم التحقق</label></div>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-5">{([4, 3, 2, 1, "na"] as ConductScore[]).map((s) => <Button key={s} variant={marks[it.id]?.s === s ? "default" : "outline"} aria-pressed={marks[it.id]?.s === s} disabled={busy} className="h-auto min-h-11 whitespace-normal px-2 py-2 text-sm" onClick={() => { setMarks({ ...marks, [it.id]: { s, v: marks[it.id]?.v ?? false, n: marks[it.id]?.n ?? "" } }); setDirty(true); }}>{SCORE_LABELS[s]}</Button>)}</div>
                <input aria-label={`ملاحظة ${it.id}`} className={input + " mt-3"} placeholder="ملاحظة اختيارية" maxLength={1000} disabled={busy} value={marks[it.id]?.n ?? ""} onChange={(e) => { setMarks({ ...marks, [it.id]: { ...marks[it.id], v: marks[it.id]?.v ?? false, n: e.target.value } }); setDirty(true); }} />
              </article>
            </div>)}</div>
            {!!m.alerts.length && <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"><b>تنبيه يستدعي المتابعة</b><ul className="mt-2 list-inside list-disc">{m.alerts.map((it) => <li key={it.id}>{it.text}</li>)}</ul></div>}
            <label className="block text-sm font-bold">التوصيات والإجراء المتخذ<textarea className={input + " mt-2 min-h-32"} value={recommendations} maxLength={6000} disabled={busy} onChange={(e) => { setRecommendations(e.target.value); setDirty(true); }} /></label>
            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background px-5 py-3 shadow-lg"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
              <div className="text-sm"><b>{num(m.answered)} / ١٥</b> · {percent(m.percentage)} · <Level value={m.percentage} /><div className={dirty ? "text-destructive" : "text-muted-foreground"}>{dirty ? "غير محفوظ" : revision ? "محفوظ" : "لم يبدأ"} · {m.completed ? "مكتمل" : "جزئي"}</div></div>
              <div className="flex gap-2"><Button disabled={busy} onClick={() => void save()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}حفظ</Button><Button variant="outline" disabled={busy} onClick={() => void save(true)}>حفظ والتالي<ArrowRight className="h-4 w-4 rotate-180" /></Button></div>
            </div></div>
          </>}
          {!selected && <Empty text="اختر الموظف لعرض استمارته الشهرية" />}
        </section>}
        {tab === "notes" && <Notes data={data} refresh={refresh} />}
        {tab === "declarations" && <Declarations data={data} refresh={refresh} />}
      </> : <MyResults data={data} refresh={refresh} />}
    </main>
  </div>;
}

function Level({ value }: { value: number | null }) { const level = conductLevel(value); return <span className={level.tone + " font-bold"}>{level.label}</span>; }
function Empty({ text }: { text: string }) { return <p className="border-y border-border py-8 text-center text-sm text-muted-foreground">{text}</p>; }
function PersonSelect({ people, value, onChange, disabled = false }: { people: ConductPerson[]; value: string; onChange: (key: string) => void; disabled?: boolean }) {
  return <label className="block min-w-0 text-sm font-medium">الموظف<select aria-label="الموظف" className={input + " mt-1"} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}><option value="">اختر الموظف</option>{people.map((p) => <option key={p.person_key} value={p.person_key}>{p.full_name}</option>)}</select></label>;
}

function Dashboard({ data, month, evaluate }: { data: ConductOverview; month: string; evaluate: (p: string) => void }) {
  const [q, setQ] = useState("");
  const monthly = data.evaluations.filter((r) => r.month === month);
  const complete = monthly.filter((r) => r.completed);
  const scores = complete.filter((r) => r.percentage !== null).map((r) => r.percentage ?? 0);
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const open = data.notes.filter((r) => r.status === "open");
  const overdue = open.filter((r) => noteOverdue(r.note_date, r.status, conductToday())).length;
  const acks = data.people.filter((p) => data.acknowledgments.some((a) => a.person_key === p.person_key)).length;
  const people = data.people.filter((p) => p.full_name.includes(q.trim()));
  const find = (key: string) => monthly.find((r) => r.person_key === key);
  const buckets = [90, 75, 60, 0].map((threshold, i) => ({ threshold, count: complete.filter((r) => r.percentage !== null && r.percentage >= threshold && (i === 0 || r.percentage < ([90, 75, 60, 0][i - 1] ?? 101))).length }));
  function download() {
    const csv = conductCsv([["الموظف", "الوظيفة", "الشهر", "حالة الاستمارة", "نسبة الالتزام", "المستوى"], ...data.people.map((p) => { const r = find(p.person_key); return [p.full_name, p.job_title, month, r ? r.completed ? "مكتمل" : "جزئي" : "لم يبدأ", r?.percentage === null || r?.percentage === undefined ? "" : String(r.percentage), r ? conductLevel(r.percentage).label : "—"]; })]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const a = document.createElement("a"); a.href = url; a.download = `السلوك-الوظيفي-${month}.csv`; a.click(); URL.revokeObjectURL(url);
  }
  return <section className="space-y-5">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[
      ["استمارات مكتملة", `${num(complete.length)} / ${num(data.people.length)}`], ["متوسط الالتزام", percent(avg)], ["الملاحظات المفتوحة", `${num(open.length)} · تجاوزت ١٤ يوماً: ${num(overdue)}`], ["إقرارات الاطلاع والتعهد", `${num(acks)} / ${num(data.people.length)}`],
    ].map(([label, value]) => <article key={label} className="rounded-lg border border-border bg-card p-4"><h2 className="text-sm text-muted-foreground">{label}</h2><p className="mt-2 break-words font-display text-lg font-bold text-primary">{value}</p></article>)}</div>
    <div><h2 className="mb-2 font-bold">توزيع مستويات الالتزام</h2><div className="flex h-3 overflow-hidden rounded-full bg-muted">{buckets.map((b) => <div key={b.threshold} className={conductLevel(b.threshold).fill} style={{ width: `${scores.length ? b.count / scores.length * 100 : 0}%` }} />)}</div><div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm">{buckets.map((b) => <span key={b.threshold} className={conductLevel(b.threshold).tone}>{conductLevel(b.threshold).label}: {num(b.count)}</span>)}<span className="text-muted-foreground">لا ينطبق بالكامل: {num(complete.filter((r) => r.percentage === null).length)}</span></div></div>
    {monthly.filter((r) => r.alert).map((r) => <div key={r.id} role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-destructive"><div><b className="flex items-center gap-2"><AlertTriangle className="h-4 w-4" />{data.people.find((p) => p.person_key === r.person_key)?.full_name ?? "منسوب سابق"}</b><p className="mt-1 text-sm">{conductMetrics(r.items).alerts.map((i) => i.text).join(" · ")}</p></div><Button variant="outline" onClick={() => evaluate(r.person_key)}>تقييم</Button></div>)}
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-xl">الموظفون</h2><div className="flex max-w-full flex-wrap gap-2"><label className="relative min-w-0"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><input aria-label="بحث الموظفين" className={input + " pr-9"} placeholder="بحث بالاسم" value={q} onChange={(e) => setQ(e.target.value)} /></label><Button variant="outline" onClick={download}><Download className="h-4 w-4" />تصدير CSV</Button></div></div>
    <div className="hidden overflow-x-auto md:block"><table className="w-full text-right text-sm"><thead className="border-y border-border bg-muted"><tr>{["الموظف", "الوظيفة", "الاستمارة", "النسبة", "المستوى", ""].map((s, i) => <th key={i} className="p-3">{s}</th>)}</tr></thead><tbody>{people.map((p) => { const r = find(p.person_key); return <tr key={p.person_key} className="border-b border-border"><td className="p-3 font-medium">{p.full_name}</td><td className="p-3">{p.job_title}</td><td className="p-3">{r ? r.completed ? "مكتمل" : "جزئي" : "لم يبدأ"}</td><td className="p-3">{percent(r?.percentage ?? null)}</td><td className="p-3">{r ? <Level value={r.percentage} /> : "—"}</td><td className="p-3"><Button size="sm" variant="outline" onClick={() => evaluate(p.person_key)}>تقييم</Button></td></tr>; })}</tbody></table></div>
    <div className="grid gap-3 md:hidden">{people.map((p) => { const r = find(p.person_key); return <article key={p.person_key} className="rounded-lg border border-border bg-card p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-bold">{p.full_name}</h3><p className="mt-1 text-sm text-muted-foreground">{p.job_title}</p></div><Button variant="outline" size="sm" onClick={() => evaluate(p.person_key)}>تقييم</Button></div><p className="mt-3 text-sm">{r ? r.completed ? "مكتمل" : "جزئي" : "لم يبدأ"} · {percent(r?.percentage ?? null)} {r && <Level value={r.percentage} />}</p></article>; })}</div>
    {!people.length && <Empty text="لا توجد أسماء مطابقة" />}
  </section>;
}

function Notes({ data, refresh }: Props) {
  const [f, setF] = useState({ person_key: "", note_date: conductToday(), axis: "i1", description: "", action: "", status: "open" });
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  async function record() {
    if (!f.person_key || !f.description.trim()) { toast.error("اختر الموظف واكتب وصف الواقعة"); return; }
    setBusy(true); const r = await supabase.from("conduct_behavior_notes").insert(f); setBusy(false);
    if (r.error) { toast.error("تعذر حفظ الملاحظة"); return; }
    setF({ ...f, description: "", action: "" }); toast.success("تم الحفظ"); await refresh();
  }
  async function changeStatus(id: string, status: string, expected: string) {
    setBusy(true); const r = await supabase.from("conduct_behavior_notes").update({ status }).eq("id", id).eq("updated_at", expected).select("id").maybeSingle(); setBusy(false);
    if (r.error || !r.data) { toast.error("تعذر التغيير أو تغيرت الملاحظة؛ حدّث العرض"); return; } toast.success("تم الحفظ"); await refresh();
  }
  async function remove(id: string) {
    if (!confirm("تأكيد الحذف النهائي لهذه الملاحظة؟")) return;
    setBusy(true); const r = await supabase.from("conduct_behavior_notes").delete().eq("id", id).select("id").maybeSingle(); setBusy(false);
    if (r.error || !r.data) { toast.error("تعذر الحذف"); return; } setDeleteId(null); toast.success("تم الحذف"); await refresh();
  }
  const notes = data.notes.filter((r) => filter === "all" || r.status === filter);
  return <section className="space-y-5"><h2 className="font-display text-xl">سجل الملاحظات السرية</h2>
    <form className="grid gap-3 border-y border-border py-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void record(); }}>
      <PersonSelect people={data.people} value={f.person_key} onChange={(v) => setF({ ...f, person_key: v })} />
      <label className="text-sm">التاريخ<input aria-label="تاريخ الملاحظة" type="date" required className={input} value={f.note_date} onChange={(e) => setF({ ...f, note_date: e.target.value })} /></label>
      <label className="min-w-0 text-sm">المحور<select className={input} value={f.axis} onChange={(e) => setF({ ...f, axis: e.target.value })}>{CONDUCT_ITEMS.map((i) => <option key={i.id} value={i.id}>{i.text}</option>)}</select></label>
      <label className="text-sm">الحالة<select className={input} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.entries(statusLabel).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label>
      <label className="text-sm">وصف الواقعة<textarea aria-label="وصف الواقعة" required className={input} rows={3} maxLength={5000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
      <label className="text-sm">الإجراء المتخذ<textarea aria-label="الإجراء المتخذ للملاحظة" className={input} rows={3} maxLength={5000} value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} /></label>
      <Button type="submit" disabled={busy} className="justify-self-start"><Save className="h-4 w-4" />تسجيل الملاحظة</Button>
    </form>
    <label className="block text-sm">تصفية بالحالة<select aria-label="تصفية الملاحظات" className={input + " mt-1 sm:max-w-xs"} value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">جميع الحالات</option>{Object.entries(statusLabel).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label>
    <div className="space-y-3">{notes.map((r) => <article key={r.id} className="rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">{data.people.find((p) => p.person_key === r.person_key)?.full_name ?? "منسوب سابق"}</h3><span className="text-sm">{statusLabel[r.status]} · {dateLabel(r.note_date)}</span></div>
      <p className="mt-1 text-xs text-muted-foreground">{CONDUCT_ITEMS.find((i) => i.id === r.axis)?.text} · سجّلها: {r.recorder_name}</p>
      {noteOverdue(r.note_date, r.status, conductToday()) && <p className="mt-2 text-sm font-bold text-destructive">تجاوزت ١٤ يوماً دون إغلاق</p>}
      <p className="mt-3 whitespace-pre-wrap break-words text-sm">{r.description}</p>{r.action && <p className="mt-2 whitespace-pre-wrap break-words text-sm"><b>الإجراء:</b> {r.action}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">{Object.entries(statusLabel).filter(([s]) => s !== r.status).map(([s, l]) => <Button variant="outline" size="sm" key={s} disabled={busy} onClick={() => void changeStatus(r.id, s, r.updated_at)}>{l}</Button>)}{data.isAdmin && (deleteId === r.id ? <><Button variant="destructive" size="sm" disabled={busy} onClick={() => void remove(r.id)}>تأكيد الحذف</Button><Button variant="ghost" size="sm" onClick={() => setDeleteId(null)}>إلغاء</Button></> : <Button variant="ghost" size="icon" aria-label="حذف الملاحظة" disabled={busy} onClick={() => setDeleteId(r.id)}><Trash2 className="h-4 w-4" /></Button>)}</div>
    </article>)}</div>{!notes.length && <Empty text="لا توجد ملاحظات بهذه الحالة" />}
  </section>;
}

function Declarations({ data, refresh }: Props) {
  const [busy, setBusy] = useState(false);
  const [ackDate, setAckDate] = useState(conductToday());
  async function acknowledge(key: string) {
    setBusy(true); const r = await supabase.from("conduct_acknowledgments").insert({ person_key: key, ack_date: ackDate }); setBusy(false);
    if (r.error) { toast.error(r.error.code === "23505" ? "الإقرار مسجل مسبقاً" : "تعذر تسجيل الإقرار"); return; } toast.success("تم الحفظ"); await refresh();
  }
  return <section className="space-y-6"><h2 className="font-display text-xl">إقرارات الاطلاع والتعهد</h2><label className="block text-sm">تاريخ استلام الإقرار<input type="date" aria-label="تاريخ الإقرار" className={input + " mt-1 sm:max-w-xs"} value={ackDate} onChange={(e) => setAckDate(e.target.value)} /></label>
    <div className="divide-y divide-border border-y border-border">{data.people.map((p) => { const a = data.acknowledgments.find((r) => r.person_key === p.person_key); return <div key={p.person_key} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><h3 className="font-medium">{p.full_name}</h3><p className="text-xs text-muted-foreground">{p.job_title}{a && ` · ${dateLabel(a.ack_date)} · سجّله: ${a.recorder_name}`}</p></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!a} disabled={!!a || busy || !ackDate} onChange={() => void acknowledge(p.person_key)} />تم استلام الإقرار</label></div>; })}</div>
    <Disclosures data={data} refresh={refresh} />
  </section>;
}

function Disclosures({ data, refresh }: Props) {
  const [f, setF] = useState({ person_key: data.canEvaluate ? "" : data.people[0]?.person_key ?? "", disclosure_date: conductToday(), kind: "potential", description: "", decision: "" });
  const [decisions, setDecisions] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (!f.person_key || !f.description.trim()) { toast.error("اختر الموظف واكتب وصف التعارض"); return; }
    setBusy(true); const r = await supabase.from("conduct_conflict_disclosures").insert({ ...f, decision: data.canEvaluate ? f.decision : "" }); setBusy(false);
    if (r.error) { toast.error("تعذر حفظ الإفصاح"); return; } setF({ ...f, description: "", decision: "" }); toast.success("تم الحفظ"); await refresh();
  }
  async function saveDecision(id: string, expected: string) {
    setBusy(true); const r = await supabase.from("conduct_conflict_disclosures").update({ decision: decisions[id] ?? "" }).eq("id", id).eq("updated_at", expected).select("id").maybeSingle(); setBusy(false);
    if (r.error || !r.data) { toast.error("تعذر الحفظ أو تغير الإفصاح؛ حدّث العرض"); return; } const next = { ...decisions }; delete next[id]; setDecisions(next); toast.success("تم الحفظ"); await refresh();
  }
  return <section className="space-y-4"><h2 className="font-display text-xl">إفصاحات تعارض المصالح</h2>
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="grid gap-3 border-y border-border py-4 sm:grid-cols-2">
      {data.canEvaluate && <PersonSelect people={data.people} value={f.person_key} onChange={(v) => setF({ ...f, person_key: v })} />}
      <label className="text-sm">التاريخ<input type="date" aria-label="تاريخ الإفصاح" className={input} required value={f.disclosure_date} onChange={(e) => setF({ ...f, disclosure_date: e.target.value })} /></label>
      <label className="text-sm">نوع التعارض<select aria-label="نوع التعارض" className={input} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="actual">فعلي</option><option value="potential">محتمل</option></select></label>
      <label className="text-sm sm:col-span-2">وصف التعارض<textarea aria-label="وصف التعارض" required className={input} rows={3} maxLength={5000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
      {data.canEvaluate && <label className="text-sm sm:col-span-2">قرار الرئيس المباشر<textarea aria-label="قرار الرئيس المباشر للإفصاح الجديد" className={input} maxLength={5000} value={f.decision} onChange={(e) => setF({ ...f, decision: e.target.value })} /></label>}
      <Button type="submit" disabled={busy} className="justify-self-start"><Save className="h-4 w-4" />تقديم الإفصاح</Button>
    </form>
    {data.disclosures.map((r) => <article key={r.id} className="rounded-lg border border-border bg-card p-4"><div className="flex flex-wrap justify-between gap-2"><b>{data.people.find((p) => p.person_key === r.person_key)?.full_name ?? "منسوب سابق"}</b><span className="text-sm">{r.kind === "actual" ? "فعلي" : "محتمل"} · {dateLabel(r.disclosure_date)}</span></div><p className="mt-2 whitespace-pre-wrap break-words text-sm">{r.description}</p><p className="mt-1 text-xs text-muted-foreground">قدّمه: {r.recorder_name}</p>
      {data.canEvaluate ? <div className="mt-3"><label className="text-sm">قرار الرئيس المباشر<textarea aria-label={`قرار الإفصاح ${r.id}`} maxLength={5000} className={input} value={decisions[r.id] ?? r.decision} onChange={(e) => setDecisions({ ...decisions, [r.id]: e.target.value })} /></label><Button size="sm" className="mt-2" disabled={busy || decisions[r.id] === undefined} onClick={() => void saveDecision(r.id, r.updated_at)}><Save className="h-4 w-4" />حفظ القرار</Button></div> : <p className="mt-3 text-sm"><b>قرار الرئيس المباشر:</b> {r.decision || "بانتظار قرار الإدارة"}</p>}
    </article>)}{!data.disclosures.length && <Empty text="لا توجد إفصاحات مسجلة" />}
  </section>;
}

function MyResults({ data, refresh }: Props) {
  const [busy, setBusy] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const me = data.people[0];
  if (!me) return <Empty text="لم يتم ربط حسابك بسجل موظف، تواصل مع إدارة المدرسة" />;
  const results = data.evaluations.filter((r) => r.completed).sort((a, b) => b.month.localeCompare(a.month));
  const acknowledgment = data.acknowledgments.find((a) => a.person_key === me.person_key);
  async function acknowledge() {
    if (!me || !agreed) return;
    setBusy(true); const r = await supabase.from("conduct_acknowledgments").insert({ person_key: me.person_key, ack_date: conductToday() }); setBusy(false);
    if (r.error) { toast.error(r.error.code === "23505" ? "إقرارك مسجل مسبقاً" : "تعذر حفظ الإقرار"); return; } toast.success("تم الحفظ"); await refresh();
  }
  return <section className="space-y-6"><h2 className="font-display text-xl">نتائجي — {me.full_name}</h2>
    {results.some((r) => r.percentage !== null) && <div><h3 className="mb-3 font-bold">تطور نسبة الالتزام</h3><div className="h-56 w-full" dir="ltr"><ResponsiveContainer width="100%" height="100%"><LineChart data={[...results].reverse()} margin={{ top: 10, right: 20, bottom: 5, left: 0 }}><XAxis dataKey="month" /><YAxis domain={[0, 100]} /><Tooltip formatter={(value: number) => [percent(value), "الالتزام"]} /><Line dataKey="percentage" type="monotone" stroke="var(--primary)" strokeWidth={2} dot={{ r: 4 }} connectNulls={false} /></LineChart></ResponsiveContainer></div></div>}
    {results.map((r) => <details key={r.id} className="border-y border-border py-4"><summary className="cursor-pointer text-sm"><b>{r.month}</b> · {percent(r.percentage)} · <Level value={r.percentage} /></summary><div className="mt-4 divide-y divide-border">{CONDUCT_ITEMS.map((it) => <div key={it.id} className="py-3 text-sm"><p className="font-medium">{it.text}</p><p className="mt-1 text-primary">{r.items[it.id]?.s !== undefined ? SCORE_LABELS[r.items[it.id]?.s ?? "na"] : "—"}{r.items[it.id]?.v && " · تم التحقق"}</p>{r.items[it.id]?.n && <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{r.items[it.id]?.n}</p>}</div>)}</div><p className="mt-4 whitespace-pre-wrap break-words text-sm"><b>التوصيات والإجراء المتخذ:</b> {r.recommendations || "لا توجد توصيات"}</p></details>)}
    {!results.length && <Empty text="لا توجد تقييمات مكتملة لك حتى الآن" />}
    <section className="space-y-3 border-y border-border py-5"><h2 className="font-display text-xl">إقرار الاطلاع والتعهد</h2>{acknowledgment ? <p className="text-success">تم الإقرار بالاطلاع بتاريخ {dateLabel(acknowledgment.ack_date)}</p> : <><details><summary className="cursor-pointer text-sm font-medium text-primary">بنود السلوك المهني والوظيفي</summary><ol className="mt-3 list-inside list-decimal space-y-2 text-sm">{CONDUCT_ITEMS.map((it) => <li key={it.id}>{it.text}</li>)}</ol></details><label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />أقر بالاطلاع على بنود السلوك المهني والوظيفي وأتعهد بالالتزام بها.</label><Button disabled={busy || !agreed} onClick={() => void acknowledge()}><FileCheck className="h-4 w-4" />أقر بالاطلاع</Button></>}</section>
    <Disclosures data={data} refresh={refresh} />
  </section>;
}