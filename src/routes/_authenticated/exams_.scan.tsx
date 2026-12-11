import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Camera, FileUp } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { OmrResults } from "@/components/omr-results";
import { fiducialCenters, pageRows, resolveEssayPages, paginateParts, type EssayPageMap, type EssayItem, type ExamPart, type KeyItem } from "@/lib/omr-layout";
import { readBubbles, readEssayGrades, scanRaster, ScanError, type EssayMark, type Raster, type ReadAnswer } from "@/lib/omr-reader";

export const Route = createFileRoute("/_authenticated/exams_/scan")({
  beforeLoad: async () => { const { data } = await supabase.rpc("can_use_omr"); if (!data) throw redirect({ to: "/dashboard" }); },
  head: () => ({ meta: [
    { title: "قراءة أوراق التظليل | منصة السلطان المدرسية" },
    { name: "description", content: "تصحيح أوراق التظليل بالجوال والسكانر داخل الاختبارات والكنترول." },
    { property: "og:title", content: "قراءة أوراق التظليل | منصة السلطان المدرسية" },
    { property: "og:description", content: "قراءة محلية للتظليل مع إحالة غير الواضح للمراجعة." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: ScanPage,
});

type Exam = { id: string; title: string; grade: string; section: string; option_count: number; locked: boolean; parts: ExamPart[] | null; subject: string; question_count: number; answer_key: KeyItem[]; restart_numbering: boolean; essay_questions: EssayItem[] | null; essay_page_map: EssayPageMap };
type Result = { key: string; source: string; status: "saved" | "review" | "error" | "duplicate"; message: string; student?: string; page?: number; answers?: ReadAnswer[]; marks?: EssayMark[]; preview?: string | undefined };
const card = "rounded-2xl border border-border bg-card p-4 shadow-sm";
const label: Record<ReadAnswer["state"], string> = { marked: "مقروءة", blank: "فارغة", multiple: "مزدوجة — مراجعة", uncertain: "غير واضحة — مراجعة" };
const partsOf = (e: Exam): ExamPart[] => e.parts?.length ? e.parts : [{ id: "legacy", subject: e.subject, question_count: e.question_count, answer_key: e.answer_key }];
const essaysOf = (e: Exam): EssayItem[] => Array.isArray(e.essay_questions) ? e.essay_questions.filter((q) => q && typeof q === "object") : [];

/** Small copy of the photo with found (green) and missing (red) corner squares, so the user sees what to fix. */
function previewOf(raster: Raster, marks: { x: number; y: number; ok: boolean }[]) {
  try {
    const k = Math.min(1, 480 / Math.max(raster.width, raster.height)), full = document.createElement("canvas"); full.width = raster.width; full.height = raster.height;
    full.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height), 0, 0);
    const c = document.createElement("canvas"); c.width = Math.round(raster.width * k); c.height = Math.round(raster.height * k); const ctx = c.getContext("2d")!; ctx.drawImage(full, 0, 0, c.width, c.height);
    for (const m of marks) { ctx.beginPath(); ctx.arc(m.x * k, m.y * k, 12, 0, Math.PI * 2); ctx.lineWidth = 4; ctx.strokeStyle = m.ok ? "#16a34a" : "#dc2626"; ctx.stroke(); }
    return c.toDataURL("image/jpeg", .8);
  } catch { return undefined; }
}

function ScanPage() {
  const [exams, setExams] = useState<Exam[]>([]); const [examId, setExamId] = useState("");
  const [roster, setRoster] = useState<Map<string, string>>(new Map()); const [results, setResults] = useState<Result[]>([]);
  const [saved, setSaved] = useState<Set<string>>(new Set()); const [busy, setBusy] = useState(false); const [refresh, setRefresh] = useState(0);
  const exam = useMemo(() => exams.find((x) => x.id === examId), [exams, examId]);
  useEffect(() => { void supabase.from("omr_exams").select("id,title,grade,section,option_count,locked,parts,subject,question_count,answer_key,restart_numbering,essay_questions,essay_page_map").eq("locked", true).order("created_at", { ascending: false }).then(({ data, error }) => { if (error) toast.error("تعذر تحميل الاختبارات المقفلة."); setExams((data ?? []) as unknown as Exam[]); }); }, []);
  useEffect(() => { setResults([]); setRoster(new Map()); setSaved(new Set()); if (!examId) return; setBusy(true); void Promise.all([supabase.rpc("omr_roster", { _exam: examId }), supabase.from("omr_scans").select("student_id,page_index").eq("exam_id", examId)]).then(([r, s]) => { setRoster(new Map((r.data ?? []).map((x) => [x.id, x.name]))); setSaved(new Set((s.data ?? []).map((x) => `${x.student_id}:${x.page_index}`))); }).finally(() => setBusy(false)); }, [examId]);

  async function processRaster(raster: Raster, source: string, done: Set<string>): Promise<Result> {
    if (!exam) throw new Error("اختر الاختبار");
    try {
      const pages = paginateParts(partsOf(exam), exam.option_count, exam.restart_numbering);
      const { aligned, identity } = await scanRaster(raster, { fiducials: (id) => fiducialCenters(id.version === 4 ? undefined : (id.examId === exam.id ? pageRows(pages[id.pageIndex]) : undefined)), candidates: pages.map((p) => fiducialCenters(pageRows(p))) });
      if (identity.examId !== exam.id) return { key: crypto.randomUUID(), source, status: "error", message: "الورقة تخص اختبارًا آخر." };
      const student = roster.get(identity.contactId); if (!student) return { key: crypto.randomUUID(), source, status: "error", message: "الطالب غير مسجل في هذا الاختبار." };
      if (identity.version < 2 && paginateParts(partsOf(exam), exam.option_count, exam.restart_numbering).length > 1) return { key: crypto.randomUUID(), source, status: "error", student, message: "اطبع الأوراق من جديد: هذه نسخة قديمة لا تحدد رقم الصفحة." };
      const pageKey = `${identity.contactId}:${identity.pageIndex}`;
      if (identity.version === 4) {
        const essays = essaysOf(exam);
        const essayPages = resolveEssayPages(essays, exam.essay_page_map);
        const essayIndex = identity.pageIndex - exam.essay_page_map.mcqPageCount;
        if (essayIndex < 0 || essayIndex >= essayPages.length) return { key: crypto.randomUUID(), source, status: "error", student, message: "صفحة الأسئلة المقالية لا تطابق هذا الاختبار." };
        const marks = readEssayGrades(aligned, essays, essayIndex, essayPages);
        if (done.has(pageKey)) return { key: crypto.randomUUID(), source, status: "duplicate", student, page: identity.pageIndex + 1, marks, message: "صفحة المقالي محفوظة سابقًا؛ درجتها في «النتائج وكشف الدرجات» أدناه، ولإعادة قراءتها احذفها من هناك ثم صوّرها مجددًا." };
        const { jpegBlob } = await import("@/lib/omr-files"); const user = (await supabase.auth.getUser()).data.user;
        if (!user) throw new Error("انتهت الجلسة");
        const path = `${user.id}/${exam.id}/${identity.contactId}/${identity.pageIndex}-${crypto.randomUUID()}.jpg`;
        const upload = await supabase.storage.from("omr-sheets").upload(path, await jpegBlob(aligned), { contentType: "image/jpeg" }); if (upload.error) throw new Error("تعذر حفظ صورة الورقة.");
        const savedScan = await supabase.rpc("omr_save_essay_scan", { _exam: exam.id, _student: identity.contactId, _page: identity.pageIndex, _path: path, _marks: marks.map(({ index, tens, units, half, state }) => ({ index, tens, units, half, state })) });
        if (savedScan.error) { await supabase.storage.from("omr-sheets").remove([path]); return { key: crypto.randomUUID(), source, status: savedScan.error.code === "23505" ? "duplicate" : "error", student, page: identity.pageIndex + 1, message: savedScan.error.code === "23505" ? "صفحة مكررة؛ القراءة السابقة باقية." : "تعذر حفظ درجة المقالي." }; }
        done.add(pageKey);
        const receipt = await supabase.from("omr_scans").select("status").eq("id", savedScan.data).single();
        const review = receipt.error || receipt.data.status === "review";
        return { key: crypto.randomUUID(), source, status: review ? "review" : "saved", student, page: identity.pageIndex + 1, marks, message: review ? "حُفظت صفحة المقالي وتحتاج مراجعة: درجة غير واضحة أو تتجاوز الحد الأعلى. راجعها في كشف الدرجات." : "حُفظت درجة صفحة المقالي؛ المجموع النهائي ينتظر اكتمال جميع الصفحات." };
      }
      const answers = readBubbles(aligned, partsOf(exam), exam.option_count, exam.restart_numbering, identity.pageIndex);
      if (done.has(pageKey)) return { key: crypto.randomUUID(), source, status: "duplicate", student, page: identity.pageIndex + 1, answers, message: "هذه الورقة محفوظة سابقًا؛ درجتها في «النتائج وكشف الدرجات» أدناه، ولإعادة قراءتها احذفها من هناك ثم صوّرها مجددًا." };
      const { jpegBlob } = await import("@/lib/omr-files"); const user = (await supabase.auth.getUser()).data.user;
      if (!user) throw new Error("انتهت الجلسة");
      const path = `${user.id}/${exam.id}/${identity.contactId}/${identity.pageIndex}-${crypto.randomUUID()}.jpg`;
      const upload = await supabase.storage.from("omr-sheets").upload(path, await jpegBlob(aligned), { contentType: "image/jpeg" }); if (upload.error) throw new Error("تعذر حفظ صورة الورقة.");
      const savedScan = await supabase.rpc("omr_save_scan", { _exam: exam.id, _student: identity.contactId, _page: identity.pageIndex, _path: path, _answers: answers.map(({ partIndex, localIndex, answer, state, confidence, fills }) => ({ partIndex, localIndex, answer, state, confidence, fills })) });
      if (savedScan.error) { await supabase.storage.from("omr-sheets").remove([path]); return { key: crypto.randomUUID(), source, status: savedScan.error.code === "23505" ? "duplicate" : "error", student, page: identity.pageIndex + 1, message: savedScan.error.code === "23505" ? "ورقة مكررة؛ القراءة السابقة باقية." : "تعذر حفظ القراءة." }; }
      done.add(pageKey); const review = answers.some((a) => a.state === "multiple" || a.state === "uncertain");
      return { key: crypto.randomUUID(), source, status: review ? "review" : "saved", student, page: identity.pageIndex + 1, answers, message: review ? "حُفظت وتحتاج مراجعة؛ لم تُعتمد الإجابات غير الواضحة." : "حُفظت وصُححت." };
    } catch (e) { return { key: crypto.randomUUID(), source, status: "error", message: e instanceof Error ? e.message : "تعذرت القراءة.", preview: previewOf(raster, e instanceof ScanError ? e.marks : []) }; }
  }
  async function files(list: FileList | null) {
    if (!list?.length || !exam) return; const selectedFiles = Array.from(list); setBusy(true); const done = new Set(saved); const out: Result[] = [];
    try { const { fileRasters } = await import("@/lib/omr-files"); for (const file of selectedFiles) { let n = 0; try { for await (const raster of fileRasters(file)) { n++; out.push(await processRaster(raster, `${file.name}${n > 1 || file.type === "application/pdf" ? ` — صفحة ${n}` : ""}`, done)); setResults([...out]); } } catch (e) { out.push({ key: crypto.randomUUID(), source: file.name, status: "error", message: e instanceof Error ? e.message : "تعذر فتح الملف." }); setResults([...out]); } } setSaved(done); }
    finally { setBusy(false); setRefresh((n) => n + 1); }
  }
  const expected = exam ? roster.size : 0, students = new Set([...saved].map((x) => x.split(":")[0]));
  const pageCount = exam ? exam.essay_page_map.mcqPageCount + exam.essay_page_map.essayPages.length : 0;
  const completeStudents = [...roster.keys()].filter((id) => Array.from({ length: pageCount }, (_, page) => `${id}:${page}`).every((key) => saved.has(key))).length;
  return <div className="min-h-screen bg-background text-foreground" dir="rtl">
    <header className="border-b border-border bg-background/90"><div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4"><Link to="/exams" aria-label="العودة" className="grid h-10 w-10 place-items-center rounded-lg border border-border"><ArrowRight className="h-5 w-5" /></Link><h1 className="text-lg font-bold sm:text-2xl">قراءة أوراق التظليل</h1></div></header>
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
      <section className={`${card} space-y-3`}><label className="block text-sm font-bold">الاختبار المقفل<select aria-label="الاختبار المقفل" className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" value={examId} onChange={(e) => setExamId(e.target.value)}><option value="">اختر الاختبار</option>{exams.map((e) => <option key={e.id} value={e.id}>{e.title} — {e.grade}{e.section ? ` / ${e.section}` : ""}</option>)}</select></label>
      {!exams.length && <p className="text-sm text-muted-foreground">اقفل نموذج الإجابة من «التصحيح الآلي» قبل القراءة.</p>}
      {exam && <p className="text-sm text-muted-foreground">طلاب الاختبار {expected} · طلاب لديهم أوراق محفوظة {students.size} · اكتملت صفحات {completeStudents} طالب · الصفحات المتبقية {Math.max(0, expected * pageCount - saved.size)}. القراءة تتم على جهازك، وتُحفظ صورة الورقة المصححة في ملف خاص.</p>}</section>
      {exam && <section className="grid gap-3 sm:grid-cols-2"><label className={`${card} cursor-pointer`}><FileUp className="mb-2 h-6 w-6 text-primary" /><strong>رفع السكانر أو الصور</strong><span className="block text-sm text-muted-foreground">PDF متعدد الصفحات أو صور JPG/PNG، والأفضل 300 DPI.</span><input aria-label="ملفات الأوراق" disabled={busy} className="mt-3 block w-full text-sm" type="file" multiple accept="application/pdf,image/*" onChange={(e) => { void files(e.target.files); e.currentTarget.value = ""; }} /></label><label className={`${card} cursor-pointer`}><Camera className="mb-2 h-6 w-6 text-primary" /><strong>التصوير بالجوال</strong><span className="block text-sm text-muted-foreground">تفتح كاميرا الجوال بدقتها الكاملة. صوّر من الأعلى بحيث تظهر المربعات السوداء الأربعة والرمز، ولا يلزم ظهور أسفل الورقة.</span><span className="mt-3 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground">تصوير ورقة</span><input aria-label="تصوير ورقة بالجوال" disabled={busy} className="sr-only" type="file" accept="image/*" capture="environment" onChange={(e) => { void files(e.target.files); e.currentTarget.value = ""; }} /></label></section>}
      {busy && <p className={card}>جارٍ قراءة الأوراق…</p>}
      {results.map((r) => <article key={r.key} className={card}><div className="flex flex-wrap justify-between gap-2"><strong>{r.student ?? r.source}{r.page ? ` · صفحة ${r.page}` : ""}</strong><span className={r.status === "saved" ? "text-success" : r.status === "review" ? "text-warning" : "text-destructive"}>{r.message}</span></div><p className="text-xs text-muted-foreground">{r.source}</p>{r.preview && <figure className="mt-3"><img src={r.preview} alt="الصورة الملتقطة مع مواضع المربعات" className="max-h-80 rounded-lg border border-border" /><figcaption className="mt-1 text-xs text-muted-foreground">الدوائر الخضراء مربعات قُرئت، والحمراء مربعات لم تظهر في موضعها المتوقع.</figcaption></figure>}{r.answers && <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">{r.answers.map((a) => <span key={`${a.partIndex}-${a.localIndex}`} className="rounded-lg border border-border p-2">{partsOf(exam!)[a.partIndex]?.subject} {a.number}: {a.answer === null ? "—" : "ABCDE"[a.answer]} · {label[a.state]}</span>)}</div>}{r.marks && <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">{r.marks.map((m) => <span key={m.index} className="rounded-lg border border-border p-2">س{essaysOf(exam!)[m.index]?.number ?? m.index + 1}: {m.state === "marked" ? `${(m.tens ?? 0) * 10 + (m.units ?? 0)}${m.half ? ".5" : ""}` : "—"} · {label[m.state]}</span>)}</div>}</article>)}
      {exam && roster.size > 0 && <OmrResults exam={exam} parts={partsOf(exam)} essays={essaysOf(exam)} roster={roster} refreshKey={refresh} onChanged={() => void supabase.from("omr_scans").select("student_id,page_index").eq("exam_id", exam.id).then(({ data }) => setSaved(new Set((data ?? []).map((x) => `${x.student_id}:${x.page_index}`))))} />}
    </main></div>;
}
