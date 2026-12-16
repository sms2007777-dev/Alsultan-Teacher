import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Download, Eye, FileText, Pencil, Plus, Printer, RefreshCw, Save, Search, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { PrintHeader } from "@/components/print-header";
import { printPageWithOptions, openPreparedUrl } from "@/lib/print";
import { hijri, dayName, todayIso } from "@/lib/accountability";
import { arDigits } from "@/lib/schedule-utils";
import { compareGradeLabels } from "@/lib/grade-order";
import { QUESTION_FILE_CRITERIA } from "@/lib/exam-file-texts";
import { ExamCommitteeDecisions, CommitteePrintView, fitCommitteeDecisions } from "@/components/exam-committee-decisions";
import { readDecision } from "@/lib/exam-committees";
import { MIRROR_COLUMNS, MIRROR_STATUSES, isPrimaryGrade, mirrorCellKey, mirrorRowKey, mirrorRows, editedMirrorRows, readMirrorEdits, mirrorStatus, mirrorTitle, type MirrorEdits, type MirrorRow } from "@/lib/question-mirror";
import { QUESTION_TYPES, readQuestionDecision, writeQuestionDecision, questionDecisionIssue, questionDecisionUpdateId, type QuestionDecisionItem } from "@/lib/question-decision";
import { OmrGrading } from "@/components/omr-grading";
import { ExamFilledForms, ExamDocPrintView, EXAM_DOC_KIND } from "@/components/exam-filled-forms";

export const Route = createFileRoute("/_authenticated/exams")({
  beforeLoad: ({ context }) => { if (!context.isAdmin) throw redirect({ to: "/dashboard" }); },
  head: () => ({ meta: [
    { title: "الاختبارات والكنترول | منصة السلطان المدرسية" },
    { name: "description", content: "إنهاء المنهج وتكليف الأسئلة ولجان الاختبارات والملاحظين ومكتبة النماذج." },
    { property: "og:title", content: "الاختبارات والكنترول | منصة السلطان المدرسية" },
    { property: "og:description", content: "إدارة الاختبارات واللجان والملاحظين والنماذج بتقارير قابلة للطباعة." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: ExamsPage,
});

type D = Record<string, string>;
type R = { id: string; kind: string; data: D; created_at: string };
type FT = "teacher" | "person" | "subject" | "grade" | "section" | "select" | "date" | "text" | "textarea" | "multi";
type Fd = { key: string; label: string; type: FT; options?: string[]; req?: boolean };

const TABS = [
  { k: "board", l: "لوحة المتابعة" },
  { k: "completion", l: "إنهاء المنهج" },
  { k: "questions", l: "تكليف الأسئلة" },
  { k: "committee", l: "قرارات تشكيل اللجان" },
  { k: "proctor", l: "ملاحظو اللجان" },
  { k: "docs", l: "المحاضر والنماذج" },
  { k: "form", l: "النماذج المرفوعة" },
  { k: "omr", l: "التصحيح الآلي" },
] as const;
type Tab = (typeof TABS)[number]["k"];

const COMP_ST = ["تم الانتهاء كاملاً", "جاري إنهاء المتبقي", "متأخر عن الخطة"];
const DONE = (s?: string) => s === "تم الانتهاء كاملاً" || s === "منتهٍ";
const LATE = (s?: string) => s === "متأخر عن الخطة" || s === "متأخر";
const DEF_DECL = "أقر أنا المعلم الموضح اسمه أدناه بأنني قد أنهيت تدريس المنهج المقرر للمادة والصف والفصل الموضحة أعلاه وفق الخطة المعتمدة، وأتحمل مسؤولية صحة ذلك.";
const PERIODS = ["الفترة الأولى", "الفترة الثانية", "الفترة الثالثة"];
const FIELDS: Record<"completion" | "questions" | "committee", Fd[]> = {
  completion: [
    { key: "teacher", label: "المعلم", type: "teacher", req: true },
    { key: "subject", label: "المادة", type: "subject" },
    { key: "grade", label: "الصف", type: "grade" },
    { key: "section", label: "الفصل", type: "section" },
    { key: "status", label: "حالة إنهاء المنهج", type: "select", options: COMP_ST },
    { key: "date", label: "التاريخ", type: "date" },
    { key: "delay_reason", label: "سبب التأخير", type: "textarea" },
    { key: "notes", label: "ملاحظات", type: "textarea" },
  ],
  questions: [
    { key: "teacher", label: "المعلم", type: "teacher", req: true },
    { key: "subject", label: "المادة", type: "subject" },
    { key: "grade", label: "الصف", type: "grade" },
    { key: "section", label: "الفصل", type: "section" },
    { key: "exam_type", label: "نوع الاختبار", type: "multi", options: ["فتري", "نهاية فصل", "دور ثاني", "بديل"] },
    { key: "date", label: "تاريخ التسليم", type: "date" },
    { key: "status", label: "حالة التكليف", type: "select", options: ["مكلّف", "تم التسليم", "متأخر", "معاد للتعديل"] },
    { key: "notes", label: "ملاحظات", type: "textarea" },
  ],
  committee: [
    { key: "person", label: "الموظف", type: "person", req: true },
    { key: "committee", label: "اللجنة", type: "select", options: ["لجنة الكنترول", "لجنة الإشراف", "لجنة التصحيح", "لجنة المراجعة", "لجنة الرصد", "لجنة الأسئلة", "لجنة النظام والمراقبة"] },
    { key: "task", label: "مهمة التكليف", type: "text" },
    { key: "period", label: "الفترة", type: "select", options: PERIODS },
    { key: "date", label: "التاريخ", type: "date" },
    { key: "notes", label: "ملاحظات", type: "textarea" },
  ],
};

type Person = { id: string; name: string; nid: string; role: string; teacher: boolean };
type Asg = { teacher_id: string; subject: string; grade: string; section: string };

async function fitQuestionDecisions() {
  await document.fonts.ready;
  const sheets = Array.from(document.querySelectorAll<HTMLElement>(".ex-question-sheet"));
  await Promise.all(sheets.flatMap((sheet) => Array.from(sheet.querySelectorAll("img"))).map((img) => img.decode().catch(() => undefined)));
  for (const sheet of sheets) {
    const content = sheet.querySelector<HTMLElement>(".ex-question-content");
    if (!content) continue;
    content.style.removeProperty("zoom");
    content.style.setProperty("min-height", "0");
    content.style.setProperty("height", "auto");
    const padding = parseFloat(getComputedStyle(sheet).paddingTop) + parseFloat(getComputedStyle(sheet).paddingBottom);
    const available = sheet.clientHeight - padding - 3;
    // Fit text, not the document: zoom also narrows the table and leaves a blank side.
    const fits = () => Math.max(content.scrollHeight, content.getBoundingClientRect().height) <= available;
    content.style.setProperty("font-size", "14pt");
    if (!fits()) {
      let low = 1, high = 14;
      for (let i = 0; i < 12; i++) {
        const size = (low + high) / 2;
        content.style.setProperty("font-size", `${size}pt`);
        if (fits()) low = size; else high = size;
      }
      content.style.setProperty("font-size", `${low}pt`);
    }
    content.style.setProperty("height", `${available}px`);
  }
}

function ExamsPage() {
  const [tab, setTab] = useState<Tab>("board");
  const [rows, setRows] = useState<R[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [asg, setAsg] = useState<Asg[]>([]);
  const [print, setPrint] = useState<{ mode: "table" | "decision" | "decl" | "form"; kind: string; rows: R[] } | null>(null);

  async function load() {
    const { data, error } = await supabase.from("exam_records").select("id,kind,data,created_at").order("created_at", { ascending: false });
    if (error) { toast.error("تعذّر تحميل السجلات؛ أعد المحاولة"); return; }
    setRows((data ?? []) as unknown as R[]);
  }
  useEffect(() => {
    void load();
    void Promise.all([
      supabase.from("teachers").select("id,full_name,national_id,specialization").order("full_name"),
      supabase.from("staff").select("id,full_name,national_id,position").eq("is_active", true).order("full_name"),
      supabase.from("teacher_assignments").select("teacher_id,subject,grade,section"),
    ]).then(([t, s, a]) => {
      const list: Person[] = (t.data ?? []).map((x) => ({ id: x.id, name: x.full_name, nid: x.national_id, role: "معلم", teacher: true }));
      for (const x of s.data ?? []) if (!list.some((p) => p.name.trim() === x.full_name.trim())) list.push({ id: x.id, name: x.full_name, nid: x.national_id, role: x.position, teacher: false });
      setPeople(list.sort((a, b) => a.name.localeCompare(b.name, "ar")));
      setAsg((a.data ?? []) as Asg[]);
    });
  }, []);

  useEffect(() => {
    const fit = () => { void fitQuestionDecisions(); void fitCommitteeDecisions(); };
    window.addEventListener('school-stamp-ready', fit);
    return () => window.removeEventListener('school-stamp-ready', fit);
  }, []);

  function doPrint(p: NonNullable<typeof print>) {
    setPrint(p);

  }
  const of = (k: string) => rows.filter((r) => r.kind === k);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground" dir="rtl">
      <style>{`
        .ex-print.ex-committee-print{display:block;position:fixed;left:-10000px;top:0;width:190mm;visibility:hidden;pointer-events:none}
        .ex-committee-sheet{box-sizing:border-box;height:274mm;width:190mm;padding-top:2mm}
        .ex-committee-content{font-size:11pt;line-height:1.55;overflow-wrap:anywhere}
        .ex-committee-sign{width:28mm;min-width:28mm}
        .ex-committee-compact .ex-committee-content{font-size:9pt;line-height:1.3}
        .ex-committee-compact .ex-committee-principal{margin-top:3mm}
        .ex-committee-compact .ph-title{font-size:12pt}
        .ex-print.ex-question-print{display:block;position:fixed;left:-10000px;top:0;width:190mm;visibility:hidden;pointer-events:none}
        .ex-question-sheet{box-sizing:border-box;height:274mm;width:190mm;padding-top:2mm}
        .ex-question-content{box-sizing:border-box;width:100%;min-height:0;display:flex;flex-direction:column;gap:1mm;font-size:14pt;line-height:1.3;overflow-wrap:anywhere}
        .ex-question-content>*{flex-shrink:0}
        .ex-question-content p{margin:0}
        .ex-question-content table{width:100%;border-collapse:collapse;flex-shrink:0}
        .ex-question-content th,.ex-question-content td{border:1px solid var(--print-rule);padding:1mm 2mm;text-align:center;word-break:break-word}
        .ex-question-content .ex-question-criteria{flex:1 0 auto;display:flex;flex-direction:column;justify-content:space-between;gap:.65mm;white-space:pre-wrap}
        .ex-question-content .ph-title{font-size:1.08em;line-height:1.4}
        .ex-question-content .ph-side{font-size:10pt}
        .ex-question-content .ph-logo{height:20mm;max-width:42mm}
        .ex-question-content .ph-row{padding:0;min-height:0}
        .ex-question-content .ph-hint{display:none}
        .ex-question-content .ex-question-signature{margin-top:auto;padding-top:2mm}

        .ex-decision.ex-doc{font-size:10.5pt!important;line-height:1.45!important;padding-top:0}
        .ex-doc-landscape{page:exam-landscape;width:277mm!important;font-size:9pt!important}
        .ex-preview-document:has(.ex-doc-landscape),.ex-preview-document:has(.ex-doc-landscape) .ex-print{width:277mm!important}
        .ex-doc-rows{table-layout:fixed}
        .ex-doc-rows th,.ex-doc-rows td{overflow-wrap:anywhere}
        @page exam-landscape{size:A4 landscape;margin:10mm}
        .ex-doc th,.ex-doc td{padding:1mm 1.5mm!important}
        .ex-doc .ph-logo{height:18mm}
        .ex-doc .ph-hint{display:none}
        .ex-doc .ex-doc-block{margin-top:2mm;width:100%}
        .ex-doc p{margin:0 0 1mm}
        .ex-doc .ex-doc-title{font-weight:700}
        .ex-doc .ex-doc-head{margin-top:2mm;font-size:11.5pt}
        .ex-doc-matrix td{overflow-wrap:anywhere}
        .ex-doc .ex-doc-area{border:1px solid var(--print-rule);padding:1.5mm;min-height:12mm;white-space:pre-wrap;overflow-wrap:anywhere;text-align:right}
        .ex-doc .ex-doc-notes{margin:2mm 0 0;padding-inline-start:5mm;font-size:9pt;line-height:1.4;list-style:disc}
        .ex-preview-document{width:190mm;margin:12px auto;color:var(--print-ink);background:var(--print-paper)}
        .ex-preview-document .ex-print{display:block!important;position:static!important;visibility:visible!important;pointer-events:auto!important;width:190mm}
        .ex-preview-document table{width:100%;border-collapse:collapse}
        .ex-preview-document th,.ex-preview-document td{border:1px solid var(--print-rule);padding:2mm;text-align:center;white-space:pre-line}
        @media print{
        .ex-preview{position:static!important;overflow:visible!important;background:none!important}
        .ex-preview-document{margin:0!important}
        .ex-preview-document .ex-print{position:absolute!important;inset:0!important}

        @page{size:A4 portrait;margin:10mm}
        body *{visibility:hidden!important}
        .ex-print,.ex-print *{visibility:visible!important}
        .ex-print{display:block!important;position:absolute;inset:0;width:100%;font-size:10.5pt;color:var(--print-ink)}
        .ex-print table{width:100%;border-collapse:collapse}
        .ex-print th,.ex-print td{border:1px solid var(--print-rule);padding:4px 5px;text-align:center;word-break:break-word}
        .ex-print th{background:var(--royal-100)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .ex-print tr{break-inside:avoid}
        .ex-decision{break-after:page;padding-top:2mm;font-size:12pt;line-height:2}
        .ex-decision:last-child{break-after:auto}
        .ex-print.ex-question-print{position:absolute;inset:0;width:190mm;visibility:visible;pointer-events:auto}
        .ex-question-sheet{break-inside:avoid;break-after:page}
        .ex-question-print .ex-question-content th,.ex-question-print .ex-question-content td{padding:1mm 2mm}
        .ex-question-sheet:last-child{break-after:auto}
        .ex-print.ex-committee-print{position:absolute;inset:0;width:190mm;visibility:visible;pointer-events:auto}
        .ex-committee-sheet{break-inside:avoid;break-after:page}
        .ex-committee-sheet:last-child{break-after:auto}
      }`}</style>
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-8">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary" aria-label="العودة"><ArrowRight className="h-5 w-5" /></Link>
          <h1 className="font-display text-lg font-bold sm:text-2xl">الاختبارات والكنترول</h1>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-5 px-4 pb-16 pt-6 sm:px-8 print:hidden">
        <FunctionGrid label="وظائف الاختبارات والكنترول">
          {TABS.map((t) => (
            <FunctionCard key={t.k} active={tab === t.k} onClick={() => setTab(t.k)}>{t.l}</FunctionCard>
          ))}
        </FunctionGrid>
        {tab === "board" && <Board rows={rows} />}
        {(tab === "completion" || tab === "questions") && (
          <RecordsTab key={tab} kind={tab} rows={of(tab)} allRows={rows} people={people} asg={asg} reload={load} onPrint={doPrint} />
        )}
        {tab === "committee" && <ExamCommitteeDecisions rows={of("committee")} reload={load} onPrint={(records) => doPrint({ mode: "decision", kind: "committee_decision", rows: records })} legacy={<RecordsTab kind="committee" rows={of("committee").filter((r) => !r.data["record_type"])} allRows={rows} people={people} asg={asg} reload={load} onPrint={doPrint} />} />}
        {tab === "proctor" && <Proctors rows={of("proctor")} people={people} reload={load} onPrint={doPrint} />}
        {tab === "docs" && <ExamFilledForms rows={of(EXAM_DOC_KIND)} people={people} reload={load} onPrint={(records) => doPrint({ mode: "form", kind: EXAM_DOC_KIND, rows: records })} />}
        {tab === "form" && <Forms rows={of("form")} reload={load} />}
        {tab === "omr" && <OmrGrading teachers={people.filter((p) => p.teacher).map((p) => ({ id: p.id, name: p.name }))} />}
      </main>
      {print && <div role="dialog" aria-modal="true" aria-label="معاينة الطباعة" className="ex-preview fixed inset-0 z-50 overflow-auto bg-background" dir="rtl">
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-border bg-background p-3 print:hidden">
          <h2 className="min-w-0 flex-1 font-bold">معاينة الطباعة</h2>
          <Button onClick={() => { void printPageWithOptions({ separateWindow: true, beforePrint: async () => { await fitQuestionDecisions(); await fitCommitteeDecisions(); } }).catch(error => toast.error(error instanceof Error ? error.message : "تعذّرت الطباعة؛ حاول مرة أخرى")); }}><Printer className="h-4 w-4" /> طباعة المستند</Button>
          <Button variant="outline" onClick={() => setPrint(null)}>إغلاق المعاينة</Button>
        </div>
        <div className="ex-preview-document"><PrintView p={print} /></div>
      </div>}
    </div>
  );
}

const card = "rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5";
const inp = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary";

async function saveRec(kind: string, data: D, id?: string | null) {
  const { data: u } = await supabase.auth.getUser();
  const res = id
    ? await supabase.from("exam_records").update({ data }).eq("id", id)
    : await supabase.from("exam_records").insert({ kind, data, created_by: u.user?.id ?? null });
  if (res.error) { toast.error("تعذّر الحفظ: " + res.error.message); return false; }
  toast.success("تم الحفظ بنجاح");
  return true;
}
async function delRec(id: string) {
  if (!confirm("حذف هذا السجل نهائيًا؟")) return false;
  const { error } = await supabase.from("exam_records").delete().eq("id", id);
  if (error) { toast.error(error.message); return false; }
  toast.success("تم الحذف");
  return true;
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: string }) {
  return <div className="rounded-xl border border-border bg-background p-3 text-center"><div className={`text-2xl font-extrabold ${tone ?? "text-primary"}`}>{typeof value === "number" ? arDigits(String(value)) : value}</div><div className="mt-1 text-xs text-muted-foreground">{label}</div></div>;
}

function Board({ rows }: { rows: R[] }) {
  const k = (x: string) => rows.filter((r) => r.kind === x);
  const cnt = (x: string, s: string) => k(x).filter((r) => r.data["status"] === s).length;
  const comp = k("completion"), q = k("questions").filter(r => r.data["record_type"] !== "question_decision"), pr = k("proctor");
  const pct = (a: number, b: number) => (b ? `${arDigits(String(Math.round((a / b) * 100)))}٪` : "—");
  const late = comp.filter((r) => LATE(r.data["status"]));
  const done = comp.filter((r) => DONE(r.data["status"])).length;
  return (
    <div className="space-y-4">
      <div className={card}><h2 className="mb-3 font-bold">إنهاء المنهج</h2><div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="إجمالي السجلات" value={comp.length} /><Stat label="تم الانتهاء كاملاً" value={done} /><Stat label="جاري إنهاء المتبقي" value={cnt("completion", "جاري إنهاء المتبقي") + cnt("completion", "جارٍ")} /><Stat label="متأخر عن الخطة" value={late.length} tone="text-destructive" /><Stat label="نسبة الإنهاء" value={pct(done, comp.length)} />
      </div>
        {late.length > 0 && <ul className="mt-3 space-y-1 text-sm">{late.map((r) => <li key={r.id} className="rounded-lg bg-destructive/10 px-3 py-1.5">{r.data["teacher"]} · {r.data["subject"]} {r.data["grade"]} {r.data["section"]} — {r.data["delay_reason"] || "بدون سبب مسجل"}</li>)}</ul>}
      </div>
      <div className={card}><h2 className="mb-3 font-bold">تسليم الأسئلة</h2><div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="إجمالي التكليفات" value={q.length} /><Stat label="تم التسليم" value={cnt("questions", "تم التسليم")} /><Stat label="مكلّف" value={cnt("questions", "مكلّف")} /><Stat label="متأخر" value={cnt("questions", "متأخر")} tone="text-destructive" /><Stat label="نسبة التسليم" value={pct(cnt("questions", "تم التسليم"), q.length)} />
      </div></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className={card}><h2 className="mb-3 font-bold">قرارات تشكيل اللجان</h2><div className="grid grid-cols-2 gap-3"><Stat label="القرارات والتكليفات" value={k("committee").filter((r) => r.data["record_type"] !== "settings").length} /><Stat label="الموظفون المكلفون" value={new Set(k("committee").flatMap((r) => r.data["record_type"] === "decision" ? readDecision(r.data).members.map((m) => m.name) : r.data["person"] ? [r.data["person"]] : [])).size} /></div></div>
        <div className={card}><h2 className="mb-3 font-bold">توزيع الملاحظين</h2><div className="grid grid-cols-3 gap-3"><Stat label="التوزيعات" value={pr.length} /><Stat label="الملاحظون" value={new Set(pr.map((r) => r.data["name"])).size} /><Stat label="اللجان" value={new Set(pr.map((r) => r.data["committee_no"])).size} /></div></div>
      </div>
    </div>
  );
}

function RecordsTab({ kind, rows, allRows, people, asg, reload, onPrint }: { kind: "completion" | "questions" | "committee"; rows: R[]; allRows: R[]; people: Person[]; asg: Asg[]; reload: () => Promise<void>; onPrint: (p: { mode: "table" | "decision" | "decl" | "form"; kind: string; rows: R[] }) => void }) {
  const fields = FIELDS[kind];
  const blank = (): D => ({ date: todayIso(), ...(kind === "questions" ? { status: "مكلّف" } : kind === "completion" ? { status: "جاري إنهاء المتبقي" } : {}) });
  const [f, setF] = useState<D>(blank);
  const [editId, setEditId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [st, setSt] = useState("");
  const [busy, setBusy] = useState(false);
  const teachers = people.filter((p) => p.teacher);
  const tId = teachers.find((t) => t.name === f["teacher"])?.id;
  const mine = tId ? asg.filter((a) => a.teacher_id === tId) : asg;
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];
  const opts: Record<string, string[]> = {
    teacher: teachers.map((t) => t.name),
    person: people.map((p) => p.name),
    subject: uniq(mine.map((a) => a.subject)),
    grade: uniq(mine.filter((a) => !f["subject"] || a.subject === f["subject"]).map((a) => a.grade)),
    section: ["الكل", ...uniq(mine.filter((a) => (!f["subject"] || a.subject === f["subject"]) && (!f["grade"] || a.grade === f["grade"])).map((a) => a.section))],
  };
  const tplRow = allRows.find((r) => r.kind === "decl_tpl");
  const [decl, setDecl] = useState<string>(tplRow?.data["text"] || DEF_DECL);
  async function saveDecl() {
    const { data: u } = await supabase.auth.getUser();
    const res = tplRow ? await supabase.from("exam_records").update({ data: { text: decl } }).eq("id", tplRow.id) : await supabase.from("exam_records").insert({ kind: "decl_tpl", data: { text: decl }, created_by: u.user?.id ?? null });
    if (res.error) { toast.error(res.error.message); return; }
    toast.success("حُفظ نص الإقرار وسيُطبق على جميع الاستمارات"); await reload();
  }
  const statusOpts = fields.find((x) => x.key === "status")?.options;
  const shown = rows.filter((r) => r.data["record_type"] !== "question_decision" && (!q || Object.values(r.data).join(" ").includes(q)) && (!st || r.data["status"] === st || r.data["committee"] === st));

  async function submit() {
    const miss = fields.find((x) => x.req && !f[x.key]?.trim());
    if (miss) { toast.error(`أدخل ${miss.label}`); return; }
    const data = { ...f };
    if (kind === "completion") data["declaration"] = decl;
    if (kind === "committee") { const p = people.find((x) => x.name === f["person"]); data["nid"] = p?.nid ?? f["nid"] ?? ""; data["role"] = p?.role ?? f["role"] ?? ""; }
    setBusy(true);
    if (await saveRec(kind, data, editId)) { setF(blank()); setEditId(null); await reload(); }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <div className={card}>
        <h2 className="mb-3 font-bold">{editId ? "تعديل السجل" : "إضافة سجل"}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {fields.map((x) => (
            <label key={x.key} className={`text-sm ${x.type === "textarea" ? "sm:col-span-2" : ""}`}>
              <span className="mb-1 block font-medium">{x.label}{x.req && " *"}</span>
              {x.type === "textarea" ? <textarea rows={2} className={inp} value={f[x.key] ?? ""} onChange={(e) => setF({ ...f, [x.key]: e.target.value })} />
                : x.type === "date" ? <input type="date" className={inp} value={f[x.key] ?? ""} onChange={(e) => setF({ ...f, [x.key]: e.target.value })} />
                : x.type === "multi" ? <div className="flex flex-wrap gap-2 pt-1">{(x.options ?? []).map((o) => { const cur = (f[x.key] ?? "").split("، ").filter(Boolean); const on = cur.includes(o); return <label key={o} className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-xs ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}><input type="checkbox" className="hidden" checked={on} onChange={() => setF({ ...f, [x.key]: (on ? cur.filter((c) => c !== o) : [...cur, o]).join("، ") })} />{o}</label>; })}</div>
                : (() => { const list = x.options ?? opts[x.type] ?? []; const v = f[x.key] ?? ""; return (
                  <select className={inp} value={v} onChange={(e) => setF({ ...f, [x.key]: e.target.value })}>
                    <option value="">— اختر —</option>
                    {v && !list.includes(v) && <option value={v}>{v}</option>}
                    {list.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>); })()}
            </label>
          ))}
        </div>
        {kind === "completion" && (
          <div className="mt-4 rounded-xl border border-gold/40 bg-gold/5 p-3">
            <div className="mb-1 flex flex-wrap items-center gap-2"><span className="text-sm font-bold">إقرار إنهاء المنهج</span><Button size="sm" variant="outline" className="ms-auto" onClick={saveDecl}><Save className="h-3.5 w-3.5" /> حفظ النص لجميع الاستمارات</Button></div>
            <textarea rows={3} className={inp} value={decl} onChange={(e) => setDecl(e.target.value)} placeholder="اكتب أو الصق نص الإقرار" />
            <p className="mt-1 text-xs text-muted-foreground">يُطبع الإقرار مع اسم المعلم المختار والتاريخ وخانة التوقيع.</p>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={submit} disabled={busy}><Save className="h-4 w-4" /> {editId ? "حفظ التعديلات" : "حفظ"}</Button>
          {editId && <Button variant="outline" onClick={() => { setEditId(null); setF(blank()); }}><X className="h-4 w-4" /> إلغاء</Button>}
        </div>
      </div>
      {kind === "questions" && <QForm teachers={teachers} asg={asg} onPrint={onPrint} allRows={allRows} reload={reload} />}
      {kind === "questions" && <QuestionMirror onPrint={onPrint} allRows={allRows} reload={reload} teachers={teachers} />}
      {kind === "completion" && <AckForm teachers={teachers} asg={asg} onPrint={onPrint} />}
      <div className={card}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[12rem] flex-1"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" /><input className={`${inp} pr-9`} placeholder="بحث" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className={`${inp} w-auto`} value={st} onChange={(e) => setSt(e.target.value)}>
            <option value="">{kind === "committee" ? "كل اللجان" : "كل الحالات"}</option>
            {(statusOpts ?? fields.find((x) => x.key === "committee")?.options ?? []).map((o) => <option key={o}>{o}</option>)}
          </select>
          <Button variant="outline" onClick={() => onPrint({ mode: "table", kind, rows: shown })}><Printer className="h-4 w-4" /> طباعة / PDF</Button>
          {kind === "committee" && <Button variant="outline" onClick={() => onPrint({ mode: "decision", kind, rows: shown })}><FileText className="h-4 w-4" /> قرارات التكليف</Button>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-border text-muted-foreground">{fields.filter((x) => x.type !== "textarea").map((x) => <th key={x.key} className="p-2 text-right">{x.label}</th>)}<th className="p-2" /></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-b border-border/60">
                  {fields.filter((x) => x.type !== "textarea").map((x) => <td key={x.key} className="p-2">{x.type === "date" ? hijri(r.data[x.key]) : r.data[x.key]}</td>)}
                  <td className="whitespace-nowrap p-2">
                    <button className="p-1 text-primary" aria-label="تعديل" onClick={() => { setEditId(r.id); setF(r.data); window.scrollTo({ top: 0, behavior: "smooth" }); }}><Pencil className="h-4 w-4" /></button>
                    {kind === "completion" && <button className="p-1 text-primary" aria-label="طباعة الإقرار" onClick={() => onPrint({ mode: "decl", kind, rows: [{ ...r, data: { ...r.data, declaration: r.data["declaration"] || decl } }] })}><FileText className="h-4 w-4" /></button>}
                    {kind === "committee" && <button className="p-1 text-primary" aria-label="طباعة القرار" onClick={() => onPrint({ mode: "decision", kind, rows: [r] })}><Printer className="h-4 w-4" /></button>}
                    <button className="p-1 text-destructive" aria-label="حذف" onClick={async () => { if (await delRec(r.id)) await reload(); }}><Trash2 className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={9} className="p-6 text-center text-muted-foreground">لا توجد سجلات</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ===================== ملاحظو اللجان ===================== */
const slotKey = (d: D) => `${d["date"]}|${d["period"]}`;
function conflicts(all: R[], d: D, selfId?: string | null) {
  const others = all.filter((r) => r.id !== selfId && r.data["semester"] === d["semester"] && r.data["name"] === d["name"]);
  if (others.some((r) => slotKey(r.data) === slotKey(d))) return "الملاحظ مكلف في اليوم والفترة نفسيهما";
  if (others.some((r) => r.data["committee_no"] === d["committee_no"])) return "الملاحظ مكلف بهذه اللجنة مسبقًا في هذا الفصل الاختباري";
  return null;
}

function Proctors({ rows, people, reload, onPrint }: { rows: R[]; people: Person[]; reload: () => Promise<void>; onPrint: (p: { mode: "table" | "decision" | "decl" | "form"; kind: string; rows: R[] }) => void }) {
  const teachers = people.filter((p) => p.teacher);
  const [sem, setSem] = useState("الفصل الدراسي الأول 1448هـ");
  const [dates, setDates] = useState<string[]>([todayIso()]);
  const [periods, setPeriods] = useState<string[]>([PERIODS[0]!]);
  const [comms, setComms] = useState("1: \n2: ");
  const [per, setPer] = useState(1);
  const [busy, setBusy] = useState(false);
  const blank = (): D => ({ semester: sem, date: dates[0] ?? todayIso(), period: PERIODS[0]!, committee_no: "", place: "", name: "" });
  const [f, setF] = useState<D>(blank);
  const [editId, setEditId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [fd, setFd] = useState("");
  const semRows = rows.filter((r) => r.data["semester"] === sem);
  const shown = semRows.filter((r) => (!q || Object.values(r.data).join(" ").includes(q)) && (!fd || r.data["date"] === fd))
    .sort((a, b) => slotKey(a.data).localeCompare(slotKey(b.data)) || Number(a.data["committee_no"]) - Number(b.data["committee_no"]));

  async function generate(redistribute: boolean) {
    const list = comms.split("\n").map((l) => l.split(/[:：]/)).filter((p) => p[0]?.trim()).map((p) => ({ no: p[0]!.trim(), place: (p.slice(1).join(":") || "").trim() }));
    if (!list.length || !dates.filter(Boolean).length || !periods.length) { toast.error("حدد التواريخ والفترات واللجان"); return; }
    if (!teachers.length) { toast.error("لا يوجد معلمون في المنصة"); return; }
    if (redistribute && !confirm("سيتم حذف التوزيع التلقائي لهذا الفصل وإعادة إنشائه مع إبقاء التعديلات اليدوية. متابعة؟")) return;
    setBusy(true);
    const keep = semRows.filter((r) => !redistribute || r.data["manual"] === "1");
    if (redistribute) {
      const ids = semRows.filter((r) => r.data["manual"] !== "1").map((r) => r.id);
      if (ids.length) await supabase.from("exam_records").delete().in("id", ids);
    }
    const assigned = keep.map((r) => r.data);
    const seen = new Set<string>(); const load = new Map<string, number>();
    for (const d of assigned) { seen.add(`${d["name"]}|${d["committee_no"]}`); load.set(d["name"]!, (load.get(d["name"]!) ?? 0) + 1); }
    const fresh: D[] = [];
    let short = 0;
    for (const date of dates.filter(Boolean)) for (const period of periods) for (const c of list) {
      const slot = `${date}|${period}`;
      const all = [...assigned, ...fresh];
      let have = all.filter((d) => slotKey(d) === slot && d["committee_no"] === c.no).length;
      while (have < per) {
        const busyNames = new Set([...assigned, ...fresh].filter((d) => slotKey(d) === slot).map((d) => d["name"]));
        const cand = teachers.filter((t) => !busyNames.has(t.name) && !seen.has(`${t.name}|${c.no}`))
          .sort((a, b) => (load.get(a.name) ?? 0) - (load.get(b.name) ?? 0));
        const t = cand[0];
        if (!t) { short++; break; }
        seen.add(`${t.name}|${c.no}`); load.set(t.name, (load.get(t.name) ?? 0) + 1);
        fresh.push({ semester: sem, date, period, committee_no: c.no, place: c.place, name: t.name, teacher_id: t.id, manual: "0" });
        have++;
      }
    }
    const { data: u } = await supabase.auth.getUser();
    if (fresh.length) {
      const { error } = await supabase.from("exam_records").insert(fresh.map((data) => ({ kind: "proctor", data, created_by: u.user?.id ?? null })));
      if (error) { toast.error(error.message); setBusy(false); return; }
    }
    toast.success(`تم توزيع ${arDigits(String(fresh.length))} تكليف${short ? ` · نقص ${arDigits(String(short))} ملاحظ لعدم توفر معلمين دون تعارض` : ""}`);
    await reload(); setBusy(false);
  }

  async function rename(r: R, name: string) {
    if (!name.trim() || name === r.data["name"]) return;
    const d = { ...r.data, name, manual: "1", teacher_id: teachers.find((t) => t.name === name)?.id ?? "" };
    const c = conflicts(rows, d, r.id);
    if (c && !confirm(`${c}.\nهل تريد التجاوز وتغيير الاسم يدويًا؟`)) { await reload(); return; }
    setBusy(true);
    if (await saveRec("proctor", d, r.id)) await reload();
    setBusy(false);
  }

  async function submit() {
    if (!f["name"]?.trim() || !f["committee_no"]?.trim() || !f["date"]) { toast.error("أدخل اسم الملاحظ ورقم اللجنة والتاريخ"); return; }
    const d = { ...f, semester: f["semester"] || sem, manual: "1", teacher_id: teachers.find((t) => t.name === f["name"])?.id ?? "" };
    const c = conflicts(rows, d, editId);
    if (c && !confirm(`${c}.\nهل تريد التجاوز وحفظ التكليف يدويًا؟`)) return;
    setBusy(true);
    if (await saveRec("proctor", d, editId)) { setEditId(null); setF(blank()); await reload(); }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <div className={card}>
        <h2 className="mb-3 font-bold">التوزيع التلقائي</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm"><span className="mb-1 block font-medium">الفصل الاختباري</span><input className={inp} value={sem} onChange={(e) => setSem(e.target.value)} /></label>
          <label className="text-sm"><span className="mb-1 block font-medium">عدد الملاحظين لكل لجنة</span><input type="number" min={1} max={5} className={inp} value={per} onChange={(e) => setPer(Math.max(1, Number(e.target.value) || 1))} /></label>
          <div className="text-sm"><span className="mb-1 block font-medium">أيام الاختبار</span>
            <div className="space-y-2">{dates.map((d, i) => <div key={i} className="flex gap-2"><input type="date" className={inp} value={d} onChange={(e) => setDates(dates.map((x, j) => (j === i ? e.target.value : x)))} /><span className="self-center whitespace-nowrap text-xs text-muted-foreground">{dayName(d)}</span>{dates.length > 1 && <button onClick={() => setDates(dates.filter((_, j) => j !== i))} className="text-destructive"><X className="h-4 w-4" /></button>}</div>)}
              <Button size="sm" variant="outline" onClick={() => setDates([...dates, ""])}><Plus className="h-4 w-4" /> يوم</Button></div>
          </div>
          <div className="text-sm"><span className="mb-1 block font-medium">الفترات</span>
            <div className="flex flex-wrap gap-2">{PERIODS.map((p) => <label key={p} className="flex items-center gap-1 rounded-lg border border-border px-3 py-1.5"><input type="checkbox" checked={periods.includes(p)} onChange={(e) => setPeriods(e.target.checked ? [...periods, p] : periods.filter((x) => x !== p))} />{p}</label>)}</div>
            <span className="mb-1 mt-3 block font-medium">اللجان (سطر لكل لجنة: الرقم: المكان)</span>
            <textarea rows={4} className={inp} value={comms} onChange={(e) => setComms(e.target.value)} placeholder={"1: فصل ١/١\n2: المصادر"} />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => generate(false)} disabled={busy}><Plus className="h-4 w-4" /> توليد وإكمال النقص</Button>
          <Button variant="outline" onClick={() => generate(true)} disabled={busy}><RefreshCw className="h-4 w-4" /> إعادة التوزيع التلقائي</Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">لا يُكرَّر المعلم في اللجنة نفسها ولا يُكلف مرتين في اليوم والفترة نفسيهما عند التوزيع التلقائي، ويمكنك تجاوز ذلك يدويًا بتغيير الاسم أو الإضافة. التعديلات اليدوية لا تُحذف عند إعادة التوزيع.</p>
      </div>
      <div className={card}>
        <h2 className="mb-3 font-bold">{editId ? "تعديل تكليف ملاحظ" : "إضافة ملاحظ يدويًا"}</h2>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <label className="text-sm lg:col-span-2"><span className="mb-1 block font-medium">اسم الملاحظ</span><input list="pr-names" className={inp} value={f["name"] ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} /><datalist id="pr-names">{people.map((p) => <option key={p.id} value={p.name} />)}</datalist></label>
          <label className="text-sm"><span className="mb-1 block font-medium">التاريخ</span><input type="date" className={inp} value={f["date"] ?? ""} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
          <label className="text-sm"><span className="mb-1 block font-medium">الفترة</span><select className={inp} value={f["period"]} onChange={(e) => setF({ ...f, period: e.target.value })}>{PERIODS.map((p) => <option key={p}>{p}</option>)}</select></label>
          <label className="text-sm"><span className="mb-1 block font-medium">رقم اللجنة</span><input className={inp} value={f["committee_no"] ?? ""} onChange={(e) => setF({ ...f, committee_no: e.target.value })} /></label>
          <label className="text-sm"><span className="mb-1 block font-medium">مكان اللجنة</span><input className={inp} value={f["place"] ?? ""} onChange={(e) => setF({ ...f, place: e.target.value })} /></label>
        </div>
        <div className="mt-4 flex gap-2"><Button onClick={submit} disabled={busy}><Save className="h-4 w-4" /> حفظ</Button>{editId && <Button variant="outline" onClick={() => { setEditId(null); setF(blank()); }}>إلغاء</Button>}</div>
      </div>
      <div className={card}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[12rem] flex-1"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" /><input className={`${inp} pr-9`} placeholder="بحث بالاسم أو اللجنة" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className={`${inp} w-auto`} value={fd} onChange={(e) => setFd(e.target.value)}><option value="">كل الأيام</option>{[...new Set(semRows.map((r) => r.data["date"]!))].sort().map((d) => <option key={d} value={d}>{dayName(d)} {hijri(d)}</option>)}</select>
          <Button variant="outline" onClick={() => onPrint({ mode: "table", kind: "proctor", rows: shown })}><Printer className="h-4 w-4" /> طباعة / PDF</Button>
        </div>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
          <thead><tr className="border-b border-border text-muted-foreground"><th className="p-2 text-right">م</th><th className="p-2 text-right">اسم الملاحظ</th><th className="p-2 text-right">اليوم والتاريخ</th><th className="p-2 text-right">الفترة</th><th className="p-2 text-right">رقم اللجنة</th><th className="p-2 text-right">مكان اللجنة</th><th className="p-2" /></tr></thead>
          <tbody>{shown.map((r, i) => (
            <tr key={r.id} className="border-b border-border/60">
              <td className="p-2">{arDigits(String(i + 1))}</td><td className="p-2"><input key={r.id + r.data["name"]} list="pr-names" defaultValue={r.data["name"]} disabled={busy} aria-label="تغيير اسم الملاحظ" className="w-full min-w-[10rem] rounded-md border border-transparent bg-transparent px-1 py-0.5 hover:border-border focus:border-primary focus:bg-background" onBlur={(e) => rename(r, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />{r.data["manual"] === "1" && <span className="mr-1 rounded bg-primary/10 px-1.5 text-[10px] text-primary">يدوي</span>}</td>
              <td className="p-2">{dayName(r.data["date"])} {hijri(r.data["date"])}</td><td className="p-2">{r.data["period"]}</td><td className="p-2">{arDigits(r.data["committee_no"] ?? "")}</td><td className="p-2">{r.data["place"]}</td>
              <td className="whitespace-nowrap p-2"><button className="p-1 text-primary" aria-label="تعديل" onClick={() => { setEditId(r.id); setF(r.data); }}><Pencil className="h-4 w-4" /></button><button className="p-1 text-destructive" aria-label="حذف" onClick={async () => { if (await delRec(r.id)) await reload(); }}><Trash2 className="h-4 w-4" /></button></td>
            </tr>))}
            {!shown.length && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">لا يوجد توزيع لهذا الفصل الاختباري</td></tr>}
          </tbody></table></div>
      </div>
    </div>
  );
}

/* ===================== النماذج ===================== */
const FORM_CATS = ["نماذج الكنترول", "نماذج اللجان", "محاضر", "كشوف", "تعاميم", "أخرى"];
function Forms({ rows, reload }: { rows: R[]; reload: () => Promise<void> }) {
  const [f, setF] = useState<D>({ title: "", category: FORM_CATS[0]!, notes: "" });
  const [file, setFile] = useState<File | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [preview, setPreview] = useState<{ url: string; title: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = useMemo(() => rows.filter((r) => (!cat || r.data["category"] === cat) && (!q || (r.data["title"] ?? "").includes(q))), [rows, cat, q]);

  async function submit() {
    if (!f["title"]?.trim()) { toast.error("أدخل عنوان النموذج"); return; }
    if (!editId && !file) { toast.error("اختر ملف النموذج"); return; }
    setBusy(true);
    const d = { ...f };
    if (file) {
      const path = `${crypto.randomUUID()}.${file.name.split(".").pop() || "pdf"}`;
      const up = await supabase.storage.from("exam-forms").upload(path, file, { contentType: file.type });
      if (up.error) { toast.error("تعذّر رفع الملف: " + up.error.message); setBusy(false); return; }
      if (d["path"]) await supabase.storage.from("exam-forms").remove([d["path"]]);
      d["path"] = path; d["file_name"] = file.name; d["mime"] = file.type;
    }
    if (await saveRec("form", d, editId)) { setF({ title: "", category: FORM_CATS[0]!, notes: "" }); setFile(null); setEditId(null); await reload(); }
    setBusy(false);
  }
  async function url(r: R, download = false) {
    const { data, error } = await supabase.storage.from("exam-forms").createSignedUrl(r.data["path"]!, 600, download ? { download: r.data["file_name"] || true } : undefined);
    if (error || !data) { toast.error("تعذّر فتح الملف"); return null; }
    return data.signedUrl;
  }
  async function remove(r: R) {
    if (!(await delRec(r.id))) return;
    if (r.data["path"]) await supabase.storage.from("exam-forms").remove([r.data["path"]]);
    await reload();
  }

  return (
    <div className="space-y-4">
      <div className={card}>
        <h2 className="mb-3 font-bold">{editId ? "تعديل نموذج" : "إضافة نموذج"}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm"><span className="mb-1 block font-medium">عنوان النموذج *</span><input className={inp} value={f["title"] ?? ""} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <label className="text-sm"><span className="mb-1 block font-medium">النوع</span><input list="form-cats" className={inp} value={f["category"] ?? ""} onChange={(e) => setF({ ...f, category: e.target.value })} /><datalist id="form-cats">{FORM_CATS.map((c) => <option key={c} value={c} />)}</datalist></label>
          <label className="text-sm"><span className="mb-1 block font-medium">{editId ? "استبدال الملف (اختياري)" : "الملف (PDF أو صورة) *"}</span><input type="file" accept="application/pdf,image/*" className={inp} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          <label className="text-sm"><span className="mb-1 block font-medium">ملاحظات</span><input className={inp} value={f["notes"] ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
        </div>
        <div className="mt-4 flex gap-2"><Button onClick={submit} disabled={busy}><Upload className="h-4 w-4" /> {editId ? "حفظ التعديلات" : "رفع وحفظ"}</Button>{editId && <Button variant="outline" onClick={() => { setEditId(null); setF({ title: "", category: FORM_CATS[0]!, notes: "" }); }}>إلغاء</Button>}</div>
      </div>
      <div className={card}>
        <div className="mb-3 flex flex-wrap gap-2">
          <div className="relative min-w-[12rem] flex-1"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" /><input className={`${inp} pr-9`} placeholder="بحث بالعنوان" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className={`${inp} w-auto`} value={cat} onChange={(e) => setCat(e.target.value)}><option value="">كل الأنواع</option>{[...new Set([...FORM_CATS, ...rows.map((r) => r.data["category"]!)])].filter(Boolean).map((c) => <option key={c}>{c}</option>)}</select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((r) => (
            <div key={r.id} className="rounded-xl border border-border bg-background p-4">
              <div className="flex items-start gap-3"><FileText className="mt-0.5 h-6 w-6 shrink-0 text-primary" /><div className="min-w-0"><div className="font-bold">{r.data["title"]}</div><div className="text-xs text-muted-foreground">{r.data["category"]} · {r.data["file_name"]}</div>{r.data["notes"] && <div className="mt-1 text-xs">{r.data["notes"]}</div>}</div></div>
              <div className="mt-3 flex flex-wrap gap-1">
                <Button size="sm" variant="outline" onClick={async () => { const u = await url(r); if (u) setPreview({ url: u, title: r.data["title"]! }); }}><Eye className="h-4 w-4" /> معاينة</Button>
                <Button size="sm" variant="outline" onClick={() => void openPreparedUrl(() => url(r), "فتح النموذج للطباعة")}><Printer className="h-4 w-4" /> طباعة</Button>
                <Button size="sm" variant="outline" onClick={async () => { const u = await url(r, true); if (u) window.location.href = u; }}><Download className="h-4 w-4" /> تنزيل</Button>
                <button className="p-1.5 text-primary" aria-label="تعديل" onClick={() => { setEditId(r.id); setF(r.data); }}><Pencil className="h-4 w-4" /></button>
                <button className="p-1.5 text-destructive" aria-label="حذف" onClick={() => remove(r)}><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          ))}
          {!shown.length && <p className="p-6 text-center text-muted-foreground sm:col-span-3">لا توجد نماذج</p>}
        </div>
      </div>
      {preview && (
        <div className="fixed inset-0 z-50 flex flex-col bg-background/95 p-3" onClick={() => setPreview(null)}>
          <div className="mb-2 flex items-center justify-between"><b>{preview.title}</b><Button size="sm" variant="outline" onClick={() => setPreview(null)}><X className="h-4 w-4" /> إغلاق</Button></div>
          <iframe title={preview.title} src={preview.url} className="flex-1 rounded-lg border border-border bg-card" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}

const ROUNDS = [...QUESTION_TYPES];
const YEARS = Array.from({ length: 10 }, (_, i) => `${arDigits(String(1448 + i))}هـ`);
function QForm({ teachers, asg, onPrint, allRows, reload }: { teachers: Person[]; asg: Asg[]; onPrint: (p: { mode: "form"; kind: string; rows: R[] }) => void; allRows: R[]; reload: () => Promise<void> | void }) {
  const editor = useRef<HTMLHeadingElement>(null);
  const [t, setT] = useState(""); const [sem, setSem] = useState("الأول"); const [yr, setYr] = useState(YEARS[0]!);
  const [rounds, setRounds] = useState<string[]>(["نهاية فصل"]);
  const [items, setItems] = useState<QuestionDecisionItem[]>([]);
  const [decisionId, setDecisionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const saved = allRows.filter(r => r.kind === "questions" && r.data["record_type"] === "question_decision");
  const shownDecisions = saved.filter(r => Object.values(r.data).join(" ").includes(search));
  const critRow = allRows.find((r) => r.kind === "crit_tpl");
  const [crit, setCrit] = useState<string>(critRow?.data["text"] || "");
  const [critDirty, setCritDirty] = useState(false);
  const [savingCrit, setSavingCrit] = useState(false);
  useEffect(() => {
    if (critDirty) return;
    if (critRow) setCrit(critRow.data["text"] || "");
    else { try { const old = localStorage.getItem("sultan-q-criteria"); if (old) setCrit(old); } catch { /* ignore */ } }
  }, [critRow?.data["text"], critDirty]); // eslint-disable-line react-hooks/exhaustive-deps
  async function saveCrit() {
    if (savingCrit) return;
    setSavingCrit(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const res = critRow ? await supabase.from("exam_records").update({ data: { text: crit } }).eq("id", critRow.id) : await supabase.from("exam_records").insert({ kind: "crit_tpl", data: { text: crit }, created_by: u.user?.id ?? null });
      if (res.error) { toast.error("تعذّر حفظ النص؛ النص المكتوب باقٍ، حاول مرة أخرى."); return; }
      setCritDirty(false); try { localStorage.removeItem("sultan-q-criteria"); } catch { /* ignore */ }
      toast.success("حُفظ نص المعايير ويظهر من أي جهاز"); await reload();
    } catch { toast.error("تعذّر الاتصال؛ النص المكتوب باقٍ، حاول مرة أخرى."); }
    finally { setSavingCrit(false); }
  }
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];
  const pick = (n: string) => { setDecisionId(null); setT(n); const id = teachers.find((x) => x.name === n)?.id; const seen = new Set<string>(); setItems(asg.filter((a) => a.teacher_id === id).map((a) => ({ subject: a.subject, grade: a.grade, examTypes: [...rounds] })).filter((a) => { const k = a.subject + "|" + a.grade; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => compareGradeLabels(a.grade, b.grade) || a.subject.localeCompare(b.subject, "ar"))); };
  const subj = uniq(asg.map((a) => a.subject)), grades = uniq(asg.map((a) => a.grade)).sort(compareGradeLabels);
  const sel = (v: string, list: string[], on: (v: string) => void, name?: string) => <select aria-label={name} className={inp} value={v} onChange={(e) => on(e.target.value)}><option value="">— اختر —</option>{v && !list.includes(v) && <option>{v}</option>}{list.map((o) => <option key={o}>{o}</option>)}</select>;
  const snapshot = () => ({ teacher: t, sem, yr, crit, items });
  async function saveDecision(printAfter: boolean) {
    if (busy) return;
    const issue = questionDecisionIssue(snapshot());
    if (issue) { toast.error(issue); return; }
    setBusy(true);
    try {
      const data = writeQuestionDecision(snapshot());
      const updateId = questionDecisionUpdateId(decisionId, saved.find(r => r.id === decisionId)?.data["teacher"], t);
      const { data: user, error: authError } = await supabase.auth.getUser();
      if (authError || !user.user) throw new Error("تعذّر التحقق من الحساب؛ أعد تسجيل الدخول");
      const result = updateId
        ? await supabase.from("exam_records").update({ data }).eq("id", updateId).eq("kind", "questions").select("id,kind,data,created_at").single()
        : await supabase.from("exam_records").insert({ kind: "questions", data, created_by: user.user.id }).select("id,kind,data,created_at").single();
      if (result.error || !result.data) throw new Error("تعذّر حفظ القرار؛ بياناتك باقية، حاول مرة أخرى");
      const record = result.data as unknown as R;
      setDecisionId(record.id);
      toast.success("حُفظ القرار كاملًا في سجلات قرارات الأسئلة");
      await reload();
      if (printAfter) onPrint({ mode: "form", kind: "questions", rows: [record] });
    } catch (error) { toast.error(error instanceof Error ? error.message : "تعذّر حفظ القرار"); }
    finally { setBusy(false); }
  }
  function openDecision(r: R) {
    const data = readQuestionDecision(r.data);
    setDecisionId(r.id); setT(data.teacher); setSem(data.sem); setYr(data.yr); setItems(data.items); setCrit(data.crit); setCritDirty(true);
    setRounds([...new Set(data.items.flatMap(x => x.examTypes))]);
    editor.current?.scrollIntoView({ block: "start" });
    editor.current?.focus({ preventScroll: true });
  }
  const setAllTypes = (next: string[]) => { setRounds(next); setItems(items.map(x => ({ ...x, examTypes: [...next] }))); };
  return (
    <div className={card}>
      <h2 ref={editor} tabIndex={-1} className="mb-3 scroll-mt-20 font-bold">{decisionId ? "تعديل قرار تكليف معلم" : "قرار تكليف معلم بإعداد أسئلة اختبار مادة ونماذج الإجابة وتصويرها وتغليفها"}</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm"><span className="mb-1 block font-medium">الأستاذ</span><select disabled={busy} className={inp} value={t} onChange={(e) => pick(e.target.value)}><option value="">— اختر —</option>{teachers.map((x) => <option key={x.id} value={x.name}>{x.name}</option>)}</select></label>
        <label className="text-sm"><span className="mb-1 block font-medium">الفصل الدراسي</span>{sel(sem, ["الأول", "الثاني", "الثالث"], setSem)}</label>
        <label className="text-sm"><span className="mb-1 block font-medium">العام الدراسي</span>{sel(yr, YEARS, setYr)}</label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm"><span className="font-medium">تطبيق نوع الأسئلة على جميع المواد:</span>{ROUNDS.map((o) => { const on = rounds.includes(o); return <label key={o} className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-xs ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}><input type="checkbox" checked={on} onChange={() => setAllTypes(on ? rounds.filter((r) => r !== o) : ROUNDS.filter((r) => r === o || rounds.includes(r)))} />{o}</label>; })}<button className="text-xs text-primary underline" onClick={() => setAllTypes(ROUNDS)}>الكل</button></div>
      <p className="mt-2 text-xs text-muted-foreground">تظهر مواد المعلم تلقائيًا؛ يمكنك إضافة أكثر من مادة وتحديد نوع الأسئلة لكل مادة بصورة مستقلة.</p>
      <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[600px] text-sm"><thead><tr className="border-b border-border text-muted-foreground"><th className="p-2 text-right">م</th><th className="p-2 text-right">المادة</th><th className="p-2 text-right">نوع الأسئلة</th><th className="p-2 text-right">الصف</th><th /></tr></thead>
        <tbody>{items.map((x, i) => <tr key={i} className="border-b border-border/60"><td className="p-2">{arDigits(String(i + 1))}</td><td className="p-1"><label aria-label={`المادة ${i + 1}`}>{sel(x.subject, subj, (v) => setItems(items.map((y, j) => (j === i ? { ...y, subject: v } : y))), `المادة ${i + 1}`)}</label></td><td className="p-2"><div className="flex flex-wrap gap-2">{ROUNDS.map(type => <label key={type} className="inline-flex items-center gap-1 text-xs"><input type="checkbox" aria-label={`${type} للمادة ${i + 1}`} checked={x.examTypes.includes(type)} onChange={e => setItems(items.map((y, j) => j === i ? { ...y, examTypes: e.target.checked ? [...y.examTypes, type] : y.examTypes.filter(v => v !== type) } : y))} />{type}</label>)}</div></td><td className="p-1"><label aria-label={`الصف ${i + 1}`}>{sel(x.grade, grades, (v) => setItems(items.map((y, j) => (j === i ? { ...y, grade: v } : y))), `الصف ${i + 1}`)}</label></td><td><button className="p-1 text-destructive" aria-label="حذف الصف" onClick={() => setItems(items.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button></td></tr>)}</tbody></table></div>
      <Button size="sm" variant="outline" className="mt-2" onClick={() => setItems([...items, { subject: "", grade: "", examTypes: [...rounds] }])}>+ إضافة مادة</Button>
      <label className="mt-3 block text-sm"><span className="mb-1 block font-medium">ويراعى عند بناء وإعداد الأسئلة ونماذج الإجابة المعايير والشروط التالية:</span>
        <textarea rows={8} className={inp} value={crit} onChange={(e) => { setCrit(e.target.value); setCritDirty(true); }} placeholder="الصق المعايير والشروط هنا ثم اضغط «حفظ النص»" /></label>
      <div className="mt-1 flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" disabled={savingCrit} onClick={saveCrit}><Save className="h-3.5 w-3.5" /> {savingCrit ? "جارٍ الحفظ…" : "حفظ النص لجميع الأجهزة"}</Button><Button size="sm" variant="outline" onClick={() => { if (crit.trim() && crit !== QUESTION_FILE_CRITERIA && !confirm("سيُستبدل النص المكتوب بمعايير ملف الاختبارات، ولن يُحفظ حتى تضغط «حفظ النص». متابعة؟")) return; setCrit(QUESTION_FILE_CRITERIA); setCritDirty(true); }}><FileText className="h-3.5 w-3.5" /> تعبئة المعايير من ملف الاختبارات</Button>{critDirty && <span className="text-xs text-muted-foreground">تعديلات غير محفوظة</span>}</div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={busy || !t} onClick={() => saveDecision(false)}><Save className="h-4 w-4" /> {busy ? "جارٍ الحفظ…" : decisionId ? "حفظ تعديلات القرار" : "حفظ القرار"}</Button>
        <Button variant="outline" disabled={busy || !t} onClick={() => saveDecision(true)}><Printer className="h-4 w-4" /> حفظ وطباعة القرار</Button>
        {decisionId && <Button variant="outline" disabled={busy} onClick={() => { setDecisionId(null); setT(""); setItems([]); setRounds(["نهاية فصل"]); setCritDirty(false); setCrit(critRow?.data["text"] || ""); }}>قرار جديد</Button>}
      </div>
      <section className="mt-6 border-t border-border pt-4" aria-label="سجلات قرارات الأسئلة">
        <div className="mb-3 flex flex-wrap items-center gap-2"><h3 className="flex-1 font-bold">سجلات قرارات الأسئلة</h3><Button size="sm" variant="outline" disabled={!shownDecisions.length} onClick={() => onPrint({ mode: "form", kind: "question_register", rows: shownDecisions })}><Printer className="h-4 w-4" /> طباعة السجل</Button></div>
        <p className="mb-2 text-xs text-muted-foreground">طباعة السجل تشمل القرارات الظاهرة حسب البحث، بالأسئلة المطلوبة وخانة التوقيع.</p>
        <input className={inp} aria-label="بحث في قرارات الأسئلة" placeholder="بحث باسم المعلم أو المادة أو العام" value={search} onChange={e => setSearch(e.target.value)} />
        <div className="mt-3 space-y-3">{shownDecisions.map(r => {
          const data = readQuestionDecision(r.data);
          return <div key={r.id} className="rounded-lg border border-border p-3" data-testid={`question-decision-${r.id}`}>
            <p className="font-bold">{data.teacher}</p><p className="mt-1 text-sm text-muted-foreground">{data.yr} · الفصل {data.sem} · {data.items.map(x => `${x.subject} (${x.examTypes.join(" - ")}) — ${x.grade}`).join("، ")}</p>
            <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => onPrint({ mode: "form", kind: "questions", rows: [r] })}><Printer className="h-4 w-4" /> إعادة طباعة القرار</Button><Button size="sm" variant="outline" onClick={() => openDecision(r)}><Pencil className="h-4 w-4" /> فتح وتعديل القرار</Button></div>
          </div>;
        })}{!saved.length && <p className="text-sm text-muted-foreground">لم تُحفظ قرارات بعد؛ احفظ القرار لتجده هنا من أي جهاز.</p>}</div>
      </section>
    </div>
  );
}

const statusTone = (v: string) => v === "تم التسليم" ? "border-emerald-500 bg-emerald-50 text-emerald-800" : v === "اختبار مركزي" ? "border-sky-500 bg-sky-50 text-sky-800" : v === "لا يوجد" ? "border-border bg-muted text-muted-foreground" : "border-amber-500 bg-amber-50 text-amber-900";
function QuestionMirror({ onPrint, allRows, reload, teachers }: { onPrint: (p: { mode: "form"; kind: string; rows: R[] }) => void; allRows: R[]; reload: () => Promise<void> | void; teachers: Person[] }) {
  const [sem, setSem] = useState("الأول"); const [yr, setYr] = useState(YEARS[0]!);
  const record = allRows.find(r => r.kind === "question_mirror" && r.data["sem"] === sem && r.data["yr"] === yr);
  const savedStatuses = (): Record<string, string> => { try { const v: unknown = JSON.parse(record?.data["statuses"] || "{}"); return v && typeof v === "object" ? v as Record<string, string> : {}; } catch { return {}; } };
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false);
  const [edits, setEdits] = useState<MirrorEdits>({ additions: [], excluded: [] });
  const [subject, setSubject] = useState(""); const [grade, setGrade] = useState(""); const [teacher, setTeacher] = useState("");
  const [pendingRemoval, setPendingRemoval] = useState<MirrorRow | null>(null);
  useEffect(() => { setStatuses(savedStatuses()); setEdits(readMirrorEdits(record?.data)); setDirty(false); setSubject(""); setGrade(""); setTeacher(""); setPendingRemoval(null); }, [record?.id, record?.data["statuses"], record?.data["additions"], record?.data["excluded"], sem, yr]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = editedMirrorRows(mirrorRows(allRows.filter(r => r.kind === "questions"), sem, yr), edits);
  function addSubject() {
    if (!subject.trim() || !grade || !teacher) { toast.error("أدخل المادة واختر الصف والمعلم المكلف"); return; }
    const key = mirrorRowKey(subject, grade);
    if (rows.some(row => row.key === key)) { toast.error("المادة موجودة لهذا الصف في المرآة"); return; }
    setEdits({ additions: [...edits.additions.filter(row => row.key !== key), { key, subject: subject.trim(), grade, teachers: [teacher] }], excluded: edits.excluded.filter(value => value !== key) });
    setDirty(true); setSubject(""); setGrade(""); setTeacher("");
  }
  function removeSubject(row: MirrorRow) {
    setEdits({ additions: edits.additions.filter(value => value.key !== row.key), excluded: [...new Set([...edits.excluded, row.key])] });
    setDirty(true); setPendingRemoval(null);
  }
  async function save() {
    if (busy) return; setBusy(true);
    try {
      const data = { ...record?.data, sem, yr, statuses: JSON.stringify(statuses), additions: JSON.stringify(edits.additions), excluded: JSON.stringify(edits.excluded) };
      const { data: u } = await supabase.auth.getUser();
      const res = record ? await supabase.from("exam_records").update({ data }).eq("id", record.id) : await supabase.from("exam_records").insert({ kind: "question_mirror", data, created_by: u.user?.id ?? null });
      if (res.error) { toast.error("تعذّر حفظ المرآة؛ اختياراتك باقية، حاول مرة أخرى"); return; }
      setDirty(false); toast.success("حُفظت مواد المرآة وحالات التسليم"); await reload();
    } finally { setBusy(false); }
  }
  const print = () => onPrint({ mode: "form", kind: "question_mirror", rows: [{ id: "mirror", kind: "question_mirror", created_at: "", data: { sem, yr, statuses: JSON.stringify(statuses), rows: JSON.stringify(rows) } }] });
  return (
    <section className={card} aria-label="مرآة تسليم الأسئلة">
      <div className="mb-3 flex flex-wrap items-center gap-2"><h2 className="flex-1 font-bold">مرآة تسليم الأسئلة</h2>
        <Button size="sm" disabled={busy || !dirty} onClick={save}><Save className="h-4 w-4" /> {busy ? "جارٍ الحفظ…" : "حفظ المرآة"}</Button>
        <Button size="sm" variant="outline" disabled={!rows.length} onClick={print}><Printer className="h-4 w-4" /> طباعة المرآة</Button></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm"><span className="mb-1 block font-medium">الفصل الدراسي</span><select aria-label="فصل المرآة" className={inp} value={sem} onChange={e => setSem(e.target.value)}>{["الأول", "الثاني", "الثالث"].map(o => <option key={o}>{o}</option>)}</select></label>
        <label className="text-sm"><span className="mb-1 block font-medium">العام الدراسي</span><select aria-label="عام المرآة" className={inp} value={yr} onChange={e => setYr(e.target.value)}>{YEARS.map(o => <option key={o}>{o}</option>)}</select></label>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">المواد تظهر من سجلات قرارات تكليف الأسئلة لهذا الفصل والعام، ويمكن إضافتها أو حذفها هنا دون تغيير قرارات التكليف. احفظ المرآة لتثبيت التعديلات. الحالة الافتراضية «لم يتم التسليم».</p>
      <div className="mt-3 grid items-end gap-3 rounded-lg border border-border p-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm"><span className="mb-1 block font-medium">المادة</span><input aria-label="مادة المرآة الجديدة" className={inp} value={subject} onChange={e => setSubject(e.target.value)} /></label>
        <label className="text-sm"><span className="mb-1 block font-medium">الصف</span><select aria-label="صف المادة الجديدة" className={inp} value={grade} onChange={e => setGrade(e.target.value)}><option value="">— اختر —</option>{["أول", "ثاني", "ثالث", "رابع", "خامس", "سادس"].map(o => <option key={o}>{o}</option>)}</select></label>
        <label className="min-w-0 text-sm"><span className="mb-1 block font-medium">المعلم المكلف</span><select aria-label="معلم المادة الجديدة" className={`${inp} min-w-0`} value={teacher} onChange={e => setTeacher(e.target.value)}><option value="">— اختر —</option>{teachers.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}</select></label>
        <Button variant="outline" disabled={busy} onClick={addSubject}><Plus className="h-4 w-4" /> إضافة مادة للمرآة</Button>
      </div>
      {pendingRemoval && <div role="alert" className="mt-3 rounded-lg border border-destructive/40 p-3 text-sm"><p>حذف «{pendingRemoval.subject} — {pendingRemoval.grade}» من المرآة فقط؟ يبقى قرار التكليف كما هو.</p><div className="mt-2 flex gap-2"><Button size="sm" variant="destructive" onClick={() => removeSubject(pendingRemoval)}>تأكيد حذف المادة</Button><Button size="sm" variant="outline" onClick={() => setPendingRemoval(null)}>إلغاء الحذف</Button></div></div>}
      {dirty && <p className="mt-1 text-xs text-amber-700">تعديلات غير محفوظة</p>}
      <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[820px] text-sm"><thead><tr className="border-b border-border text-muted-foreground"><th className="p-2 text-right">م</th><th className="p-2 text-right">المادة</th><th className="p-2 text-right">الصف</th>{MIRROR_COLUMNS.map(c => <th key={c} className="p-2 text-right">{c}</th>)}<th className="p-2">الإجراءات</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.key} data-testid={`mirror-row-${r.key}`} className="border-b border-border/60"><td className="p-2">{arDigits(String(i + 1))}</td><td className="p-2"><b>{r.subject}</b><div className="text-xs text-muted-foreground">{r.teachers.join("، ")}</div></td><td className="p-2">{r.grade}</td>
          {MIRROR_COLUMNS.map(c => { const v = mirrorStatus(statuses, r.key, c); return <td key={c} className="p-1"><select aria-label={`${c} — ${r.subject} ${r.grade}`} className={`w-full rounded-md border px-1 py-1 text-xs ${statusTone(v)}`} value={v} onChange={e => { setStatuses({ ...statuses, [mirrorCellKey(r.key, c)]: e.target.value }); setDirty(true); }}>{MIRROR_STATUSES.map(o => <option key={o}>{o}</option>)}</select></td>; })}<td className="p-1"><Button size="icon" variant="ghost" disabled={busy} aria-label={`حذف ${r.subject} ${r.grade} من المرآة`} onClick={() => setPendingRemoval(r)}><Trash2 className="h-4 w-4 text-destructive" /></Button></td></tr>)}</tbody></table>
        {!rows.length && <p className="p-4 text-center text-sm text-muted-foreground">لا توجد مواد في المرآة لهذا الفصل والعام؛ أضف مادة يدويًا أو احفظ قرار تكليف أسئلة.</p>}</div>
    </section>
  );
}

function MirrorPrintView({ r }: { r: R }) {
  let rows: MirrorRow[] = []; let st: Record<string, string> = {};
  try { rows = (JSON.parse(r.data["rows"] || "[]") as MirrorRow[]).sort((a, b) => compareGradeLabels(a.grade, b.grade) || a.subject.localeCompare(b.subject, "ar")); st = JSON.parse(r.data["statuses"] || "{}") as Record<string, string>; } catch { /* empty */ }
  const groups = [{ label: "الصفوف الأولية", list: rows.filter(x => isPrimaryGrade(x.grade)) }, { label: "الصفوف العليا", list: rows.filter(x => !isPrimaryGrade(x.grade)) }].filter(g => g.list.length);
  return <div className="ex-print" dir="rtl">{groups.map((g, gi) => <div key={g.label} style={gi ? { breakBefore: "page" } : undefined}>
    <PrintHeader title={mirrorTitle(r.data["sem"] || "", r.data["yr"] || "")} />
    <h3 style={{ textAlign: "center", margin: "2mm 0" }}>{g.label}</h3>
    <table><thead><tr><th style={{ width: "8mm" }}>م</th><th>المادة</th><th>الصف</th>{MIRROR_COLUMNS.map(c => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{g.list.map((x, i) => <tr key={x.key}><td>{arDigits(String(i + 1))}</td><td>{x.subject}<div style={{ fontSize: "9pt" }}>{x.teachers.join("، ")}</div></td><td>{x.grade}</td>{MIRROR_COLUMNS.map(c => <td key={c}>{mirrorStatus(st, x.key, c)}</td>)}</tr>)}</tbody></table>
  </div>)}</div>;
}

type Item = { subject: string; grade: string; section: string };
function AckForm({ teachers, asg, onPrint }: { teachers: Person[]; asg: Asg[]; onPrint: (p: { mode: "form"; kind: string; rows: R[] }) => void }) {
  const [t, setT] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];
  const forT = (name: string): Item[] => { const id = teachers.find((x) => x.name === name)?.id; const seen = new Set<string>(); return asg.filter((a) => a.teacher_id === id).map((a) => ({ subject: a.subject, grade: a.grade, section: a.section })).filter((a) => { const k = `${a.subject}|${a.grade}|${a.section}`; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => compareGradeLabels(a.grade, b.grade) || compareGradeLabels(a.section, b.section) || a.subject.localeCompare(b.subject, "ar")); };
  const pick = (name: string) => { setT(name); setItems(name && name !== "__all" ? forT(name) : []); };
  const subj = uniq(asg.map((a) => a.subject)), grades = uniq(asg.map((a) => a.grade)).sort(compareGradeLabels), secs = uniq(asg.map((a) => a.section)).sort(compareGradeLabels);
  const upd = (i: number, k: keyof Item, v: string) => setItems(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const sel = (v: string, list: string[], on: (v: string) => void) => <select className={inp} value={v} onChange={(e) => on(e.target.value)}><option value="">— اختر —</option>{v && !list.includes(v) && <option>{v}</option>}{list.map((o) => <option key={o}>{o}</option>)}</select>;
  function go() {
    const names = t === "__all" ? teachers.map((x) => x.name) : [t];
    const rows: R[] = names.map((n, i) => ({ id: `f${i}`, kind: "form", created_at: "", data: { teacher: n, items: JSON.stringify(t === "__all" ? forT(n) : items.filter((x) => x.subject || x.grade || x.section)) } }));
    onPrint({ mode: "form", kind: "completion", rows });
  }
  return (
    <div className={card}>
      <h2 className="mb-3 font-bold">استمارة إقرار إنهاء المقررات الدراسية في الموعد المحدد</h2>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-[14rem] flex-1 text-sm"><span className="mb-1 block font-medium">المعلم</span>
          <select className={inp} value={t} onChange={(e) => pick(e.target.value)}><option value="">— اختر —</option><option value="__all">جميع المعلمين (نسخة لكل معلم)</option>{teachers.map((x) => <option key={x.id} value={x.name}>{x.name}</option>)}</select>
        </label>
        <Button disabled={!t} onClick={go}><Printer className="h-4 w-4" /> طباعة الاستمارة</Button>
      </div>
      {t && t !== "__all" && <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm"><thead><tr className="border-b border-border text-muted-foreground"><th className="p-2 text-right">م</th><th className="p-2 text-right">المادة</th><th className="p-2 text-right">الصف</th><th className="p-2 text-right">الفصل</th><th /></tr></thead>
          <tbody>{items.map((x, i) => <tr key={i} className="border-b border-border/60"><td className="p-2">{arDigits(String(i + 1))}</td><td className="p-1">{sel(x.subject, subj, (v) => upd(i, "subject", v))}</td><td className="p-1">{sel(x.grade, grades, (v) => upd(i, "grade", v))}</td><td className="p-1">{sel(x.section, secs, (v) => upd(i, "section", v))}</td><td><button className="p-1 text-destructive" aria-label="حذف الصف" onClick={() => setItems(items.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button></td></tr>)}</tbody>
        </table>
        <Button size="sm" variant="outline" className="mt-2" onClick={() => setItems([...items, { subject: "", grade: "", section: "" }])}>+ إضافة صف</Button>
      </div>}
      {t === "__all" && <p className="mt-2 text-xs text-muted-foreground">تُطبع نسخة مستقلة لكل معلم بمواده وصفوفه وفصوله من الجدول المعتمد.</p>}
    </div>
  );
}

/* ===================== الطباعة ===================== */
const TITLES: Record<string, string> = { completion: "كشف متابعة إنهاء المنهج", questions: "كشف تكليف أسئلة الاختبارات", committee: "كشف تكليفات لجان الاختبارات", proctor: "جدول ملاحظي لجان الاختبارات" };
function PrintView({ p }: { p: { mode: "table" | "decision" | "decl" | "form"; kind: string; rows: R[] } }) {
  if (p.kind === "question_register") return <div className="ex-print" dir="rtl">
    <PrintHeader title="سجل المعلمين المكلفين بإعداد أسئلة الاختبارات" />
    <table><thead><tr><th style={{ width: "8mm" }}>م</th><th style={{ width: "45mm" }}>المعلم المكلف</th><th>الأسئلة المطلوبة</th><th style={{ width: "30mm" }}>التوقيع</th></tr></thead>
      <tbody>{p.rows.map((r, i) => { const data = readQuestionDecision(r.data); return <tr key={r.id}><td>{arDigits(String(i + 1))}</td><td>{data.teacher}<div>{data.yr} · الفصل {data.sem}</div></td><td>{data.items.map((x, j) => <div key={j}>{x.subject} — {x.grade} — {x.examTypes.join(" - ")}</div>)}</td><td /></tr>; })}</tbody>
    </table>
  </div>;
  if (p.kind === "question_mirror" && p.rows[0]) return <MirrorPrintView r={p.rows[0]} />;
  if (p.kind === "committee_decision") return <CommitteePrintView rows={p.rows} />;
  if (p.kind === EXAM_DOC_KIND) return <ExamDocPrintView rows={p.rows} />;
  if (p.mode === "form" && p.kind === "questions") return (
    <div className="ex-print ex-question-print" dir="rtl">
      {p.rows.map((r) => { const its = readQuestionDecision(r.data).items; return (
        <div key={r.id} className="ex-question-sheet"><div className="ex-question-content">
          <PrintHeader title="قرار تكليف معلم بإعداد أسئلة اختبار مادة ونماذج الإجابة وتصويرها وتغليفها" />
          <p>الأستاذ / <b>{r.data["teacher"]}</b> &nbsp;&nbsp; حفظه الله</p>
          <p>نظرًا لقرب اختبارات الفصل الدراسي ( <b>{r.data["sem"]}</b> ) للعام الدراسي ( <b>{r.data["yr"]}</b> ) فقد تقرر تكليفكم بوضع الأسئلة ( <b>{r.data["rounds"]}</b> ) مع نماذج الإجابة وجدول المواصفات.</p>
          <table style={{ margin: "1mm 0" }}><thead><tr><th style={{ width: "8mm" }}>م</th><th>المادة</th><th>نوع الأسئلة</th><th>الصف</th></tr></thead><tbody>{(its.length ? its : [{ subject: "", grade: "", examTypes: [] }]).map((x, i) => <tr key={i}><td>{arDigits(String(i + 1))}</td><td>{x.subject}</td><td>{x.examTypes.join(" - ")}</td><td>{x.grade}</td></tr>)}</tbody></table>
          <p style={{ fontWeight: 700 }}>ويراعى عند بناء وإعداد الأسئلة ونماذج الإجابة المعايير والشروط التالية:</p>
          <div className="ex-question-criteria">{(r.data["crit"] || "").split(/\n+/).filter(line => line.trim()).map((line, i) => <p key={i}>{line}</p>)}</div>
          <table className="ex-question-signature"><tbody><tr><td style={{ border: "none", width: "50%" }}>اسم المعلم: {r.data["teacher"]}</td><td style={{ border: "none" }}>التوقيع: ...................</td></tr></tbody></table>
        </div></div>); })}
    </div>
  );
  if (p.mode === "form") return (
    <div className="ex-print hidden" dir="rtl">
      {p.rows.map((r) => { const its = JSON.parse(r.data["items"] || "[]") as Item[]; const list = its.length ? its : [{ subject: "", grade: "", section: "" }, { subject: "", grade: "", section: "" }, { subject: "", grade: "", section: "" }]; return (
        <div key={r.id} className="ex-decision">
          <PrintHeader title="إقرار إنهاء المقررات الدراسية في الموعد المحدد" />
          <p>أقر أنا المعلم / <b>{r.data["teacher"]}</b> بأنني قد أنهيت تدريس المقررات الدراسية الموضحة أدناه في الموعد المحدد وفق الخطة المعتمدة، وأتحمل مسؤولية صحة ذلك.</p>
          <table style={{ marginTop: "6mm" }}><thead><tr><th style={{ width: "8mm" }}>م</th><th>المادة</th><th>الصف</th><th>الفصل</th><th>تاريخ الإنهاء</th><th style={{ width: "30mm" }}>التوقيع</th></tr></thead>
            <tbody>{list.map((x, i) => <tr key={i}><td>{arDigits(String(i + 1))}</td><td>{x.subject}</td><td>{x.grade}</td><td>{x.section}</td><td>&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;/ ١٤٤٨هـ</td><td /></tr>)}</tbody></table>
          <table style={{ marginTop: "14mm" }}><tbody><tr><td style={{ border: "none", width: "50%" }}>المعلم: {r.data["teacher"]}<br />التوقيع: ...................</td><td style={{ border: "none" }}>مدير المدرسة<br />التوقيع: ...................</td></tr></tbody></table>
        </div>); })}
    </div>
  );
  if (p.mode === "decl") return (
    <div className="ex-print hidden" dir="rtl">
      {p.rows.map((r) => (
        <div key={r.id} className="ex-decision">
          <PrintHeader title="إقرار إنهاء المنهج" />
          <table><tbody><tr><th>المعلم</th><td>{r.data["teacher"]}</td><th>المادة</th><td>{r.data["subject"]}</td></tr><tr><th>الصف</th><td>{r.data["grade"]}</td><th>الفصل</th><td>{r.data["section"]}</td></tr><tr><th>حالة الإنهاء</th><td colSpan={3}>{r.data["status"]}</td></tr></tbody></table>
          <p style={{ marginTop: "8mm", whiteSpace: "pre-wrap" }}>{r.data["declaration"]}</p>
          <table style={{ marginTop: "12mm" }}><tbody><tr><td style={{ border: "none" }}>اسم المعلم: {r.data["teacher"]}</td><td style={{ border: "none" }}>التاريخ: {dayName(r.data["date"])} {hijri(r.data["date"])}</td><td style={{ border: "none" }}>التوقيع: ...................</td></tr></tbody></table>
        </div>
      ))}
    </div>
  );
  if (p.mode === "decision") return (
    <div className="ex-print hidden" dir="rtl">
      {p.rows.map((r) => (
        <div key={r.id} className="ex-decision">
          <PrintHeader title="قرار تكليف" />
          <p>المكرم الأستاذ / <b>{r.data["person"]}</b>{r.data["nid"] && <> — السجل المدني: {arDigits(r.data["nid"])}</>} &nbsp;&nbsp; حفظه الله</p>
          <p>السلام عليكم ورحمة الله وبركاته،</p>
          <p>بناءً على الصلاحيات الممنوحة لمدير المدرسة، ولمصلحة العمل في تنظيم الاختبارات، فقد تقرر تكليفكم بالعمل في <b>{r.data["committee"]}</b>{r.data["task"] && <> بمهمة: <b>{r.data["task"]}</b></>}{r.data["period"] && <> خلال {r.data["period"]}</>}{r.data["date"] && <> بتاريخ {dayName(r.data["date"])} {hijri(r.data["date"])}</>}.</p>
          {r.data["notes"] && <p>ملاحظات: {r.data["notes"]}</p>}
          <p>شاكرين تعاونكم، ومتمنين لكم التوفيق.</p>
          <table style={{ marginTop: "14mm" }}><tbody><tr><td style={{ border: "none", width: "50%" }}>المكلَّف: {r.data["person"]}<br />التوقيع: ...................</td><td style={{ border: "none" }}>مدير المدرسة<br />التوقيع: ...................</td></tr></tbody></table>
        </div>
      ))}
    </div>
  );
  const fields = p.kind === "proctor" ? null : FIELDS[p.kind as "completion"];
  return (
    <div className="ex-print hidden" dir="rtl">
      <PrintHeader title={TITLES[p.kind]} />
      <table>
        <thead><tr><th style={{ width: "7mm" }}>م</th>{fields ? fields.map((x) => <th key={x.key}>{x.label}</th>) : ["اسم الملاحظ", "اليوم والتاريخ", "الفترة", "رقم اللجنة", "مكان اللجنة", "التوقيع"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{p.rows.map((r, i) => (
          <tr key={r.id}><td>{arDigits(String(i + 1))}</td>
            {fields ? fields.map((x) => <td key={x.key}>{x.type === "date" ? hijri(r.data[x.key]) : r.data[x.key]}</td>)
              : <><td>{r.data["name"]}</td><td>{dayName(r.data["date"])} {hijri(r.data["date"])}</td><td>{r.data["period"]}</td><td>{arDigits(r.data["committee_no"] ?? "")}</td><td>{r.data["place"]}</td><td style={{ width: "28mm" }} /></>}
          </tr>))}</tbody>
      </table>
    </div>
  );
}
