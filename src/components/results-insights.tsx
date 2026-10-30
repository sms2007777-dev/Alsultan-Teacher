import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowRight, BarChart3, BrainCircuit, Check, Loader2, Printer, Search, Send, User, GraduationCap, AlertTriangle, TrendingDown, TrendingUp } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { ar, normName } from "@/lib/schedule-utils";
import { byGrade, gradeSectionLabel } from "@/lib/grade-order";
import { diagnoseStudent, diagnoseTeacher, teacherDirectory, type DiagAI } from "@/lib/results-ai.functions";

type Row = { id?: string; title?: string; subject: string; grade: string; section: string; exam_type: string; max_score: number; thresholds: any; students: { name: string; score: number | null }[]; wizard?: any; created_at?: string };
type Res = { id?: string | undefined; subject: string; grade: string; cls: string; type: string; date: string; name: string; score: number; max: number; pass: number; pct: number; fail: boolean; near: boolean; teachers: string[] };
type StudentAgg = { key: string; name: string; grade: string; cls: string; fails: number; n: number };
type SubjView = { subject: string; last: Res; trend: number | null; history: Res[]; teachers: string[] };

const r1 = (n: number) => Math.round(n * 10) / 10;
const split = (s: unknown) => String(s ?? "").split(/[،,]/).map((x) => x.trim()).filter(Boolean);

/** يحوّل كل التحليلات المحفوظة إلى نتائج فردية (طالب × مادة × اختبار) */
export function flatten(list: Row[]): Res[] {
  const out: Res[] = [];
  for (const r of list) {
    const w = r.wizard;
    const max = Number(w?.set?.max ?? r.max_score) || 100;
    const pass = Number(w?.set?.pass ?? Math.round(((r.thresholds?.struggling ?? 50) / 100) * max));
    const teachers = split(w?.info?.teacher);
    const rows: { n: string; s: unknown; c: string }[] = w?.classes
      ? w.classes.slice(0, w.set?.count ?? w.classes.length).flatMap((c: any) => (c.st ?? []).map((s: any) => ({ n: s.n, s: w.set?.mode === "compare" ? s.b : s.a, c: c.name })))
      : (r.students ?? []).map((s) => ({ n: s.name, s: s.score, c: r.section }));
    for (const s of rows) {
      if (!s.n?.trim() || typeof s.s !== "number" || isNaN(s.s)) continue;
      const p = (s.s / max) * 100;
      out.push({ id: r.id, subject: r.subject || "—", grade: r.grade || "", cls: s.c || "", type: r.exam_type || "", date: r.created_at ?? "", name: s.n.trim(), score: s.s, max, pass, pct: p, fail: s.s < pass, near: s.s >= pass && s.s < pass + 0.1 * max, teachers });
    }
  }
  return out;
}

const tone = (x: Res) => (x.fail ? "text-destructive" : x.near ? "text-gold" : "text-emerald-700");
const status = (x: Res) => (x.fail ? "متعثر" : x.near ? "يحتاج دعمًا" : "مجتاز");
const studentRows = (all: Res[], key: string) => all.filter((r) => normName(r.name) === key).sort((a, b) => a.subject.localeCompare(b.subject, "ar") || a.date.localeCompare(b.date));
const bySubjectOf = (rows: Res[]): SubjView[] => {
  const m = new Map<string, Res[]>();
  rows.forEach((r) => m.set(r.subject, [...(m.get(r.subject) ?? []), r]));
  return [...m.entries()].map(([subject, rs]) => { const last = rs[rs.length - 1]!; const prev = rs.length > 1 ? rs[rs.length - 2]! : null; return { subject, last, trend: prev ? last.pct - prev.pct : null, history: rs, teachers: [...new Set(rs.flatMap((x) => x.teachers))] }; })
    .sort((a, b) => a.last.pct - b.last.pct);
};
const riskOf = (failing: number) => (failing >= 3 ? { l: "مرتفع", c: "text-destructive" } : failing >= 1 ? { l: "متوسط", c: "text-gold" } : { l: "منخفض", c: "text-emerald-700" });
/** مطابقة مرنة بين اسم دليل المعلمين والاسم المكتوب في التحليل */
const matchT = (a: string, b: string) => { const x = normName(a), y = normName(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };

function Bar({ v, danger, gold }: { v: number; danger?: boolean; gold?: boolean }) {
  return <div className="h-2 w-full overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${danger ? "bg-destructive" : gold ? "bg-gold" : "bg-primary"}`} style={{ width: `${Math.max(2, Math.min(100, v))}%` }} /></div>;
}
function Kpi({ label, value, hint, danger }: { label: string; value: string; hint?: string; danger?: boolean }) {
  return <div className="rounded-xl border border-border bg-background p-3 text-center"><p className="text-[11px] text-muted-foreground">{label}</p><p className={`text-xl font-extrabold ${danger ? "text-destructive" : "text-primary"}`}>{value}</p>{hint ? <p className="text-[10px] text-muted-foreground">{hint}</p> : null}</div>;
}

export function ResultsInsights({ list, onBack, initial = "student", isAdmin = false }: { list: Row[]; onBack: () => void; initial?: "student" | "teacher"; isAdmin?: boolean }) {
  const all = useMemo(() => flatten(list), [list]);
  const [tab, setTab] = useState<"student" | "teacher" | "compare">(initial);
  const inp = "h-10 rounded-lg border border-input bg-background px-3 text-sm";
  return (
    <div className="space-y-4">
      <style>{`.ri-batch{display:none}@media print{body.ri-batching .ri-screen{display:none!important}body.ri-batching .ri-batch{display:block!important}.ri-batch .ri-page{page-break-after:always;break-after:page}}`}</style>
      <div className="no-print flex flex-wrap items-center gap-3">
        <button onClick={onBack} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></button>
        <h1 className="text-xl font-extrabold text-primary">التقارير التفصيلية</h1>
        <div className="ms-auto flex flex-wrap rounded-lg border border-border bg-card p-1">
          {([["student", "تقرير الطالب المتعثر", User], ["teacher", "تقرير المعلم", GraduationCap], ["compare", "مقارنات بيانية", BarChart3]] as const).map(([k, l, I]) => (
            <button key={k} onClick={() => setTab(k)} className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-bold ${tab === k ? "bg-primary text-primary-foreground" : "text-primary"}`}><I className="h-4 w-4" />{l}</button>
          ))}
        </div>
      </div>
      <div className="ri-screen">
        {tab === "student" ? <StudentReport all={all} inp={inp} isAdmin={isAdmin} /> : tab === "teacher" ? <TeacherReport all={all} inp={inp} /> : <CompareView all={all} />}
      </div>
    </div>
  );
}

/* ============ مستند تقرير الطالب (للشاشة والطباعة الفردية والجماعية) ============ */

function StudentDoc({ cur, subj, ai }: { cur: StudentAgg; subj: SubjView[]; ai?: DiagAI | null }) {
  const failing = subj.filter((s) => s.last.fail);
  const avg = subj.length ? subj.reduce((n, s) => n + s.last.pct, 0) / subj.length : 0;
  const risk = riskOf(failing.length);
  return (
    <div className="space-y-4">
      <div className="print-only"><PrintHeader /></div>
      <h2 className="text-center text-lg font-extrabold text-primary">التقرير التفصيلي للطالب</h2>
      <table className="w-full border-collapse text-sm"><tbody>
        <tr><td className="w-28 border border-border bg-muted p-2 font-bold">اسم الطالب</td><td className="border border-border p-2 font-bold">{cur.name}</td><td className="w-24 border border-border bg-muted p-2 font-bold">الصف/الفصل</td><td className="border border-border p-2">{gradeSectionLabel(cur.grade, cur.cls)}</td></tr>
      </tbody></table>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label="المواد المحللة" value={ar(subj.length)} />
        <Kpi label="مواد التعثر" value={ar(failing.length)} danger={!!failing.length} />
        <Kpi label="متوسط النسبة" value={`${ar(r1(avg))}٪`} />
        <div className="rounded-xl border border-border bg-background p-3 text-center"><p className="text-[11px] text-muted-foreground">مستوى الخطورة</p><p className={`text-xl font-extrabold ${risk.c}`}>{risk.l}</p></div>
      </div>
      <table className="w-full border-collapse text-sm">
        <thead><tr className="bg-primary text-primary-foreground">{["المادة", "المعلم", "آخر اختبار", "الدرجة", "النسبة", "الاتجاه", "الحالة"].map((h) => <th key={h} className="border border-border p-2">{h}</th>)}</tr></thead>
        <tbody>{subj.map((s) => (
          <tr key={s.subject}>
            <td className="border border-border p-2 font-bold">{s.subject}</td>
            <td className="border border-border p-2 text-xs">{s.teachers.join("، ") || "—"}</td>
            <td className="border border-border p-2 text-center text-xs">{s.last.type || "—"}</td>
            <td className="border border-border p-2 text-center">{ar(s.last.score)} / {ar(s.last.max)}</td>
            <td className="border border-border p-2"><div className="flex items-center gap-2"><span className="w-10 text-xs">{ar(r1(s.last.pct))}٪</span><Bar v={s.last.pct} danger={s.last.fail} gold={s.last.near} /></div></td>
            <td className="border border-border p-2 text-center text-xs">{s.trend == null ? "—" : s.trend >= 0 ? <span className="inline-flex items-center gap-1 text-emerald-700"><TrendingUp className="h-3.5 w-3.5" />{ar(r1(s.trend))}</span> : <span className="inline-flex items-center gap-1 text-destructive"><TrendingDown className="h-3.5 w-3.5" />{ar(r1(-s.trend))}</span>}</td>
            <td className={`border border-border p-2 text-center font-bold ${tone(s.last)}`}>{status(s.last)}</td>
          </tr>
        ))}</tbody>
      </table>
      <div className="rounded-xl border border-gold/40 bg-gold/5 p-3 text-sm">
        <b className="mb-1 flex items-center gap-1.5 text-primary"><AlertTriangle className="h-4 w-4 text-gold" /> التوصيات</b>
        {ai?.diagnosis.length || ai?.recommendations.length ? (
          <>
            {ai!.diagnosis.length ? <><b className="block text-primary">التشخيص</b><ul className="list-disc space-y-1 pe-1 ps-5">{ai!.diagnosis.map((t, i) => <li key={i}>{t}</li>)}</ul></> : null}
            {ai!.recommendations.length ? <><b className="mt-2 block text-primary">التوصيات</b><ul className="list-disc space-y-1 pe-1 ps-5">{ai!.recommendations.map((t, i) => <li key={i}>{t}</li>)}</ul></> : null}
          </>
        ) : failing.length ? (
          <ul className="list-disc space-y-1 pe-1 ps-5">
            <li>إدراج الطالب في الخطة العلاجية للمواد: {failing.map((s) => s.subject).join("، ")}.</li>
            {failing.length >= 3 ? <li>تعثر في ثلاث مواد فأكثر: يُحال للموجه الطلابي ويُستدعى ولي الأمر لوضع خطة مشتركة.</li> : null}
            {subj.some((s) => s.trend != null && s.trend < 0) ? <li>تراجع ملحوظ في: {subj.filter((s) => s.trend != null && s.trend < 0).map((s) => s.subject).join("، ")} — متابعة أسبوعية من معلم المادة.</li> : null}
            <li>إعادة قياس مستوى الطالب بعد تنفيذ الخطة العلاجية ومقارنة النتائج.</li>
          </ul>
        ) : <p>الطالب مجتاز في جميع المواد المحللة؛ يُوصى بالاستمرار والتحفيز.</p>}
      </div>
      <div className="hidden grid-cols-3 gap-6 pt-8 text-center text-sm print:grid"><div>معلم المادة<br />..............</div><div>الموجه الطلابي<br />..............</div><div>مدير المدرسة<br />..............</div></div>
    </div>
  );
}

/* ============ تقرير الطالب المتعثر ============ */

function StudentReport({ all, inp, isAdmin }: { all: Res[]; inp: string; isAdmin: boolean }) {
  const [q, setQ] = useState("");
  const [onlyFail, setOnlyFail] = useState(true);
  const [busyAI, setBusyAI] = useState(false);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [batch, setBatch] = useState<StudentAgg[] | null>(null);
  const [aiMap, setAiMap] = useState<Record<string, DiagAI>>({});
  const diag = useServerFn(diagnoseStudent);

  const students = useMemo(() => {
    const m = new Map<string, StudentAgg>();
    for (const r of all) {
      const k = normName(r.name);
      const e = m.get(k) ?? { key: k, name: r.name, grade: r.grade, cls: r.cls, fails: 0, n: 0 };
      e.n++; if (r.fail) e.fails++; m.set(k, e);
    }
    return [...m.values()].sort(byGrade((s) => s.grade, (s) => s.cls)).sort((a, b) => (onlyFail ? b.fails - a.fails : 0));
  }, [all, onlyFail]);
  const shown = students.filter((s) => (!onlyFail || s.fails > 0) && (!q.trim() || normName(s.name).includes(normName(q)) || s.cls.includes(q.trim())));
  const [sel, setSel] = useState<string>("");
  const cur = students.find((s) => s.key === sel);
  const rows = useMemo(() => (sel ? studentRows(all, sel) : []), [all, sel]);
  const subj = useMemo(() => bySubjectOf(rows), [rows]);
  const ai = sel ? aiMap[sel] ?? null : null;

  const genAI = async () => {
    if (!cur || !subj.length) return;
    setBusyAI(true);
    try {
      const r = await diag({ data: {
        name: cur.name, grade: cur.grade, cls: cur.cls,
        avg: subj.reduce((n, s) => n + s.last.pct, 0) / subj.length,
        failing: subj.filter((s) => s.last.fail).map((s) => s.subject),
        subjects: subj.map((s) => ({ subject: s.subject, teacher: s.teachers.join("، "), type: s.last.type, pct: s.last.pct, trend: s.trend, status: status(s.last) })),
      } });
      setAiMap((m) => ({ ...m, [cur.key]: r }));
      toast.success("ولّد التشخيص والتوصيات — راجعه وحرّره قبل الطباعة");
    } catch (e: any) { toast.error(e?.message ?? "تعذّر التوليد"); }
    setBusyAI(false);
  };

  const sendCounselor = async () => {
    if (!cur || !subj.length || sending) return;
    const failing = subj.filter((s) => s.last.fail);
    setSending(true);
    const body = [
      `الطالب: ${cur.name} — ${gradeSectionLabel(cur.grade, cur.cls)}`,
      `متوسط النسبة: ${ar(r1(subj.reduce((n, s) => n + s.last.pct, 0) / subj.length))}٪`,
      failing.length ? `مواد التعثر:\n${failing.map((s) => `- ${s.subject}: ${ar(s.last.score)}/${ar(s.last.max)} (${ar(r1(s.last.pct))}٪)`).join("\n")}` : "لا توجد مواد تعثر حالية",
      "المصدر: تقرير الطالب المتعثر في تحليل النتائج.",
    ].join("\n");
    const { error } = await supabase.from("admin_notifications").insert({
      kind: "struggler_referral", title: `إحالة طالب متعثر — ${cur.name}`, body,
      details: { name: cur.name, grade: cur.grade, cls: cur.cls, failing: failing.map((s) => s.subject) }, created_by_email: "",
    } as never);
    setSending(false);
    if (error) { toast.error("تعذّر الإرسال"); return; }
    setSent((s) => new Set(s).add(cur.key));
    toast.success("أُرسل التقرير للموجه الطلابي");
  };

  const cleanup = () => { document.body.classList.remove("ri-batching"); setBatch(null); };
  const doBatch = () => {
    const targets = shown.filter((s) => s.fails > 0 || !onlyFail).slice(0, 40);
    if (!targets.length) { toast.error("لا يوجد طلاب متعثرون للطباعة"); return; }
    if (!confirm(`سيُعَدّ تقرير مفصّل لـ ${ar(targets.length)} طالبًا، كل تقرير في صفحة مستقلة. متابعة؟`)) return;
    setBatch(targets);
    document.body.classList.add("ri-batching");
    setTimeout(() => {
      printPage();
      window.addEventListener("afterprint", cleanup, { once: true });
      setTimeout(cleanup, 12000);
    }, 150);
  };

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <aside className="no-print space-y-3 rounded-2xl border border-border bg-card p-3">
        <div className="relative"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><input className={`${inp} w-full pr-9`} placeholder="ابحث باسم الطالب أو الفصل" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={onlyFail} onChange={(e) => setOnlyFail(e.target.checked)} /> المتعثرون فقط ({ar(students.filter((s) => s.fails).length)})</label>
        <button onClick={doBatch} className="flex w-full items-center justify-center gap-2 rounded-lg border border-gold bg-gold/10 px-3 py-2 text-xs font-bold text-primary"><Printer className="h-4 w-4" /> طباعة جماعية لتقارير المتعثرين</button>
        <ul className="max-h-[50vh] space-y-1 overflow-y-auto">{shown.slice(0, 400).map((s) => (
          <li key={s.key}><button onClick={() => setSel(s.key)} className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-start text-sm ${sel === s.key ? "border-gold bg-gold/10" : "border-transparent hover:bg-muted"}`}>
            <span><b className="block text-primary">{s.name}</b><span className="text-[11px] text-muted-foreground">{gradeSectionLabel(s.grade, s.cls)}</span></span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              {s.fails ? <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-bold text-destructive">{ar(s.fails)} مادة</span> : null}
              {sent.has(s.key) ? <span className="text-[10px] font-bold text-emerald-700">أُحيل للموجه ✓</span> : null}
            </span>
          </button></li>
        ))}{!shown.length ? <li className="py-6 text-center text-xs text-muted-foreground">لا نتائج</li> : null}</ul>
      </aside>
      <section className="rounded-2xl border border-border bg-card p-4">
        {!cur ? <p className="py-16 text-center text-sm text-muted-foreground">اختر طالبًا من القائمة لعرض تقريره التفصيلي في جميع المواد.</p> : (
          <div className="space-y-4">
            <div className="no-print flex flex-wrap justify-end gap-2">
              <button onClick={genAI} disabled={busyAI} className="inline-flex h-10 items-center gap-2 rounded-lg border border-gold bg-gold/10 px-4 text-sm font-bold text-primary disabled:opacity-60">{busyAI ? <Loader2 className="h-4 w-4 animate-spin" /> : <BrainCircuit className="h-4 w-4" />} تشخيص وتوصيات ذكية</button>
              {isAdmin ? <button onClick={sendCounselor} disabled={sending} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-background px-4 text-sm font-bold text-primary disabled:opacity-60">{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {sent.has(cur.key) ? "أُرسل للموجه الطلابي" : "إرسال للموجه الطلابي"}</button> : null}
              <button onClick={() => printPage()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground"><Printer className="h-4 w-4" /> طباعة التقرير</button>
            </div>
            {ai ? (
              <div className="no-print space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-3">
                <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-700"><Check className="h-4 w-4" /> صياغة ذكية جاهزة — راجعها وحرّرها قبل الطباعة، وتُطبع مكان التوصيات الافتراضية.</p>
                <label className="block text-[11px] font-bold text-muted-foreground">التشخيص (سطر لكل ملاحظة)
                  <textarea rows={3} className="mt-1 w-full rounded-lg border border-input bg-background px-2 py-1.5 text-sm [field-sizing:content]" value={ai.diagnosis.join("\n")} onChange={(e) => setAiMap((m) => ({ ...m, [cur.key]: { ...ai, diagnosis: e.target.value.split("\n") } }))} />
                </label>
                <label className="block text-[11px] font-bold text-muted-foreground">التوصيات (سطر لكل توصية)
                  <textarea rows={4} className="mt-1 w-full rounded-lg border border-input bg-background px-2 py-1.5 text-sm [field-sizing:content]" value={ai.recommendations.join("\n")} onChange={(e) => setAiMap((m) => ({ ...m, [cur.key]: { ...ai, recommendations: e.target.value.split("\n") } }))} />
                </label>
              </div>
            ) : null}
            <StudentDoc cur={cur} subj={subj} ai={ai} />
          </div>
        )}
        </section>
      </div>
      {batch ? (
        <div className="ri-batch" aria-hidden>
          {batch.map((s) => (
            <div key={s.key} className="ri-page"><StudentDoc cur={s} subj={bySubjectOf(studentRows(all, s.key))} ai={aiMap[s.key] ?? null} /></div>
          ))}
        </div>
      ) : null}
    </>
  );
}

/* ============ تقرير المعلم ============ */

function TeacherReport({ all, inp }: { all: Res[]; inp: string }) {
  const dir = useServerFn(teacherDirectory);
  const [dirNames, setDirNames] = useState<string[]>([]);
  const [busyAI, setBusyAI] = useState(false);
  const [ai, setAi] = useState<DiagAI | null>(null);
  const diag = useServerFn(diagnoseTeacher);
  useEffect(() => { dir().then((r) => setDirNames(r.names)).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const analysisNames = useMemo(() => [...new Set(all.flatMap((r) => r.teachers))], [all]);
  const teachers = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const n of dirNames) { const k = normName(n); if (k && !seen.has(k)) { seen.add(k); out.push(n); } }
    // أسماء التحليلات تُضاف فقط إن لم تطابق أي معلم في الدليل (مطابقة مرنة) — يمنع تكرار المعلم باسمين
    if (dirNames.length) for (const n of analysisNames) { const k = normName(n); if (k && !seen.has(k) && !out.some((d) => matchT(d, n))) { seen.add(k); out.push(n); } }
    return out.sort((a, b) => a.localeCompare(b, "ar"));
  }, [dirNames, analysisNames]);
  const [t, setT] = useState("");
  const [q, setQ] = useState("");
  const rows = useMemo(() => all.filter((r) => r.teachers.some((x) => matchT(x, t))), [all, t]);
  const subjects = useMemo(() => {
    const m = new Map<string, Res[]>();
    rows.forEach((r) => { const k = `${r.subject}|${r.grade}|${r.cls}`; m.set(k, [...(m.get(k) ?? []), r]); });
    return [...m.values()].map((rs) => { const n = rs.length; const fail = rs.filter((x) => x.fail).length; return { subject: rs[0]!.subject, grade: rs[0]!.grade, cls: rs[0]!.cls, n, fail, avg: rs.reduce((s, x) => s + x.pct, 0) / n, passPct: ((n - fail) / n) * 100 }; })
      .sort(byGrade((s) => s.grade, (s) => s.cls));
  }, [rows]);
  const weakest = [...subjects].sort((a, b) => a.avg - b.avg).slice(0, 3);
  const strug = useMemo(() => {
    const m = new Map<string, { name: string; grade: string; cls: string; subs: Res[] }>();
    rows.filter((r) => r.fail || r.near).forEach((r) => { const k = normName(r.name); const e = m.get(k) ?? { name: r.name, grade: r.grade, cls: r.cls, subs: [] }; e.subs.push(r); m.set(k, e); });
    return [...m.values()].sort(byGrade((s) => s.grade, (s) => s.cls));
  }, [rows]);
  const n = rows.length, fail = rows.filter((r) => r.fail).length;
  const avg = n ? rows.reduce((s, r) => s + r.pct, 0) / n : 0;
  const passPct = n ? ((n - fail) / n) * 100 : 0;
  const shownT = teachers.filter((x) => !q.trim() || x.includes(q.trim()));
  const inDirectory = !!t && dirNames.some((d) => matchT(d, t));

  const genAI = async () => {
    if (!t || !subjects.length) return;
    setBusyAI(true);
    try {
      const r = await diag({ data: {
        name: t, avg, passPct, struggling: strug.filter((s) => s.subs.some((x) => x.fail)).length, count: n,
        classes: subjects.map((s) => ({ subject: s.subject, grade: s.grade, cls: s.cls, n: s.n, fail: s.fail, avg: s.avg, passPct: s.passPct })),
        strugglers: strug.slice(0, 40).map((s) => ({ name: s.name, grade: s.grade, cls: s.cls, subs: s.subs.map((x) => ({ subject: x.subject, score: x.score, max: x.max, status: status(x) })) })),
      } });
      setAi(r);
      toast.success("ولّد التشخيص والتوصيات — راجعه وحرّره قبل الطباعة");
    } catch (e: any) { toast.error(e?.message ?? "تعذّر التوليد"); }
    setBusyAI(false);
  };

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-4">
        <label className="text-xs font-bold">بحث<input className={`${inp} block w-48`} placeholder="اسم المعلم" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <label className="text-xs font-bold">المعلم (من دليل منسوبي المدرسة)<select className={`${inp} block w-64`} value={t} onChange={(e) => { setT(e.target.value); setAi(null); }}><option value="">— اختر المعلم —</option>{shownT.map((x) => <option key={x}>{x}</option>)}</select></label>
        {t ? <button onClick={genAI} disabled={busyAI} className="inline-flex h-10 items-center gap-2 rounded-lg border border-gold bg-gold/10 px-4 text-sm font-bold text-primary disabled:opacity-60">{busyAI ? <Loader2 className="h-4 w-4 animate-spin" /> : <BrainCircuit className="h-4 w-4" />} تشخيص وتوصيات ذكية</button> : null}
        {t ? <button onClick={() => printPage()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground"><Printer className="h-4 w-4" /> طباعة</button> : null}
        {t && !inDirectory ? <p className="text-[11px] text-gold">هذا الاسم من أسماء التحليلات وليس من دليل منسوبي المدرسة.</p> : null}
      </div>
      {!teachers.length ? <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">لا توجد أسماء معلمين في دليل المنصة ولا في التحليلات.</p>
        : !t ? <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">اختر معلمًا من دليل منسوبي المدرسة لعرض تقريره التفصيلي.</p> : (
        <section className="space-y-4 rounded-2xl border border-border bg-card p-4">
          <div className="print-only"><PrintHeader /></div>
          <h2 className="text-center text-lg font-extrabold text-primary">التقرير التفصيلي للمعلم: {t}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi label="نتائج الطلاب" value={ar(n)} />
            <Kpi label="متوسط التحصيل" value={`${ar(r1(avg))}٪`} />
            <Kpi label="نسبة النجاح" value={`${ar(r1(passPct))}٪`} />
            <Kpi label="الطلاب المتعثرون" value={ar(strug.filter((s) => s.subs.some((x) => x.fail)).length)} danger />
          </div>
          {weakest.length ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3">
              <b className="mb-2 flex items-center gap-1.5 text-sm text-destructive"><TrendingDown className="h-4 w-4" /> المواد/الفصول الأكثر ضعفًا</b>
              <div className="grid gap-2 sm:grid-cols-3">{weakest.map((s, i) => (
                <div key={i} className="rounded-lg border border-border bg-background p-2 text-sm"><b className="text-primary">{s.subject}</b><p className="text-[11px] text-muted-foreground">{gradeSectionLabel(s.grade, s.cls)}</p><div className="mt-1 flex items-center gap-2"><span className="text-xs font-bold">{ar(r1(s.avg))}٪</span><Bar v={s.avg} danger /></div></div>
              ))}</div>
            </div>
          ) : null}
          <table className="w-full border-collapse text-sm">
            <thead><tr className="bg-primary text-primary-foreground">{["المادة", "الصف/الفصل", "الطلاب", "المتعثرون", "المتوسط", "النجاح"].map((h) => <th key={h} className="border border-border p-2">{h}</th>)}</tr></thead>
            <tbody>{subjects.map((s, i) => (
              <tr key={i}><td className="border border-border p-2 font-bold">{s.subject}</td><td className="border border-border p-2 text-center">{gradeSectionLabel(s.grade, s.cls)}</td><td className="border border-border p-2 text-center">{ar(s.n)}</td><td className="border border-border p-2 text-center font-bold text-destructive">{ar(s.fail)}</td>
                <td className="border border-border p-2"><div className="flex items-center gap-2"><span className="w-10 text-xs">{ar(r1(s.avg))}٪</span><Bar v={s.avg} danger={s.avg < 60} gold={s.avg >= 60 && s.avg < 80} /></div></td><td className="border border-border p-2 text-center">{ar(r1(s.passPct))}٪</td></tr>
            ))}</tbody>
          </table>
          <h3 className="font-extrabold text-primary">الطلاب المتعثرون والمحتاجون للدعم ({ar(strug.length)})</h3>
          {!strug.length ? <p className="text-sm text-muted-foreground">لا يوجد طلاب متعثرون لدى هذا المعلم.</p> : (
            <table className="w-full border-collapse text-sm">
              <thead><tr className="bg-muted">{["م", "الطالب", "الصف/الفصل", "المادة والدرجة"].map((h) => <th key={h} className="border border-border p-2">{h}</th>)}</tr></thead>
              <tbody>{strug.map((s, i) => (
                <tr key={i}><td className="border border-border p-2 text-center">{ar(i + 1)}</td><td className="border border-border p-2 font-bold">{s.name}</td><td className="border border-border p-2 text-center">{gradeSectionLabel(s.grade, s.cls)}</td>
                  <td className="border border-border p-2 text-xs">{s.subs.map((x, j) => <span key={j} className={`me-3 inline-block font-bold ${tone(x)}`}>{x.subject}: {ar(x.score)}/{ar(x.max)} ({status(x)})</span>)}</td></tr>
              ))}</tbody>
            </table>
          )}
          <div className="rounded-xl border border-gold/40 bg-gold/5 p-3 text-sm">
            <b className="mb-1 block text-primary">التوصيات</b>
            {ai?.diagnosis.length || ai?.recommendations.length ? (
              <>
                {ai!.diagnosis.length ? <><b className="block text-primary">التشخيص</b><ul className="list-disc space-y-1 ps-5">{ai!.diagnosis.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null}
                {ai!.recommendations.length ? <><b className="mt-2 block text-primary">التوصيات</b><ul className="list-disc space-y-1 ps-5">{ai!.recommendations.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null}
              </>
            ) : (
              <ul className="list-disc space-y-1 ps-5">
                {weakest[0] ? <li>التركيز في الخطة العلاجية على {weakest[0].subject} ({gradeSectionLabel(weakest[0].grade, weakest[0].cls)}) بمتوسط {ar(r1(weakest[0].avg))}٪.</li> : null}
                {strug.length ? <li>تنفيذ برنامج دعم فردي لـ {ar(strug.length)} طالبًا مع متابعة أسبوعية وإعادة قياس.</li> : null}
                <li>تبادل الخبرات مع زملاء المادة في الفصول الأعلى أداءً وتنويع استراتيجيات التدريس.</li>
              </ul>
            )}
          </div>
          {ai ? (
            <div className="no-print space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-3">
              <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-700"><Check className="h-4 w-4" /> صياغة ذكية جاهزة — راجعها وحرّرها قبل الطباعة.</p>
              <label className="block text-[11px] font-bold text-muted-foreground">التشخيص (سطر لكل ملاحظة)
                <textarea rows={3} className="mt-1 w-full rounded-lg border border-input bg-background px-2 py-1.5 text-sm [field-sizing:content]" value={ai.diagnosis.join("\n")} onChange={(e) => setAi({ ...ai, diagnosis: e.target.value.split("\n") })} />
              </label>
              <label className="block text-[11px] font-bold text-muted-foreground">التوصيات (سطر لكل توصية)
                <textarea rows={4} className="mt-1 w-full rounded-lg border border-input bg-background px-2 py-1.5 text-sm [field-sizing:content]" value={ai.recommendations.join("\n")} onChange={(e) => setAi({ ...ai, recommendations: e.target.value.split("\n") })} />
              </label>
            </div>
          ) : null}
          <div className="hidden grid-cols-2 gap-6 pt-8 text-center text-sm print:grid"><div>المعلم<br />..............</div><div>مدير المدرسة<br />..............</div></div>
        </section>
      )}
    </div>
  );
}

/* ============ مقارنات بيانية بين الفصول والمواد ============ */

type Agg = { label: string; n: number; fail: number; avg: number; passPct: number };

function CompareView({ all }: { all: Res[] }) {
  const byClass = useMemo(() => {
    const m = new Map<string, Res[]>();
    all.forEach((r) => { const k = `${r.grade}|${r.cls}`; m.set(k, [...(m.get(k) ?? []), r]); });
    return [...m.entries()].map(([k, rs]) => ({ label: gradeSectionLabel(rs[0]!.grade, rs[0]!.cls), n: rs.length, fail: rs.filter((x) => x.fail).length, avg: rs.reduce((s, x) => s + x.pct, 0) / rs.length, passPct: (rs.filter((x) => !x.fail).length / rs.length) * 100 }))
      .sort(byGrade((s) => s.label, () => ""));
  }, [all]);
  const bySubject = useMemo(() => {
    const m = new Map<string, Res[]>();
    all.forEach((r) => m.set(r.subject, [...(m.get(r.subject) ?? []), r]));
    return [...m.entries()].map(([subject, rs]) => ({ label: subject, n: rs.length, fail: rs.filter((x) => x.fail).length, avg: rs.reduce((s, x) => s + x.pct, 0) / rs.length, passPct: (rs.filter((x) => !x.fail).length / rs.length) * 100 }))
      .sort((a, b) => b.avg - a.avg);
  }, [all]);
  const overall = all.length ? { avg: all.reduce((s, r) => s + r.pct, 0) / all.length, pass: (all.filter((r) => !r.fail).length / all.length) * 100 } : null;
  const barCls = (v: number) => (v < 60 ? "bg-destructive" : v < 80 ? "bg-gold" : "bg-primary");
  const Section = ({ title, rows, note }: { title: string; rows: Agg[]; note: string }) => (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h3 className="mb-1 font-extrabold text-primary">{title}</h3>
      <p className="mb-3 text-xs text-muted-foreground">{note}</p>
      {!rows.length ? <p className="py-4 text-center text-sm text-muted-foreground">لا توجد بيانات.</p> : (
        <div className="space-y-2.5">
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[7rem_1fr] items-center gap-2 sm:grid-cols-[10rem_1fr_9rem]">
              <span className="truncate text-xs font-bold text-primary" title={r.label}>{r.label}</span>
              <div><Bar v={r.avg} danger={r.avg < 60} gold={r.avg >= 60 && r.avg < 80} /></div>
              <span className="hidden items-center gap-3 text-[11px] text-muted-foreground sm:flex">
                <span>المتوسط <b className="text-foreground">{ar(r1(r.avg))}٪</b></span>
                <span>النجاح <b className="text-foreground">{ar(r1(r.passPct))}٪</b></span>
                <span>المتعثرون <b className="text-destructive">{ar(r.fail)}</b></span>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label="إجمالي النتائج" value={ar(all.length)} />
        <Kpi label="عدد الطلاب" value={ar(new Set(all.map((r) => normName(r.name))).size)} />
        <Kpi label="متوسط التحصيل العام" value={overall ? `${ar(r1(overall.avg))}٪` : "—"} />
        <Kpi label="نسبة النجاح العامة" value={overall ? `${ar(r1(overall.pass))}٪` : "—"} />
      </div>
      <Section title="مقارنة الفصول" rows={byClass} note="متوسط التحصيل ونسبة النجاح لكل فصل في جميع المواد المحللة (مرتبة من الصف الأول حتى السادس)." />
      <Section title="مقارنة المواد" rows={bySubject} note="متوسط التحصيل ونسبة النجاح لكل مادة عبر جميع الفصول، مرتبة من الأعلى إلى الأدنى." />
      <p className="rounded-xl border border-border bg-muted/30 p-3 text-[11px] text-muted-foreground">الدليل اللوني: أخضر ٨٠٪ فأعلى، ذهبي من ٦٠٪ إلى أقل من ٨٠٪، أحمر أقل من ٦٠٪.</p>
    </div>
  );
}
