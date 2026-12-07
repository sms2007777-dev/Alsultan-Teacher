import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Camera, FileUp, ScanLine } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { paginateParts, type ExamPart, type KeyItem } from "@/lib/omr-layout";
import { readBubbles, scanRaster, type Raster, type ReadAnswer } from "@/lib/omr-reader";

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

type Exam = { id: string; title: string; grade: string; section: string; option_count: number; locked: boolean; parts: ExamPart[] | null; subject: string; question_count: number; answer_key: KeyItem[]; restart_numbering: boolean };
type Result = { key: string; source: string; status: "saved" | "review" | "error" | "duplicate"; message: string; student?: string; page?: number; answers?: ReadAnswer[] };
const card = "rounded-2xl border border-border bg-card p-4 shadow-sm";
const label: Record<ReadAnswer["state"], string> = { marked: "مقروءة", blank: "فارغة", multiple: "مزدوجة — مراجعة", uncertain: "غير واضحة — مراجعة" };
const partsOf = (e: Exam): ExamPart[] => e.parts?.length ? e.parts : [{ id: "legacy", subject: e.subject, question_count: e.question_count, answer_key: e.answer_key }];

function ScanPage() {
  const [exams, setExams] = useState<Exam[]>([]); const [examId, setExamId] = useState("");
  const [roster, setRoster] = useState<Map<string, string>>(new Map()); const [results, setResults] = useState<Result[]>([]);
  const [saved, setSaved] = useState<Set<string>>(new Set()); const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState(false); const video = useRef<HTMLVideoElement>(null); const stream = useRef<MediaStream | null>(null);
  const exam = useMemo(() => exams.find((x) => x.id === examId), [exams, examId]);
  useEffect(() => { void supabase.from("omr_exams").select("id,title,grade,section,option_count,locked,parts,subject,question_count,answer_key,restart_numbering").eq("locked", true).order("created_at", { ascending: false }).then(({ data, error }) => { if (error) toast.error("تعذر تحميل الاختبارات المقفلة."); setExams((data ?? []) as unknown as Exam[]); }); }, []);
  useEffect(() => { setResults([]); if (!examId) return; void Promise.all([supabase.rpc("omr_roster", { _exam: examId }), supabase.from("omr_scans").select("student_id,page_index").eq("exam_id", examId)]).then(([r, s]) => { setRoster(new Map((r.data ?? []).map((x) => [x.id, x.name]))); setSaved(new Set((s.data ?? []).map((x) => `${x.student_id}:${x.page_index}`))); }); }, [examId]);
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);

  async function processRaster(raster: Raster, source: string, done: Set<string>): Promise<Result> {
    if (!exam) throw new Error("اختر الاختبار");
    try {
      const { aligned, identity } = await scanRaster(raster);
      if (identity.examId !== exam.id) return { key: crypto.randomUUID(), source, status: "error", message: "الورقة تخص اختبارًا آخر." };
      const student = roster.get(identity.contactId); if (!student) return { key: crypto.randomUUID(), source, status: "error", message: "الطالب غير مسجل في هذا الاختبار." };
      if (identity.version !== 2 && paginateParts(partsOf(exam), exam.option_count, exam.restart_numbering).length > 1) return { key: crypto.randomUUID(), source, status: "error", student, message: "اطبع الأوراق من جديد: هذه نسخة قديمة لا تحدد رقم الصفحة." };
      const pageKey = `${identity.contactId}:${identity.pageIndex}`;
      const answers = readBubbles(aligned, partsOf(exam), exam.option_count, exam.restart_numbering, identity.pageIndex);
      if (done.has(pageKey)) return { key: crypto.randomUUID(), source, status: "duplicate", student, page: identity.pageIndex + 1, answers, message: "معاينة قراءة جديدة فقط؛ الورقة محفوظة سابقًا ولم تتغير إجاباتها أو درجاتها." };
      const { jpegBlob } = await import("@/lib/omr-files"); const user = (await supabase.auth.getUser()).data.user;
      if (!user) throw new Error("انتهت الجلسة");
      const path = `${user.id}/${exam.id}/${identity.contactId}/${identity.pageIndex}-${crypto.randomUUID()}.jpg`;
      const upload = await supabase.storage.from("omr-sheets").upload(path, await jpegBlob(aligned), { contentType: "image/jpeg" }); if (upload.error) throw new Error("تعذر حفظ صورة الورقة.");
      const savedScan = await supabase.rpc("omr_save_scan", { _exam: exam.id, _student: identity.contactId, _page: identity.pageIndex, _path: path, _answers: answers.map(({ partIndex, localIndex, answer, state, confidence, fills }) => ({ partIndex, localIndex, answer, state, confidence, fills })) });
      if (savedScan.error) { await supabase.storage.from("omr-sheets").remove([path]); return { key: crypto.randomUUID(), source, status: savedScan.error.code === "23505" ? "duplicate" : "error", student, page: identity.pageIndex + 1, message: savedScan.error.code === "23505" ? "ورقة مكررة؛ القراءة السابقة باقية." : "تعذر حفظ القراءة." }; }
      done.add(pageKey); const review = answers.some((a) => a.state === "multiple" || a.state === "uncertain");
      return { key: crypto.randomUUID(), source, status: review ? "review" : "saved", student, page: identity.pageIndex + 1, answers, message: review ? "حُفظت وتحتاج مراجعة؛ لم تُعتمد الإجابات غير الواضحة." : "حُفظت وصُححت." };
    } catch (e) { return { key: crypto.randomUUID(), source, status: "error", message: e instanceof Error ? e.message : "تعذرت القراءة." }; }
  }
  async function files(list: FileList | null) {
    if (!list?.length || !exam) return; const selectedFiles = Array.from(list); setBusy(true); const done = new Set(saved); const out: Result[] = [];
    try { const { fileRasters } = await import("@/lib/omr-files"); for (const file of selectedFiles) { let n = 0; try { for await (const raster of fileRasters(file)) { n++; out.push(await processRaster(raster, `${file.name}${n > 1 || file.type === "application/pdf" ? ` — صفحة ${n}` : ""}`, done)); setResults([...out]); } } catch (e) { out.push({ key: crypto.randomUUID(), source: file.name, status: "error", message: e instanceof Error ? e.message : "تعذر فتح الملف." }); setResults([...out]); } } setSaved(done); }
    finally { setBusy(false); }
  }
  async function openCamera() { try { stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 2480 }, height: { ideal: 3508 } }, audio: false }); setCamera(true); requestAnimationFrame(() => { if (video.current) { video.current.srcObject = stream.current; void video.current.play(); } }); } catch { toast.error("لم يُسمح بفتح الكاميرا. استخدم رفع صورة أو PDF."); } }
  async function capture() { const v = video.current; if (!v?.videoWidth) return; const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; const ctx = c.getContext("2d")!; ctx.drawImage(v, 0, 0); setBusy(true); const done = new Set(saved); const result = await processRaster(ctx.getImageData(0, 0, c.width, c.height), "تصوير الجوال", done); setSaved(done); setResults((r) => [result, ...r]); setBusy(false); if (result.status === "error") toast.error(result.message); }
  const expected = exam ? roster.size : 0, students = new Set([...saved].map((x) => x.split(":")[0]));
  return <div className="min-h-screen bg-background text-foreground" dir="rtl">
    <header className="border-b border-border bg-background/90"><div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4"><Link to="/exams" aria-label="العودة" className="grid h-10 w-10 place-items-center rounded-lg border border-border"><ArrowRight className="h-5 w-5" /></Link><h1 className="text-lg font-bold sm:text-2xl">قراءة أوراق التظليل</h1></div></header>
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
      <section className={`${card} space-y-3`}><label className="block text-sm font-bold">الاختبار المقفل<select aria-label="الاختبار المقفل" className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" value={examId} onChange={(e) => setExamId(e.target.value)}><option value="">اختر الاختبار</option>{exams.map((e) => <option key={e.id} value={e.id}>{e.title} — {e.grade}{e.section ? ` / ${e.section}` : ""}</option>)}</select></label>
      {!exams.length && <p className="text-sm text-muted-foreground">اقفل نموذج الإجابة من «التصحيح الآلي» قبل القراءة.</p>}
      {exam && <p className="text-sm text-muted-foreground">طلاب الاختبار {expected} · طلاب لديهم أوراق محفوظة {students.size} · المفقود {Math.max(0, expected - students.size)}. القراءة تتم على جهازك، وتُحفظ صورة الورقة المصححة في ملف خاص.</p>}</section>
      {exam && <section className="grid gap-3 sm:grid-cols-2"><label className={`${card} cursor-pointer`}><FileUp className="mb-2 h-6 w-6 text-primary" /><strong>رفع السكانر أو الصور</strong><span className="block text-sm text-muted-foreground">PDF متعدد الصفحات أو صور JPG/PNG، والأفضل 300 DPI.</span><input aria-label="ملفات الأوراق" disabled={busy} className="mt-3 block w-full text-sm" type="file" multiple accept="application/pdf,image/*" onChange={(e) => { void files(e.target.files); e.currentTarget.value = ""; }} /></label><div className={card}><Camera className="mb-2 h-6 w-6 text-primary" /><strong>التصوير بالجوال</strong><p className="text-sm text-muted-foreground">صوّر الورقة كاملة من الأعلى؛ يجب ظهور المربعات السوداء الأربعة في زواياها، دون ظل أو انحناء.</p><Button className="mt-3" disabled={busy} onClick={() => void openCamera()}>فتح الكاميرا</Button></div></section>}
      {camera && <section className={`${card} space-y-3`}><div className="relative mx-auto aspect-[210/297] max-h-[70vh] overflow-hidden rounded-xl bg-black"><video ref={video} playsInline muted className="h-full w-full object-contain" /><div className="pointer-events-none absolute inset-[5%] rounded border-2 border-dashed border-primary-foreground" /></div><div className="flex gap-2"><Button disabled={busy} onClick={() => void capture()}><ScanLine className="h-4 w-4" /> التقاط وتصحيح</Button><Button variant="outline" onClick={() => { stream.current?.getTracks().forEach((t) => t.stop()); setCamera(false); }}>إغلاق الكاميرا</Button></div></section>}
      {busy && <p className={card}>جارٍ قراءة الأوراق…</p>}
      {results.map((r) => <article key={r.key} className={card}><div className="flex flex-wrap justify-between gap-2"><strong>{r.student ?? r.source}{r.page ? ` · صفحة ${r.page}` : ""}</strong><span className={r.status === "saved" ? "text-success" : r.status === "review" ? "text-warning" : "text-destructive"}>{r.message}</span></div><p className="text-xs text-muted-foreground">{r.source}</p>{r.answers && <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">{r.answers.map((a) => <span key={`${a.partIndex}-${a.localIndex}`} className="rounded-lg border border-border p-2">{partsOf(exam!)[a.partIndex]?.subject} {a.number}: {a.answer === null ? "—" : "ABCDE"[a.answer]} · {label[a.state]}</span>)}</div>}</article>)}
    </main></div>;
}
