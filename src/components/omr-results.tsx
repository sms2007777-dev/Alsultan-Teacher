import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { FileSpreadsheet, Pencil, Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { essayTotal, type EssayItem, type EssayPageMap, type ExamPart } from "@/lib/omr-layout";
import { omrPageResult } from "@/lib/omr-page-results";

type Answer = { partIndex: number; localIndex: number; answer: number | null; state: string; confidence?: number; fills?: number[] };
type EssayAnswer = { index: number; number: string | null; subject: string | null; score: number; maximum: number; state: string; tens: number; units: number; half: boolean };
type Score = { subject: string; score: number; maximum: number };
type Scan = { id: string; student_id: string; page_index: number; answers: Answer[]; scores: Score[]; status: string; reviewed_at: string | null; kind: string };
export type ResultsExam = { id: string; title: string; grade: string; section: string; option_count: number; restart_numbering: boolean; essay_page_map: EssayPageMap };

const fmt = (n: number) => Number(n.toFixed(2)).toString();
const statusLabel: Record<string, string> = { read: "مصححة", review: "تحتاج مراجعة", reviewed: "روجعت يدويًا" };
const essayMarks = (s: Scan): EssayAnswer[] => (s.kind === "essay" ? (s.answers as unknown as EssayAnswer[]) : []);
const essayGrade = (m: { tens: number; units: number; half: boolean }) => (Number(m.tens) || 0) * 10 + (Number(m.units) || 0) + (m.half ? 0.5 : 0);

/** Phase 3: saved scan results — per-student totals, manual review/edit, delete, Excel and PDF grade sheet. */
export function OmrResults({ exam, parts, essays, roster, refreshKey, onChanged }: { exam: ResultsExam; parts: ExamPart[]; essays: EssayItem[]; roster: Map<string, string>; refreshKey: number; onChanged: () => void }) {
  const [scans, setScans] = useState<Scan[]>([]); const [editing, setEditing] = useState<Scan | null>(null); const [draft, setDraft] = useState<Answer[]>([]); const [essayDraft, setEssayDraft] = useState<EssayAnswer[]>([]); const [busy, setBusy] = useState(false); const [printing, setPrinting] = useState(false);
  const load = useCallback(async () => { const { data, error } = await supabase.from("omr_scans").select("id,student_id,page_index,answers,scores,status,reviewed_at,kind").eq("exam_id", exam.id); if (error) { toast.error("تعذر تحميل النتائج."); return; } setScans((data ?? []) as unknown as Scan[]); }, [exam.id]);
  useEffect(() => { void load(); }, [load, refreshKey]);
  const offsets = useMemo(() => parts.reduce<number[]>((a, p, i) => [...a, i ? a[i - 1]! + parts[i - 1]!.question_count : 0], []), [parts]);
  const qNum = (a: Answer) => a.localIndex + 1 + (exam.restart_numbering ? 0 : offsets[a.partIndex] ?? 0);
  const essayMax = useMemo(() => essayTotal(essays), [essays]);
  const rows = useMemo(() => [...roster.entries()].map(([id, name]) => {
    const own = scans.filter((s) => s.student_id === id).sort((a, b) => a.page_index - b.page_index);
    return { id, name, ...omrPageResult(own, parts, essays, exam.option_count, exam.restart_numbering, exam.essay_page_map), own };
  }).sort((a, b) => a.name.localeCompare(b.name, "ar")), [roster, scans, parts, essays, exam]);
  const graded = rows.filter((r) => r.own.length);

  function open(s: Scan) {
    setEditing(s);
    if (s.kind === "essay") {
      const blocks = exam.essay_page_map.essayPages.find((p) => p.pageIndex === s.page_index)?.blocks;
      const marks = essayMarks(s);
      if (!blocks || marks.length !== blocks.length || blocks.some((b) => marks.filter((m) => m.index === b.index).length !== 1)) { toast.error("أسئلة المراجعة غير مطابقة لهذه الصفحة؛ أعد قراءة الصفحة دون تغيير الأخرى."); setEditing(null); return; }
      setEssayDraft(marks.map((m) => ({ ...m })));
    }
    else setDraft(s.answers.map((a) => ({ ...a, ...(a.state === "marked" ? {} : { state: "blank", answer: null }) })));
  }
  async function saveEdit() {
    if (!editing) return; setBusy(true);
    const { error } = editing.kind === "essay"
      ? await supabase.rpc("omr_review_essay_scan", { _scan: editing.id, _marks: essayDraft.map(({ index, tens, units, half, state }) => ({ index, tens, units, half, state })), _expected: editing.reviewed_at as string })
      : await supabase.rpc("omr_review_scan", { _scan: editing.id, _answers: draft.map(({ partIndex, localIndex, answer, state }) => ({ partIndex, localIndex, answer, state })), _expected: editing.reviewed_at as string });
    setBusy(false); if (error) { toast.error(error.message || "تعذر الحفظ."); return; } toast.success("حُفظت المراجعة وأُعيد حساب الدرجة."); setEditing(null); await load(); onChanged();
  }
  async function remove(s: Scan, name: string) {
    if (!window.confirm(`حذف ${s.kind === "essay" ? `صفحة المقالي ${s.page_index + 1} للطالب ${name}` : `ورقة ${name} (صفحة ${s.page_index + 1})`}؟ ستحتاج إلى إعادة تصويرها.`)) return;
    const { data, error } = await supabase.rpc("omr_delete_scan", { _scan: s.id }); if (error) { toast.error("تعذر الحذف."); return; }
    if (data) await supabase.storage.from("omr-sheets").remove([data]); toast.success("حُذفت الورقة."); await load(); onChanged();
  }
  async function excel() {
    const XLSX = await import("xlsx");
    const aoa = [["م", "اسم الطالب", ...parts.map((p, i) => `${p.subject} (${fmt(rows[0]?.max[i] ?? 0)})`), ...(essays.length ? [`المقالي (${fmt(essayMax)})`] : []), `المجموع المرصود (${fmt(rows[0]?.maxTotal ?? 0)})`, "النسبة", "الحالة"],
      ...rows.map((r, i) => [i + 1, r.name, ...r.subj.map((v, j) => r.subjPresent[j] ? v : ""), ...(essays.length ? [r.essayPresent ? r.essay : ""] : []), r.own.length ? r.total : "", r.percentage !== null ? `${fmt(r.percentage)}%` : "", r.status])];
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = [{ wch: 5 }, { wch: 32 }, ...parts.map(() => ({ wch: 14 })), ...(essays.length ? [{ wch: 14 }] : []), { wch: 12 }, { wch: 10 }, { wch: 14 }]; (ws as { "!views"?: unknown })["!views"] = [{ RTL: true }];
    const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] }; XLSX.utils.book_append_sheet(wb, ws, "كشف الدرجات"); XLSX.writeFile(wb, `كشف درجات ${exam.title}.xlsx`);
  }
  function print() { setPrinting(true); setTimeout(() => { void printPage().finally(() => setPrinting(false)); }, 300); }

  const sheet = <div className="omr-results-print" dir="rtl" data-school-stamp-target><PrintHeader title={`كشف درجات ${exam.title}`} sub={`${exam.grade}${exam.section ? ` / ${exam.section}` : ""}`} />
    <table><thead><tr><th>م</th><th>اسم الطالب</th>{parts.map((p, i) => <th key={i}>{p.subject}<br />({fmt(rows[0]?.max[i] ?? 0)})</th>)}{essays.length && <th>المقالي<br />({fmt(essayMax)})</th>}<th>المجموع المرصود<br />({fmt(rows[0]?.maxTotal ?? 0)})</th><th>النسبة</th></tr></thead>
      <tbody>{rows.map((r, i) => <tr key={r.id}><td>{i + 1}</td><td className="name">{r.name}</td>{r.subj.map((v, j) => <td key={j}>{r.subjPresent[j] ? fmt(v) : "—"}</td>)}{essays.length && <td>{r.essayPresent ? fmt(r.essay) : "—"}</td>}<td><b>{r.own.length ? fmt(r.total) : "—"}</b></td><td>{r.percentage !== null ? `${fmt(r.percentage)}%` : r.status}</td></tr>)}</tbody></table></div>;

  return <section className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">النتائج وكشف الدرجات</h2><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => void excel()} disabled={!graded.length}><FileSpreadsheet />Excel</Button><Button variant="outline" onClick={print} disabled={!graded.length}><Printer />طباعة / PDF</Button></div></div>
    <p className="text-sm text-muted-foreground">اكتمل تصحيح {rows.filter((r) => r.complete).length} من {rows.length} · غير مكتمل {graded.filter((r) => r.missing.length).length} · تحتاج مراجعة {rows.filter((r) => r.review).length}. المجموع المرصود مؤقت حتى اكتمال جميع الصفحات ومراجعتها.</p>
    <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead><tr className="border-b border-border text-start"><th className="p-2 text-start">الطالب</th>{parts.map((p, i) => <th key={i} className="p-2">{p.subject}</th>)}{essays.length && <th className="p-2">المقالي</th>}<th className="p-2">المجموع المرصود</th><th className="p-2">الأوراق</th></tr></thead>
      <tbody>{graded.map((r) => <tr key={r.id} className="border-b border-border align-top"><td className="p-2 font-bold">{r.name}</td>{r.subj.map((v, j) => <td key={j} className="p-2 text-center">{r.subjPresent[j] ? fmt(v) : "—"} / {fmt(r.max[j] ?? 0)}</td>)}{essays.length && <td className="p-2 text-center">{r.essayPresent ? fmt(r.essay) : "—"} / {fmt(essayMax)}</td>}<td className="p-2 text-center font-bold">{fmt(r.total)} / {fmt(r.maxTotal)}<span className="block text-xs font-normal text-muted-foreground">{r.status}</span></td>
        <td className="p-2"><div className="flex flex-col gap-1">{r.own.map((s) => <div key={s.id} className="flex flex-wrap items-center gap-1"><span className={s.status === "review" ? "text-warning" : "text-success"}>{s.kind === "essay" ? `مقالي ص${s.page_index + 1}` : `ص${s.page_index + 1}`} · {statusLabel[s.status] ?? s.status}</span><Button size="sm" variant="outline" onClick={() => open(s)} aria-label={`تعديل ورقة ${r.name} صفحة ${s.page_index + 1}`}><Pencil />تعديل</Button><Button size="sm" variant="outline" onClick={() => void remove(s, r.name)} aria-label={`حذف ورقة ${r.name} صفحة ${s.page_index + 1}`}><Trash2 />حذف</Button></div>)}</div></td></tr>)}</tbody></table>
      {!graded.length && <p className="p-3 text-sm text-muted-foreground">لا توجد أوراق مصححة بعد.</p>}</div>
    {editing && editing.kind === "essay" && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-3" role="dialog" aria-label="مراجعة درجة المقالي"><div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-card p-4">
      <h3 className="mb-1 text-lg font-bold">مراجعة درجة المقالي · {roster.get(editing.student_id)} · صفحة {editing.page_index + 1}</h3>
      <p className="mb-3 text-sm text-muted-foreground">اكتب الدرجة التي وضعها المصحح في الورقة: خانة العشرات ثم خانة الآحاد، مع نصف درجة إن وُجد. تُحسب الدرجة من هذه الخانات. أكد الدرجة من الورقة لكل سؤال غير واضح؛ لا تُسجل درجات للصفحات الأخرى.</p>
      <div className="grid gap-2">{essayDraft.map((m, idx) => { const q = essays[m.index]; return <div key={m.index} className={`flex flex-wrap items-center gap-3 rounded-lg border p-2 text-sm ${m.state === "marked" ? "border-border" : "border-warning bg-warning/10"}`}>
        <span className="w-24 font-bold">س{q?.number ?? m.index + 1}</span>
        <label className="flex items-center gap-1">عشرات<select aria-label={`عشرات السؤال ${m.index + 1}`} className="rounded border border-input bg-background px-2 py-1" value={m.tens} onChange={(e) => setEssayDraft((d) => d.map((x, j) => j === idx ? { ...x, tens: Number(e.target.value) } : x))}>{Array.from({ length: 10 }, (_, o) => <option key={o} value={o}>{o}</option>)}</select></label>
        <label className="flex items-center gap-1">آحاد<select aria-label={`آحاد السؤال ${m.index + 1}`} className="rounded border border-input bg-background px-2 py-1" value={m.units} onChange={(e) => setEssayDraft((d) => d.map((x, j) => j === idx ? { ...x, units: Number(e.target.value) } : x))}>{Array.from({ length: 10 }, (_, o) => <option key={o} value={o}>{o}</option>)}</select></label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={m.half} onChange={(e) => setEssayDraft((d) => d.map((x, j) => j === idx ? { ...x, half: e.target.checked } : x))} />نصف درجة</label>
        <span className="text-muted-foreground">{fmt(essayGrade(m))} / {fmt(Number(q?.points ?? m.maximum) || 0)}</span>
        <label className="flex items-center gap-1"><input type="checkbox" checked={m.state === "marked"} onChange={(e) => setEssayDraft((d) => d.map((x, j) => j === idx ? { ...x, state: e.target.checked ? "marked" : "uncertain" } : x))} />تأكيد الدرجة من الورقة</label>
      </div>; })}</div>
      <div className="mt-4 flex gap-2"><Button onClick={() => void saveEdit()} disabled={busy}>حفظ وإعادة التصحيح</Button><Button variant="outline" onClick={() => setEditing(null)}>إلغاء</Button></div></div></div>}
    {editing && editing.kind !== "essay" && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-3" role="dialog" aria-label="مراجعة الإجابات"><div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-card p-4">
      <h3 className="mb-1 text-lg font-bold">مراجعة إجابات {roster.get(editing.student_id)} · صفحة {editing.page_index + 1}</h3><p className="mb-3 text-sm text-muted-foreground">الأسئلة المظللة بالأصفر كانت غير واضحة أو مزدوجة؛ اختر الإجابة الموجودة في الورقة أو اتركها فارغة.</p>
      <div className="grid gap-2 sm:grid-cols-2">{draft.map((a, idx) => { const orig = editing.answers[idx]; const flag = orig && (orig.state === "multiple" || orig.state === "uncertain"); return <label key={`${a.partIndex}-${a.localIndex}`} className={`flex items-center justify-between gap-2 rounded-lg border p-2 text-sm ${flag ? "border-warning bg-warning/10" : "border-border"}`}><span>{parts[a.partIndex]?.subject} {qNum(a)}</span><select aria-label={`إجابة ${parts[a.partIndex]?.subject} ${qNum(a)}`} className="rounded border border-input bg-background px-2 py-1" value={a.answer ?? ""} onChange={(e) => { const v = e.target.value; setDraft((d) => d.map((x, j) => j === idx ? { ...x, answer: v === "" ? null : Number(v), state: v === "" ? "blank" : "marked" } : x)); }}><option value="">فارغة</option>{Array.from({ length: exam.option_count }, (_, o) => <option key={o} value={o}>{"ABCDE"[o]}</option>)}</select></label>; })}</div>
      <div className="mt-4 flex gap-2"><Button onClick={() => void saveEdit()} disabled={busy}>حفظ وإعادة التصحيح</Button><Button variant="outline" onClick={() => setEditing(null)}>إلغاء</Button></div></div></div>}
    {printing && createPortal(<><style>{`@media print{@page{size:A4 portrait;margin:10mm}body>*:not(.omr-results-wrap){display:none!important}}.omr-results-wrap{position:fixed;inset:0;z-index:60;overflow:auto;background:#fff;color:#000;padding:8mm}@media print{.omr-results-wrap{position:static;padding:0;overflow:visible}}.omr-results-print table{width:100%;border-collapse:collapse;font-size:11pt;margin-top:4mm}.omr-results-print th,.omr-results-print td{border:1px solid #333;padding:2mm;text-align:center}.omr-results-print th{background:#eef}.omr-results-print td.name{text-align:right}.omr-results-print tr{break-inside:avoid}`}</style><div className="omr-results-wrap">{sheet}</div></>, document.body)}
  </section>;
}
