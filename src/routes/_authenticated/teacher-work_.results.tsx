import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { ArrowRight, BrainCircuit, Check, FileUp, Loader2, Plus, Printer, Save, Settings2, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { ar, normName, pdfToImages } from "@/lib/schedule-utils";
import { analyzeResults, extractResults, type EnrichRow, type PlanRow, type ResultsAI } from "@/lib/results-ai.functions";

export const Route = createFileRoute("/_authenticated/teacher-work_/results")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "تحليل النتائج | منصة السلطان الذكية" },
      { name: "description", content: "تحليل نتائج الطلاب وتصنيفهم وبناء خطط علاجية وإثرائية ومتابعة أثرها." },
      { property: "og:title", content: "تحليل النتائج | منصة السلطان الذكية" },
      { property: "og:description", content: "تشخيص النتائج وخطط علاجية وإثرائية وتقرير قابل للطباعة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResultsPage,
});

type Student = { name: string; score: number | null; unclear?: boolean };
type Th = { struggling: number; low: number; mid: number };
type Analysis = {
  id?: string; title: string; plan_title: string; subject: string; grade: string; section: string; exam_type: string;
  exam_date: string | null; max_score: number; target_pct: number; thresholds: Th; students: Student[]; ai: ResultsAI | null; baseline_id: string | null; created_at?: string;
};
const blank = (): Analysis => ({ title: "", plan_title: "", subject: "", grade: "", section: "", exam_type: "", exam_date: null, max_score: 100, target_pct: 80, thresholds: { struggling: 50, low: 65, mid: 85 }, students: [], ai: null, baseline_id: null });

const LEVELS = [
  { key: "struggling", label: "متعثرون", tone: "bg-destructive/10 text-destructive border-destructive/30" },
  { key: "low", label: "منخفضو التحصيل", tone: "bg-amber-500/10 text-amber-700 border-amber-500/30" },
  { key: "mid", label: "متوسطو التحصيل", tone: "bg-primary/10 text-primary border-primary/30" },
  { key: "high", label: "متميزون", tone: "bg-emerald-500/10 text-emerald-700 border-emerald-500/30" },
] as const;
type LevelKey = (typeof LEVELS)[number]["key"];
const r1 = (n: number) => Math.round(n * 10) / 10;
const pct = (s: number, max: number) => (max > 0 ? (s / max) * 100 : 0);
function levelOf(p: number, t: Th): LevelKey { return p < t.struggling ? "struggling" : p < t.low ? "low" : p < t.mid ? "mid" : "high"; }
function criteria(t: Th) {
  return { struggling: `أقل من ${ar(t.struggling)}٪`, low: `من ${ar(t.struggling)}٪ إلى أقل من ${ar(t.low)}٪`, mid: `من ${ar(t.low)}٪ إلى أقل من ${ar(t.mid)}٪`, high: `${ar(t.mid)}٪ فأعلى` } as Record<LevelKey, string>;
}
function stats(a: Analysis) {
  const v = a.students.filter((s) => s.name.trim() && typeof s.score === "number") as { name: string; score: number }[];
  const n = v.length;
  const scores = v.map((s) => s.score);
  const avg = n ? scores.reduce((x, y) => x + y, 0) / n : 0;
  const avgPct = pct(avg, a.max_score);
  const groups: Record<LevelKey, { name: string; score: number }[]> = { struggling: [], low: [], mid: [], high: [] };
  v.forEach((s) => groups[levelOf(pct(s.score, a.max_score), a.thresholds)].push(s));
  const pass = v.filter((s) => pct(s.score, a.max_score) >= a.thresholds.struggling).length;
  const mastery = v.filter((s) => pct(s.score, a.max_score) >= a.target_pct).length;
  return { n, max: n ? Math.max(...scores) : 0, min: n ? Math.min(...scores) : 0, avg, avgPct, passPct: n ? (pass / n) * 100 : 0, masteryPct: n ? (mastery / n) * 100 : 0, gap: a.target_pct - avgPct, groups, valid: v };
}

async function readFile(file: File, extract: (p: { data: { images: string[]; text: string } }) => Promise<{ max: number | null; students: Student[] }>) {
  if (/\.(xlsx|xls|csv)$/i.test(file.name)) {
    const wb = XLSX.read(await file.arrayBuffer());
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0] ?? ""]!, { header: 1, blankrows: false });
    const width = Math.max(0, ...rows.map((r) => r.length));
    let nameCol = -1, scoreCol = -1, best = 0, bestN = 0;
    for (let c = 0; c < width; c++) {
      const vals = rows.map((r) => r[c]);
      const txt = vals.filter((x) => typeof x === "string" && /[\u0600-\u06FFa-zA-Z]{2,}/.test(x) && x.trim().split(/\s+/).length >= 2).length;
      const num = vals.filter((x) => typeof x === "number" || (typeof x === "string" && /^\s*\d+(\.\d+)?\s*$/.test(x))).length;
      if (txt > best) { best = txt; nameCol = c; }
      if (num > bestN && c !== nameCol) { bestN = num; scoreCol = c; }
    }
    if (nameCol >= 0 && scoreCol >= 0 && best >= 2) {
      const students = rows.map((r) => ({ name: String(r[nameCol] ?? "").trim(), raw: r[scoreCol] }))
        .filter((r) => r.name && /[\u0600-\u06FFa-zA-Z]/.test(r.name) && r.name.split(/\s+/).length >= 2)
        .map((r) => { const s = r.raw === "" || r.raw == null ? null : Number(r.raw); return { name: r.name, score: s != null && !isNaN(s) ? s : null, unclear: s == null || isNaN(s) }; });
      if (students.length) return { max: null, students };
    }
    return extract({ data: { images: [], text: rows.map((r) => r.join(" | ")).join("\n").slice(0, 150_000) } });
  }
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await import("pdfjs-dist");
    const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    pdfjs.GlobalWorkerOptions.workerSrc = worker;
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    let text = "";
    for (let i = 1; i <= Math.min(doc.numPages, 12); i++) {
      const c = await (await doc.getPage(i)).getTextContent();
      text += c.items.map((it: any) => it.str).join(" ") + "\n";
    }
    if (text.replace(/\s/g, "").length > 80) return extract({ data: { images: [], text: text.slice(0, 150_000) } });
    return extract({ data: { images: await pdfToImages(file, 8), text: "" } });
  }
  throw new Error("الصيغة غير مدعومة: ارفع Excel أو PDF");
}

function ResultsPage() {
  const [list, setList] = useState<Analysis[]>([]);
  const [cur, setCur] = useState<Analysis | null>(null);
  const [busy, setBusy] = useState("");
  const [showTh, setShowTh] = useState(false);
  const extract = useServerFn(extractResults);
  const analyze = useServerFn(analyzeResults);

  const load = async () => {
    const { data } = await supabase.from("result_analyses").select("*").order("created_at", { ascending: false }).limit(300);
    setList((data ?? []).map((d: any) => ({ ...d, max_score: Number(d.max_score), target_pct: Number(d.target_pct) })));
  };
  useEffect(() => { void load(); }, []);

  const st = useMemo(() => (cur ? stats(cur) : null), [cur]);
  const base = useMemo(() => (cur?.baseline_id ? list.find((x) => x.id === cur.baseline_id) ?? null : null), [cur, list]);
  const cmp = useMemo(() => {
    if (!cur || !base || !st) return null;
    const bs = stats(base);
    const bm = new Map(bs.valid.map((s) => [normName(s.name), pct(s.score, base.max_score)]));
    const rows = st.valid.flatMap((s) => { const b = bm.get(normName(s.name)); if (b == null) return []; const n = pct(s.score, cur.max_score); return [{ name: s.name, before: b, after: n, diff: n - b, level: levelOf(n, cur.thresholds) }]; });
    const improved = rows.filter((r) => r.diff > 0);
    const need = rows.filter((r) => r.level === "struggling" || r.level === "low");
    const success = rows.length ? (improved.length / rows.length) * 100 : 0;
    return { before: bs.avgPct, after: st.avgPct, delta: st.avgPct - bs.avgPct, rows, improved, need, success };
  }, [cur, base, st]);

  const set = (p: Partial<Analysis>) => setCur((c) => (c ? { ...c, ...p } : c));
  const setStudent = (i: number, p: Partial<Student>) => set({ students: cur!.students.map((s, j) => (j === i ? { ...s, ...p, unclear: false } : s)) });

  const onFile = async (f?: File) => {
    if (!f || !cur) return;
    setBusy("file");
    try {
      const r = await readFile(f, extract as any);
      set({ students: r.students, ...(r.max ? { max_score: r.max } : {}) });
      const u = r.students.filter((s) => s.unclear).length;
      toast.success(`استُخرج ${ar(r.students.length)} طالبًا${u ? ` — راجع ${ar(u)} درجة غير واضحة (مظللة)` : ""}`);
    } catch (e: any) { toast.error(e?.message ?? "تعذّر قراءة الملف"); }
    setBusy("");
  };

  const runAI = async () => {
    if (!cur || !st || !st.n) { toast.error("أدخل الدرجات أولًا"); return; }
    const c = criteria(cur.thresholds);
    const lines = [
      `المادة: ${cur.subject || "—"}، الصف: ${cur.grade} ${cur.section}، نوع الاختبار: ${cur.exam_type || "—"}، الدرجة الكلية: ${cur.max_score}، النسبة المستهدفة: ${cur.target_pct}%`,
      `عدد الطلاب ${st.n}، المتوسط ${r1(st.avg)} (${r1(st.avgPct)}%)، أعلى ${st.max}، أدنى ${st.min}، نسبة النجاح ${r1(st.passPct)}%، نسبة الإتقان ${r1(st.masteryPct)}%، الفجوة عن المستهدف ${r1(st.gap)} نقطة مئوية.`,
      ...LEVELS.map((l) => `${l.label} (${c[l.key]}): ${st.groups[l.key].length}`),
      cmp ? `مقارنة بالتحليل السابق: المتوسط من ${r1(cmp.before)}% إلى ${r1(cmp.after)}%، تحسن ${cmp.improved.length} من ${cmp.rows.length}.` : "",
    ].join("\n");
    setBusy("ai");
    try { set({ ai: await analyze({ data: { summary: lines } }) }); toast.success("تم توليد التشخيص والخطط"); }
    catch (e: any) { toast.error(e?.message ?? "تعذّر التحليل"); }
    setBusy("");
  };

  const save = async () => {
    if (!cur) return;
    if (!cur.title.trim()) { toast.error("اكتب عنوان التحليل"); return; }
    setBusy("save");
    const { id, created_at, ...row } = cur as any;
    const q = id ? supabase.from("result_analyses").update(row as never).eq("id", id).select().single() : supabase.from("result_analyses").insert(row as never).select().single();
    const { data, error } = await q;
    setBusy("");
    if (error) { toast.error("تعذّر الحفظ"); return; }
    toast.success("تم الحفظ");
    set({ id: (data as any).id });
    void load();
  };

  const del = async (id: string) => {
    if (!confirm("حذف هذا التحليل؟")) return;
    await supabase.from("result_analyses").delete().eq("id", id);
    void load();
  };

  const navBtn = "grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold";
  const inp = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm";
  const card = "rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5";

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <style>{`@media print{@page{size:A4 portrait;margin:10mm}body{-webkit-print-color-adjust:exact;print-color-adjust:exact;background:#fff!important}.no-print{display:none!important}.print-only{display:block!important}.ra-print{padding:0!important;max-width:none!important}.ra-print section{break-inside:avoid;box-shadow:none!important}table{font-size:10.5px}tr{break-inside:avoid}textarea,input{border:none!important;resize:none}}.print-only{display:none}`}</style>
      <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-8">
          {cur ? <button className={navBtn} onClick={() => setCur(null)} aria-label="رجوع"><ArrowRight className="h-5 w-5" /></button>
            : <Link to="/teacher-work" className={navBtn} aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>}
          <div className="text-sm text-muted-foreground">أعمال المعلم <span className="mx-1">/</span> <span className="font-medium text-foreground">تحليل النتائج</span></div>
        </div>
      </header>

      <main className="ra-print mx-auto max-w-6xl space-y-5 px-4 pb-16 pt-6 sm:px-8">
        {!cur ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h1 className="text-2xl font-extrabold text-primary">تحليل النتائج</h1><p className="text-sm text-muted-foreground">حوّل نتائج الطلاب إلى تشخيص وخطط علاجية وإثرائية قابلة للمتابعة.</p></div>
              <button onClick={() => setCur(blank())} className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 font-bold text-primary-foreground"><Plus className="h-4 w-4" /> تحليل جديد</button>
            </div>
            {!list.length ? <p className={`${card} text-center text-sm text-muted-foreground`}>لا توجد تحليلات محفوظة بعد.</p> : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((a) => { const s = stats(a); return (
                  <div key={a.id} className={`${card} cursor-pointer transition hover:border-gold`} onClick={() => setCur(a)}>
                    <div className="flex items-start justify-between gap-2">
                      <div><b className="text-primary">{a.title}</b><p className="text-xs text-muted-foreground">{a.subject} · {a.grade} {a.section} · {a.exam_type}</p></div>
                      <button onClick={(e) => { e.stopPropagation(); void del(a.id!); }} className="text-muted-foreground hover:text-destructive" aria-label="حذف"><Trash2 className="h-4 w-4" /></button>
                    </div>
                    <div className="mt-3 flex gap-3 text-xs"><span>الطلاب {ar(s.n)}</span><span>المتوسط {ar(r1(s.avgPct))}٪</span><span>النجاح {ar(r1(s.passPct))}٪</span></div>
                  </div>
                ); })}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="print-only"><PrintHeader title={cur.title || "تقرير تحليل النتائج"} sub={cur.plan_title} /></div>

            <section className={card}>
              <h2 className="mb-3 font-extrabold text-primary">بيانات التحليل</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {([["title", "عنوان التحليل"], ["plan_title", "عنوان الخطة"], ["subject", "المادة"], ["exam_type", "نوع الاختبار"], ["grade", "الصف"], ["section", "الفصل"]] as const).map(([k, l]) => (
                  <label key={k} className="text-xs font-bold text-muted-foreground">{l}<input className={inp} value={(cur as any)[k]} onChange={(e) => set({ [k]: e.target.value } as any)} /></label>
                ))}
                <label className="text-xs font-bold text-muted-foreground">تاريخ الاختبار<input type="date" className={inp} value={cur.exam_date ?? ""} onChange={(e) => set({ exam_date: e.target.value || null })} /></label>
                <label className="text-xs font-bold text-muted-foreground">الدرجة الكلية (من كم)
                  <div className="flex gap-1"><input type="number" min={1} className={inp} value={cur.max_score} onChange={(e) => set({ max_score: Number(e.target.value) || 0 })} />
                    <span className="no-print flex gap-1">{[20, 30, 40, 100].map((m) => <button key={m} onClick={() => set({ max_score: m })} className={`h-10 rounded-lg border px-2 text-xs ${cur.max_score === m ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{ar(m)}</button>)}</span></div>
                </label>
                <label className="text-xs font-bold text-muted-foreground">مقارنة بتحليل سابق
                  <select className={inp} value={cur.baseline_id ?? ""} onChange={(e) => set({ baseline_id: e.target.value || null })}>
                    <option value="">— بدون —</option>
                    {list.filter((x) => x.id !== cur.id).map((x) => <option key={x.id} value={x.id}>{x.title} {x.exam_date ? `(${x.exam_date})` : ""}</option>)}
                  </select>
                </label>
              </div>
              <div className="no-print mt-3">
                <button onClick={() => setShowTh((v) => !v)} className="inline-flex items-center gap-1.5 text-sm font-bold text-primary"><Settings2 className="h-4 w-4" /> إعدادات التحليل (حدود المستويات)</button>
                {showTh && (
                  <div className="mt-2 grid gap-3 rounded-xl border border-border bg-muted/40 p-3 sm:grid-cols-4">
                    {([["struggling", "حد المتعثر/النجاح ٪"], ["low", "حد منخفض التحصيل ٪"], ["mid", "حد التميز ٪"]] as const).map(([k, l]) => (
                      <label key={k} className="text-xs font-bold">{l}<input type="number" className={inp} value={cur.thresholds[k]} onChange={(e) => set({ thresholds: { ...cur.thresholds, [k]: Number(e.target.value) || 0 } })} /></label>
                    ))}
                    <label className="text-xs font-bold">النسبة المستهدفة (الإتقان) ٪<input type="number" className={inp} value={cur.target_pct} onChange={(e) => set({ target_pct: Number(e.target.value) || 0 })} /></label>
                  </div>
                )}
              </div>
            </section>

            <section className={`${card} no-print`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-extrabold text-primary">الطلاب والدرجات ({ar(cur.students.length)})</h2>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-primary px-3 text-sm font-bold text-primary">
                    {busy === "file" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} رفع Excel أو PDF
                    <input type="file" hidden accept=".xlsx,.xls,.csv,.pdf" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  <button onClick={() => set({ students: [...cur.students, { name: "", score: null }] })} className="inline-flex h-10 items-center gap-1 rounded-lg border border-border px-3 text-sm"><Plus className="h-4 w-4" /> طالب</button>
                </div>
              </div>
              {cur.students.some((s) => s.unclear) && <p className="mb-2 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-700">راجع الصفوف المظللة: درجات غير واضحة أو مفقودة قبل اعتماد التحليل.</p>}
              <div className="max-h-[420px] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-card"><tr className="text-muted-foreground"><th className="w-10 p-1">#</th><th className="p-1 text-start">اسم الطالب</th><th className="w-28 p-1">الدرجة</th><th className="w-24 p-1">النسبة</th><th className="w-10" /></tr></thead>
                  <tbody>{cur.students.map((s, i) => (
                    <tr key={i} className={s.unclear || (s.score != null && s.score > cur.max_score) ? "bg-amber-500/10" : ""}>
                      <td className="p-1 text-center">{ar(i + 1)}</td>
                      <td className="p-1"><input className={inp} value={s.name} onChange={(e) => setStudent(i, { name: e.target.value })} /></td>
                      <td className="p-1"><input type="number" className={inp} value={s.score ?? ""} onChange={(e) => setStudent(i, { score: e.target.value === "" ? null : Number(e.target.value) })} /></td>
                      <td className="p-1 text-center">{s.score != null ? `${ar(r1(pct(s.score, cur.max_score)))}٪` : "—"}</td>
                      <td className="p-1"><button onClick={() => set({ students: cur.students.filter((_, j) => j !== i) })} className="text-muted-foreground hover:text-destructive" aria-label="حذف"><X className="h-4 w-4" /></button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </section>

            {st && st.n > 0 && (
              <>
                <section className={card}>
                  <h2 className="mb-3 font-extrabold text-primary">الإحصاءات</h2>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
                    {[["عدد الطلاب", ar(st.n), "المدخلة درجاتهم"], ["أعلى درجة", ar(st.max), `من ${ar(cur.max_score)}`], ["أدنى درجة", ar(st.min), `من ${ar(cur.max_score)}`], ["المتوسط", ar(r1(st.avg)), `${ar(r1(st.avgPct))}٪`],
                      ["نسبة النجاح", `${ar(r1(st.passPct))}٪`, `≥ ${ar(cur.thresholds.struggling)}٪`], ["نسبة الإتقان", `${ar(r1(st.masteryPct))}٪`, `≥ ${ar(cur.target_pct)}٪`], ["المستهدف", `${ar(cur.target_pct)}٪`, "متوسط الصف"], ["الفجوة", `${ar(r1(Math.abs(st.gap)))}٪`, st.gap > 0 ? "دون المستهدف" : "تجاوز المستهدف"]].map(([l, v, c]) => (
                      <div key={l} className="rounded-xl border border-border bg-muted/40 p-2 text-center"><div className="text-[11px] text-muted-foreground">{l}</div><div className="text-lg font-extrabold text-primary">{v}</div><div className="text-[10px] text-muted-foreground">{c}</div></div>
                    ))}
                  </div>
                  <div className="mt-4 flex h-6 overflow-hidden rounded-full border border-border">
                    {LEVELS.map((l) => { const w = (st.groups[l.key].length / st.n) * 100; return w ? <div key={l.key} className={`${l.tone} grid place-items-center text-[10px] font-bold`} style={{ width: `${w}%` }}>{ar(Math.round(w))}٪</div> : null; })}
                  </div>
                </section>

                <section className={card}>
                  <h2 className="mb-3 font-extrabold text-primary">تصنيف الطلاب</h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {LEVELS.map((l) => (
                      <div key={l.key} className={`rounded-xl border p-3 ${l.tone}`}>
                        <div className="flex justify-between font-extrabold"><span>{l.label}</span><span>{ar(st.groups[l.key].length)}</span></div>
                        <div className="mb-2 text-[11px] opacity-80">المعيار: {criteria(cur.thresholds)[l.key]}</div>
                        <ul className="space-y-0.5 text-xs text-foreground">{st.groups[l.key].sort((a, b) => b.score - a.score).map((s) => <li key={s.name} className="flex justify-between"><span>{s.name}</span><b>{ar(s.score)}</b></li>)}</ul>
                      </div>
                    ))}
                  </div>
                </section>

                {cmp && (
                  <section className={card}>
                    <h2 className="mb-3 font-extrabold text-primary">المتابعة ومقارنة النتائج مع «{base?.title}»</h2>
                    <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[["المتوسط السابق", `${ar(r1(cmp.before))}٪`], ["المتوسط الحالي", `${ar(r1(cmp.after))}٪`], ["مقدار التحسن", `${cmp.delta >= 0 ? "+" : "−"}${ar(r1(Math.abs(cmp.delta)))}٪`], ["نجاح الخطة", `${ar(r1(cmp.success))}٪ تحسنوا`]].map(([l, v]) => (
                        <div key={l} className="rounded-xl border border-border bg-muted/40 p-2 text-center"><div className="text-[11px] text-muted-foreground">{l}</div><div className="text-lg font-extrabold text-primary">{v}</div></div>
                      ))}
                    </div>
                    <p className="mb-2 text-xs text-muted-foreground">المطابقة بأسماء الطلاب ({ar(cmp.rows.length)} طالبًا مشتركًا). ما زال بحاجة إلى تدخل: {cmp.need.map((r) => r.name).join("، ") || "لا أحد"}.</p>
                    <table className="w-full text-sm"><thead><tr className="text-muted-foreground"><th className="p-1 text-start">الطالب</th><th>السابق</th><th>الحالي</th><th>الفرق</th></tr></thead>
                      <tbody>{cmp.rows.map((r) => <tr key={r.name} className="border-t border-border"><td className="p-1">{r.name}</td><td className="text-center">{ar(r1(r.before))}٪</td><td className="text-center">{ar(r1(r.after))}٪</td><td className={`text-center font-bold ${r.diff > 0 ? "text-emerald-700" : r.diff < 0 ? "text-destructive" : ""}`}>{r.diff > 0 ? "+" : r.diff < 0 ? "−" : ""}{ar(r1(Math.abs(r.diff)))}</td></tr>)}</tbody></table>
                  </section>
                )}

                <div className="no-print flex flex-wrap gap-2">
                  <button onClick={runAI} disabled={busy === "ai"} className="inline-flex h-11 items-center gap-2 rounded-lg bg-gold px-4 font-bold text-primary">{busy === "ai" ? <Loader2 className="h-4 w-4 animate-spin" /> : <BrainCircuit className="h-4 w-4" />} {cur.ai ? "إعادة توليد التشخيص والخطط" : "توليد التشخيص والخطط الذكية"}</button>
                </div>

                {cur.ai && <AISections ai={cur.ai} onChange={(ai) => set({ ai })} card={card} />}
              </>
            )}

            <div className="no-print sticky bottom-3 flex flex-wrap gap-2 rounded-2xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur">
              <button onClick={save} disabled={busy === "save"} className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 font-bold text-primary-foreground">{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ</button>
              <button onClick={() => printPage()} className="inline-flex h-11 items-center gap-2 rounded-lg border border-primary px-5 font-bold text-primary"><Printer className="h-4 w-4" /> طباعة التقرير / PDF</button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function ListEdit({ title, items, onChange, card }: { title: string; items: string[]; onChange: (v: string[]) => void; card: string }) {
  return (
    <section className={card}>
      <h2 className="mb-2 font-extrabold text-primary">{title}</h2>
      <ol className="space-y-1.5">{items.map((t, i) => (
        <li key={i} className="flex gap-2"><span className="mt-2 text-xs font-bold text-gold">{ar(i + 1)}</span>
          <textarea rows={1} className="min-h-9 flex-1 rounded-lg border border-input bg-background px-2 py-1.5 text-sm [field-sizing:content]" value={t} onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} />
          <button className="no-print text-muted-foreground hover:text-destructive" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="حذف"><X className="h-4 w-4" /></button></li>
      ))}</ol>
      <button className="no-print mt-2 text-xs font-bold text-primary" onClick={() => onChange([...items, ""])}>+ إضافة</button>
    </section>
  );
}

const PLAN_COLS: [keyof PlanRow, string][] = [["group", "الفئة المستهدفة"], ["skills", "المهارات المستهدفة"], ["goals", "الأهداف"], ["actions", "الإجراءات"], ["programs", "البرامج العلاجية"], ["extra_periods", "الحصص الإضافية"], ["activities", "الأنشطة"], ["strategies", "الاستراتيجيات"], ["duration", "مدة التنفيذ"], ["owner", "المسؤول"], ["tools", "أدوات القياس"], ["indicator", "مؤشر النجاح"]];
const ENR_COLS: [keyof EnrichRow, string][] = [["programs", "البرامج الإثرائية"], ["challenges", "التحديات"], ["projects", "المشروعات"], ["competitions", "المسابقات"], ["thinking", "مهارات التفكير العليا"], ["activities", "الأنشطة المتقدمة"], ["goals", "أهداف رفع التحصيل"]];

function RowsEdit<T extends Record<string, string>>({ title, rows, cols, onChange, card, empty }: { title: string; rows: T[]; cols: [keyof T, string][]; onChange: (r: T[]) => void; card: string; empty: T }) {
  return (
    <section className={card}>
      <h2 className="mb-3 font-extrabold text-primary">{title}</h2>
      {rows.map((r, i) => (
        <div key={i} className="mb-3 grid gap-2 rounded-xl border border-border bg-muted/30 p-3 sm:grid-cols-2 lg:grid-cols-3">
          {cols.map(([k, l]) => (
            <label key={String(k)} className="text-[11px] font-bold text-muted-foreground">{l}
              <textarea rows={2} className="w-full rounded-lg border border-input bg-background px-2 py-1 text-sm text-foreground [field-sizing:content]" value={r[k]} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} />
            </label>
          ))}
          <button className="no-print justify-self-start text-xs text-destructive" onClick={() => onChange(rows.filter((_, j) => j !== i))}>حذف هذا الصف</button>
        </div>
      ))}
      <button className="no-print text-xs font-bold text-primary" onClick={() => onChange([...rows, { ...empty }])}>+ إضافة صف</button>
    </section>
  );
}

function AISections({ ai, onChange, card }: { ai: ResultsAI; onChange: (a: ResultsAI) => void; card: string }) {
  const emptyPlan = Object.fromEntries(PLAN_COLS.map(([k]) => [k, ""])) as PlanRow;
  const emptyEnr = Object.fromEntries(ENR_COLS.map(([k]) => [k, ""])) as EnrichRow;
  const sugg = ai.suggestions as (ResultsAI["suggestions"][number] & { approved?: boolean })[];
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-3">
        <ListEdit title="التشخيص والملاحظات" items={ai.diagnosis} onChange={(v) => onChange({ ...ai, diagnosis: v })} card={card} />
        <ListEdit title="أولويات التدخل" items={ai.priorities} onChange={(v) => onChange({ ...ai, priorities: v })} card={card} />
        <ListEdit title="التوصيات التربوية" items={ai.recommendations} onChange={(v) => onChange({ ...ai, recommendations: v })} card={card} />
      </div>
      <RowsEdit title="الخطة العلاجية" rows={ai.remedial} cols={PLAN_COLS} onChange={(r) => onChange({ ...ai, remedial: r })} card={card} empty={emptyPlan} />
      <RowsEdit title="خطة المتميزين" rows={ai.enrichment} cols={ENR_COLS} onChange={(r) => onChange({ ...ai, enrichment: r })} card={card} empty={emptyEnr} />
      <section className={card}>
        <h2 className="mb-2 font-extrabold text-primary">البرامج والحصص الإضافية المقترحة</h2>
        <ul className="space-y-1.5">{sugg.map((s, i) => (
          <li key={i} className={`flex items-start gap-2 rounded-lg border p-2 ${s.approved ? "border-emerald-500/40 bg-emerald-500/5" : "border-border"}`}>
            <span className="mt-1.5 shrink-0 rounded bg-muted px-1.5 text-[10px] font-bold">{s.kind || "اقتراح"}</span>
            <textarea rows={1} className="flex-1 rounded border border-input bg-background px-2 py-1 text-sm [field-sizing:content]" value={s.text} onChange={(e) => onChange({ ...ai, suggestions: sugg.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
            {s.approved ? <span className="mt-1.5 text-[11px] font-bold text-emerald-700">معتمد</span> : null}
            <button className="no-print mt-1 text-emerald-700" title="اعتماد" onClick={() => onChange({ ...ai, suggestions: sugg.map((x, j) => (j === i ? { ...x, approved: !x.approved } : x)) })}><Check className="h-4 w-4" /></button>
            <button className="no-print mt-1 text-muted-foreground hover:text-destructive" title="حذف" onClick={() => onChange({ ...ai, suggestions: sugg.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></button>
          </li>
        ))}</ul>
        <button className="no-print mt-2 text-xs font-bold text-primary" onClick={() => onChange({ ...ai, suggestions: [...sugg, { text: "", kind: "" }] })}>+ إضافة اقتراح</button>
      </section>
    </>
  );
}
