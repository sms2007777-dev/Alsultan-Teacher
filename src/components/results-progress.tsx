import { useEffect, useMemo, useState } from "react";
import { strugglingMessage, waPhone } from "@/lib/parent-cards";
import * as XLSX from "xlsx";
import { ArrowRight, BarChart3, FileSpreadsheet, GitCompareArrows, GraduationCap, HeartPulse, Printer, TrendingDown, TrendingUp, Users, X } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { ar, normName } from "@/lib/schedule-utils";
import { byGrade, gradeSectionLabel, gradeDisplay } from "@/lib/grade-order";
import { buildPlans, buildResults, buildTracks, periodLabel, PERIODS, responseOf, type AnalysisLike, type PeriodKey, type PRes, type Track } from "@/lib/results-progress";
import { ResultsPeriodSummary } from "@/components/results-period-summary";
import { safeSpreadsheetRows } from '@/lib/spreadsheet-security';

type Tab = "link" | "strug" | "teacher" | "charts" | "rem";
const r1 = (n: number) => Math.round(n * 10) / 10;
const pc = (n: number | null | undefined) => (n == null ? "—" : `${ar(r1(n))}٪`);
const C = { p: "var(--primary)", g: "var(--gold)", d: "var(--destructive)", e: "hsl(152 60% 35%)", m: "var(--muted-foreground)" };
const tbl = "w-full border-collapse text-xs [&_td]:border [&_td]:border-border [&_td]:p-1.5 [&_th]:border [&_th]:border-border [&_th]:bg-primary [&_th]:p-1.5 [&_th]:text-primary-foreground";
const matchT = (a: string, b: string) => { const x = normName(a), y = normName(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };
const levelOf = (p: number) => (p < 50 ? "متعثر" : p < 70 ? "منخفض" : p < 90 ? "متوسط" : "متميز");

function Trend({ v }: { v: number | null }) {
  if (v == null) return <span className="text-muted-foreground">—</span>;
  return v >= 0 ? <span className="inline-flex items-center gap-1 text-emerald-700"><TrendingUp className="h-3.5 w-3.5" />{ar(r1(v))}</span> : <span className="inline-flex items-center gap-1 text-destructive"><TrendingDown className="h-3.5 w-3.5" />{ar(r1(-v))}</span>;
}
function Kpi({ l, v, danger }: { l: string; v: string; danger?: boolean }) {
  return <div className="rounded-xl border border-border bg-background p-3 text-center"><p className="text-[11px] text-muted-foreground">{l}</p><p className={`text-xl font-extrabold ${danger ? "text-destructive" : "text-primary"}`}>{v}</p></div>;
}
function exportXlsx(name: string, rows: Record<string, unknown>[]) {
  const ws = XLSX.utils.json_to_sheet(safeSpreadsheetRows(rows)); (ws as any)["!views"] = [{ RTL: true }];
  const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] } as any; XLSX.utils.book_append_sheet(wb, ws, "تقرير");
  XLSX.writeFile(wb, `${name}.xlsx`);
}

export function ResultsProgress({ list, onBack }: { list: AnalysisLike[]; onBack: () => void }) {
  const all = useMemo(() => buildResults(list), [list]);
  const plansAll = useMemo(() => buildPlans(list), [list]);
  const [tab, setTab] = useState<Tab>("link");
  const [f, setF] = useState({ subject: "", grade: "", cls: "", teacher: "", period: "" as "" | PeriodKey });
  const [student, setStudent] = useState<string | null>(null);
  const [tSel, setTSel] = useState("");

  const opts = useMemo(() => ({
    subject: [...new Set(all.map((r) => r.subject))].sort((a, b) => a.localeCompare(b, "ar")),
    grade: [...new Set(all.map((r) => r.grade))].sort(byGrade((x) => x)),
    cls: [...new Set(all.filter((r) => !f.grade || r.grade === f.grade).map((r) => r.cls).filter(Boolean))].sort(byGrade((x) => x)),
    teacher: [...new Set(all.flatMap((r) => r.teachers))].sort((a, b) => a.localeCompare(b, "ar")),
  }), [all, f.grade]);
  const rs = useMemo(() => all.filter((r) => (!f.subject || r.subject === f.subject) && (!f.grade || r.grade === f.grade) && (!f.cls || r.cls === f.cls) && (!f.teacher || r.teachers.some((t) => matchT(t, f.teacher)))), [all, f]);
  const tracksAll = useMemo(() => buildTracks(all), [all]);
  const tracks = useMemo(() => buildTracks(rs).filter((t) => !f.period || t.by[f.period]), [rs, f.period]);
  const plans = useMemo(() => plansAll.filter((p) => (!f.subject || p.subject === f.subject) && (!f.grade || p.grade === f.grade) && (!f.teacher || p.teachers.some((t) => matchT(t, f.teacher)))), [plansAll, f]);
  const cur = (t: Track) => (f.period ? t.by[f.period]! : t.last);
  const strug = useMemo(() => tracks.filter((t) => cur(t).fail).sort((a, b) => cur(a).pct - cur(b).pct), [tracks, f.period]); // eslint-disable-line
  const sel = "h-10 rounded-lg border border-input bg-background px-2 text-sm";
  const card = "rounded-2xl border border-border bg-card p-4 shadow-sm";
  const SName = ({ t }: { t: { name: string } }) => <button onClick={() => setStudent(t.name)} className="font-bold text-primary hover:text-gold hover:underline">{t.name}</button>;
  const doPrint = () => setTimeout(printPage, 50);

  const tabs: [Tab, string, any][] = [["link", "التحليل الترابطي", GitCompareArrows], ["strug", "الطلاب المتعثرون", Users], ["teacher", "تقرير المعلم", GraduationCap], ["charts", "الرسوم البيانية", BarChart3], ["rem", "الربط بالعلاج", HeartPulse]];
  const filterLine = [f.subject, f.grade && gradeDisplay(f.grade), f.cls, f.teacher, f.period && periodLabel(f.period)].filter(Boolean).join(" — ") || "جميع النتائج";

  return (
    <div className="space-y-4">
      <style>{`@media print{.rp-noprint{display:none!important}.rp-modal{position:static!important;background:none!important;padding:0!important}.rp-modal>div{box-shadow:none!important;border:none!important;max-height:none!important;overflow:visible!important}.rp-hide-when-modal{display:none!important}}`}</style>
      <div className="rp-noprint flex flex-wrap items-center gap-3">
        <button onClick={onBack} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></button>
        <h1 className="text-xl font-extrabold text-primary">التحليل الشامل والمتابعة</h1>
        <div className="ms-auto flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1">
          {tabs.map(([k, l, I]) => <button key={k} onClick={() => setTab(k)} className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-bold ${tab === k ? "bg-primary text-primary-foreground" : "text-primary"}`}><I className="h-4 w-4" />{l}</button>)}
        </div>
      </div>
      <div className={`rp-noprint ${card} grid gap-2 sm:grid-cols-3 lg:grid-cols-6`}>
        <select className={sel} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })}><option value="">كل المواد</option>{opts.subject.map((x) => <option key={x}>{x}</option>)}</select>
        <select className={sel} value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value, cls: "" })}><option value="">كل الصفوف</option>{opts.grade.map((x) => <option key={x} value={x}>{gradeDisplay(x)}</option>)}</select>
        <select className={sel} value={f.cls} onChange={(e) => setF({ ...f, cls: e.target.value })}><option value="">كل الفصول</option>{opts.cls.map((x) => <option key={x}>{x}</option>)}</select>
        <select className={sel} value={f.teacher} onChange={(e) => setF({ ...f, teacher: e.target.value })}><option value="">كل المعلمين</option>{opts.teacher.map((x) => <option key={x}>{x}</option>)}</select>
        <select className={sel} value={f.period} onChange={(e) => setF({ ...f, period: e.target.value as PeriodKey | "" })}><option value="">كل الفترات (آخر نتيجة)</option>{PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select>
        <button onClick={() => setF({ subject: "", grade: "", cls: "", teacher: "", period: "" })} className="h-10 rounded-lg border border-border text-sm font-bold text-primary">مسح التصفية</button>
      </div>

      <div className={student ? "rp-hide-when-modal" : ""}>
        <ResultsPeriodSummary list={list} />
        <div className="print-only"><PrintHeader title={tabs.find((t) => t[0] === tab)![1]} sub={filterLine} /></div>
        {!all.length ? <p className={`${card} text-center text-sm text-muted-foreground`}>لا توجد نتائج محفوظة بعد.</p>
          : tab === "link" ? <LinkTab tracks={tracks} SName={SName} card={card} onPrint={doPrint} />
          : tab === "strug" ? <StrugTab rows={strug} cur={cur} SName={SName} card={card} onPrint={doPrint} />
          : tab === "teacher" ? <TeacherTab tracks={tracks} plans={plans} tracksAll={tracksAll} teachers={opts.teacher} t={tSel || f.teacher} setT={setTSel} SName={SName} card={card} onPrint={doPrint} />
          : tab === "charts" ? <ChartsTab tracks={tracks} plans={plans} tracksAll={tracksAll} card={card} />
          : <RemTab plans={plans} tracksAll={tracksAll} SName={SName} card={card} onPrint={doPrint} />}
      </div>
      {student && <StudentModal name={student} tracks={tracksAll.filter((t) => t.key === normName(student))} plans={plansAll} tracksAll={tracksAll} onClose={() => setStudent(null)} />}
    </div>
  );
}

function Tools({ onPrint, onXlsx }: { onPrint: () => void; onXlsx: () => void }) {
  return <div className="rp-noprint flex gap-2"><button onClick={onXlsx} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gold px-3 text-xs font-bold text-primary"><FileSpreadsheet className="h-4 w-4" /> Excel</button><button onClick={onPrint} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground"><Printer className="h-4 w-4" /> طباعة / PDF</button></div>;
}
const pRow = (t: Track) => Object.fromEntries(PERIODS.slice(0, 3).map((p) => [p.label, t.by[p.key] ? r1(t.by[p.key]!.pct) : ""]));

function LinkTab({ tracks, SName, card, onPrint }: any) {
  const [only, setOnly] = useState<"" | "up" | "down" | "rep">("");
  const multi = (tracks as Track[]).filter((t) => t.trend !== "single");
  const rows = (tracks as Track[]).filter((t) => (only === "up" ? t.trend === "up" : only === "down" ? t.trend === "down" : only === "rep" ? t.repeatedFail : true)).sort(byGrade((t: Track) => t.grade, (t: Track) => t.name));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Kpi l="مسارات طالب × مادة" v={ar(tracks.length)} /><Kpi l="مرتبطة بأكثر من فترة" v={ar(multi.length)} />
        <Kpi l="تحسّن" v={ar(multi.filter((t) => t.trend === "up").length)} /><Kpi l="تراجع" v={ar(multi.filter((t) => t.trend === "down").length)} danger />
        <Kpi l="ضعف متكرر" v={ar((tracks as Track[]).filter((t) => t.repeatedFail).length)} danger />
      </div>
      <div className={card}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="rp-noprint flex flex-wrap gap-1 text-xs">{([["", "الكل"], ["up", "المتحسنون"], ["down", "المتراجعون"], ["rep", "ضعف متكرر"]] as const).map(([k, l]) => <button key={k} onClick={() => setOnly(k)} className={`rounded-full border px-3 py-1 font-bold ${only === k ? "border-primary bg-primary text-primary-foreground" : "border-border text-primary"}`}>{l}</button>)}</div>
          <Tools onPrint={onPrint} onXlsx={() => exportXlsx("التحليل الترابطي", rows.map((t) => ({ الطالب: t.name, المادة: t.subject, "الصف/الفصل": gradeSectionLabel(t.grade, t.cls), ...pRow(t), "التغير": t.change == null ? "" : r1(t.change), "مرات التعثر": t.failCount })))} />
        </div>
        <div className="overflow-x-auto"><table className={tbl}><thead><tr><th>الطالب</th><th>المادة</th><th>الصف / الفصل</th>{PERIODS.slice(0, 3).map((p) => <th key={p.key}>{p.label}</th>)}<th>التغير</th><th>الحالة</th></tr></thead>
          <tbody>{rows.map((t) => <tr key={t.key + t.subject}><td><SName t={t} /></td><td>{t.subject}</td><td className="text-center">{gradeSectionLabel(t.grade, t.cls)}</td>
            {PERIODS.slice(0, 3).map((p) => <td key={p.key} className={`text-center ${t.by[p.key]?.fail ? "font-bold text-destructive" : ""}`}>{pc(t.by[p.key]?.pct)}</td>)}
            <td className="text-center"><Trend v={t.change} /></td><td className="text-center">{t.repeatedFail ? <b className="text-destructive">ضعف متكرر</b> : t.trend === "up" ? "تحسّن" : t.trend === "down" ? "تراجع" : t.trend === "flat" ? "ثابت" : "فترة واحدة"}</td></tr>)}</tbody></table></div>
        {!multi.length && <p className="mt-2 text-xs text-muted-foreground">لا توجد بعد نتائج للطالب نفسه في أكثر من فترة. عند حفظ تحليل الفترة الثانية أو النهائي لنفس المادة والصف يُربط تلقائيًا بالاسم.</p>}
      </div>
    </div>
  );
}

function StrugTab({ rows, cur, SName, card, onPrint }: any) {
  const list = rows as Track[];
  return (
    <div className={card}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><b className="text-primary">الحالات المتعثرة ({ar(list.length)}) — طلاب {ar(new Set(list.map((t) => t.key)).size)}</b>
        <Tools onPrint={onPrint} onXlsx={() => exportXlsx("الطلاب المتعثرون", list.map((t) => ({ الطالب: t.name, المادة: t.subject, "الصف/الفصل": gradeSectionLabel(t.grade, t.cls), المعلم: t.teachers.join("، "), الدرجة: `${cur(t).score}/${cur(t).max}`, النسبة: r1(cur(t).pct), الفترة: periodLabel(cur(t).period), "التغير": t.change == null ? "" : r1(t.change) })))} /></div>
      <div className="overflow-x-auto"><table className={tbl}><thead><tr><th>م</th><th>الطالب</th><th>المادة</th><th>الصف / الفصل</th><th>المعلم</th><th>الفترة</th><th>الدرجة</th><th>النسبة</th><th>التغير</th></tr></thead>
        <tbody>{list.map((t, i) => { const c = cur(t); return <tr key={t.key + t.subject}><td className="text-center">{ar(i + 1)}</td><td><SName t={t} />{t.repeatedFail ? <span className="ms-1 rounded bg-destructive/10 px-1 text-[10px] text-destructive">متكرر</span> : null}</td><td>{t.subject}</td><td className="text-center">{gradeSectionLabel(t.grade, t.cls)}</td><td>{t.teachers.join("، ") || "—"}</td><td className="text-center">{periodLabel(c.period)}</td><td className="text-center">{ar(c.score)} / {ar(c.max)}</td><td className="text-center font-bold text-destructive">{pc(c.pct)}</td><td className="text-center"><Trend v={t.change} /></td></tr>; })}</tbody></table></div>
      {!list.length && <p className="mt-2 text-center text-sm text-muted-foreground">لا توجد حالات متعثرة وفق التصفية الحالية.</p>}
      {list.length > 0 && <ParentNotices list={list} cur={cur} />}
    </div>
  );
}

function TeacherTab({ tracks, plans, tracksAll, teachers, t, setT, SName, card, onPrint }: any) {
  const mine = (tracks as Track[]).filter((x) => !t || x.teachers.some((y) => matchT(y, t)));
  const lv = ["متعثر", "منخفض", "متوسط", "متميز"].map((l) => ({ l, n: mine.filter((x) => levelOf(x.last.pct) === l).length }));
  const strug = mine.filter((x) => x.last.fail);
  const multi = mine.filter((x) => x.change != null);
  const imp = multi.length ? (multi.filter((x) => x.trend === "up").length / multi.length) * 100 : null;
  const myPlans = (plans as ReturnType<typeof buildPlans>).filter((p) => p.type === "rem" && (!t || p.teachers.some((y) => matchT(y, t))));
  const nores = myPlans.flatMap((p) => p.students.map((n) => ({ n, p, ...responseOf(p, n, tracksAll) }))).filter((x) => x.r === "noresponse");
  const subj = [...new Set(mine.map((x) => x.subject))].map((s) => { const a = mine.filter((x) => x.subject === s); return { s, avg: a.reduce((n, x) => n + x.last.pct, 0) / a.length, fail: a.filter((x) => x.last.fail).length, n: a.length }; }).sort((a, b) => a.avg - b.avg);
  return (
    <div className="space-y-3">
      <div className={`${card} rp-noprint flex flex-wrap items-center gap-2`}><b className="text-primary">المعلم:</b><select className="h-10 min-w-56 rounded-lg border border-input bg-background px-2 text-sm" value={t} onChange={(e) => setT(e.target.value)}><option value="">كل المعلمين (تقرير المدرسة)</option>{teachers.map((x: string) => <option key={x}>{x}</option>)}</select>
        <div className="ms-auto"><Tools onPrint={onPrint} onXlsx={() => exportXlsx(`تقرير المعلم ${t}`, mine.map((x) => ({ الطالب: x.name, المادة: x.subject, "الصف/الفصل": gradeSectionLabel(x.grade, x.cls), ...pRow(x), المستوى: levelOf(x.last.pct), "التغير": x.change == null ? "" : r1(x.change) })))} /></div></div>
      <h2 className="text-center text-lg font-extrabold text-primary">{t ? `تقرير المعلم: ${t}` : "تقرير المدرسة"}</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5"><Kpi l="الطلاب × المواد" v={ar(mine.length)} /><Kpi l="الحالات المتعثرة" v={ar(strug.length)} danger /><Kpi l="نسبة التحسن" v={pc(imp)} /><Kpi l="خطط علاجية" v={ar(myPlans.length)} /><Kpi l="لم يستجيبوا للعلاج" v={ar(nores.length)} danger /></div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className={card}><b className="mb-2 block text-primary">مستويات الطلاب</b><table className={tbl}><thead><tr><th>المستوى</th><th>العدد</th><th>النسبة</th></tr></thead><tbody>{lv.map((x) => <tr key={x.l}><td>{x.l}</td><td className="text-center">{ar(x.n)}</td><td className="text-center">{pc(mine.length ? (x.n / mine.length) * 100 : 0)}</td></tr>)}</tbody></table></div>
        <div className={card}><b className="mb-2 block text-primary">المواد / المهارات الأضعف</b><table className={tbl}><thead><tr><th>المادة</th><th>المتوسط</th><th>المتعثرون</th></tr></thead><tbody>{subj.map((x) => <tr key={x.s}><td>{x.s}</td><td className="text-center">{pc(x.avg)}</td><td className="text-center">{ar(x.fail)} / {ar(x.n)}</td></tr>)}</tbody></table>
          {myPlans.some((p) => p.skills) && <p className="mt-2 text-xs"><b>المهارات المستهدفة في الخطط:</b> {[...new Set(myPlans.map((p) => p.skills).filter(Boolean))].join("، ")}</p>}</div>
      </div>
      <div className={card}><b className="mb-2 block text-primary">الحالات المتعثرة</b><table className={tbl}><thead><tr><th>الطالب</th><th>المادة</th><th>الصف / الفصل</th><th>آخر نسبة</th><th>التغير</th></tr></thead><tbody>{strug.map((x) => <tr key={x.key + x.subject}><td><SName t={x} /></td><td>{x.subject}</td><td className="text-center">{gradeSectionLabel(x.grade, x.cls)}</td><td className="text-center text-destructive">{pc(x.last.pct)}</td><td className="text-center"><Trend v={x.change} /></td></tr>)}</tbody></table></div>
      <div className={card}><b className="mb-2 block text-primary">حالات لم تستجب للعلاج</b>{nores.length ? <table className={tbl}><thead><tr><th>الطالب</th><th>الخطة</th><th>الأثر</th></tr></thead><tbody>{nores.map((x, i) => <tr key={i}><td><SName t={{ name: x.n }} /></td><td>{x.p.title}</td><td className="text-center"><Trend v={x.gain} /></td></tr>)}</tbody></table> : <p className="text-xs text-muted-foreground">لا توجد حالات مسجلة — تُحسب من درجة إعادة القياس في الخطة أو من نتيجة الفترة اللاحقة.</p>}</div>
    </div>
  );
}

function ChartsTab({ tracks, plans, tracksAll, card }: any) {
  const T = tracks as Track[];
  const periods = PERIODS.slice(0, 3).map((p) => { const a = T.flatMap((t) => (t.by[p.key] ? [t.by[p.key]!] : [])); return { name: p.label, متوسط: a.length ? r1(a.reduce((n, x) => n + x.pct, 0) / a.length) : 0, إتقان: a.length ? r1((a.filter((x) => x.pct >= 90).length / a.length) * 100) : 0, تعثر: a.length ? r1((a.filter((x) => x.fail).length / a.length) * 100) : 0 }; });
  const lv = ["متعثر", "منخفض", "متوسط", "متميز"].map((l, i) => ({ name: l, value: T.filter((t) => levelOf(t.last.pct) === l).length, c: [C.d, C.g, C.p, C.e][i]! }));
  const subj = [...new Set(T.map((t) => t.subject))].map((s) => { const a = T.filter((t) => t.subject === s); return { name: s, متوسط: r1(a.reduce((n, x) => n + x.last.pct, 0) / a.length), تعثر: r1((a.filter((x) => x.last.fail).length / a.length) * 100) }; });
  const eff = (plans as ReturnType<typeof buildPlans>).filter((p) => p.type === "rem").map((p) => { const g = p.students.map((n) => responseOf(p, n, tracksAll)).filter((x) => x.gain != null); return { name: p.title.slice(0, 28), "متوسط الأثر": g.length ? r1(g.reduce((n, x) => n + x.gain!, 0) / g.length) : 0, "التنفيذ ٪": p.planned ? r1((p.done / p.planned) * 100) : 0 }; });
  const box = (title: string, el: any) => <div className={card}><b className="mb-2 block text-primary">{title}</b><div className="h-64" dir="ltr"><ResponsiveContainer>{el}</ResponsiveContainer></div></div>;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {box("مقارنة الفترات وتطور التحصيل", <LineChart data={periods}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis domain={[0, 100]} /><Tooltip /><Legend /><Line dataKey="متوسط" stroke={C.p} strokeWidth={3} /><Line dataKey="إتقان" stroke={C.e} /><Line dataKey="تعثر" stroke={C.d} /></LineChart>)}
      {box("توزيع مستويات الطلاب", <PieChart><Pie data={lv} dataKey="value" nameKey="name" outerRadius={90} label>{lv.map((x) => <Cell key={x.name} fill={x.c} />)}</Pie><Tooltip /><Legend /></PieChart>)}
      {box("نسب الإتقان والتعثر حسب الفترة", <BarChart data={periods}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis domain={[0, 100]} /><Tooltip /><Legend /><Bar dataKey="إتقان" fill={C.e} /><Bar dataKey="تعثر" fill={C.d} /></BarChart>)}
      {box("المواد: المتوسط ونسبة التعثر", <BarChart data={subj}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" interval={0} fontSize={10} /><YAxis domain={[0, 100]} /><Tooltip /><Legend /><Bar dataKey="متوسط" fill={C.p} /><Bar dataKey="تعثر" fill={C.d} /></BarChart>)}
      <div className="lg:col-span-2">{box("أثر الخطط العلاجية (فرق النسبة بعد العلاج) ونسبة التنفيذ", <BarChart data={eff}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" fontSize={10} /><YAxis /><Tooltip /><Legend /><Bar dataKey="متوسط الأثر" fill={C.g} /><Bar dataKey="التنفيذ ٪" fill={C.p} /></BarChart>)}</div>
    </div>
  );
}

function RemTab({ plans, tracksAll, SName, card, onPrint }: any) {
  const P = (plans as ReturnType<typeof buildPlans>).filter((p) => p.type === "rem");
  const rows = P.flatMap((p) => p.students.map((n) => ({ n, p, ...responseOf(p, n, tracksAll) })));
  const lab = { improved: ["تحسّن", "text-emerald-700"], noresponse: ["لم يستجب", "text-destructive"], pending: ["بانتظار القياس", "text-muted-foreground"] } as const;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><Kpi l="خطط علاجية" v={ar(P.length)} /><Kpi l="طلاب مشمولون" v={ar(rows.length)} /><Kpi l="تحسّنوا" v={ar(rows.filter((x) => x.r === "improved").length)} /><Kpi l="لم يستجيبوا" v={ar(rows.filter((x) => x.r === "noresponse").length)} danger /></div>
      <div className={card}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><b className="text-primary">متابعة التنفيذ وقياس الأثر</b>
          <Tools onPrint={onPrint} onXlsx={() => exportXlsx("الربط بالعلاج", rows.map((x) => ({ الطالب: x.n, المادة: x.p.subject, الخطة: x.p.title, المهارات: x.p.skills, "الجلسات": `${x.p.done}/${x.p.planned}`, "قبل": x.p.base[x.n] ?? "", "بعد": x.p.post[x.n] ?? "", "الأثر٪": x.gain == null ? "" : r1(x.gain), الاستجابة: lab[x.r][0] })))} /></div>
        <div className="overflow-x-auto"><table className={tbl}><thead><tr><th>الطالب</th><th>المادة</th><th>الخطة / المهارات</th><th>التنفيذ</th><th>قبل</th><th>بعد</th><th>الأثر</th><th>الاستجابة</th></tr></thead>
          <tbody>{rows.map((x, i) => <tr key={i}><td><SName t={{ name: x.n }} /></td><td>{x.p.subject}</td><td>{x.p.title}<p className="text-[10px] text-muted-foreground">{x.p.skills}</p></td><td className="text-center">{ar(x.p.done)} / {ar(x.p.planned)}{x.p.status === "done" ? " ✓" : ""}</td><td className="text-center">{x.p.base[x.n] ?? "—"}</td><td className="text-center">{x.p.post[x.n] ?? "—"}</td><td className="text-center"><Trend v={x.gain} /></td><td className={`text-center font-bold ${lab[x.r][1]}`}>{lab[x.r][0]}</td></tr>)}</tbody></table></div>
        {!rows.length && <p className="mt-2 text-center text-sm text-muted-foreground">لا توجد خطط علاجية بعد — تُنشأ من داخل التحليل في خطوة الخطط.</p>}
      </div>
    </div>
  );
}

function StudentModal({ name, tracks, plans, tracksAll, onClose }: { name: string; tracks: Track[]; plans: ReturnType<typeof buildPlans>; tracksAll: Track[]; onClose: () => void }) {
  const key = normName(name);
  const myPlans = plans.filter((p) => p.students.some((n) => normName(n) === key));
  const mastered = tracks.filter((t) => !t.last.fail);
  const weak = tracks.filter((t) => t.last.fail);
  const multi = tracks.filter((t) => t.change != null);
  const recs: string[] = [];
  weak.forEach((t) => recs.push(`${t.subject}: ${t.repeatedFail ? "ضعف متكرر عبر الفترات — " : ""}إدراج الطالب في خطة علاجية بمجموعات صغيرة وإعادة القياس${t.trend === "down" ? "، مع متابعة سبب التراجع مع ولي الأمر" : ""}.`));
  tracks.filter((t) => !t.last.fail && t.trend === "down").forEach((t) => recs.push(`${t.subject}: تراجع ${ar(r1(-(t.change ?? 0)))} نقطة رغم الاجتياز — متابعة وقائية.`));
  myPlans.forEach((p) => { const r = responseOf(p, p.students.find((n) => normName(n) === key)!, tracksAll); if (r.r === "noresponse") recs.push(`${p.subject}: لم يستجب لـ«${p.title}» — تعديل الاستراتيجية أو إحالته للموجه الطلابي.`); });
  if (!recs.length) recs.push("المستوى مستقر — يُوصى بالإثراء والمحافظة على المستوى.");
  const first = tracks[0];
  return (
    <div className="rp-modal fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-3" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-4xl space-y-3 overflow-auto rounded-2xl border border-border bg-card p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="rp-noprint flex items-center gap-2"><b className="text-primary">التقرير الفردي</b><div className="ms-auto flex gap-2">
          <Tools onPrint={() => setTimeout(printPage, 50)} onXlsx={() => exportXlsx(`تقرير ${name}`, tracks.map((t) => ({ المادة: t.subject, ...pRow(t), "التغير": t.change == null ? "" : r1(t.change), الحالة: t.last.fail ? "متعثر" : "متقن" })))} />
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg border border-border" aria-label="إغلاق"><X className="h-4 w-4" /></button></div></div>
        <div className="print-only"><PrintHeader title="التقرير الفردي للطالب" /></div>
        <table className={tbl}><tbody><tr><td className="bg-muted font-bold">الطالب</td><td className="font-bold">{name}</td><td className="bg-muted font-bold">الصف / الفصل</td><td>{first ? gradeSectionLabel(first.grade, first.cls) : "—"}</td></tr></tbody></table>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><Kpi l="المواد" v={ar(tracks.length)} /><Kpi l="متقنة" v={ar(mastered.length)} /><Kpi l="متعثرة" v={ar(weak.length)} danger={!!weak.length} />
          <Kpi l="متوسط التغير" v={multi.length ? `${ar(r1(multi.reduce((n, t) => n + t.change!, 0) / multi.length))}` : "—"} /></div>
        <table className={tbl}><thead><tr><th>المادة</th>{PERIODS.slice(0, 3).map((p) => <th key={p.key}>{p.label}</th>)}<th>نسبة التحسن / التراجع</th><th>الحالة</th></tr></thead>
          <tbody>{tracks.map((t) => <tr key={t.subject}><td className="font-bold">{t.subject}</td>{PERIODS.slice(0, 3).map((p) => <td key={p.key} className={`text-center ${t.by[p.key]?.fail ? "text-destructive" : ""}`}>{t.by[p.key] ? `${ar(t.by[p.key]!.score)}/${ar(t.by[p.key]!.max)} (${pc(t.by[p.key]!.pct)})` : "—"}</td>)}<td className="text-center"><Trend v={t.change} /></td><td className={`text-center font-bold ${t.last.fail ? "text-destructive" : "text-emerald-700"}`}>{t.last.fail ? (t.repeatedFail ? "متعثر (متكرر)" : "متعثر") : "متقن"}</td></tr>)}</tbody></table>
        <div className="grid gap-2 sm:grid-cols-2 text-sm">
          <div className="rounded-xl border border-emerald-600/30 p-3"><b className="text-emerald-700">المواد / المهارات المتقنة</b><p>{mastered.map((t) => t.subject).join("، ") || "—"}</p></div>
          <div className="rounded-xl border border-destructive/30 p-3"><b className="text-destructive">المواد / المهارات المتعثرة</b><p>{weak.map((t) => t.subject).join("، ") || "—"}</p>{myPlans.length ? <p className="mt-1 text-xs">المهارات المستهدفة: {[...new Set(myPlans.map((p) => p.skills))].join("، ")}</p> : null}</div>
        </div>
        {myPlans.length > 0 && <table className={tbl}><thead><tr><th>الخطة العلاجية</th><th>التنفيذ</th><th>الأثر</th></tr></thead><tbody>{myPlans.map((p) => { const r = responseOf(p, p.students.find((n) => normName(n) === key)!, tracksAll); return <tr key={p.id}><td>{p.title}</td><td className="text-center">{ar(p.done)} / {ar(p.planned)}</td><td className="text-center"><Trend v={r.gain} /></td></tr>; })}</tbody></table>}
        <div className="rounded-xl border border-gold/40 bg-gold/5 p-3 text-sm"><b className="text-primary">التوصيات العلاجية (مبنية على النتائج الفعلية)</b><ul className="list-disc ps-5">{recs.map((r, i) => <li key={i}>{r}</li>)}</ul></div>
      </div>
    </div>
  );
}

function ParentNotices({ list, cur }: { list: Track[]; cur: (t: Track) => PRes }) {
  const groups = [...new Map(list.map((t) => [t.key, list.filter((x) => x.key === t.key)])).values()];
  const [phones, setPhones] = useState<Record<string, string>>({});
  useEffect(() => { try { setPhones(JSON.parse(localStorage.getItem("strug-phones") ?? "{}")); } catch { /* ignore */ } }, []);
  const setPhone = (k: string, v: string) => { const n = { ...phones, [k]: v }; setPhones(n); localStorage.setItem("strug-phones", JSON.stringify(n)); };
  return <div className="mt-4 rounded-xl border border-gold/40 bg-gold-soft/30 p-3">
    <b className="text-primary">💌 رسائل أولياء الأمور (طالب واحد = رسالة واحدة بكل مواده)</b>
    <p className="mt-1 text-xs text-muted-foreground">الرسالة تطمئن ولي الأمر، توضح المواد ونسبها الفعلية، وتؤكد استمرار التحسّن مع توصيات للمتابعة. اكتب الجوال واضغط إرسال.</p>
    <div className="mt-3 grid gap-2 md:grid-cols-2">{groups.map((g) => { const t = g[0]!; const ph = waPhone(phones[t.key] ?? ""); const msg = strugglingMessage(t.name, "", g.map((x) => ({ subject: x.subject, pct: cur(x).pct, change: x.change }))); return <div key={t.key} className="rounded-lg border border-border bg-card p-2 text-sm">
      <div className="flex items-center justify-between gap-2"><b>{t.name}</b><span className="text-xs text-muted-foreground">{gradeSectionLabel(t.grade, t.cls)}</span></div>
      <p className="mt-1 text-xs text-destructive">{g.map((x) => `${x.subject} ${pc(cur(x).pct)}`).join(" · ")}</p>
      <div className="mt-2 flex gap-2"><input dir="ltr" inputMode="tel" placeholder="05xxxxxxxx" aria-label={`جوال ولي أمر ${t.name}`} className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-end" value={phones[t.key] ?? ""} onChange={(e) => setPhone(t.key, e.target.value)} />
        <button type="button" disabled={!ph} onClick={() => window.open(`https://wa.me/${ph}?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer")} className="rounded-md bg-primary px-3 text-xs font-bold text-primary-foreground disabled:opacity-40">إرسال واتساب</button>
        <button type="button" onClick={() => navigator.clipboard.writeText(msg)} className="rounded-md border border-border px-2 text-xs">نسخ</button></div>
    </div>; })}</div>
  </div>;
}
