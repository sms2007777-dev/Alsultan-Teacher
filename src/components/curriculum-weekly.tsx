import { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { AlertTriangle, CheckCheck, ChevronLeft, ChevronRight, FileSpreadsheet, Lock, Printer, Save, Unlock } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { Button } from "@/components/ui/button";
import { printPage } from "@/lib/print";
import { ar, classLabel } from "@/lib/schedule-utils";
import { compareGradeLabels } from "@/lib/grade-order";
import { STATUS_OPTIONS, STATUS_LABELS, aheadDetail, credit, cumulative, groupClasses, groupTargets, isDone, teacherWeek, weekLessonNames, type Dated, type WExec, type WStatus } from "@/lib/curriculum-weekly";

import { useAheadReview } from "@/components/curriculum-ahead-review";
import { safeSpreadsheetRows } from '@/lib/spreadsheet-security';

type Plan = { id: string; academic_year: string; semester: number; teacher_id: string; subject: string; grade: string; section: string; is_approved: boolean };
type Lesson = { id: string; plan_id: string; seq: number; week_no: number | null; lesson_date: string | null; unit: string; title: string; pages: string; periods: number };
type Exec = WExec & { id: string };
type Just = { lesson_id: string; teacher_id: string; kind: string; body: string; created_at: string };
type Teacher = { id: string; full_name: string };
type Sch = { window: (p: any, l: any) => { from: string; to: string } | null; currentWeek: (d: string) => { number: number | null; start: string } | null; weeks: { number: number | null; start: string }[] };
export type Action = { id: string; teacher_id: string; academic_year: string; semester: number; week_no: number | null; issue: string; action: string; status: "open" | "in_progress" | "resolved"; followup: string; updated_at: string };

const OPTS: [WStatus, string][] = STATUS_OPTIONS.map((k) => [k, STATUS_LABELS[k]]);
const STATE = { complete: ["جميع الدروس موافقة", "bg-status/15 text-status"], partial: ["يحتاج متابعة", "bg-gold/15 text-gold"], none: ["لم يحدّث", "bg-destructive/10 text-destructive"], empty: ["لا دروس هذا الأسبوع", "bg-muted text-muted-foreground"], noplan: ["لا يوجد توزيع معتمد", "bg-muted text-muted-foreground"] } as const;
const ACT = { open: "مفتوح", in_progress: "قيد المعالجة", resolved: "تمت المعالجة" } as const;
const inp = "h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary";
const btn = "inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-bold hover:border-primary hover:text-primary disabled:opacity-50";
const btnP = "inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-bold text-primary-foreground disabled:opacity-50";
const card = "rounded-xl border border-border bg-card p-4";
const tbl = "w-full border-collapse text-xs [&_td]:border [&_td]:border-border [&_td]:p-1.5 [&_th]:border [&_th]:border-border [&_th]:bg-primary [&_th]:p-1.5 [&_th]:text-primary-foreground";
const fmt = (s: string | null) => (s ? new Date(s).toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "short" }) : "—");
const xlsx = (name: string, rows: Record<string, unknown>[]) => { const ws = XLSX.utils.json_to_sheet(safeSpreadsheetRows(rows)); const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] } as any; XLSX.utils.book_append_sheet(wb, ws, "تقرير"); XLSX.writeFile(wb, `${name}.xlsx`); };

export function useCurriculumWeeks({ plans, lessons, sch, now }: { plans: Plan[]; lessons: Lesson[]; sch: Sch; now: string }) {
  return useMemo(() => {
    const pm = new Map(plans.map((p) => [p.id, p]));
    const dated = new Map<string, Dated & { l: Lesson; p: Plan }>();
    for (const l of lessons) { const p = pm.get(l.plan_id); if (!p || !p.is_approved) continue; const w = sch.window(p, l); dated.set(l.id, { lesson: l, l, p, week: w ? sch.currentWeek(w.from)?.number ?? null : null }); }
    const nums = [...new Set([...dated.values()].map((d) => d.week).filter((x): x is number => x != null))].sort((a, b) => a - b);
    const weeks = nums.map((n) => { const s = sch.weeks.find((w) => w.number === n)?.start ?? ""; const e = new Date(s); e.setDate(e.getDate() + 6); return { number: n, start: s, end: s ? e.toISOString().slice(0, 10) : "" }; });
    const curWeek = sch.currentWeek(now)?.number ?? nums.at(-1) ?? 1;
    return { dated, weeks, curWeek };
  }, [plans, lessons, sch, now]);
}

type Common = { teachers: Teacher[]; plans: Plan[]; lessons: Lesson[]; execMap: Map<string, Exec>; justs: Just[]; sch: Sch; now: string; isAdmin: boolean; myId: string | null; onChanged: () => Promise<void> };

function useScope(p: Common) {
  const [year, setYear] = useState("1448");
  const [sem, setSem] = useState(1);
  const plans = p.plans.filter((x) => x.academic_year === year && x.semester === sem);
  const W = useCurriculumWeeks({ plans, lessons: p.lessons, sch: p.sch, now: p.now });
  const teachers = p.isAdmin ? p.teachers : p.teachers.filter((t) => t.id === p.myId);
  const itemsOf = (tid: string, f?: (x: Plan) => boolean) => [...W.dated.values()].filter((d) => d.p.teacher_id === tid && (!f || f(d.p)));
  const ui = (
    <>
      <select className={inp} value={year} onChange={(e) => setYear(e.target.value)}>{["1447", "1448", "1449"].map((y) => <option key={y} value={y}>{y}هـ</option>)}</select>
      <select className={inp} value={sem} onChange={(e) => setSem(+e.target.value)}>{[1, 2, 3].map((s) => <option key={s} value={s}>الفصل الدراسي {ar(s)}</option>)}</select>
    </>
  );
  return { year, sem, plans, W, teachers, itemsOf, ui };
}

/* ================= المتابعة الأسبوعية + لوحة المدير الموحدة ================= */
export function WeeklyPanel(p: Common) {
  const S = useScope(p);
  const [week, setWeek] = useState<number | null>(null);
  const wk = week ?? (S.W.weeks.find((w) => w.number >= S.W.curWeek)?.number ?? S.W.weeks.at(-1)?.number ?? 1);
  const idx = S.W.weeks.findIndex((w) => w.number === wk);
  const [open, setOpen] = useState<string | null>(p.isAdmin ? null : p.myId);
  const [stateF, setStateF] = useState("");
  const reasons = (tid: string) => p.justs.filter((j) => j.teacher_id === tid && j.kind === "behind").slice(0, 2).map((j) => j.body);
  const rows = S.teachers.map((t) => {
    const items = S.itemsOf(t.id);
    const tw = teacherWeek(items, p.execMap, wk);
    const remaining = items.filter((d) => !isDone(p.execMap.get(d.l.id))).length;
    const recorded = items.filter((d) => p.execMap.has(d.l.id)).length;
    const totalPct = recorded ? Math.round(items.reduce((n, d) => n + credit(p.execMap.get(d.l.id)), 0) / recorded * 100) : 0;
    return { t, items, tw, lessonNames: weekLessonNames(items, wk), remaining, totalPct, st: (items.length ? tw.state : "noplan") as keyof typeof STATE };
  });
  const shown = rows.filter((r) => !stateF || r.st === stateF);
  const count = (k: string) => rows.filter((r) => r.st === k).length;
  const openTeacher = S.teachers.find((t) => t.id === open);
  return (
    <div className="space-y-4">
      <div className="no-print print:hidden flex flex-wrap items-center gap-2">
        {S.ui}
        <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1">
          <Button variant="outline" className="grid h-8 w-8 place-items-center rounded hover:bg-muted disabled:opacity-40" disabled={idx <= 0} onClick={() => { const prev = S.W.weeks[idx - 1]; if (prev) setWeek(prev.number); }} aria-label="الأسبوع السابق"><ChevronRight className="h-4 w-4" /></Button>
          <select className="h-8 bg-transparent px-1 text-sm font-bold" value={wk} onChange={(e) => setWeek(+e.target.value)}>{S.W.weeks.map((w) => <option key={w.number} value={w.number}>الأسبوع {ar(w.number)}{w.number === S.W.curWeek ? " (الحالي)" : ""}</option>)}</select>
          <Button variant="outline" className="grid h-8 w-8 place-items-center rounded hover:bg-muted disabled:opacity-40" disabled={idx < 0 || idx >= S.W.weeks.length - 1} onClick={() => { const next = S.W.weeks[idx + 1]; if (next) setWeek(next.number); }} aria-label="الأسبوع التالي"><ChevronLeft className="h-4 w-4" /></Button>
        </div>
        <select className={inp} value={stateF} onChange={(e) => setStateF(e.target.value)}><option value="">كل الحالات</option>{(["complete", "partial", "none", "empty", "noplan"] as const).map((k) => <option key={k} value={k}>{STATE[k][0]} ({ar(count(k))})</option>)}</select>
        <div className="ms-auto flex gap-2">
          <Button variant="outline" className={btn} onClick={() => xlsx(`المتابعة الأسبوعية - الأسبوع ${wk}`, shown.map((r) => ({ المعلم: r.t.full_name, "أسماء دروس الأسبوع": r.lessonNames.map((l) => `${l.title} — ${l.subject} — ${l.grade} (${l.sections.join("، ")})`).join(" | "), "مجموعات الفصول": groupClasses(r.items).map((g) => `${g.grade} - ${g.subject} (${g.plans.length})`).join("، "), الحالة: STATE[r.st][0], "دروس الأسبوع": r.tw.due, "المرصود": r.tw.recorded, "الموافق": r.tw.done, "موافقة الأسبوع ٪": r.tw.pct, "متأخر من أسابيع سابقة": r.tw.carried, "الموافقة التراكمية ٪": r.totalPct, "الدروس المتبقية": r.remaining, "أسباب التأخر": reasons(r.t.id).join(" | "), "آخر تحديث": fmt(r.tw.lastUpdate) })))}><FileSpreadsheet className="h-4 w-4" /> Excel</Button>
          <Button className={btnP} onClick={() => setTimeout(printPage, 50)}><Printer className="h-4 w-4" /> طباعة / PDF</Button>
        </div>
      </div>
      {p.isAdmin && <div className="no-print print:hidden grid grid-cols-2 gap-2 sm:grid-cols-4">{(["complete", "partial", "none", "noplan"] as const).map((k) => <Button variant="outline" key={k} onClick={() => setStateF(stateF === k ? "" : k)} className={`${card} h-auto whitespace-normal text-center ${stateF === k ? "ring-2 ring-primary" : ""}`}><div className="text-xs text-muted-foreground">{STATE[k][0]}</div><div className="text-2xl font-extrabold">{ar(count(k))}</div></Button>)}</div>}
      <div className="print-only hidden print:block"><PrintHeader title={`المتابعة الأسبوعية لتنفيذ المنهج — الأسبوع ${ar(wk)}`} sub={`${S.year}هـ — الفصل الدراسي ${ar(S.sem)}`} /></div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card print:overflow-visible print:rounded-none"><table aria-label="المتابعة الأسبوعية لتنفيذ المنهج" className="w-full min-w-[1280px] border-collapse text-sm print:min-w-0 print:text-[8px] [&_td]:border-b [&_td]:border-border [&_td]:px-3 [&_td]:py-3 [&_td]:align-top [&_th]:bg-primary [&_th]:px-3 [&_th]:py-3 [&_th]:text-primary-foreground [&_th]:font-bold print:[&_td]:px-1 print:[&_td]:py-1 print:[&_th]:px-1 print:[&_th]:py-1">
        <thead><tr><th>م</th><th className="min-w-44 text-right print:min-w-0">المعلم</th><th className="min-w-72 text-right print:min-w-0">أسماء دروس الأسبوع</th><th>مجموعات الفصول</th><th>الحالة</th><th>دروس الأسبوع</th><th>الموافق</th><th>موافقة الأسبوع</th><th>متأخر سابق</th><th>التراكمي</th><th>غير موافق / غير مرصود</th><th>أسباب التأخر</th><th>آخر تحديث</th></tr></thead>
        <tbody>{shown.map((r, i) => (
          <tr key={r.t.id} className={`even:bg-muted/25 hover:bg-primary/5 ${open === r.t.id ? "bg-primary/5" : ""}`}>
            <td className="text-center">{ar(i + 1)}</td><td className="font-bold text-primary">{r.items.length ? <Button variant="link" className="h-auto max-w-full justify-start whitespace-normal p-0 text-right font-bold leading-6" aria-expanded={open === r.t.id} onClick={() => setOpen(open === r.t.id ? null : r.t.id)}>{r.t.full_name}</Button> : r.t.full_name}</td>
            <td><ul className="space-y-2">{r.lessonNames.map((lesson) => <li key={lesson.key} className="border-s-2 border-primary/30 ps-2"><div className="break-words font-bold leading-6 text-foreground print:leading-normal">{lesson.title || "درس بلا عنوان"}</div><div className="text-xs leading-5 text-muted-foreground print:text-[7px] print:leading-normal">{lesson.subject} · {lesson.grade} · {lesson.sections.map((section) => classLabel(lesson.grade, section)).join("، ")}</div></li>)}</ul>{!r.lessonNames.length && <span className="text-xs text-muted-foreground">{r.items.length ? "لا دروس مجدولة لهذا الأسبوع" : "لا يوجد توزيع معتمد"}</span>}</td><td className="text-[11px]">{groupClasses(r.items).map((g) => `${g.grade} (${ar(g.plans.length)})`).join("، ") || "—"}</td>
            <td className="text-center"><span className={`inline-block rounded-lg px-2 py-1 text-xs font-bold print:text-[7px] ${STATE[r.st][1]}`}>{STATE[r.st][0]}</span></td>
            <td className="text-center">{ar(r.tw.due)}</td><td className="text-center">{ar(r.tw.done)}</td>
            <td className="text-center">{r.tw.due ? `${ar(r.tw.pct)}٪` : "—"}</td><td className={`text-center ${r.tw.carried ? "font-bold text-destructive" : ""}`}>{ar(r.tw.carried)}</td>
            <td className="text-center">{r.items.length ? `${ar(r.totalPct)}٪` : "—"}</td><td className="text-center">{ar(r.remaining)}</td>
            <td className="max-w-48 text-[11px]">{reasons(r.t.id).join(" • ") || "—"}</td><td className="text-center">{fmt(r.tw.lastUpdate)}</td>
          </tr>))}</tbody>
      </table></div>
      {open && openTeacher && <WeekEditor key={`${open}-${wk}`} teacher={openTeacher} items={S.itemsOf(open)} week={wk} curWeek={S.W.curWeek} {...p} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** رصد أسبوع مجمّع: مجموعة لكل (معلم، مادة، صف) تضم فصوله المسندة فقط، مع تفصيل وتعديل فردي لكل فصل */
function WeekEditor({ teacher, items, week, curWeek, execMap, isAdmin, now, onChanged, onClose }: Common & { teacher: Teacher; items: (Dated & { l: Lesson; p: Plan })[]; week: number; curWeek: number; onClose: () => void }) {
  type It = Dated & { l: Lesson; p: Plan };
  const list = items.filter((d) => d.week === week || (d.week != null && d.week < week && !isDone(execMap.get(d.l.id)))).sort((a, b) => (a.week ?? 0) - (b.week ?? 0) || a.l.seq - b.l.seq);
  const [draft, setDraft] = useState<Record<string, { a?: boolean | null; s: WStatus | ""; m: "group" | "individual" }>>({});
  const [unlocked, setUnlocked] = useState<Set<string>>(new Set());
  const [openG, setOpenG] = useState<Set<string>>(new Set());
  const [scope, setScope] = useState<"all" | "untouched">("untouched");
  const review = useAheadReview();
  const [busy, setBusy] = useState(false);
  const em = (id: string) => (execMap.get(id) as (Exec & { edit_mode?: string }) | undefined)?.edit_mode;
  const locked = (id: string) => week < curWeek && execMap.has(id) && !unlocked.has(id);
  const val = (id: string) => { const s = id in draft ? draft[id]?.s : execMap.get(id)?.status; return s === "postponed" ? "not" : s ?? ""; };
  const groups = groupClasses<It>(list);
  const modes = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, v.m]));
  const applyGroup = async (ds: It[], st: WStatus) => {
    const a = st === "ahead" ? await review.ask() : null;
    if (st === "ahead" && a === null) return;
    setDraft((d) => { const n = { ...d }; groupTargets(ds, execMap, scope, modes).forEach((x) => { if (!locked(x.l.id)) n[x.l.id] = { s: st, a, m: "group" }; }); return n; });
  };
  const setOne = async (id: string, st: WStatus) => {
    const a = st === "ahead" ? await review.ask() : null;
    if (st === "ahead" && a === null) return;
    setDraft((d) => ({ ...d, [id]: { s: st, a, m: "individual" } }));
  };
  const changes = Object.entries(draft).filter(([id, v]) => v.s && (v.s !== execMap.get(id)?.status || v.m !== (em(id) ?? "group") || v.a !== (execMap.get(id)?.ahead_agrees ?? null)));
  const classState = (ds: It[]) => { const cur = ds.filter((d) => d.week === week); const late = ds.some((d) => ["not", "postponed"].includes(execMap.get(d.l.id)?.status ?? "")); if (late) return ["متأخر", "bg-destructive/10 text-destructive"]; if (cur.length && cur.every((d) => isDone(execMap.get(d.l.id)))) return ["موافق", "bg-status/15 text-status"]; if (cur.some((d) => execMap.has(d.l.id))) return ["يحتاج متابعة", "bg-gold/15 text-gold"]; return ["غير مرصود", "bg-muted text-muted-foreground"]; };
  const rowVal = (ds: It[]): string => { const v = [...new Set(ds.map((d) => val(d.l.id)))]; return v.length === 1 ? (v[0] ?? "") : "mixed"; };
  const save = async () => {
    if (!changes.length) return;
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    // upsert على lesson_id الفريد: سجل مستقل لكل فصل، والسجل التاريخي يحفظه المشغّل تلقائيًا
    const { error } = await supabase.from("curriculum_executions").upsert(changes.map(([lesson_id, v]) => ({ lesson_id, status: v.s as string, ahead_agrees: v.a ?? null, edit_mode: v.m, exec_date: now, recorded_by: u.user?.id ?? null })), { onConflict: "lesson_id" });
    setBusy(false);
    if (error) { toast.error("تعذّر الحفظ"); return; }
    toast.success(`حُفظ رصد ${ar(changes.length)} درس`); setDraft({}); setUnlocked(new Set()); await onChanged();
  };
  const lockBtn = (lid: string) => week < curWeek && execMap.has(lid) ? <button title={locked(lid) ? "مقفل: أسبوع سابق مرصود — اضغط للتعديل" : "قفل"} onClick={() => setUnlocked((s) => { const n = new Set(s); n.has(lid) ? n.delete(lid) : (confirm("هذا رصد أسبوع سابق. تعديله سيُحفظ في السجل التاريخي. متابعة؟") && n.add(lid)); return n; })} className="text-muted-foreground">{locked(lid) ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4 text-gold" />}</button> : null;
  const sel = (v: string, on: (s: WStatus) => void, dis = false, mixed = false, hl = false) => <select disabled={dis} className={`${inp} h-9 w-40 ${hl ? "border-gold" : ""}`} value={mixed ? "mixed" : v} onChange={(e) => e.target.value && e.target.value !== "mixed" && on(e.target.value as WStatus)}><option value="">— غير مرصود —</option>{mixed && <option value="mixed">مختلف بين الفصول</option>}{OPTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
  return (
    <div className={`${card} no-print print:hidden space-y-3 border-gold`}>
      {review.dialog}
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-primary">رصد الأسبوع {ar(week)} — {teacher.full_name}</b>
        {isAdmin && <div className="ms-auto flex flex-wrap items-center gap-2">
          <select className={inp} value={scope} onChange={(e) => setScope(e.target.value as any)} title="نطاق التطبيق الجماعي"><option value="untouched">تطبيق على الفصول غير المعدلة فرديًا</option><option value="all">تطبيق على جميع الفصول</option></select>
          <button className={btn} onClick={() => applyGroup(list, "full")}><CheckCheck className="h-4 w-4" /> الكل مطابق تماماً</button>
          <button className={btn} onClick={() => applyGroup(list, "not")}>الكل متأخر</button>
          <button className={btnP} disabled={busy || !changes.length} onClick={save}><Save className="h-4 w-4" /> حفظ ({ar(changes.length)})</button>
          <button className={btn} onClick={onClose}>إغلاق</button>
        </div>}
      </div>
      {!isAdmin && <p className="text-xs text-muted-foreground">يرصد التنفيذَ مديرُ المدرسة؛ هذه حالة دروسك للأسبوع.</p>}
      {!list.length && <p className="text-sm text-muted-foreground">لا دروس مجدولة في هذا الأسبوع.</p>}
      {groups.map((g) => {
        const all = g.rows.flatMap((r) => r.items); const cur = all.filter((d) => d.week === week);
        const recorded = cur.filter((d) => execMap.has(d.l.id)).length;
        const pct = recorded ? Math.round(cur.reduce((n, d) => n + credit(execMap.get(d.l.id)), 0) / recorded * 100) : 0;
        const isOpen = openG.has(g.key);
        return (
        <div key={g.key} className="rounded-lg border border-border">
          <div className="flex flex-wrap items-center gap-2 bg-muted/50 px-3 py-2 text-sm">
            <b className="text-primary">{g.grade}</b><span>· {g.subject}</span>
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">{ar(g.plans.length)} {g.plans.length === 1 ? "فصل" : "فصول"}</span>
            <span className="text-xs text-muted-foreground">موافقة الأسبوع {ar(pct)}٪</span>
            <button className="ms-auto text-xs font-bold text-primary" onClick={() => setOpenG((s) => { const n = new Set(s); n.has(g.key) ? n.delete(g.key) : n.add(g.key); return n; })}>{isOpen ? "إخفاء تفاصيل الفصول" : "تفاصيل الفصول والتعديل الفردي"}</button>
          </div>
          <div className="flex flex-wrap gap-1.5 border-t border-border px-3 py-2">{g.plans.map((p) => { const st = classState(all.filter((d) => d.p.id === p.id)); return <span key={p.id} className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${st[1]}`}>{classLabel(p.grade, p.section)}: {st[0]}</span>; })}</div>
          {g.rows.map((r) => { const carried = r.week != null && r.week < week; const rv = rowVal(r.items); const indiv = r.items.filter((d) => (draft[d.l.id]?.m ?? em(d.l.id)) === "individual").length; return (
            <div key={r.seq} className="border-t border-border px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1">{r.title}{r.pages ? <span className="text-xs text-muted-foreground"> — ص {r.pages}</span> : null}{carried && <span className="ms-2 rounded bg-destructive/10 px-1.5 text-[10px] font-bold text-destructive">متأخر من الأسبوع {ar(r.week!)}</span>}{indiv > 0 && <span className="ms-2 rounded bg-gold/15 px-1.5 text-[10px] font-bold text-gold">{ar(indiv)} معدل فرديًا</span>}{r.items.length < g.plans.length && <span className="ms-2 text-[10px] text-muted-foreground">({ar(r.items.length)} من {ar(g.plans.length)} فصول)</span>}</span>
                {isAdmin ? sel(rv === "mixed" ? "" : rv, (s) => applyGroup(r.items, s), r.items.every((d) => locked(d.l.id)), rv === "mixed", r.items.some((d) => draft[d.l.id]?.m === "group")) : <span className="text-xs font-bold">{rv === "mixed" ? "مختلف بين الفصول" : OPTS.find((o) => o[0] === rv)?.[1] ?? "غير مرصود"}</span>}
              </div>
              {isOpen && <div className="mt-2 space-y-1 rounded-lg bg-muted/30 p-2">{r.items.map((d) => (
                <div key={d.l.id} className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="flex-1 font-bold">{classLabel(d.p.grade, d.p.section)}{(draft[d.l.id]?.m ?? em(d.l.id)) === "individual" && <span className="ms-1 text-gold">• فردي</span>}</span>
                  {isAdmin ? <>{sel(val(d.l.id), (s) => setOne(d.l.id, s), locked(d.l.id), false, draft[d.l.id]?.m === "individual")}{lockBtn(d.l.id)}{val(d.l.id) === "ahead" && <span>{aheadDetail({ status: "ahead", ahead_agrees: draft[d.l.id]?.a ?? execMap.get(d.l.id)?.ahead_agrees })}</span>}</> : <span>{(OPTS.find((o) => o[0] === val(d.l.id))?.[1] ?? "غير مرصود") + (execMap.get(d.l.id) ? aheadDetail(execMap.get(d.l.id) ?? {status: ""}) : "")}</span>}
                </div>))}</div>}
            </div>); })}
        </div>); })}
    </div>
  );
}

/* ================= المتابعة التراكمية والتقارير ================= */
export function CumulativePanel(p: Common) {
  const S = useScope(p);
  const [tid, setTid] = useState(p.isAdmin ? "" : p.myId ?? "");
  const [subject, setSubject] = useState("");
  const [cls, setCls] = useState("");
  const f = (x: Plan) => (!subject || x.subject === subject) && (!cls || classLabel(x.grade, x.section) === cls);
  const items = [...S.W.dated.values()].filter((d) => (!tid || d.p.teacher_id === tid) && f(d.p));
  const rows = cumulative(items, p.execMap, S.W.weeks, S.W.curWeek);
  const last = rows.at(-1);
  const lateWeeks = rows.filter((r) => r.late).length;
  const perTeacher = S.teachers.map((t) => { const it = S.itemsOf(t.id, f); const r = cumulative(it, p.execMap, S.W.weeks, S.W.curWeek).at(-1); return { t, n: it.length, r }; }).filter((x) => x.n);
  const subjects = [...new Set(S.plans.map((x) => x.subject))];
  const classes = [...new Set(S.plans.map((x) => classLabel(x.grade, x.section)))].sort(compareGradeLabels);
  return (
    <div className="space-y-4">
      <div className="no-print print:hidden flex flex-wrap items-center gap-2">
        {S.ui}
        {p.isAdmin && <select className={inp} value={tid} onChange={(e) => setTid(e.target.value)}><option value="">كل المعلمين (تقرير جماعي)</option>{S.teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>}
        <select className={inp} value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">كل المواد</option>{subjects.map((s) => <option key={s}>{s}</option>)}</select>
        <select className={inp} value={cls} onChange={(e) => setCls(e.target.value)}><option value="">كل الصفوف والفصول</option>{classes.map((s) => <option key={s}>{s}</option>)}</select>
        <div className="ms-auto flex gap-2">
          <button className={btn} onClick={() => xlsx("المتابعة التراكمية", rows.map((r) => ({ الأسبوع: r.week, "المخطط تراكميًا": r.planned, "الموافق تراكميًا": r.executed, "تغطية الرصد ٪": r.plannedPct, "الموافق ٪": r.executedPct, "التأخر المتراكم (درس)": r.lag, "موافقة الأسبوع ٪": r.weekPct })))}><FileSpreadsheet className="h-4 w-4" /> Excel</button>
          <button className={btnP} onClick={() => setTimeout(printPage, 50)}><Printer className="h-4 w-4" /> طباعة / PDF</button>
        </div>
      </div>
      <div className="print-only hidden print:block"><PrintHeader title="المتابعة التراكمية لتنفيذ المنهج" sub={[tid && S.teachers.find((t) => t.id === tid)?.full_name, subject, cls, `${S.year}هـ — الفصل ${ar(S.sem)}`].filter(Boolean).join(" — ")} /></div>
      {!items.length ? <p className={`${card} text-center text-sm text-muted-foreground`}>لا توجد دروس معتمدة بمواعيد لهذا النطاق.</p> : <>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[["الموافقة التراكمية", `${ar(last?.executedPct ?? 0)}٪`], ["تغطية الرصد", `${ar(last?.plannedPct ?? 0)}٪`], ["الموافق / المخطط", `${ar(last?.executed ?? 0)} / ${ar(last?.planned ?? 0)}`], ["التأخر المتراكم", `${ar(last?.lag ?? 0)} درس`], ["الأسابيع المتأخرة", ar(lateWeeks)]].map(([l, v]) => <div key={l} className={card}><div className="text-xs text-muted-foreground">{l}</div><div className="text-xl font-extrabold">{v}</div></div>)}
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <div className={card}><b className="mb-2 block text-primary">تغطية الرصد ونسبة الموافقة (تراكمي ٪)</b><div className="h-64" dir="ltr"><ResponsiveContainer><LineChart data={rows.map((r) => ({ name: `أ${r.week}`, الرصد: r.plannedPct, الموافق: r.executedPct }))}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis domain={[0, 100]} /><Tooltip /><Legend /><Line dataKey="الرصد" stroke="var(--gold)" strokeWidth={2} /><Line dataKey="الموافق" stroke="var(--primary)" strokeWidth={3} /></LineChart></ResponsiveContainer></div></div>
          <div className={card}><b className="mb-2 block text-primary">مقارنة الأداء بين الأسابيع (موافقة كل أسبوع ٪)</b><div className="h-64" dir="ltr"><ResponsiveContainer><BarChart data={rows.map((r) => ({ name: `أ${r.week}`, الموافقة: r.weekPct, التأخر: r.lag }))}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis /><Tooltip /><Legend /><Bar dataKey="الموافقة" fill="var(--primary)" /><Bar dataKey="التأخر" fill="var(--destructive)" /></BarChart></ResponsiveContainer></div></div>
        </div>
        <table className={tbl}><thead><tr><th>الأسبوع</th><th>المخطط تراكميًا</th><th>الموافق تراكميًا</th><th>تغطية الرصد ٪</th><th>الموافق ٪</th><th>موافقة الأسبوع</th><th>التأخر المتراكم</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.week} className={r.late ? "bg-destructive/5" : ""}><td className="text-center font-bold">{ar(r.week)}</td><td className="text-center">{ar(r.planned)}</td><td className="text-center">{ar(r.executed)}</td><td className="text-center">{ar(r.plannedPct)}٪</td><td className="text-center">{ar(r.executedPct)}٪</td><td className="text-center">{ar(r.weekPct)}٪</td><td className={`text-center ${r.late ? "font-bold text-destructive" : ""}`}>{ar(r.lag)}</td></tr>)}</tbody></table>
        {p.isAdmin && !tid && <><b className="block text-primary">ترتيب المعلمين حسب التأخر المتراكم</b><table className={tbl}><thead><tr><th>المعلم</th><th>الدروس</th><th>تغطية الرصد ٪</th><th>الموافق ٪</th><th>التأخر المتراكم</th></tr></thead>
          <tbody>{perTeacher.sort((a, b) => (b.r?.lag ?? 0) - (a.r?.lag ?? 0)).map((x) => <tr key={x.t.id}><td className="cursor-pointer font-bold text-primary" onClick={() => setTid(x.t.id)}>{x.t.full_name}</td><td className="text-center">{ar(x.n)}</td><td className="text-center">{ar(x.r?.plannedPct ?? 0)}٪</td><td className="text-center">{ar(x.r?.executedPct ?? 0)}٪</td><td className={`text-center ${x.r?.lag ? "font-bold text-destructive" : ""}`}>{ar(x.r?.lag ?? 0)}</td></tr>)}</tbody></table></>}
      </>}
    </div>
  );
}

/* ================= التنبيهات والإجراءات التصحيحية ================= */
export function AlertsPanel(p: Common & { actions: Action[] }) {
  const S = useScope(p);
  const wk = S.W.curWeek;
  const [form, setForm] = useState<{ tid: string; issue: string; action: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const alerts = S.teachers.flatMap((t) => {
    const it = S.itemsOf(t.id); if (!it.length) return [];
    const tw = teacherWeek(it, p.execMap, wk);
    const prev = S.W.weeks.filter((w) => w.number < wk).at(-1)?.number;
    const pw = prev != null ? teacherWeek(it, p.execMap, prev) : null;
    const out: { t: Teacher; issue: string; sev: number }[] = [];
    if (pw && pw.state === "none") out.push({ t, issue: `لم يحدّث بيانات الأسبوع ${ar(prev!)}`, sev: 2 });
    if (tw.carried) out.push({ t, issue: `لديه ${ar(tw.carried)} درس متأخر حتى الأسبوع ${ar(wk)}`, sev: tw.carried >= 3 ? 3 : 1 });
    return out;
  }).sort((a, b) => b.sev - a.sev);
  const acts = p.actions.filter((a) => a.academic_year === S.year && a.semester === S.sem && (p.isAdmin || a.teacher_id === p.myId));
  const tName = new Map(p.teachers.map((t) => [t.id, t.full_name]));
  const add = async () => {
    if (!form?.action.trim()) { toast.error("اكتب الإجراء التصحيحي"); return; }
    setBusy(true);
    const { error } = await supabase.from("curriculum_actions").insert({ teacher_id: form.tid, academic_year: S.year, semester: S.sem, week_no: wk, issue: form.issue, action: form.action.trim() });
    setBusy(false);
    if (error) { toast.error("تعذّر الحفظ"); return; }
    toast.success("سُجّل الإجراء التصحيحي"); setForm(null); await p.onChanged();
  };
  const upd = async (a: Action, patch: Partial<Action>) => {
    const { error } = await supabase.from("curriculum_actions").update({ ...patch, ...(patch.status === "resolved" ? { resolved_at: new Date().toISOString() } : {}) }).eq("id", a.id);
    if (error) toast.error("تعذّر التحديث"); else await p.onChanged();
  };
  return (
    <div className="space-y-4">
      <div className="no-print print:hidden flex flex-wrap items-center gap-2">{S.ui}<span className="text-sm text-muted-foreground">الأسبوع الحالي {ar(wk)}</span>
        <div className="ms-auto flex gap-2"><button className={btn} onClick={() => xlsx("تنبيهات تنفيذ المنهج", [...alerts.map((a) => ({ النوع: "تنبيه", المعلم: a.t.full_name, البيان: a.issue })), ...acts.map((a) => ({ النوع: "إجراء تصحيحي", المعلم: tName.get(a.teacher_id), البيان: a.issue, الإجراء: a.action, الحالة: ACT[a.status], المتابعة: a.followup }))])}><FileSpreadsheet className="h-4 w-4" /> Excel</button><button className={btnP} onClick={() => setTimeout(printPage, 50)}><Printer className="h-4 w-4" /> طباعة / PDF</button></div></div>
      <div className="print-only hidden print:block"><PrintHeader title="تنبيهات تنفيذ المنهج والإجراءات التصحيحية" sub={`${S.year}هـ — الفصل ${ar(S.sem)} — الأسبوع ${ar(wk)}`} /></div>
      <div className={card}><b className="mb-2 flex items-center gap-1.5 text-primary"><AlertTriangle className="h-4 w-4 text-gold" /> التنبيهات ({ar(alerts.length)})</b>
        {!alerts.length ? <p className="text-sm text-muted-foreground">لا توجد تنبيهات — جميع المعلمين محدّثون ولا دروس متأخرة.</p> : <ul className="space-y-1.5">{alerts.map((a, i) => (
          <li key={i} className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 text-sm ${a.sev >= 2 ? "border-destructive/40 bg-destructive/5" : "border-gold/40 bg-gold/5"}`}><b>{a.t.full_name}</b><span>{a.issue}</span>
            {p.isAdmin && <button className="no-print print:hidden ms-auto text-xs font-bold text-primary" onClick={() => setForm({ tid: a.t.id, issue: a.issue, action: "" })}>+ تسجيل إجراء تصحيحي</button>}</li>))}</ul>}
        {form && <div className="no-print print:hidden mt-3 space-y-2 rounded-lg border border-gold p-3"><p className="text-sm"><b>{tName.get(form.tid)}</b> — {form.issue}</p>
          <textarea rows={2} className="w-full rounded-lg border border-border bg-background p-2 text-sm" placeholder="الإجراء التصحيحي (مثال: حصة تعويضية يوم الأحد، تنبيه شفهي، خطة تعويض…)" value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })} />
          <div className="flex gap-2"><button className={btnP} disabled={busy} onClick={add}><Save className="h-4 w-4" /> حفظ</button><button className={btn} onClick={() => setForm(null)}>إلغاء</button></div></div>}
      </div>
      <div className={card}><b className="mb-2 block text-primary">الإجراءات التصحيحية ومتابعة المعالجة ({ar(acts.length)})</b>
        {!acts.length ? <p className="text-sm text-muted-foreground">لم تُسجَّل إجراءات بعد.</p> : <table className={tbl}><thead><tr><th>المعلم</th><th>الأسبوع</th><th>الملاحظة</th><th>الإجراء</th><th>الحالة</th><th>المتابعة</th></tr></thead>
          <tbody>{acts.map((a) => <tr key={a.id}><td className="font-bold">{tName.get(a.teacher_id)}</td><td className="text-center">{a.week_no ? ar(a.week_no) : "—"}</td><td>{a.issue}</td><td>{a.action}</td>
            <td className="text-center">{p.isAdmin ? <select className="no-print print:hidden h-8 rounded border border-border bg-background text-xs" value={a.status} onChange={(e) => upd(a, { status: e.target.value as Action["status"] })}>{Object.entries(ACT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select> : null}<span className={p.isAdmin ? "hidden print:inline" : ""}>{ACT[a.status]}</span></td>
            <td>{p.isAdmin ? <input className="h-8 w-full rounded border border-border bg-background px-1 text-xs" defaultValue={a.followup} placeholder="نتيجة المتابعة" onBlur={(e) => e.target.value !== a.followup && upd(a, { followup: e.target.value })} /> : a.followup}</td></tr>)}</tbody></table>}
      </div>
    </div>
  );
}
