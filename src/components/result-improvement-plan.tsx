import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, FileUp, Loader2, Plus, Printer, Save, Sparkles, Trash2, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { reportPdfPages } from "@/lib/performance-reports";
import { extractResultCriteria, generateResultPlan } from "@/lib/result-improvement.functions";

type Status = "done" | "progress" | "not" | null;
type Crit = { id: string; domain: string; criterion: string; score: number | null; max: number | null; level: string };
type Action = { id: string; text: string; horizon: "quick" | "mid" | "long"; owner: string; due: string; indicator: string; evidence: string; status: Status };
type Gap = { id: string; criterion: string; domain: string; current: number | null; target: number | null; cause: string; goal: string; actions: Action[] };
export type ResultData = { version: 1; source: string; target: number; context: string; criteria: Crit[]; summary: string; signature: { name: string; desc: string }; gaps: Gap[]; followup: { source: string; criteria: Crit[] } | null };
type PlanRow = { id: string; title: string; result_data?: unknown };

export const blankResultData = (): ResultData => ({ version: 1, source: "", target: 80, context: "", criteria: [], summary: "", signature: { name: "", desc: "" }, gaps: [], followup: null });
const ad = (n: number | string) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));
const uid = () => crypto.randomUUID();
export const critPct = (c: Pick<Crit, "score" | "max">) => c.score == null ? null : Math.round((c.score / (c.max && c.max > 0 ? c.max : 100)) * 1000) / 10;
const levelOf = (p: number | null) => p == null ? "—" : p >= 85 ? "متميز" : p >= 70 ? "جيد" : p >= 50 ? "متوسط" : "ضعيف";
const levelCls = (p: number | null) => p == null ? "text-muted-foreground" : p >= 85 ? "text-success" : p >= 70 ? "text-primary" : p >= 50 ? "text-gold" : "text-destructive";
const HZ: Record<Action["horizon"], string> = { quick: "مكسب سريع (٤ أسابيع)", mid: "متوسط (فصل دراسي)", long: "بعيد (عام دراسي)" };
const ST: Record<"done" | "progress" | "not", { label: string; on: string }> = {
  done: { label: "منجز", on: "border-success bg-success/15 text-success" },
  progress: { label: "جاري", on: "border-gold bg-gold/15 text-gold" },
  not: { label: "غير منجز", on: "border-destructive bg-destructive/15 text-destructive" },
};
const inp = "w-full min-w-0 rounded-md border border-input bg-background px-2 py-1.5 text-sm";
const norm = (s: string) => s.replace(/[إأآا]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();

async function readPdf(file: File, planId: string, run: ReturnType<typeof useServerFn<typeof extractResultCriteria>>) {
  const pages = await reportPdfPages(file, 1.4);
  const out: Crit[] = []; let title = "";
  for (let i = 0; i < pages.length; i += 4) {
    const r = await run({ data: { planId, images: pages.slice(i, i + 4) } });
    if (r.error) throw new Error(r.error);
    title ||= r.title;
    out.push(...r.items.map((x: Omit<Crit, "id">) => ({ ...x, id: uid() })));
  }
  return { title, items: out };
}

export function ResultImprovementPlan({ plan, onBack, onSaved }: { plan: PlanRow; onBack: () => void; onSaved: (d: ResultData, items: { id: string; text: string; status: Status }[]) => void }) {
  const [d, setD] = useState<ResultData>(() => ({ ...blankResultData(), ...(plan.result_data as Partial<ResultData> | null) }));
  const [busy, setBusy] = useState<"" | "read" | "gen" | "follow">("");
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [people, setPeople] = useState<{person_key:string;full_name:string;job_title:string}[]>([]);
  useEffect(() => { void supabase.rpc('platform_people_directory', {_category:'improvement'}).then(({data,error}) => {
    if (error) toast.error('تعذّر تحميل قائمة المسؤولين'); else setPeople(data ?? []);
  }); }, []);
  const extract = useServerFn(extractResultCriteria);
  const generate = useServerFn(generateResultPlan);
  useEffect(() => setReady(true), []);
  const set = (p: Partial<ResultData>) => setD((x) => ({ ...x, ...p }));

  const ranked = useMemo(() => [...d.criteria].map((c) => ({ c, p: critPct(c) })).sort((a, b) => (a.p ?? 999) - (b.p ?? 999)), [d.criteria]);
  const weak = ranked.filter((r) => r.p != null && r.p < d.target);
  const strong = ranked.filter((r) => r.p != null && r.p >= d.target);
  const overall = useMemo(() => { const ps = ranked.map((r) => r.p).filter((p): p is number => p != null); return ps.length ? Math.round(ps.reduce((a, b) => a + b, 0) / ps.length * 10) / 10 : null; }, [ranked]);
  const actions = d.gaps.flatMap((g) => g.actions);
  const progress = actions.length ? Math.round(actions.reduce((a, x) => a + (x.status === "done" ? 100 : x.status === "progress" ? 50 : 0), 0) / actions.length) : 0;

  const save = async (next = d) => {
    setSaving(true);
    const items = next.gaps.flatMap((g) => g.actions.map((a) => ({ id: a.id, text: `${g.criterion}: ${a.text}`, status: a.status })));
    const { error } = await supabase.from("school_plans").update({ result_data: next as never, items: items as never, updated_at: new Date().toISOString() }).eq("id", plan.id);
    setSaving(false);
    if (error) { toast.error("تعذّر الحفظ"); return; }
    onSaved(next, items); toast.success("تم الحفظ");
  };

  const onUpload = async (f: File | undefined, follow = false) => {
    if (!f) return;
    if (f.type !== "application/pdf") { toast.error("اختر ملف PDF"); return; }
    setBusy(follow ? "follow" : "read");
    try {
      const r = await readPdf(f, plan.id, extract);
      if (!r.items.length) { toast.error("لم يُعثر على درجات أو معايير في الملف"); return; }
      if (follow) set({ followup: { source: r.title || f.name, criteria: r.items } });
      else set({ source: d.source || r.title || f.name, criteria: r.items });
      toast.success(`استُخرج ${ad(r.items.length)} معيارًا — راجعها قبل المتابعة`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "تعذّر قراءة الملف"); }
    finally { setBusy(""); }
  };

  const onGenerate = async () => {
    if (!weak.length) { toast.error("لا توجد معايير أقل من المستهدف — عدّل المستهدف أو الدرجات"); return; }
    setBusy("gen");
    try {
      const r = await generate({ data: { planId: plan.id, source: d.source, target: d.target, context: d.context, gaps: weak.slice(0, 40).map(({ c, p }) => ({ criterion: c.criterion, domain: c.domain, current: p, level: c.level })), strengths: strong.slice(-10).map(({ c }) => c.criterion) } });
      if (r.error) { toast.error(r.error); return; }
      const gaps: Gap[] = weak.map(({ c, p }) => {
        const g = (r.gaps as any[]).find((x) => norm(String(x.criterion ?? "")) === norm(c.criterion)) ?? (r.gaps as any[])[weak.findIndex((w) => w.c.id === c.id)];
        return { id: uid(), criterion: c.criterion, domain: c.domain, current: p, target: typeof g?.target === "number" ? g.target : d.target, cause: String(g?.cause ?? ""), goal: String(g?.goal ?? ""),
          actions: (Array.isArray(g?.actions) ? g.actions : []).map((a: any) => ({ id: uid(), text: String(a.text ?? ""), horizon: (["quick", "mid", "long"].includes(a.horizon) ? a.horizon : "mid") as Action["horizon"], owner: String(a.owner ?? ""), due: String(a.due ?? ""), indicator: String(a.indicator ?? ""), evidence: String(a.evidence ?? ""), status: null })) };
      });
      set({ summary: r.summary, signature: r.signature, gaps });
      toast.success("وُلّدت الخطة — راجعها وعدّلها ثم احفظ");
    } catch { toast.error("تعذّر توليد الخطة"); }
    finally { setBusy(""); }
  };

  const updCrit = (id: string, p: Partial<Crit>) => set({ criteria: d.criteria.map((c) => c.id === id ? { ...c, ...p } : c) });
  const updGap = (id: string, p: Partial<Gap>) => set({ gaps: d.gaps.map((g) => g.id === id ? { ...g, ...p } : g) });
  const updAct = (gid: string, aid: string, p: Partial<Action>) => set({ gaps: d.gaps.map((g) => g.id === gid ? { ...g, actions: g.actions.map((a) => a.id === aid ? { ...a, ...p } : a) } : g) });

  const impact = useMemo(() => {
    if (!d.followup) return [];
    return d.criteria.map((c) => {
      const f = d.followup!.criteria.find((x) => norm(x.criterion) === norm(c.criterion));
      const before = critPct(c), after = f ? critPct(f) : null;
      return { name: c.criterion, before, after, delta: before != null && after != null ? Math.round((after - before) * 10) / 10 : null };
    });
  }, [d.criteria, d.followup]);
  const impactAvg = (() => { const ds = impact.map((x) => x.delta).filter((x): x is number => x != null); return ds.length ? Math.round(ds.reduce((a, b) => a + b, 0) / ds.length * 10) / 10 : null; })();

  const numIn = (v: number | null, on: (n: number | null) => void, label: string) => <input aria-label={label} type="number" inputMode="decimal" value={v ?? ""} onChange={(e) => on(e.target.value === "" ? null : Number(e.target.value))} className={`${inp} text-center`} />;

  return <div dir="rtl" className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
    <style>{`@media print{@page{size:A4 portrait;margin:12mm}
      body:has(>.result-plan-print)>*:not(.result-plan-print){display:none!important}
      .result-plan-print{display:block!important;color:var(--print-ink);background:var(--print-paper);font-size:9pt;line-height:1.35;direction:rtl}
      .result-plan-print table{width:100%;border-collapse:collapse;table-layout:fixed;margin-bottom:3mm}
      .result-plan-print th,.result-plan-print td{border:1px solid var(--print-rule);padding:3px 4px;vertical-align:top;overflow-wrap:anywhere}
      .result-plan-print tr{break-inside:avoid}.result-plan-print thead{display:table-header-group}
      .result-plan-print h2{font-size:11pt;font-weight:800;margin:3mm 0 1.5mm}.result-plan-print .box{border:1px solid var(--print-rule);padding:2mm 3mm;margin-bottom:3mm}
      .result-plan-print .bar{height:7px;background:var(--print-rule)}.result-plan-print .bar i{display:block;height:7px;background:var(--print-ink)}
      .result-plan-print .gap{break-inside:avoid}}`}</style>

    <div className="flex flex-wrap items-center gap-3">
      <button onClick={onBack} className="rounded-lg border border-border p-2 hover:border-primary" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></button>
      <div className="min-w-0 flex-1"><h1 className="text-2xl font-extrabold">{plan.title}</h1><p className="text-xs text-muted-foreground">خطة تحسين مبنية على نتيجة فعلية · إنجاز {ad(progress)}٪</p></div>
      <button onClick={() => printPage()} disabled={!d.gaps.length} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50"><Printer className="h-4 w-4" />طباعة</button>
      <button onClick={() => void save()} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}حفظ</button>
    </div>

    <section className="rounded-xl border border-border bg-card p-4 space-y-3">
      <h2 className="font-extrabold">١. النتيجة</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs sm:col-span-2">اسم النتيجة<input value={d.source} onChange={(e) => set({ source: e.target.value })} placeholder="مثال: نتيجة التقويم المدرسي 1447هـ" className={inp} /></label>
        <label className="text-xs">المستهدف العام (٪)<input type="number" min={1} max={100} value={d.target} onChange={(e) => set({ target: Math.min(100, Math.max(1, Number(e.target.value) || 80)) })} className={inp} /></label>
      </div>
      <label className="block cursor-pointer rounded-xl border-2 border-dashed border-primary/40 p-5 text-center text-sm text-primary hover:bg-primary/5">
        {busy === "read" ? <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />جارٍ قراءة الملف واستخراج المعايير…</span> : <span className="inline-flex items-center gap-2"><FileUp className="h-5 w-5" />ارفع ملف PDF للنتيجة (التقويم المدرسي، نافس، تقرير إشرافي…)</span>}
        <input type="file" accept="application/pdf" className="hidden" disabled={!!busy} onChange={(e) => { void onUpload(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
    </section>

    {d.criteria.length > 0 && <section className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-extrabold">٢. تشخيص النتيجة — راجع وصحّح قبل بناء الخطة</h2>
        <span className="text-sm">المتوسط العام: <b className={levelCls(overall)}>{overall == null ? "—" : `${ad(overall)}٪ (${levelOf(overall)})`}</b> · أقل من المستهدف: <b className="text-destructive">{ad(weak.length)}</b> · محقق: <b className="text-success">{ad(strong.length)}</b></span>
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm">
        <thead><tr className="bg-muted/50 text-xs"><th className="p-2">الأولوية</th><th className="p-2 text-right">المجال</th><th className="p-2 text-right">المعيار / المؤشر</th><th className="w-20 p-2">الدرجة</th><th className="w-20 p-2">من</th><th className="w-40 p-2">النسبة والفجوة</th><th className="w-10" /></tr></thead>
        <tbody>{ranked.map(({ c, p }, i) => <tr key={c.id} className="border-t border-border">
          <td className="p-1 text-center text-xs">{ad(i + 1)}</td>
          <td className="p-1"><input aria-label="المجال" value={c.domain} onChange={(e) => updCrit(c.id, { domain: e.target.value })} className={inp} /></td>
          <td className="p-1"><input aria-label="المعيار" value={c.criterion} onChange={(e) => updCrit(c.id, { criterion: e.target.value })} className={inp} /></td>
          <td className="p-1">{numIn(c.score, (n) => updCrit(c.id, { score: n }), "الدرجة")}</td>
          <td className="p-1">{numIn(c.max, (n) => updCrit(c.id, { max: n }), "الدرجة العظمى")}</td>
          <td className="p-1"><div className="flex items-center gap-2"><div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className={`h-full ${p == null ? "" : p >= d.target ? "bg-success" : p >= 50 ? "bg-gold" : "bg-destructive"}`} style={{ width: `${Math.min(100, p ?? 0)}%` }} /></div><span className={`w-24 text-xs ${levelCls(p)}`}>{p == null ? c.level || "—" : `${ad(p)}٪${p < d.target ? ` (−${ad(Math.round((d.target - p) * 10) / 10)})` : ""}`}</span></div></td>
          <td className="p-1 text-center"><button aria-label="حذف" onClick={() => set({ criteria: d.criteria.filter((x) => x.id !== c.id) })} className="text-destructive"><Trash2 className="h-4 w-4" /></button></td>
        </tr>)}</tbody>
      </table></div>
      <button onClick={() => set({ criteria: [...d.criteria, { id: uid(), domain: "", criterion: "", score: null, max: 100, level: "" }] })} className="inline-flex items-center gap-1 rounded-lg border border-dashed border-primary px-3 py-1.5 text-xs text-primary"><Plus className="h-3.5 w-3.5" />إضافة معيار</button>
      <label className="block text-xs">سياق المدرسة (اختياري — يجعل الخطة أدق)<textarea value={d.context} onChange={(e) => set({ context: e.target.value })} rows={2} placeholder="مثال: عدد الطلاب، المراحل، الموارد المتاحة، مبادرات سابقة…" className={inp} /></label>
      <button onClick={() => void onGenerate()} disabled={!!busy} className="inline-flex items-center gap-2 rounded-lg bg-gold px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50">{busy === "gen" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{d.gaps.length ? "إعادة توليد الخطة" : "بناء خطة التحسين بالذكاء الاصطناعي"}</button>
    </section>}

    {d.gaps.length > 0 && <section className="space-y-3">
      <div className="rounded-xl border border-gold/50 bg-gold/5 p-4 space-y-2">
        <h2 className="font-extrabold">٣. خطة التحسين</h2>
        <label className="block text-xs">التشخيص الموجز<textarea value={d.summary} onChange={(e) => set({ summary: e.target.value })} rows={3} className={inp} /></label>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs">المبادرة المميزة للخطة<input value={d.signature.name} onChange={(e) => set({ signature: { ...d.signature, name: e.target.value } })} className={`${inp} font-bold`} /></label>
          <label className="text-xs sm:col-span-2">وصفها<input value={d.signature.desc} onChange={(e) => set({ signature: { ...d.signature, desc: e.target.value } })} className={inp} /></label>
        </div>
      </div>
      {d.gaps.map((g, gi) => <div key={g.id} className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-xs font-bold text-destructive">أولوية {ad(gi + 1)}</span>
          <h3 className="flex-1 font-extrabold">{g.criterion}</h3>
          <span className="text-xs">الحالي <b className={levelCls(g.current)}>{g.current == null ? "—" : `${ad(g.current)}٪`}</b> ← المستهدف</span>
          <input aria-label="المستهدف" type="number" value={g.target ?? ""} onChange={(e) => updGap(g.id, { target: e.target.value === "" ? null : Number(e.target.value) })} className={`${inp} w-20 text-center`} />
          <button aria-label="حذف الجانب" onClick={() => set({ gaps: d.gaps.filter((x) => x.id !== g.id) })} className="text-destructive"><Trash2 className="h-4 w-4" /></button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">السبب الجذري المحتمل<textarea value={g.cause} onChange={(e) => updGap(g.id, { cause: e.target.value })} rows={2} className={inp} /></label>
          <label className="text-xs">الهدف (ذكي وقابل للقياس)<textarea value={g.goal} onChange={(e) => updGap(g.id, { goal: e.target.value })} rows={2} className={inp} /></label>
        </div>
        <div className="space-y-2">{g.actions.map((a) => <div key={a.id} className="rounded-lg border border-border p-2 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="المدى" value={a.horizon} onChange={(e) => updAct(g.id, a.id, { horizon: e.target.value as Action["horizon"] })} className={`${inp} w-auto`}>{(Object.keys(HZ) as Action["horizon"][]).map((h) => <option key={h} value={h}>{HZ[h]}</option>)}</select>
            <div className="flex gap-1">{(Object.keys(ST) as ("done" | "progress" | "not")[]).map((s) => <button key={s} aria-pressed={a.status === s} onClick={() => updAct(g.id, a.id, { status: a.status === s ? null : s })} className={`rounded-md border px-2 py-1 text-xs ${a.status === s ? ST[s].on : "border-border text-muted-foreground"}`}>{ST[s].label}</button>)}</div>
            <button aria-label="حذف الإجراء" onClick={() => updGap(g.id, { actions: g.actions.filter((x) => x.id !== a.id) })} className="ms-auto text-destructive"><Trash2 className="h-4 w-4" /></button>
          </div>
          <textarea aria-label="الإجراء" value={a.text} onChange={(e) => updAct(g.id, a.id, { text: e.target.value })} rows={2} placeholder="الإجراء" className={inp} />
          <div className="grid gap-2 sm:grid-cols-4">
            <select aria-label="المسؤول" value={a.owner} onChange={(e) => updAct(g.id, a.id, { owner: e.target.value })} className={inp}><option value="">اختر المسؤول</option>{a.owner && !people.some(p => p.full_name === a.owner) && <option value={a.owner}>{a.owner}</option>}{people.map(p => <option key={p.person_key} value={p.full_name}>{p.full_name} — {p.job_title}</option>)}</select>
            <input aria-label="الموعد" value={a.due} onChange={(e) => updAct(g.id, a.id, { due: e.target.value })} placeholder="الموعد" className={inp} />
            <input aria-label="المؤشر" value={a.indicator} onChange={(e) => updAct(g.id, a.id, { indicator: e.target.value })} placeholder="مؤشر القياس" className={inp} />
            <input aria-label="الشاهد" value={a.evidence} onChange={(e) => updAct(g.id, a.id, { evidence: e.target.value })} placeholder="الشاهد المطلوب" className={inp} />
          </div>
        </div>)}</div>
        <button onClick={() => updGap(g.id, { actions: [...g.actions, { id: uid(), text: "", horizon: "mid", owner: "", due: "", indicator: "", evidence: "", status: null }] })} className="inline-flex items-center gap-1 rounded-lg border border-dashed border-primary px-3 py-1.5 text-xs text-primary"><Plus className="h-3.5 w-3.5" />إضافة إجراء</button>
      </div>)}
    </section>}

    {d.gaps.length > 0 && <section className="rounded-xl border border-border bg-card p-4 space-y-3">
      <h2 className="inline-flex items-center gap-2 font-extrabold"><TrendingUp className="h-5 w-5 text-success" />٤. قياس الأثر</h2>
      <p className="text-xs text-muted-foreground">بعد صدور النتيجة التالية ارفعها هنا لمقارنتها بالنتيجة الأولى معيارًا بمعيار.</p>
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-primary/40 px-3 py-2 text-sm text-primary hover:bg-primary/5">
        {busy === "follow" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}رفع النتيجة اللاحقة (PDF)
        <input type="file" accept="application/pdf" className="hidden" disabled={!!busy} onChange={(e) => { void onUpload(e.target.files?.[0], true); e.target.value = ""; }} />
      </label>
      {d.followup && <>
        <p className="text-sm">النتيجة اللاحقة: <b>{d.followup.source}</b> · متوسط التغير: <b className={impactAvg == null ? "" : impactAvg > 0 ? "text-success" : "text-destructive"}>{impactAvg == null ? "—" : `${impactAvg > 0 ? "+" : ""}${ad(impactAvg)} نقطة`}</b></p>
        <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm"><thead><tr className="bg-muted/50 text-xs"><th className="p-2 text-right">المعيار</th><th className="p-2">قبل</th><th className="p-2">بعد</th><th className="p-2">التغير</th></tr></thead>
          <tbody>{impact.map((x, i) => <tr key={i} className="border-t border-border"><td className="p-2">{x.name}</td><td className="p-2 text-center">{x.before == null ? "—" : `${ad(x.before)}٪`}</td><td className="p-2 text-center">{x.after == null ? "غير موجود" : `${ad(x.after)}٪`}</td><td className={`p-2 text-center font-bold ${x.delta == null ? "" : x.delta > 0 ? "text-success" : x.delta < 0 ? "text-destructive" : ""}`}>{x.delta == null ? "—" : `${x.delta > 0 ? "+" : ""}${ad(x.delta)}`}</td></tr>)}</tbody></table></div>
      </>}
    </section>}

    {ready && createPortal(<section className="result-plan-print hidden" dir="rtl">
      <PrintHeader title={plan.title} sub={d.source} />
      <div className="box"><b>التشخيص: </b>المتوسط العام {overall == null ? "—" : `${ad(overall)}٪ (${levelOf(overall)})`} · المستهدف {ad(d.target)}٪ · جوانب دون المستهدف {ad(weak.length)} · محققة {ad(strong.length)}<br />{d.summary}</div>
      {d.signature.name && <div className="box"><b>المبادرة المميزة: {d.signature.name}</b> — {d.signature.desc}</div>}
      <h2>نتيجة المعايير مرتبة حسب الأولوية</h2>
      <table><colgroup><col style={{ width: "6%" }} /><col style={{ width: "20%" }} /><col /><col style={{ width: "12%" }} /><col style={{ width: "18%" }} /></colgroup>
        <thead><tr><th>م</th><th>المجال</th><th>المعيار</th><th>النسبة</th><th>المستوى</th></tr></thead>
        <tbody>{ranked.map(({ c, p }, i) => <tr key={c.id}><td>{ad(i + 1)}</td><td>{c.domain}</td><td>{c.criterion}</td><td>{p == null ? "—" : `${ad(p)}٪`}</td><td><div className="bar"><i style={{ width: `${Math.min(100, p ?? 0)}%` }} /></div>{p == null ? c.level : levelOf(p)}</td></tr>)}</tbody></table>
      <h2>خطة التحسين</h2>
      {d.gaps.map((g, gi) => <div key={g.id} className="gap">
        <div className="box"><b>أولوية {ad(gi + 1)}: {g.criterion}</b> — الحالي {g.current == null ? "—" : `${ad(g.current)}٪`} ← المستهدف {g.target == null ? "—" : `${ad(g.target)}٪`}<br /><b>السبب: </b>{g.cause}<br /><b>الهدف: </b>{g.goal}</div>
        <table><colgroup><col style={{ width: "13%" }} /><col /><col style={{ width: "13%" }} /><col style={{ width: "11%" }} /><col style={{ width: "16%" }} /><col style={{ width: "14%" }} /><col style={{ width: "9%" }} /></colgroup>
          <thead><tr><th>المدى</th><th>الإجراء</th><th>المسؤول</th><th>الموعد</th><th>المؤشر</th><th>الشاهد</th><th>الحالة</th></tr></thead>
          <tbody>{g.actions.map((a) => <tr key={a.id}><td>{HZ[a.horizon]}</td><td>{a.text}</td><td>{a.owner}</td><td>{a.due}</td><td>{a.indicator}</td><td>{a.evidence}</td><td>{a.status ? ST[a.status].label : ""}</td></tr>)}</tbody></table>
      </div>)}
      {d.followup && <><h2>قياس الأثر — {d.followup.source}</h2><table><thead><tr><th>المعيار</th><th>قبل</th><th>بعد</th><th>التغير</th></tr></thead><tbody>{impact.map((x, i) => <tr key={i}><td>{x.name}</td><td>{x.before == null ? "—" : `${ad(x.before)}٪`}</td><td>{x.after == null ? "—" : `${ad(x.after)}٪`}</td><td>{x.delta == null ? "—" : `${x.delta > 0 ? "+" : ""}${ad(x.delta)}`}</td></tr>)}</tbody></table></>}
    </section>, document.body)}
  </div>;
}
