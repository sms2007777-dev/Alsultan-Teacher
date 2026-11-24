import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Brain, Loader2, Pencil, Plus, Printer, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { ar, arDigits } from "@/lib/schedule-utils";

import { safePrint, printPage } from "@/lib/print";
import { useServerFn } from "@tanstack/react-start";
import { analyzePdPrograms, type PdAnalysis } from "@/lib/growth-ai.functions";

/** التطوير المهني المستمر: سجل برامج لكل معلم + مؤشر ٢٥ ساعة لكل سنة ميلادية. */
export const ANNUAL_TARGET = 25;
export const HOURS_PER_DAY = 5;
const TYPES = ["دورة", "ورشة", "لقاء"];
type Teacher = { id: string; full_name: string };
type Prog = { id: string; teacher_id: string; name: string; provider: string; date_from: string | null; date_to: string | null; program_type: string; mode: string; duration: number; duration_unit: string; year: number; participation?: string };
const PROVIDERS = ["المعهد الوطني للتطوير المهني", "وزارة التعليم", "المركز الوطني للمناهج", "الجامعات السعودية", "سدايا", "المؤسسة العامة للتدريب المهني"];
type Draft = { id?: string; name: string; providerSel: string; providerOther: string; date_from: string; date_to: string; typeSel: string; typeOther: string; mode: string; duration: string; duration_unit: string; year: string; participation: string };
/** ترتيب ثابت من الأحدث إلى الأقدم: التاريخ، ثم سنة الحفظ، ثم وقت الإدخال — حتى لو أُدخلت البرامج بترتيب عشوائي أو بلا تاريخ. */
export const newestFirst = (a: { date_from: string | null; year: number; created_at?: string | null }, b: { date_from: string | null; year: number; created_at?: string | null }) => {
  const k = (p: { date_from: string | null; year: number }) => p.date_from ?? (p.year ? `${p.year}-12-31` : "0000-12-31");
  return k(b).localeCompare(k(a)) || String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));
};


export const hoursOf = (p: Pick<Prog, "duration" | "duration_unit">) => Number(p.duration || 0) * (p.duration_unit === "days" ? HOURS_PER_DAY : 1);
const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30";
const thisYear = new Date().getFullYear();
/** السنة بأرقام عربية بلا فاصلة الآلاف — ar() تضيف «٬» فتظهر السنة مشوّهة. */
const yr = (n: number) => arDigits(String(n));
const empty = (): Draft => ({ name: "", providerSel: PROVIDERS[0] ?? "", providerOther: "", date_from: "", date_to: "", typeSel: "دورة", typeOther: "", mode: "حضوري", duration: "", duration_unit: "hours", year: String(thisYear), participation: "مستفيد" });

const fmt = (v: string | null) => (v ? new Date(v + "T12:00:00").toLocaleDateString("ar-EG", { day: "numeric", month: "numeric", year: "numeric" }) : "—");
const unitLabel = (p: Prog) => `${ar(Number(p.duration))} ${p.duration_unit === "days" ? "يوم" : "ساعة"}`;

/** تحويل التواريخ ميلادي ↔ هجري (أم القرى) للإدخال بنمطين في نفس النموذج. */
const HIJRI_MONTHS = ["محرم", "صفر", "ربيع الأول", "ربيع الآخر", "جمادى الأولى", "جمادى الآخرة", "رجب", "شعبان", "رمضان", "شوال", "ذو القعدة", "ذو الحجة"];
const hijriFmt = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });
const hijriNum = (iso: string, t: string) => Number(hijriFmt.formatToParts(new Date(iso + "T12:00:00Z")).find((p) => p.type === t)?.value?.replace(/[^0-9]/g, "") || 0);
const hijriParts = (iso: string) => ({ hy: hijriNum(iso, "year"), hm: hijriNum(iso, "month"), hd: hijriNum(iso, "day") });
const hijriLong = (iso: string) => new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso + "T12:00:00"));
/** هجري ← ميلادي: تقدير بالأيام ثم تصحيح تكراري بمقارنة التحويل الأمامي حتى التطابق. */
function gregorianFromHijri(hy: number, hm: number, hd: number): string {
  const days = (hy - 1) * 354.367 + (hm - 1) * 29.53 + (hd - 1);
  let ms = Date.UTC(622, 6, 16) + Math.round(days) * 86400000;
  for (let i = 0; i < 10; i++) {
    const iso = new Date(ms).toISOString().slice(0, 10);
    const g = hijriParts(iso);
    const diff = Math.round((g.hy - hy) * 354.367 + (g.hm - hm) * 29.53 + (g.hd - hd));
    if (diff === 0) return iso;
    ms -= diff * 86400000;
  }
  return new Date(ms).toISOString().slice(0, 10);
}

/** حقل تاريخ بنمطين: ميلادي (منتقي النظام) أو هجري (يوم/شهر/عام بأم القرى) — التحويل تلقائي بينهما. */
function DualDateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [mode, setMode] = useState<"g" | "h">("g");
  const [hy, setHy] = useState<number>(0);
  const [hm, setHm] = useState<number>(0);
  const [hd, setHd] = useState<number>(0);
  const enterH = () => {
    const p = hijriParts(value || new Date().toISOString().slice(0, 10));
    setHy(p.hy); setHm(p.hm); setHd(p.hd);
    setMode("h");
  };
  const applyH = (y: number, m: number, d: number) => { setHy(y); setHm(m); setHd(d); onChange(gregorianFromHijri(y, m, d)); };
  const years = Array.from({ length: hijriParts(`${thisYear + 1}-12-31`).hy - hijriParts(`${thisYear - 15}-01-01`).hy + 1 }, (_, i) => hijriParts(`${thisYear + 1}-12-31`).hy - i);
  const btn = (m: "g" | "h") => `rounded-full px-2.5 py-1 text-[11px] ${mode === m ? "bg-primary text-primary-foreground" : "border border-border bg-card text-muted-foreground"}`;
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{label} (اختياري)</span>
        <div className="flex gap-1">
          <button type="button" onClick={() => setMode("g")} className={btn("g")}>ميلادي</button>
          <button type="button" onClick={enterH} className={btn("h")}>هجري</button>
        </div>
      </div>
      {mode === "g" ? (
        <>
          <input type="date" value={value} onChange={(e) => onChange(e.target.value)} className={`${inp} mt-1`} />
          {value && <p className="mt-1 text-[11px] text-gold">هجريًا: {hijriLong(value)}</p>}
        </>
      ) : (
        <>
          <div className="mt-1 grid grid-cols-3 gap-2">
            <select value={hd} onChange={(e) => applyH(hy, hm, Number(e.target.value))} className={inp} aria-label="اليوم الهجري">
              {Array.from({ length: 30 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{ar(d)}</option>)}
            </select>
            <select value={hm} onChange={(e) => applyH(hy, Number(e.target.value), hd)} className={inp} aria-label="الشهر الهجري">
              {HIJRI_MONTHS.map((m, i) => <option key={i + 1} value={i + 1}>{m}</option>)}
            </select>
            <select value={hy} onChange={(e) => applyH(Number(e.target.value), hm, hd)} className={inp} aria-label="السنة الهجرية">
              {years.map((y) => <option key={y} value={y}>{yr(y)} هـ</option>)}
            </select>
          </div>
          {value && <p className="mt-1 text-[11px] text-gold">ميلاديًا: {fmt(value)}</p>}
        </>
      )}
    </div>
  );
}

export function PdPrograms() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [tid, setTid] = useState("");
  const [q, setQ] = useState("");
  const [cf, setCf] = useState("");
  const [progs, setProgs] = useState<Prog[]>([]);
  const [all, setAll] = useState<Pick<Prog, "teacher_id" | "duration" | "duration_unit" | "year" | "name">[]>([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [printing, setPrinting] = useState<false | "log" | "analysis">(false);
  const [analysis, setAnalysis] = useState<PdAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const runAnalyze = useServerFn(analyzePdPrograms);
  useEffect(() => { setAnalysis(null); if (tid) supabase.from("pd_program_analyses").select("analysis").eq("teacher_id", tid).maybeSingle().then(({ data }) => setAnalysis((data?.analysis as unknown as PdAnalysis) ?? null)); }, [tid]);
  async function analyze() {
    setAnalyzing(true);
    try { setAnalysis(await runAnalyze({ data: { teacherId: tid } })); toast.success("تم التحليل"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "تعذّر التحليل"); }
    setAnalyzing(false);
  }

  useEffect(() => {
    Promise.all([
      supabase.from("teachers").select("id, full_name, national_id"),
      supabase.from("staff").select("id, full_name, national_id, position"),
    ]).then(([t, s]) => {
      const ts = t.data ?? [];
      const ids = new Set(ts.map((x) => x.national_id));
      const names = new Set(ts.map((x) => x.full_name.trim()));
      const st = (s.data ?? []).filter((x) => !ids.has(x.national_id) && !names.has(x.full_name.trim())).map((x) => ({ id: x.id, full_name: `${x.full_name} (${x.position || "إداري"})` }));
      setTeachers([...ts.map((x) => ({ id: x.id, full_name: x.full_name })), ...st].sort((a, b) => a.full_name.localeCompare(b.full_name, "ar")) as Teacher[]);
    });
    loadAll();
  }, []);
  async function loadAll() {
    // كل السنوات: البحث عن اسم الدورة يشمل البرامج المدخلة في أي عام، والساعات السنوية تُحتسب على عامها.
    const { data } = await supabase.from("pd_programs").select("teacher_id, duration, duration_unit, year, name").limit(10000);
    setAll(data ?? []);
  }
  async function load(id = tid) {
    if (!id) return setProgs([]);
    setLoading(true);
    const { data } = await supabase.from("pd_programs").select("*").eq("teacher_id", id);
    setProgs((data ?? []).slice().sort(newestFirst) as Prog[]); setLoading(false);
  }
  const selectTeacher = (id: string) => { setTid(id); setCf(""); };
  useEffect(() => { load(); }, [tid]);

  const teacher = teachers.find((t) => t.id === tid);
  const listed = teachers.filter((t) => !q || t.full_name.includes(q.trim()));
  const yearHours = useMemo(() => { const m = new Map<string, number>(); for (const r of all) if (r.year === thisYear) m.set(r.teacher_id, (m.get(r.teacher_id) ?? 0) + hoursOf(r)); return m; }, [all]);
  /** نتائج البحث عن اسم الدورة: كل دورة مطابقة مع صاحبها وسنتها وساعاتها. */
  const courseHits = useMemo(() => {
    const needle = q.trim();
    if (!needle) return [];
    const nameOf = new Map(teachers.map((t) => [t.id, t.full_name]));
    const rows: { name: string; teacherId: string; teacherName: string; year: number; hours: number }[] = [];
    for (const r of all) {
      if (!r.name || !r.name.includes(needle)) continue;
      rows.push({ name: r.name, teacherId: r.teacher_id, teacherName: nameOf.get(r.teacher_id) ?? "—", year: r.year, hours: hoursOf(r) });
    }
    return rows.sort((a, b) => b.year - a.year || a.teacherName.localeCompare(b.teacherName, "ar"));
  }, [all, q, teachers]);
  const years = useMemo(() => {
    const m = new Map<number, { hours: number; items: Prog[] }>();
    for (const p of progs) { const e = m.get(p.year) ?? { hours: 0, items: [] }; e.hours += hoursOf(p); e.items.push(p); m.set(p.year, e); }
    return [...m.entries()].sort((a, b) => b[0] - a[0]);
  }, [progs]);
  const total = progs.reduce((s, p) => s + hoursOf(p), 0);
  /** عند تصفية دورة معينة: إظهار المجموعات السنوية التي تحتوي دورة مطابقة فقط، مع عناصرها المطابقة. */
  const shownYears = useMemo(() => years
    .filter(([, e]) => !cf || e.items.some((p) => p.name.includes(cf)))
    .map(([y, e]) => [y, { ...e, items: cf ? e.items.filter((p) => p.name.includes(cf)) : e.items }] as const), [years, cf]);

  function edit(p: Prog) {
    const known = TYPES.includes(p.program_type);
    const knownProv = PROVIDERS.includes(p.provider);
    setDraft({ id: p.id, name: p.name, providerSel: knownProv ? p.provider : "other", providerOther: knownProv ? "" : p.provider, date_from: p.date_from ?? "", date_to: p.date_to ?? "", typeSel: known ? p.program_type : "other", typeOther: known ? "" : p.program_type, mode: p.mode, duration: String(p.duration), duration_unit: p.duration_unit, year: String(p.year), participation: p.participation || "مستفيد" });
  }

  async function save() {
    if (!draft || !tid) return;
    const type = draft.typeSel === "other" ? draft.typeOther.trim() : draft.typeSel;
    const provider = draft.providerSel === "other" ? draft.providerOther.trim() : draft.providerSel;
    const dur = Number(draft.duration);

    if (!draft.name.trim()) return void toast.error("اكتب اسم البرنامج");
    if (!type) return void toast.error("اكتب نوع البرنامج");
    if (!provider) return void toast.error("اختر الجهة المنفذة أو اكتبها");
    if (!(dur > 0)) return void toast.error("أدخل مدة البرنامج");

    if (draft.date_from && draft.date_to && draft.date_to < draft.date_from) return void toast.error("تاريخ النهاية قبل البداية");
    const year = draft.date_from ? Number(draft.date_from.slice(0, 4)) : Number(draft.year) || thisYear;
    const row = { teacher_id: tid, name: draft.name.trim(), provider, date_from: draft.date_from || null, date_to: draft.date_to || null, program_type: type, mode: draft.mode, duration: dur, duration_unit: draft.duration_unit, year, participation: draft.participation };
    const { error } = draft.id ? await supabase.from("pd_programs").update(row).eq("id", draft.id) : await supabase.from("pd_programs").insert(row);
    if (error) return void toast.error("تعذّر الحفظ");
    toast.success("تم الحفظ"); setDraft(null); load(); loadAll(); window.dispatchEvent(new Event("pd-programs-changed"));
  }
  async function del(p: Prog) {
    if (!window.confirm(`حذف برنامج «${p.name}»؟`)) return;
    await supabase.from("pd_programs").delete().eq("id", p.id); load(); loadAll(); window.dispatchEvent(new Event("pd-programs-changed"));
  }
  function doPrint() { setPrinting("log"); }
  function runPrint() { safePrint(`${printing === "analysis" ? "pda" : "pd"}:${tid}`); }
  // فتح الطباعة تلقائيًا عند القدوم من المعاينة المضمّنة (?autoprint=pd:<teacherId>)
  useEffect(() => {
    const ap = new URLSearchParams(window.location.search).get("autoprint");
    if (!ap || !(ap.startsWith("pd:") || ap.startsWith("pda:"))) return;
    const isA = ap.startsWith("pda:"); const id = ap.slice(isA ? 4 : 3);
    if (!id) return;
    setTid(id); setPrinting(isA ? "analysis" : "log");
    const t = setTimeout(() => printPage(), 1500);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => { const f = () => setPrinting(false); window.addEventListener("afterprint", f); return () => window.removeEventListener("afterprint", f); }, []);

  const Status = ({ hours }: { hours: number }) => {
    const done = hours >= ANNUAL_TARGET; const rem = Math.max(0, ANNUAL_TARGET - hours);
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`rounded-full px-2.5 py-1 font-medium ${done ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}>{done ? "🔵 منجز" : "🔴 لم ينجز"}</span>
        <span>{ar(+hours.toFixed(1))} / {ar(ANNUAL_TARGET)} ساعة{rem > 0 ? ` – متبقي ${ar(+rem.toFixed(1))} ساعات` : ""}</span>
      </div>
    );
  };

  if (printing && teacher) return createPortal(
    <div className="pdp-host pdp-print fixed inset-0 z-[100] overflow-auto bg-print-paper p-6 text-print-ink" dir="rtl">
      <style>{`@media print{@page{size:A4 portrait;margin:12mm}html,body{background:var(--print-paper)!important}body>*:not(.pdp-host){display:none!important} .no-print{display:none!important} .pdp-print{position:static!important;padding:0!important;overflow:visible!important;inset:auto!important}} .pdp-print{font-family:inherit} .pdp-print table{width:100%;border-collapse:collapse;font-size:11px;table-layout:fixed;margin-top:6px} .pdp-print thead{display:table-header-group} .pdp-print tr{break-inside:avoid;page-break-inside:avoid} .pdp-print th,.pdp-print td{border:1px solid var(--print-rule);padding:5px 4px;overflow-wrap:break-word;text-align:center;vertical-align:middle;line-height:1.6}.pdp-print th{background:var(--royal-100);font-weight:700}.pdp-print tbody tr:nth-child(even) td{background:var(--royal-100)}.pdp-year{break-inside:avoid;page-break-inside:avoid;margin-top:14px}.pdp-sign{break-inside:avoid;page-break-inside:avoid}.pdp-print svg{display:none}`}</style>
      <div className="no-print mb-4 flex gap-2"><button onClick={() => setPrinting(false)} className="rounded-lg border px-4 py-2 text-sm">رجوع</button><button onClick={runPrint} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">طباعة</button></div>
      <PrintHeader title={printing === "analysis" ? "تحليل نقاط القوة والاحتياج — التطوير المهني" : "سجل التطوير المهني المستمر"} />
      {printing === "analysis" && analysis ? (<>
        <p className="mt-2 text-sm"><b>اسم المعلم:</b> {teacher.full_name} &nbsp;·&nbsp; <b>عدد البرامج:</b> {ar(progs.length)} &nbsp;·&nbsp; <b>إجمالي الساعات:</b> {ar(+total.toFixed(1))} ساعة</p>
        {analysis.summary && <p className="mt-2 rounded border border-[var(--print-rule)] p-2 text-sm leading-7">{analysis.summary}</p>}
        <table><thead><tr><th style={{ width: "50%" }}>نقاط القوة</th><th>نقاط الاحتياج</th></tr></thead>
          <tbody><tr><td style={{ textAlign: "right", verticalAlign: "top" }}><ol style={{ paddingInlineStart: 18, margin: 0 }}>{analysis.strengths.map((x, i) => <li key={i}>{x}</li>)}</ol></td>
          <td style={{ textAlign: "right", verticalAlign: "top" }}><ol style={{ paddingInlineStart: 18, margin: 0 }}>{analysis.needs.map((n, i) => <li key={i}><b>{n.title}</b>{n.reason ? ` — ${n.reason}` : ""}</li>)}</ol></td></tr></tbody></table>
        {analysis.recommendations.length > 0 && <table><thead><tr><th style={{ width: "6%" }}>م</th><th>البرامج المقترحة</th></tr></thead><tbody>{analysis.recommendations.map((x, i) => <tr key={i}><td>{ar(i + 1)}</td><td style={{ textAlign: "right" }}>{x}</td></tr>)}</tbody></table>}
      </>) : (<>
      <p className="mt-2 text-sm"><b>اسم المعلم:</b> {teacher.full_name} &nbsp;·&nbsp; <b>إجمالي الساعات:</b> {ar(+total.toFixed(1))} ساعة</p>
      {years.map(([y, e]) => (
        <div key={y} className="pdp-year">
          <div className="flex flex-wrap items-center gap-x-4 text-sm font-bold"><span>السنة الميلادية: {yr(y)}</span><span>الساعات: {ar(+e.hours.toFixed(1))} من {ar(ANNUAL_TARGET)}</span><span>الحالة: {e.hours >= ANNUAL_TARGET ? "منجز" : `لم ينجز (متبقي ${ar(+(ANNUAL_TARGET - e.hours).toFixed(1))} ساعات)`}</span></div>
          <table><thead><tr><th style={{ width: "5%" }}>م</th><th style={{ width: "27%" }}>اسم البرنامج</th><th style={{ width: "18%" }}>الجهة المنفذة</th><th style={{ width: "10%" }}>النوع</th><th style={{ width: "9%" }}>الطريقة</th><th style={{ width: "17%" }}>التاريخ</th><th>المدة</th></tr></thead>
            <tbody>{e.items.map((p, i) => <tr key={p.id}><td>{ar(i + 1)}</td><td style={{ textAlign: "right" }}>{p.name}</td><td>{p.provider || "—"}</td><td>{p.program_type}</td><td>{p.mode}</td><td>{p.date_from ? `${fmt(p.date_from)}${p.date_to ? ` – ${fmt(p.date_to)}` : ""}` : "—"}</td><td>{unitLabel(p)}{p.duration_unit === "days" ? ` (${ar(hoursOf(p))} س)` : ""}</td></tr>)}</tbody></table>
        </div>
      ))}
      </>)}
      <div className="pdp-sign mt-12 flex justify-between text-sm"><div className="space-y-5 text-center"><div className="font-bold">المعلم</div><div>الاسم: {teacher.full_name}</div><div>التوقيع: ..............................</div></div><div className="space-y-5 text-center"><div className="font-bold">مدير المدرسة</div><div>الاسم: ..............................</div><div>التوقيع: ..............................</div></div></div>
    </div>, document.body
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
      <aside className="rounded-2xl border border-border bg-card p-3">
        <div className="relative mb-2"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن معلم أو دورة" className={`${inp} pr-9`} /></div>
        <select value={tid} onChange={(e) => selectTeacher(e.target.value)} className={`${inp} mb-2 lg:hidden`}><option value="">اختر المعلم</option>{listed.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>
        <div className="hidden max-h-[60vh] space-y-1 overflow-y-auto lg:block">
          {listed.map((t) => { const h = yearHours.get(t.id) ?? 0; return (
            <button key={t.id} onClick={() => selectTeacher(t.id)} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-right text-sm transition ${tid === t.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
              <span className="flex-1 truncate">{t.full_name}</span><span className="text-[11px] opacity-80">{h >= ANNUAL_TARGET ? "🔵" : "🔴"} {ar(+h.toFixed(1))}</span>
            </button>); })}
          {!listed.length && <p className="px-3 py-2 text-xs text-muted-foreground">لا يوجد معلم بهذا الاسم.</p>}
        </div>
        {q.trim() && courseHits.length > 0 && (
          <div className="mt-2 border-t border-border pt-2">
            <div className="mb-1 text-[11px] font-bold text-muted-foreground">دورات باسم مطابق ({ar(courseHits.length)})</div>
            <div className="max-h-64 space-y-1 overflow-y-auto">
              {courseHits.slice(0, 50).map((c, i) => (
                <button key={`${c.teacherId}-${i}`} onClick={() => { setTid(c.teacherId); setCf(c.name); setQ(""); }} className="flex w-full flex-col rounded-lg border border-border px-3 py-2 text-right text-xs transition hover:border-gold hover:bg-gold/5">
                  <span className="font-bold leading-snug">{c.name}</span>
                  <span className="text-[11px] text-muted-foreground">{c.teacherName} · {yr(c.year)} م · {ar(+c.hours.toFixed(1))} ساعة</span>
                </button>
              ))}
            </div>
            {courseHits.length > 50 && <p className="mt-1 text-[11px] text-muted-foreground">أُظهرت ٥٠ نتيجة — اكتب اسمًا أدق لتضييق البحث.</p>}
          </div>
        )}
        <p className="mt-2 text-[11px] text-muted-foreground">الرقم بجانب الاسم = ساعات سنة {yr(thisYear)} م</p>
      </aside>

      <section className="space-y-4">
        {!teacher ? <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">اختر معلمًا لعرض سجل تطويره المهني</div> : (<>
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="font-display text-base leading-snug sm:text-lg">{teacher.full_name}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">{ar(progs.length)} برنامج · إجمالي {ar(+total.toFixed(1))} ساعة</div>
            {cf && (
              <div className="mt-2 inline-flex items-center gap-2 rounded-full border border-gold/50 bg-gold/10 px-3 py-1 text-xs">
                <span>تصفية الدورة: <b>{cf}</b></span>
                <button onClick={() => setCf("")} aria-label="إزالة التصفية" className="rounded-full p-0.5 hover:bg-muted"><X className="h-3.5 w-3.5" /></button>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={() => setDraft(empty())} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground"><Plus className="h-4 w-4" />إضافة برنامج</button>
              <button onClick={analyze} disabled={!progs.length || analyzing} className="inline-flex items-center gap-1.5 rounded-lg border border-gold bg-gold/10 px-4 py-2 text-sm disabled:opacity-50">{analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Brain className="h-4 w-4" />}{analysis ? "إعادة التحليل" : "تحليل القوة والاحتياج"}</button>
              {analysis && <button onClick={() => setPrinting("analysis")} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm"><Printer className="h-4 w-4" />طباعة التحليل</button>}
              <button onClick={doPrint} disabled={!progs.length} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm disabled:opacity-50"><Printer className="h-4 w-4" />طباعة السجل</button>
            </div>
          </div>

          {analysis && (
            <div className="grid gap-3 rounded-2xl border border-gold/40 bg-card p-4">
              <div className="font-display text-base">تحليل نقاط القوة والاحتياج</div>
              {analysis.summary && <p className="text-sm leading-7 text-muted-foreground">{analysis.summary}</p>}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-primary/5 p-3"><div className="mb-1 text-sm font-bold text-primary">نقاط القوة</div><ul className="list-disc space-y-1 pr-5 text-sm">{analysis.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
                <div className="rounded-xl bg-destructive/5 p-3"><div className="mb-1 text-sm font-bold text-destructive">نقاط الاحتياج</div><ul className="list-disc space-y-1 pr-5 text-sm">{analysis.needs.map((n, i) => <li key={i}><b>{n.title}</b>{n.reason ? ` — ${n.reason}` : ""}</li>)}</ul></div>
              </div>
              {analysis.recommendations.length > 0 && <div><div className="mb-1 text-sm font-bold">البرامج المقترحة</div><ul className="list-disc space-y-1 pr-5 text-sm">{analysis.recommendations.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            </div>
          )}
          {loading ? <div className="grid place-items-center p-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : shownYears.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-6"><div className="mb-2 text-sm font-medium">سنة {yr(thisYear)} م</div><Status hours={0} /><p className="mt-3 text-xs text-muted-foreground">{cf ? `لا توجد دورة باسم «${cf}» عند هذا المعلم.` : "لا توجد برامج مسجلة بعد."}</p></div>
          ) : shownYears.map(([y, e]) => (
            <div key={y} className="overflow-hidden rounded-2xl border border-border bg-card">
              <div className="flex flex-wrap items-center gap-3 border-b border-border bg-muted/40 p-4">
                <div className="font-display text-lg">سنة {yr(y)} م</div><Status hours={e.hours} />
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted sm:ms-auto sm:w-40"><div className={`h-full ${e.hours >= ANNUAL_TARGET ? "bg-primary" : "bg-destructive"}`} style={{ width: `${Math.min(100, (e.hours / ANNUAL_TARGET) * 100)}%` }} /></div>
              </div>
              <div className="divide-y divide-border">{e.items.map((p) => (
                <div key={p.id} className="flex flex-wrap items-start gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{p.name}</div>
                    <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                      {[p.participation || "مستفيد", p.program_type, p.mode, p.provider, p.date_from ? `${fmt(p.date_from)}${p.date_to ? ` – ${fmt(p.date_to)}` : ""}` : ""].filter(Boolean).map((x) => <span key={x} className="rounded-full bg-muted px-2 py-0.5">{x}</span>)}
                    </div>
                  </div>
                  <div className="text-sm font-medium text-primary">{unitLabel(p)}{p.duration_unit === "days" && <span className="text-xs text-muted-foreground"> = {ar(hoursOf(p))} س</span>}</div>
                  <button onClick={() => edit(p)} aria-label="تعديل" className="rounded p-1.5 hover:bg-muted"><Pencil className="h-4 w-4" /></button>
                  <button onClick={() => del(p)} aria-label="حذف" className="rounded p-1.5 text-destructive hover:bg-muted"><Trash2 className="h-4 w-4" /></button>
                </div>))}</div>
            </div>
          ))}
        </>)}
      </section>

      {draft && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-overlay sm:place-items-center" onClick={() => setDraft(null)}>
          <div onClick={(e) => e.stopPropagation()} className="max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-2xl bg-card p-5 sm:rounded-2xl" dir="rtl">
            <div className="flex items-center"><h2 className="font-display text-lg">{draft.id ? "تعديل برنامج" : "إضافة برنامج تدريبي"}</h2><button onClick={() => setDraft(null)} className="ms-auto rounded p-1 hover:bg-muted" aria-label="إغلاق"><X className="h-5 w-5" /></button></div>
            <select value={tid} onChange={(e) => selectTeacher(e.target.value)} className={inp}>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="اسم البرنامج" className={inp} />
            <label className="block text-xs text-muted-foreground">الجهة المنفذة
              <select value={draft.providerSel} onChange={(e) => setDraft({ ...draft, providerSel: e.target.value })} className={`${inp} mt-1`}>
                {PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
                <option value="other">غير ذلك (اكتب يدويًا)</option>
              </select>
            </label>
            {draft.providerSel === "other" && <input value={draft.providerOther} onChange={(e) => setDraft({ ...draft, providerOther: e.target.value })} placeholder="اكتب اسم الجهة المنفذة" className={inp} />}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DualDateField label="من" value={draft.date_from} onChange={(v) => setDraft({ ...draft, date_from: v })} />
              <DualDateField label="إلى" value={draft.date_to} onChange={(v) => setDraft({ ...draft, date_to: v })} />
            </div>
            {!draft.date_from && (() => {
              const cur = Number(draft.year) || thisYear;
              const opts = Array.from({ length: 16 }, (_, i) => thisYear + 1 - i);
              if (!opts.includes(cur)) opts.push(cur);
              opts.sort((a, b) => b - a);
              return (
                <label className="block text-xs text-muted-foreground">السنة الميلادية المحتسبة (اختر العام الحالي أو أي عام سابق)
                  <select value={draft.year} onChange={(e) => setDraft({ ...draft, year: e.target.value })} className={`${inp} mt-1`}>
                    {opts.map((y) => <option key={y} value={y}>{yr(y)} م{y === thisYear ? " — العام الحالي" : ""}</option>)}
                  </select>
                </label>
              );
            })()}
            {draft.date_from && <p className="text-[11px] text-muted-foreground">تُحتسب السنة تلقائيًا من تاريخ البداية ({yr(Number(draft.date_from.slice(0, 4)))} م)، ويمكنك اختيار أي تاريخ سابق.</p>}
            <div>
              <div className="mb-1 text-xs text-muted-foreground">نوع البرنامج</div>
              <div className="flex flex-wrap gap-2">{[...TYPES, "other"].map((t) => <button key={t} onClick={() => setDraft({ ...draft, typeSel: t })} className={`rounded-full border px-3 py-1.5 text-sm ${draft.typeSel === t ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{t === "other" ? "غير ذلك" : t}</button>)}</div>
              {draft.typeSel === "other" && <input value={draft.typeOther} onChange={(e) => setDraft({ ...draft, typeOther: e.target.value })} placeholder="اكتب نوع البرنامج" className={`${inp} mt-2`} />}
            </div>
            <div>
              <div className="mb-1 text-xs text-muted-foreground">صفتي في البرنامج</div>
              <div className="flex gap-2">{["مستفيد", "منفذ"].map((m) => <button key={m} onClick={() => setDraft({ ...draft, participation: m })} className={`flex-1 rounded-lg border px-3 py-2 text-sm ${draft.participation === m ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{m}</button>)}</div>
            </div>
            <div>
              <div className="mb-1 text-xs text-muted-foreground">طريقة البرنامج</div>
              <div className="flex gap-2">{["حضوري", "عن بُعد"].map((m) => <button key={m} onClick={() => setDraft({ ...draft, mode: m })} className={`flex-1 rounded-lg border px-3 py-2 text-sm ${draft.mode === m ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{m}</button>)}</div>
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <input type="number" min={0} step="0.5" value={draft.duration} onChange={(e) => setDraft({ ...draft, duration: e.target.value })} placeholder="مدة البرنامج" className={inp} />
              <div className="flex rounded-lg border border-border p-0.5">{[["hours", "ساعات"], ["days", "أيام"]].map(([k, l]) => <button key={k} onClick={() => setDraft({ ...draft, duration_unit: k! })} className={`rounded-md px-3 text-sm ${draft.duration_unit === k ? "bg-primary text-primary-foreground" : ""}`}>{l}</button>)}</div>
            </div>
            {draft.duration_unit === "days" && <p className="text-[11px] text-muted-foreground">اليوم التدريبي يُحتسب {ar(HOURS_PER_DAY)} ساعات.</p>}
            <button onClick={save} className="w-full rounded-lg bg-primary py-2.5 text-sm text-primary-foreground">حفظ</button>
          </div>
        </div>
      )}
    </div>
  );
}
