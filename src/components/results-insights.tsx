import { useMemo, useState } from "react";
import { ArrowRight, Printer, Search, User, GraduationCap, AlertTriangle, TrendingDown, TrendingUp } from "lucide-react";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { ar, normName } from "@/lib/schedule-utils";
import { byGrade } from "@/lib/grade-order";

type Row = { id?: string; title?: string; subject: string; grade: string; section: string; exam_type: string; max_score: number; thresholds: any; students: { name: string; score: number | null }[]; wizard?: any; created_at?: string };
type Res = { id?: string | undefined; subject: string; grade: string; cls: string; type: string; date: string; name: string; score: number; max: number; pass: number; pct: number; fail: boolean; near: boolean; teachers: string[] };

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

function Bar({ v, danger }: { v: number; danger?: boolean }) {
  return <div className="h-2 w-full overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${danger ? "bg-destructive" : "bg-primary"}`} style={{ width: `${Math.max(2, Math.min(100, v))}%` }} /></div>;
}
function Kpi({ label, value, hint, danger }: { label: string; value: string; hint?: string; danger?: boolean }) {
  return <div className="rounded-xl border border-border bg-background p-3 text-center"><p className="text-[11px] text-muted-foreground">{label}</p><p className={`text-xl font-extrabold ${danger ? "text-destructive" : "text-primary"}`}>{value}</p>{hint ? <p className="text-[10px] text-muted-foreground">{hint}</p> : null}</div>;
}

export function ResultsInsights({ list, onBack, initial = "student" }: { list: Row[]; onBack: () => void; initial?: "student" | "teacher" }) {
  const all = useMemo(() => flatten(list), [list]);
  const [tab, setTab] = useState<"student" | "teacher">(initial);
  const inp = "h-10 rounded-lg border border-input bg-background px-3 text-sm";
  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-3">
        <button onClick={onBack} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></button>
        <h1 className="text-xl font-extrabold text-primary">التقارير التفصيلية</h1>
        <div className="ms-auto flex rounded-lg border border-border bg-card p-1">
          {([["student", "تقرير الطالب المتعثر", User], ["teacher", "تقرير المعلم", GraduationCap]] as const).map(([k, l, I]) => (
            <button key={k} onClick={() => setTab(k)} className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-bold ${tab === k ? "bg-primary text-primary-foreground" : "text-primary"}`}><I className="h-4 w-4" />{l}</button>
          ))}
        </div>
      </div>
      {tab === "student" ? <StudentReport all={all} inp={inp} /> : <TeacherReport all={all} inp={inp} />}
    </div>
  );
}

function StudentReport({ all, inp }: { all: Res[]; inp: string }) {
  const [q, setQ] = useState("");
  const [onlyFail, setOnlyFail] = useState(true);
  const students = useMemo(() => {
    const m = new Map<string, { key: string; name: string; grade: string; cls: string; fails: number; n: number }>();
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
  const rows = useMemo(() => all.filter((r) => normName(r.name) === sel).sort((a, b) => a.subject.localeCompare(b.subject, "ar") || a.date.localeCompare(b.date)), [all, sel]);

  // آخر نتيجة لكل مادة + اتجاه التحسن
  const bySubject = useMemo(() => {
    const m = new Map<string, Res[]>();
    rows.forEach((r) => m.set(r.subject, [...(m.get(r.subject) ?? []), r]));
    return [...m.entries()].map(([subject, rs]) => { const last = rs[rs.length - 1]!; const prev = rs.length > 1 ? rs[rs.length - 2]! : null; return { subject, last, trend: prev ? last.pct - prev.pct : null, history: rs, teachers: [...new Set(rs.flatMap((x) => x.teachers))] }; })
      .sort((a, b) => a.last.pct - b.last.pct);
  }, [rows]);
  const failing = bySubject.filter((s) => s.last.fail);
  const avg = bySubject.length ? bySubject.reduce((n, s) => n + s.last.pct, 0) / bySubject.length : 0;
  const risk = failing.length >= 3 ? { l: "مرتفع", c: "text-destructive" } : failing.length >= 1 ? { l: "متوسط", c: "text-gold" } : { l: "منخفض", c: "text-emerald-700" };

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
      <aside className="no-print space-y-3 rounded-2xl border border-border bg-card p-3">
        <div className="relative"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><input className={`${inp} w-full pr-9`} placeholder="ابحث باسم الطالب أو الفصل" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={onlyFail} onChange={(e) => setOnlyFail(e.target.checked)} /> المتعثرون فقط ({ar(students.filter((s) => s.fails).length)})</label>
        <ul className="max-h-[60vh] space-y-1 overflow-y-auto">{shown.slice(0, 400).map((s) => (
          <li key={s.key}><button onClick={() => setSel(s.key)} className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-start text-sm ${sel === s.key ? "border-gold bg-gold/10" : "border-transparent hover:bg-muted"}`}>
            <span><b className="block text-primary">{s.name}</b><span className="text-[11px] text-muted-foreground">{s.grade} {s.cls}</span></span>
            {s.fails ? <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-bold text-destructive">{ar(s.fails)} مادة</span> : null}
          </button></li>
        ))}{!shown.length ? <li className="py-6 text-center text-xs text-muted-foreground">لا نتائج</li> : null}</ul>
      </aside>
      <section className="rounded-2xl border border-border bg-card p-4">
        {!cur ? <p className="py-16 text-center text-sm text-muted-foreground">اختر طالبًا من القائمة لعرض تقريره التفصيلي في جميع المواد.</p> : (
          <div className="space-y-4">
            <div className="no-print flex justify-end"><button onClick={() => printPage()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground"><Printer className="h-4 w-4" /> طباعة التقرير</button></div>
            <div className="print-only"><PrintHeader /></div>
            <h2 className="text-center text-lg font-extrabold text-primary">التقرير التفصيلي للطالب</h2>
            <table className="w-full border-collapse text-sm"><tbody>
              <tr><td className="w-28 border border-border bg-muted p-2 font-bold">اسم الطالب</td><td className="border border-border p-2 font-bold">{cur.name}</td><td className="w-24 border border-border bg-muted p-2 font-bold">الصف/الفصل</td><td className="border border-border p-2">{cur.grade} {cur.cls}</td></tr>
            </tbody></table>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Kpi label="المواد المحللة" value={ar(bySubject.length)} />
              <Kpi label="مواد التعثر" value={ar(failing.length)} danger={!!failing.length} />
              <Kpi label="متوسط النسبة" value={`${ar(r1(avg))}٪`} />
              <div className="rounded-xl border border-border bg-background p-3 text-center"><p className="text-[11px] text-muted-foreground">مستوى الخطورة</p><p className={`text-xl font-extrabold ${risk.c}`}>{risk.l}</p></div>
            </div>
            <table className="w-full border-collapse text-sm">
              <thead><tr className="bg-primary text-primary-foreground">{["المادة", "المعلم", "آخر اختبار", "الدرجة", "النسبة", "الاتجاه", "الحالة"].map((h) => <th key={h} className="border border-border p-2">{h}</th>)}</tr></thead>
              <tbody>{bySubject.map((s) => (
                <tr key={s.subject}>
                  <td className="border border-border p-2 font-bold">{s.subject}</td>
                  <td className="border border-border p-2 text-xs">{s.teachers.join("، ") || "—"}</td>
                  <td className="border border-border p-2 text-center text-xs">{s.last.type || "—"}</td>
                  <td className="border border-border p-2 text-center">{ar(s.last.score)} / {ar(s.last.max)}</td>
                  <td className="border border-border p-2"><div className="flex items-center gap-2"><span className="w-10 text-xs">{ar(r1(s.last.pct))}٪</span><Bar v={s.last.pct} danger={s.last.fail} /></div></td>
                  <td className="border border-border p-2 text-center text-xs">{s.trend == null ? "—" : s.trend >= 0 ? <span className="inline-flex items-center gap-1 text-emerald-700"><TrendingUp className="h-3.5 w-3.5" />{ar(r1(s.trend))}</span> : <span className="inline-flex items-center gap-1 text-destructive"><TrendingDown className="h-3.5 w-3.5" />{ar(r1(-s.trend))}</span>}</td>
                  <td className={`border border-border p-2 text-center font-bold ${tone(s.last)}`}>{status(s.last)}</td>
                </tr>
              ))}</tbody>
            </table>
            <div className="rounded-xl border border-gold/40 bg-gold/5 p-3 text-sm">
              <b className="mb-1 flex items-center gap-1.5 text-primary"><AlertTriangle className="h-4 w-4 text-gold" /> التوصيات</b>
              {failing.length ? (
                <ul className="list-disc space-y-1 pe-1 ps-5">
                  <li>إدراج الطالب في الخطة العلاجية للمواد: {failing.map((s) => s.subject).join("، ")}.</li>
                  {failing.length >= 3 ? <li>تعثر في ثلاث مواد فأكثر: يُحال للموجه الطلابي ويُستدعى ولي الأمر لوضع خطة مشتركة.</li> : null}
                  {bySubject.some((s) => s.trend != null && s.trend < 0) ? <li>تراجع ملحوظ في: {bySubject.filter((s) => s.trend != null && s.trend < 0).map((s) => s.subject).join("، ")} — متابعة أسبوعية من معلم المادة.</li> : null}
                  <li>إعادة قياس مستوى الطالب بعد تنفيذ الخطة العلاجية ومقارنة النتائج.</li>
                </ul>
              ) : <p>الطالب مجتاز في جميع المواد المحللة؛ يُوصى بالاستمرار والتحفيز.</p>}
            </div>
            <div className="hidden grid-cols-3 gap-6 pt-8 text-center text-sm print:grid"><div>معلم المادة<br />..............</div><div>الموجه الطلابي<br />..............</div><div>مدير المدرسة<br />..............</div></div>
          </div>
        )}
      </section>
    </div>
  );
}

function TeacherReport({ all, inp }: { all: Res[]; inp: string }) {
  const teachers = useMemo(() => [...new Set(all.flatMap((r) => r.teachers))].sort((a, b) => a.localeCompare(b, "ar")), [all]);
  const [t, setT] = useState("");
  const [q, setQ] = useState("");
  const rows = useMemo(() => all.filter((r) => r.teachers.includes(t)), [all, t]);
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
  const shownT = teachers.filter((x) => !q.trim() || x.includes(q.trim()));

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-4">
        <label className="text-xs font-bold">بحث<input className={`${inp} block w-48`} placeholder="اسم المعلم" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <label className="text-xs font-bold">المعلم<select className={`${inp} block w-64`} value={t} onChange={(e) => setT(e.target.value)}><option value="">— اختر المعلم —</option>{shownT.map((x) => <option key={x}>{x}</option>)}</select></label>
        {t ? <button onClick={() => printPage()} className="ms-auto inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground"><Printer className="h-4 w-4" /> طباعة</button> : null}
      </div>
      {!teachers.length ? <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">لا توجد أسماء معلمين في التحليلات — أضف اسم المعلم في بيانات التحليل.</p>
        : !t ? <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">اختر معلمًا لعرض تقريره التفصيلي.</p> : (
        <section className="space-y-4 rounded-2xl border border-border bg-card p-4">
          <div className="print-only"><PrintHeader /></div>
          <h2 className="text-center text-lg font-extrabold text-primary">التقرير التفصيلي للمعلم: {t}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi label="نتائج الطلاب" value={ar(n)} />
            <Kpi label="متوسط التحصيل" value={`${ar(r1(avg))}٪`} />
            <Kpi label="نسبة النجاح" value={`${ar(r1(n ? ((n - fail) / n) * 100 : 0))}٪`} />
            <Kpi label="الطلاب المتعثرون" value={ar(strug.filter((s) => s.subs.some((x) => x.fail)).length)} danger />
          </div>
          {weakest.length ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3">
              <b className="mb-2 flex items-center gap-1.5 text-sm text-destructive"><TrendingDown className="h-4 w-4" /> المواد/الفصول الأكثر ضعفًا</b>
              <div className="grid gap-2 sm:grid-cols-3">{weakest.map((s, i) => (
                <div key={i} className="rounded-lg border border-border bg-background p-2 text-sm"><b className="text-primary">{s.subject}</b><p className="text-[11px] text-muted-foreground">{s.grade} {s.cls}</p><div className="mt-1 flex items-center gap-2"><span className="text-xs font-bold">{ar(r1(s.avg))}٪</span><Bar v={s.avg} danger /></div></div>
              ))}</div>
            </div>
          ) : null}
          <table className="w-full border-collapse text-sm">
            <thead><tr className="bg-primary text-primary-foreground">{["المادة", "الصف/الفصل", "الطلاب", "المتعثرون", "المتوسط", "النجاح"].map((h) => <th key={h} className="border border-border p-2">{h}</th>)}</tr></thead>
            <tbody>{subjects.map((s, i) => (
              <tr key={i}><td className="border border-border p-2 font-bold">{s.subject}</td><td className="border border-border p-2 text-center">{s.grade} {s.cls}</td><td className="border border-border p-2 text-center">{ar(s.n)}</td><td className="border border-border p-2 text-center font-bold text-destructive">{ar(s.fail)}</td>
                <td className="border border-border p-2"><div className="flex items-center gap-2"><span className="w-10 text-xs">{ar(r1(s.avg))}٪</span><Bar v={s.avg} danger={s.avg < 60} /></div></td><td className="border border-border p-2 text-center">{ar(r1(s.passPct))}٪</td></tr>
            ))}</tbody>
          </table>
          <h3 className="font-extrabold text-primary">الطلاب المتعثرون والمحتاجون للدعم ({ar(strug.length)})</h3>
          {!strug.length ? <p className="text-sm text-muted-foreground">لا يوجد طلاب متعثرون لدى هذا المعلم.</p> : (
            <table className="w-full border-collapse text-sm">
              <thead><tr className="bg-muted">{["م", "الطالب", "الصف/الفصل", "المادة والدرجة"].map((h) => <th key={h} className="border border-border p-2">{h}</th>)}</tr></thead>
              <tbody>{strug.map((s, i) => (
                <tr key={i}><td className="border border-border p-2 text-center">{ar(i + 1)}</td><td className="border border-border p-2 font-bold">{s.name}</td><td className="border border-border p-2 text-center">{s.grade} {s.cls}</td>
                  <td className="border border-border p-2 text-xs">{s.subs.map((x, j) => <span key={j} className={`me-3 inline-block font-bold ${tone(x)}`}>{x.subject}: {ar(x.score)}/{ar(x.max)} ({status(x)})</span>)}</td></tr>
              ))}</tbody>
            </table>
          )}
          <div className="rounded-xl border border-gold/40 bg-gold/5 p-3 text-sm">
            <b className="mb-1 block text-primary">التوصيات</b>
            <ul className="list-disc space-y-1 ps-5">
              {weakest[0] ? <li>التركيز في الخطة العلاجية على {weakest[0].subject} ({weakest[0].grade} {weakest[0].cls}) بمتوسط {ar(r1(weakest[0].avg))}٪.</li> : null}
              {strug.length ? <li>تنفيذ برنامج دعم فردي لـ {ar(strug.length)} طالبًا مع متابعة أسبوعية وإعادة قياس.</li> : null}
              <li>تبادل الخبرات مع زملاء المادة في الفصول الأعلى أداءً وتنويع استراتيجيات التدريس.</li>
            </ul>
          </div>
          <div className="hidden grid-cols-2 gap-6 pt-8 text-center text-sm print:grid"><div>المعلم<br />..............</div><div>مدير المدرسة<br />..............</div></div>
        </section>
      )}
    </div>
  );
}
