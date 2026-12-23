import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { DiagnosticImpact } from "@/components/diagnostic-remedy";
import { canManagePerformanceTools } from "@/lib/performance-access.functions";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Plus, Printer, Save, Trash2, FolderOpen, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { printPage } from "@/lib/print";
import { PrintHeader } from "@/components/print-header";
import { Button } from "@/components/ui/button";
import { change, cohenD, dLabel, DEFAULT_TH, level, mastery, normalizedGain, pct, r1, targetMet, type Dir, type Thresholds } from "@/lib/impact";

export const Route = createFileRoute("/_authenticated/performance_/impact")({
  beforeLoad: async () => { if (!(await canManagePerformanceTools())) throw redirect({ to: "/plans" }); },
  head: () => ({
    meta: [
      { title: "أداة قياس الأثر | منصة السلطان المدرسية" },
      { name: "description", content: "قياس الأثر القبلي والبعدي للبرامج والاختبارات التشخيصية مع تقرير A4 جاهز للطباعة." },
      { property: "og:title", content: "أداة قياس الأثر | منصة السلطان المدرسية" },
      { property: "og:description", content: "احسب النسب ومقدار التغيّر ومستوى الأثر واطبع التقرير." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ImpactPage,
});

type Mode = "programs" | "test";
type Input = "count" | "percent" | "mean";
type Prog = { name: string; target_group: string; total: string; pre: string; post: string; goal: string; dir: Dir };
type Stu = { name: string; pre: string; post: string };
type Doc = {
  info: { title: string; owner: string; group: string; period: string; tool: string; preDate: string; postDate: string; goal: string };
  mode: Mode; input: Input; scaleMax: string; th: Thresholds; programs: Prog[];
  test: { skill: string; subject: string; cls: string; max: string; master: string; remedial: string; students: Stu[] };
  recs: string;
};
const blankProg = (): Prog => ({ name: "", target_group: "", total: "", pre: "", post: "", goal: "", dir: "up" });
const blank = (): Doc => ({
  info: { title: "", owner: "", group: "", period: "", tool: "", preDate: "", postDate: "", goal: "" },
  mode: "programs", input: "count", scaleMax: "5", th: { ...DEFAULT_TH }, programs: [blankProg()],
  test: { skill: "", subject: "", cls: "", max: "20", master: "80", remedial: "50", students: [] }, recs: "",
});
const sample = (): Doc => ({
  ...blank(),
  info: { title: "برنامج «عاداتي الصحية»", owner: "الموجه الصحي", group: "الصف الأول", period: "الفصل الأول", tool: "استبانة وملاحظة", preDate: "", postDate: "", goal: "قياس أثر البرنامج على السلوك الصحي" },
  programs: [
    { name: "التغذية السليمة", target_group: "الصف الأول", total: "40", pre: "18", post: "30", goal: "70", dir: "up" },
    { name: "النشاط البدني", target_group: "الصف الثاني", total: "35", pre: "14", post: "23", goal: "60", dir: "up" },
    { name: "الغياب المتكرر", target_group: "جميع الطلاب", total: "40", pre: "6", post: "3", goal: "10", dir: "down" },
  ],
});
const n = (s: string) => { const v = parseFloat(String(s).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))); return Number.isFinite(v) ? v : NaN; };
const fmt = (x: number) => r1(x).toLocaleString("ar-SA");
const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
const tone = (l: string) => l === "أثر مرتفع" ? "bg-primary text-primary-foreground" : l === "أثر متوسط" ? "bg-gold text-primary" : l === "أثر عكسي" ? "bg-destructive text-destructive-foreground" : "bg-muted text-foreground";

function progCalc(p: Prog, d: Doc) {
  let pre: number, post: number;
  if (d.input === "count") { const t = n(p.total); pre = pct(n(p.pre), t); post = pct(n(p.post), t); }
  else if (d.input === "percent") { pre = n(p.pre); post = n(p.post); }
  else { const m = n(d.scaleMax) || 5; pre = pct(n(p.pre), m); post = pct(n(p.post), m); }
  if (!Number.isFinite(pre) || !Number.isFinite(post)) return null;
  const c = change(pre, post, p.dir);
  return { pre: r1(pre), post: r1(post), ...c, level: level(c.points, d.th), met: targetMet(post, p.goal ? n(p.goal) : null, p.dir) };
}

function testCalc(d: Doc) {
  const max = n(d.test.max) || 100, ms = n(d.test.master), rm = n(d.test.remedial);
  const rows = d.test.students.map((s) => {
    const absent = /غ/.test(s.pre) || /غ/.test(s.post);
    const a = pct(n(s.pre), max), b = pct(n(s.post), max);
    const ok = !absent && Number.isFinite(a) && Number.isFinite(b);
    return { ...s, absent: !ok, a: r1(a), b: r1(b), gain: ok ? r1(b - a) : 0, before: ok ? mastery(a, ms, rm) : "—", after: ok ? mastery(b, ms, rm) : "—" };
  });
  const v = rows.filter((r) => !r.absent);
  const avg = (k: "a" | "b") => (v.length ? v.reduce((s, r) => s + r[k], 0) / v.length : 0);
  const preAvg = r1(avg("a")), postAvg = r1(avg("b"));
  const c = change(preAvg, postAvg);
  return { rows, count: v.length, preAvg, postAvg, ...c, level: level(c.points, d.th), g: normalizedGain(preAvg, postAvg), d: cohenD(v.map((r) => [r.a, r.b])),
    masterPre: v.filter((r) => r.before === "متقن").length, masterPost: v.filter((r) => r.after === "متقن").length };
}

function Bars({ pre, post }: { pre: number; post: number }) {
  return (
    <div className="flex h-28 items-end justify-center gap-6">
      {[["القبلي", pre, "bg-muted-foreground/40"], ["البعدي", post, "bg-primary"]].map(([l, v, c]) => (
        <div key={l as string} className="flex w-14 flex-col items-center gap-1 text-xs">
          <span className="font-bold">{fmt(v as number)}٪</span>
          <div className={`w-full rounded-t ${c}`} style={{ height: `${Math.max(2, Math.min(100, v as number))}%` }} />
          <span className="text-muted-foreground">{l as string}</span>
        </div>
      ))}
    </div>
  );
}

function ImpactPage() {
  const [d, setD] = useState<Doc>(blank);
  const [id, setId] = useState<string | null>(null);
  const [list, setList] = useState<{ id: string; title: string; updated_at: string }[]>([]);
  const [showList, setShowList] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [paste, setPaste] = useState("");

  const load = async () => { const { data } = await supabase.from("impact_measurements").select("id,title,updated_at").order("updated_at", { ascending: false }); setList(data ?? []); };
  useEffect(() => { void load(); }, []);
  useEffect(() => { if (!printing) return undefined; const t = setTimeout(() => { printPage(); }, 300); const done = () => setPrinting(false); window.addEventListener("afterprint", done, { once: true }); return () => clearTimeout(t); }, [printing]);

  const set = (patch: Partial<Doc>) => setD((x) => ({ ...x, ...patch }));
  const setInfo = (k: keyof Doc["info"], v: string) => setD((x) => ({ ...x, info: { ...x.info, [k]: v } }));
  const setProg = (i: number, patch: Partial<Prog>) => setD((x) => ({ ...x, programs: x.programs.map((p, j) => (j === i ? { ...p, ...patch } : p)) }));
  const setTest = (patch: Partial<Doc["test"]>) => setD((x) => ({ ...x, test: { ...x.test, ...patch } }));
  const tc = useMemo(() => testCalc(d), [d]);
  const progs = d.programs.map((p) => ({ p, c: progCalc(p, d) }));

  async function save() {
    const title = d.info.title.trim() || "قياس أثر بدون عنوان";
    const payload = { title, data: d as never, updated_at: new Date().toISOString() };
    const r = id ? await supabase.from("impact_measurements").update(payload).eq("id", id).select("id").single() : await supabase.from("impact_measurements").insert(payload).select("id").single();
    if (r.error) { toast.error("تعذّر الحفظ"); return; }
    setId(r.data.id); toast.success("تم حفظ القياس"); void load();
  }
  async function open(x: string) {
    const { data } = await supabase.from("impact_measurements").select("*").eq("id", x).single();
    if (data) { setD({ ...blank(), ...(data.data as unknown as Doc) }); setId(x); setShowList(false); }
  }
  async function del(x: string) {
    if (!confirm("حذف هذا القياس؟")) return;
    await supabase.from("impact_measurements").delete().eq("id", x); if (x === id) { setId(null); setD(blank()); } void load();
  }
  function addPasted() {
    const rows = paste.split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const parts = l.split(/\t|,|،|\s{2,}/).map((s) => s.trim()).filter(Boolean);
      if (parts.length < 3) { const m = l.match(/^(.*?)\s+(\S+)\s+(\S+)$/); return m ? { name: m[1]!, pre: m[2]!, post: m[3]! } : null; }
      return { name: parts.slice(0, -2).join(" "), pre: parts[parts.length - 2]!, post: parts[parts.length - 1]! };
    }).filter(Boolean) as Stu[];
    setTest({ students: [...d.test.students, ...rows] }); setPaste("");
  }

  if (printing) return <Report d={d} progs={progs} tc={tc} />;

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5 sm:px-8">
          <Link to="/plans" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div className="truncate text-sm text-muted-foreground"><Link to="/plans">الخطط والمتابعة والتقارير</Link> <span className="mx-1">/</span> <span className="font-medium text-foreground">قياس الأثر</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-5 pb-16 pt-8 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl">أداة قياس الأثر</h1>
            <p className="mt-1 text-sm text-muted-foreground">أدخل نتيجة القياس قبل البرنامج وبعده، وتحسب الأداة النسب ومقدار التغيّر ونسبة التحسّن ومستوى الأثر.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => { setD(sample()); setId(null); }}>مثال جاهز</Button>
            <Button variant="outline" onClick={() => { setD(blank()); setId(null); }}><Plus className="h-4 w-4" />جديد</Button>
            <Button variant="outline" onClick={() => setShowList((s) => !s)}><FolderOpen className="h-4 w-4" />المحفوظة ({list.length})</Button>
            <Button variant="outline" onClick={save}><Save className="h-4 w-4" />حفظ</Button>
            <Button onClick={() => setPrinting(true)}><Printer className="h-4 w-4" />طباعة التقرير</Button>
          </div>
        </div>

        <DiagnosticImpact onUse={(x) => { setId(null); setD({ ...blank(), mode: "test", info: { ...blank().info, title: x.title, owner: x.owner, group: x.group, tool: "اختبار تشخيصي ثم اختبار إعادة قياس", preDate: x.preDate, postDate: x.postDate, goal: `إتقان الناتج: ${x.skill}` }, test: { skill: x.skill, subject: x.subject, cls: x.group, max: "100", master: "80", remedial: String(x.threshold), students: x.students } }); toast.success("فُتحت نتائج قبل العلاج وبعده؛ احفظ القياس إن أردت الاحتفاظ به"); }} />
        {showList && (
          <section className="rounded-xl border border-border bg-card p-4">
            {list.length === 0 ? <p className="text-sm text-muted-foreground">لا توجد قياسات محفوظة.</p> : list.map((x) => (
              <div key={x.id} className="flex items-center justify-between border-b border-border py-2 last:border-0">
                <button className="text-right text-sm font-medium hover:text-gold" onClick={() => open(x.id)}>{x.title}</button>
                <button onClick={() => del(x.id)} className="text-destructive" aria-label="حذف"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </section>
        )}

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="mb-3 font-display text-lg">بيانات القياس <span className="text-xs text-muted-foreground">(ما تتركه فارغًا لا يظهر في التقرير)</span></h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {([["title", "عنوان التقرير"], ["owner", "المسؤول عن التنفيذ"], ["group", "الفئة المستهدفة"], ["period", "فترة التنفيذ"], ["tool", "أداة القياس"], ["preDate", "تاريخ القياس القبلي"], ["postDate", "تاريخ القياس البعدي"]] as const).map(([k, l]) => (
              <label key={k} className="text-sm">{l}<input className={inp} type={k.endsWith("Date") ? "date" : "text"} value={d.info[k]} onChange={(e) => setInfo(k, e.target.value)} /></label>
            ))}
            <label className="text-sm sm:col-span-2">هدف القياس<textarea className={inp} rows={2} value={d.info.goal} onChange={(e) => setInfo("goal", e.target.value)} /></label>
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="mb-3 font-display text-lg">ماذا تقيس؟</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {([["programs", "برامج ومبادرات", "برنامج أو أكثر، بعدد المحققين أو النسبة أو متوسط الاستبانة"], ["test", "اختبار تشخيصي", "درجة كل طالب قبل البرنامج العلاجي وبعده"]] as const).map(([k, l, s]) => (
              <button key={k} onClick={() => set({ mode: k })} className={`rounded-xl border p-4 text-right transition ${d.mode === k ? "border-gold bg-gold/10" : "border-border hover:border-gold/60"}`}>
                <div className="font-bold">{l}</div><div className="text-xs text-muted-foreground">{s}</div>
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-end gap-4 rounded-lg bg-muted/40 p-3 text-sm">
            <span className="font-medium">معيار الحكم:</span>
            <label>أثر مرتفع من (نقطة)<input className={`${inp} w-24`} type="number" value={d.th.high} onChange={(e) => set({ th: { ...d.th, high: +e.target.value } })} /></label>
            <label>أثر متوسط من (نقطة)<input className={`${inp} w-24`} type="number" value={d.th.mid} onChange={(e) => set({ th: { ...d.th, mid: +e.target.value } })} /></label>
          </div>
        </section>

        {d.mode === "programs" ? (
          <section className="space-y-4">
            <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4 text-sm">
              <span className="font-medium">طريقة الإدخال:</span>
              {([["count", "بعدد المحققين"], ["percent", "بالنسبة المئوية"], ["mean", "بمتوسط الاستبانة"]] as const).map(([k, l]) => (
                <button key={k} onClick={() => set({ input: k })} className={`rounded-full border px-3 py-1 ${d.input === k ? "border-gold bg-gold/15" : "border-border"}`}>{l}</button>
              ))}
              {d.input === "mean" && <label>الدرجة العظمى للمقياس<input className={`${inp} w-20`} value={d.scaleMax} onChange={(e) => set({ scaleMax: e.target.value })} /></label>}
            </div>
            {progs.map(({ p, c }, i) => (
              <div key={i} className="rounded-xl border border-border bg-card p-4">
                <div className="mb-3 flex items-center justify-between"><span className="grid h-7 w-7 place-items-center rounded-full bg-primary text-xs text-primary-foreground">{i + 1}</span>
                  {d.programs.length > 1 && <button onClick={() => set({ programs: d.programs.filter((_, j) => j !== i) })} className="text-destructive" aria-label="حذف"><X className="h-4 w-4" /></button>}</div>
                <div className="grid gap-3 sm:grid-cols-4">
                  <label className="text-sm sm:col-span-2">المجال / البرنامج<input className={inp} value={p.name} onChange={(e) => setProg(i, { name: e.target.value })} /></label>
                  <label className="text-sm sm:col-span-2">الفئة المستهدفة<input className={inp} value={p.target_group} onChange={(e) => setProg(i, { target_group: e.target.value })} /></label>
                  {d.input === "count" && <label className="text-sm">المستهدفون<input className={inp} inputMode="decimal" value={p.total} onChange={(e) => setProg(i, { total: e.target.value })} /></label>}
                  <label className="text-sm">{d.input === "count" ? "المحققون قبل" : d.input === "percent" ? "النسبة قبل ٪" : "المتوسط قبل"}<input className={inp} inputMode="decimal" value={p.pre} onChange={(e) => setProg(i, { pre: e.target.value })} /></label>
                  <label className="text-sm">{d.input === "count" ? "المحققون بعد" : d.input === "percent" ? "النسبة بعد ٪" : "المتوسط بعد"}<input className={inp} inputMode="decimal" value={p.post} onChange={(e) => setProg(i, { post: e.target.value })} /></label>
                  <label className="text-sm">المستهدف ٪<input className={inp} inputMode="decimal" value={p.goal} onChange={(e) => setProg(i, { goal: e.target.value })} /></label>
                  <div className="text-sm">اتجاه التحسّن<div className="mt-1 flex gap-1">{([["up", "ارتفاع"], ["down", "انخفاض"]] as const).map(([k, l]) => <button key={k} onClick={() => setProg(i, { dir: k })} className={`flex-1 rounded-lg border px-2 py-2 ${p.dir === k ? "border-gold bg-gold/15" : "border-border"}`}>{l}</button>)}</div></div>
                </div>
                {c && (
                  <div className="mt-4 grid items-center gap-4 rounded-lg bg-muted/40 p-3 sm:grid-cols-[1fr_auto]">
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                      <span>القبلي <b>{fmt(c.pre)}٪</b></span><span>البعدي <b>{fmt(c.post)}٪</b></span>
                      <span>مقدار التغيّر <b>{fmt(c.points)} نقطة</b></span><span>نسبة التغيّر <b>{fmt(c.rel)}٪</b></span>
                      {c.met !== null && <span>المستهدف {p.goal}٪ <b className={c.met ? "text-primary" : "text-destructive"}>{c.met ? "تحقق" : "لم يتحقق"}</b></span>}
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${tone(c.level)}`}>{c.level}</span>
                  </div>
                )}
              </div>
            ))}
            <Button variant="outline" onClick={() => set({ programs: [...d.programs, blankProg()] })}><Plus className="h-4 w-4" />إضافة برنامج</Button>
          </section>
        ) : (
          <section className="space-y-4">
            <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-3">
              {([["skill", "الاختبار أو المهارة"], ["subject", "المادة"], ["cls", "الصف والفصل"], ["max", "الدرجة العظمى"], ["master", "حدّ الإتقان ٪"], ["remedial", "حدّ الحاجة إلى العلاج ٪"]] as const).map(([k, l]) => (
                <label key={k} className="text-sm">{l}<input className={inp} value={d.test[k]} onChange={(e) => setTest({ [k]: e.target.value })} /></label>
              ))}
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="mb-2 text-sm text-muted-foreground">الصق من Excel أو نور: كل طالب في سطر — الاسم ثم القبلي ثم البعدي. اكتب «غ» للغائب.</p>
              <textarea className={inp} rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} />
              <div className="mt-2 flex gap-2"><Button variant="outline" onClick={addPasted} disabled={!paste.trim()}>إضافة إلى الجدول</Button>
                <Button variant="outline" onClick={() => setTest({ students: [...d.test.students, { name: "", pre: "", post: "" }] })}><Plus className="h-4 w-4" />طالب</Button></div>
              {tc.rows.length > 0 && (
                <div className="mt-4 overflow-x-auto"><table className="w-full text-sm">
                  <thead><tr className="border-b border-border text-muted-foreground"><th className="p-2 text-right">م</th><th className="p-2 text-right">الاسم</th><th className="p-2">القبلي</th><th className="p-2">البعدي</th><th className="p-2">الكسب</th><th className="p-2">المستوى بعد</th><th /></tr></thead>
                  <tbody>{tc.rows.map((r, i) => (
                    <tr key={i} className="border-b border-border">
                      <td className="p-1">{i + 1}</td>
                      <td className="p-1"><input className={inp} value={r.name} onChange={(e) => setTest({ students: d.test.students.map((s, j) => j === i ? { ...s, name: e.target.value } : s) })} /></td>
                      <td className="p-1"><input className={`${inp} w-20`} value={r.pre} onChange={(e) => setTest({ students: d.test.students.map((s, j) => j === i ? { ...s, pre: e.target.value } : s) })} /></td>
                      <td className="p-1"><input className={`${inp} w-20`} value={r.post} onChange={(e) => setTest({ students: d.test.students.map((s, j) => j === i ? { ...s, post: e.target.value } : s) })} /></td>
                      <td className="p-1 text-center">{r.absent ? "غائب" : `${fmt(r.gain)}`}</td>
                      <td className="p-1 text-center text-xs">{r.after}</td>
                      <td className="p-1"><button onClick={() => setTest({ students: d.test.students.filter((_, j) => j !== i) })} className="text-destructive" aria-label="حذف"><X className="h-4 w-4" /></button></td>
                    </tr>))}</tbody>
                </table></div>
              )}
            </div>
            {tc.count > 0 && (
              <div className="grid gap-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-[1fr_auto]">
                <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                  <span>متوسط القبلي <b>{fmt(tc.preAvg)}٪</b></span><span>متوسط البعدي <b>{fmt(tc.postAvg)}٪</b></span><span>مقدار التغيّر <b>{fmt(tc.points)} نقطة</b></span>
                  <span>الكسب المعدّل <b>{fmt(tc.g)}٪</b></span><span>حجم الأثر <b>{tc.d} ({dLabel(tc.d)})</b></span><span>المتقنون <b>{tc.masterPre} ← {tc.masterPost}</b></span>
                  <span className={`w-fit rounded-full px-3 py-1 text-xs font-bold ${tone(tc.level)}`}>{tc.level}</span>
                </div>
                <Bars pre={tc.preAvg} post={tc.postAvg} />
              </div>
            )}
          </section>
        )}

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="mb-2 font-display text-lg">التوصيات والملاحظات</h2>
          <textarea className={inp} rows={3} value={d.recs} onChange={(e) => set({ recs: e.target.value })} />
        </section>
      </main>
    </div>
  );
}

function Report({ d, progs, tc }: { d: Doc; progs: { p: Prog; c: ReturnType<typeof progCalc> }[]; tc: ReturnType<typeof testCalc> }) {
  const info = ([["المسؤول عن التنفيذ", d.info.owner], ["الفئة المستهدفة", d.info.group], ["فترة التنفيذ", d.info.period], ["أداة القياس", d.info.tool], ["القياس القبلي", d.info.preDate], ["القياس البعدي", d.info.postDate], ["هدف القياس", d.info.goal]] as const).filter(([, v]) => v);
  const valid = progs.filter((x) => x.c);
  const cell = "border border-border p-1.5 text-center";
  return (
    <div dir="rtl" className="impact-print mx-auto max-w-[210mm] bg-background p-6 font-sans text-foreground">
      <style>{`@media print{@page{size:A4 portrait;margin:10mm}html,body{background:var(--print-paper)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.impact-print{padding:0!important;max-width:none!important}.impact-print tr,.impact-print .avoid{break-inside:avoid}}`}</style>
      <PrintHeader title={`تقرير قياس الأثر${d.info.title ? ` — ${d.info.title}` : ""}`} />
      {info.length > 0 && <table className="mt-3 w-full border-collapse text-sm"><tbody>{info.map(([k, v]) => <tr key={k}><th className="w-40 border border-border bg-muted p-1.5 text-right">{k}</th><td className="border border-border p-1.5">{v}</td></tr>)}</tbody></table>}
      {d.mode === "programs" ? (<>
        <table className="mt-4 w-full border-collapse text-sm">
          <thead className="bg-primary text-primary-foreground"><tr><th className={cell}>م</th><th className={cell}>المجال</th><th className={cell}>القبلي</th><th className={cell}>البعدي</th><th className={cell}>التغيّر (نقطة)</th><th className={cell}>نسبة التغيّر</th><th className={cell}>المستهدف</th><th className={cell}>مستوى الأثر</th></tr></thead>
          <tbody>{valid.map(({ p, c }, i) => <tr key={i}><td className={cell}>{i + 1}</td><td className={`${cell} text-right`}>{p.name}{p.dir === "down" ? " (انخفاض)" : ""}</td><td className={cell}>{fmt(c!.pre)}٪</td><td className={cell}>{fmt(c!.post)}٪</td><td className={cell}>{fmt(c!.points)}</td><td className={cell}>{fmt(c!.rel)}٪</td><td className={cell}>{c!.met === null ? "—" : c!.met ? "تحقق" : "لم يتحقق"}</td><td className={cell}>{c!.level}</td></tr>)}</tbody>
        </table>
        <div className="avoid mt-4 grid grid-cols-3 gap-3">{valid.map(({ p, c }, i) => <div key={i} className="rounded-lg border border-border p-2"><div className="mb-1 text-center text-xs font-bold">{p.name || `برنامج ${i + 1}`}</div><Bars pre={c!.pre} post={c!.post} /></div>)}</div>
      </>) : (<>
        <table className="mt-4 w-full border-collapse text-sm"><tbody>
          {[["الاختبار / المهارة", d.test.skill], ["المادة", d.test.subject], ["الصف والفصل", d.test.cls], ["عدد الطلاب المقارنين", String(tc.count)], ["متوسط القبلي / البعدي", `${fmt(tc.preAvg)}٪ ← ${fmt(tc.postAvg)}٪`], ["مقدار التغيّر", `${fmt(tc.points)} نقطة (${fmt(tc.rel)}٪)`], ["الكسب المعدّل", `${fmt(tc.g)}٪`], ["حجم الأثر", `${tc.d} (${dLabel(tc.d)})`], ["المتقنون قبل / بعد", `${tc.masterPre} / ${tc.masterPost}`], ["مستوى الأثر", tc.level]].filter(([, v]) => v).map(([k, v]) => <tr key={k}><th className="w-48 border border-border bg-muted p-1.5 text-right">{k}</th><td className="border border-border p-1.5">{v}</td></tr>)}
        </tbody></table>
        <div className="avoid mt-3"><Bars pre={tc.preAvg} post={tc.postAvg} /></div>
        <table className="mt-3 w-full border-collapse text-xs">
          <thead className="bg-primary text-primary-foreground"><tr><th className={cell}>م</th><th className={cell}>الاسم</th><th className={cell}>القبلي ٪</th><th className={cell}>البعدي ٪</th><th className={cell}>الكسب</th><th className={cell}>المستوى قبل</th><th className={cell}>المستوى بعد</th></tr></thead>
          <tbody>{tc.rows.map((r, i) => <tr key={i}><td className={cell}>{i + 1}</td><td className={`${cell} text-right`}>{r.name}</td><td className={cell}>{r.absent ? "غ" : fmt(r.a)}</td><td className={cell}>{r.absent ? "غ" : fmt(r.b)}</td><td className={cell}>{r.absent ? "—" : fmt(r.gain)}</td><td className={cell}>{r.before}</td><td className={cell}>{r.after}</td></tr>)}</tbody>
        </table>
      </>)}
      {d.recs && <div className="avoid mt-4 rounded-lg border border-border p-3 text-sm"><b>التوصيات والملاحظات:</b><p className="mt-1 whitespace-pre-wrap">{d.recs}</p></div>}
      <p className="mt-3 text-[10px] text-muted-foreground">معيار الحكم: أثر مرتفع ≥ {d.th.high} نقطة، متوسط ≥ {d.th.mid}، محدود دون ذلك وفوق الصفر. الحكم قراءة استرشادية.</p>
      {d.info.owner && <div className="avoid mt-8 flex justify-between text-sm"><div>المسؤول عن التنفيذ<br />{d.info.owner}<br />التوقيع: ............</div><div /></div>}
    </div>
  );
}
