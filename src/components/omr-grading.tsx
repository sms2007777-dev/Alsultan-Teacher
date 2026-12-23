import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import QRCode from "qrcode";
import { FileText, Lock, Pencil, Plus, Printer, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { QuestionImageEditor, questionImageUrl } from "@/components/omr-question-image";
import { printPage } from "@/lib/print";
import { compareGradeLabels } from "@/lib/grade-order";
import {
  ESSAY, FIDUCIAL, GRADE, GRID, OPTION_LABELS, PAGE, QR, blankKey, distributePoints,
  essayImageHeight, essayIssues, essayLines, essayTextLines, essayTotal, fiducialCenters, keyTotal, paginateParts, partRanges, partsMissing, partsTotal,
  rebalanceParts, resizePartQuestions, pageSheetCode, pageRows, buildEssayPageMap, resolveEssayPages, type EssayPageMap, type EssayItem, type EssayPage, type ExamPart, type KeyItem,
} from "@/lib/omr-layout";
import type { Json } from "@/integrations/supabase/types";

type Exam = {
  id: string; title: string; subject: string; grade: string; section: string;
  teacher_id: string | null; teacher_name: string; academic_year: string;
  question_count: number; option_count: number; answer_key: KeyItem[]; locked: boolean;
  parts?: ExamPart[] | null; restart_numbering?: boolean; essay_questions?: EssayItem[] | null; essay_page_map?: EssayPageMap;
};
type ExamDraft = Omit<Exam, "id" | "parts" | "essay_questions"> & { id?: string; parts: ExamPart[]; essay_questions: EssayItem[] };
type Student = { id: string; name: string; grade: string; section: string };
type Teacher = { id: string; name: string };
const card = "rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5";
const inp = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary";
let partSequence = 0;
const makePart = (subject = "", count = 20): ExamPart => ({ id: `part-${Date.now()}-${++partSequence}`, subject, question_count: count, answer_key: blankKey(count) });
let essaySequence = 0;
const makeEssay = (number = 1, subject = ""): EssayItem => ({ id: `essay-${Date.now()}-${++essaySequence}`, number, text: "", points: 5, subject, lines: 5 });
const empty = (): ExamDraft => {
  const part = makePart();
  return { title: "", subject: "", grade: "", section: "", teacher_id: null, teacher_name: "", academic_year: "1448", question_count: 20, option_count: 4, answer_key: part.answer_key, locked: false, parts: [part], essay_questions: [] };
};
function normalizeExam(e: Exam): ExamDraft {
  const stored = Array.isArray(e.parts) ? e.parts.filter((p) => p && typeof p === "object") : [];
  const parts = stored.length ? stored.map((p, i) => ({
    id: p.id || `saved-${e.id}-${i}`, subject: p.subject || `المادة ${i + 1}`,
    question_count: Math.max(0, Number(p.question_count) || p.answer_key?.length || 0),
    answer_key: Array.isArray(p.answer_key) ? p.answer_key : blankKey(Number(p.question_count) || 0),
  })) : [{ id: `legacy-${e.id}`, subject: e.subject, question_count: e.question_count, answer_key: e.answer_key }];
  const essays = (Array.isArray(e.essay_questions) ? e.essay_questions : []).filter((q) => q && typeof q === "object")
    .map((q, i) => ({
      id: q.id || `essay-${e.id}-${i}`, number: Number(q.number) || i + 1, text: q.text ?? "",
      points: Number(q.points) || 0, subject: q.subject ?? "", lines: Math.max(1, Math.floor(Number(q.lines) || 5)),
      ...(q.image ? { image: q.image } : {}),
    }));
  return { ...e, restart_numbering: e.restart_numbering === true, parts, essay_questions: essays, subject: parts.map((p) => p.subject).filter(Boolean).join("، "), answer_key: parts.flatMap((p) => p.answer_key) };
}
function withParts(v: ExamDraft, parts: ExamPart[], questionCount = v.question_count): ExamDraft {
  return { ...v, parts, question_count: questionCount, subject: parts.map((p) => p.subject).filter(Boolean).join("، "), answer_key: parts.flatMap((p) => p.answer_key) };
}
function splitGrade(label: string) { const [g, s] = label.split("/").map((x) => x.trim()); return { grade: g ?? "", section: s ?? "" }; }

export function OmrGrading({ teachers }: { teachers: Teacher[] }) {
  const [exams, setExams] = useState<Exam[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [edit, setEdit] = useState<ExamDraft | null>(null);
  const [print, setPrint] = useState<{ exam: Exam; mode: "key" | "students" } | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const { data, error } = await supabase.from("omr_exams").select("*").order("created_at", { ascending: false });
    if (error) toast.error("تعذر تحميل الاختبارات."); else setExams((data ?? []) as unknown as Exam[]);
  }
  useEffect(() => {
    void load();
    void (async () => {
      const all: Student[] = [];
      for (let off = 0; ; off += 1000) {
        const { data } = await supabase.from("communication_contacts").select("id,student_name,grade").eq("category", "parent").order("student_name").range(off, off + 999);
        for (const r of data ?? []) if (r.student_name) all.push({ id: r.id, name: r.student_name, ...splitGrade(r.grade ?? "") });
        if ((data ?? []).length < 1000) break;
      }
      setStudents(all);
    })();
  }, []);

  const grades = useMemo(() => [...new Set(students.map((s) => s.grade).filter(Boolean))].sort(compareGradeLabels), [students]);
  const sections = (g: string) => [...new Set(students.filter((s) => s.grade === g).map((s) => s.section).filter(Boolean))].sort(compareGradeLabels);
  const rosterOf = (e: Exam) => students.filter((s) => s.grade === e.grade && (!e.section || s.section === e.section)).sort((a, b) => compareGradeLabels(a.section, b.section) || a.name.localeCompare(b.name, "ar"));

  async function save() {
    if (!edit) return;
    if (!edit.title.trim() || !edit.grade || edit.parts.some((p) => !p.subject.trim())) { toast.error("أكمل عنوان الاختبار وأسماء المواد والصف."); return; }
    const distributed = edit.parts.reduce((sum, p) => sum + p.question_count, 0);
    if (distributed !== edit.question_count || edit.parts.some((p) => p.question_count < 1)) { toast.error(`وزّع جميع الأسئلة بين المواد: الموزع الآن ${distributed} من ${edit.question_count}.`); return; }
    if (edit.parts.some((p) => !(keyTotal(p.answer_key) > 0))) { toast.error("حدد درجة أكبر من صفر لكل مادة."); return; }
    const essayErrors = essayIssues(edit.essay_questions);
    if (essayErrors.length) { toast.error(essayErrors.slice(0, 3).join(" · ")); return; }
    const missing = partsMissing(edit.parts, edit.option_count);
    if (saving) return;
    setSaving(true);
    const uploaded: string[] = [];
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw new Error("سجّل الدخول مجددًا لحفظ الاختبار.");
      const essays = [];
      for (const q of edit.essay_questions) {
        if (!q.image?.path.startsWith('data:image/png;base64,')) { essays.push(q); continue; }
        const path = `${auth.user.id}/questions/${crypto.randomUUID()}.png`;
        const blob = await (await fetch(q.image.path)).blob();
        const { error } = await supabase.storage.from('omr-questions').upload(path, blob, { contentType: 'image/png' });
        if (error) throw new Error("تعذر حفظ صورة السؤال. لم يُحفظ الاختبار؛ حاول مجددًا.");
        uploaded.push(path); essays.push({ ...q, image: { ...q.image, path } });
      }
      const { id, ...row } = edit;
      const payload = { ...row, essay_questions: essays as unknown as NonNullable<Json>, parts: edit.parts as unknown as NonNullable<Json>, answer_key: edit.answer_key as unknown as NonNullable<Json>, updated_at: new Date().toISOString() };
      const res = id ? await supabase.from("omr_exams").update(payload).eq("id", id).eq("locked", false).select('id').single() : await supabase.from("omr_exams").insert(payload).select('id').single();
      if (res.error) throw new Error("تعذر حفظ الاختبار؛ بقيت التعديلات والصورة في المحرر.");
    } catch (e) {
      if (uploaded.length) await supabase.storage.from('omr-questions').remove(uploaded);
      toast.error(e instanceof Error ? e.message : "تعذر حفظ الاختبار."); return;
    } finally { setSaving(false); }
    toast.success(missing.length ? `حُفظ الاختبار، وبقيت أسئلة بلا إجابة: ${missing.slice(0, 8).join("، ")}${missing.length > 8 ? "…" : ""}` : "حُفظ الاختبار ونموذج الإجابة.");
    setEdit(null); void load();
  }
  async function remove(e: Exam) {
    if (!confirm(`حذف اختبار «${e.title}»؟`)) return;
    const { error } = await supabase.from("omr_exams").delete().eq("id", e.id).eq("locked", false);
    if (error) toast.error("تعذر الحذف."); else void load();
  }
  async function lock(e: Exam) {
    const parts = normalizeExam(e).parts;
    if (partsMissing(parts, e.option_count).length) { toast.error("أكمل نموذج الإجابة قبل قفله."); return; }
    const essayErrors = essayIssues(normalizeExam(e).essay_questions);
    if (essayErrors.length) { toast.error(`أكمل الأسئلة المقالية قبل القفل: ${essayErrors.slice(0, 3).join(" · ")}`); return; }
    if (!confirm("قفل نموذج الإجابة لبدء التصحيح؟ لن يمكن تعديله بعد ذلك.")) return;
    const { error } = await supabase.from("omr_exams").update({ locked: true }).eq("id", e.id);
    if (error) toast.error("تعذر القفل."); else void load();
  }
  function startPrint(exam: Exam, mode: "key" | "students") {
    const normalized = normalizeExam(exam);
    if (mode === "key" && partsMissing(normalized.parts, exam.option_count).length) { toast.error("أكمل نموذج الإجابة أولًا."); return; }
    if (mode === "students" && !rosterOf(exam).length) { toast.error("لا يوجد طلاب مسجلون لهذا الصف والفصل في مركز التواصل."); return; }
    setPrint({ exam, mode });
  }

  if (edit) return <ExamEditor value={edit} onChange={setEdit} onSave={save} onCancel={() => setEdit(null)} saving={saving} teachers={teachers} grades={grades} sections={sections} />;

  return (
    <section className="space-y-4">
      <div className={`${card} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3`}>
        <div className="min-w-0"><h2 className="font-display text-lg font-bold">التصحيح الآلي</h2><p className="text-sm text-muted-foreground">اختبار واحد بعدة مواد: اختر من ١ إلى ٦٠ سؤالًا إجمالًا، ووزعها بين المواد وحدد درجة كل مادة.</p></div>
        <Button onClick={() => setEdit(empty())}><Plus className="h-4 w-4" /> اختبار جديد</Button>
      </div>
      <Link to="/exams/scan" className={`${card} block font-bold text-primary`}>قراءة وتصحيح الأوراق — الجوال والسكانر</Link>
      {!exams.length && <p className={`${card} text-center text-sm text-muted-foreground`}>لا توجد اختبارات بعد.</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {exams.map((e) => {
          const normalized = normalizeExam(e);
          const missing = partsMissing(normalized.parts, e.option_count).length;
          return (
            <article key={e.id} className={card}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <div className="min-w-0"><h3 className="truncate font-bold">{e.title}</h3><p className="text-sm text-muted-foreground">{normalized.parts.map((p) => p.subject).join("، ")} · {e.grade}{e.section ? ` / ${e.section}` : " (كل الفصول)"}{e.teacher_name ? ` · ${e.teacher_name}` : ""}</p></div>
                {e.locked ? <span className="h-fit rounded-full bg-primary/10 px-2 py-1 text-xs text-primary"><Lock className="inline h-3 w-3" /> مقفل للتصحيح</span> : missing ? <span className="h-fit rounded-full bg-destructive/10 px-2 py-1 text-xs text-destructive">ناقص {missing}</span> : <span className="h-fit rounded-full bg-emerald-500/10 px-2 py-1 text-xs text-emerald-700">مكتمل</span>}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{e.question_count} سؤالًا إجمالًا · {normalized.parts.map((p) => `${p.subject}: ${p.question_count} أسئلة / ${keyTotal(p.answer_key)} درجة`).join(" · ")} · الدرجة الكلية {partsTotal(normalized.parts)} · طلاب الورق {rosterOf(e).length}{normalized.essay_questions.length ? ` · مقالي ${normalized.essay_questions.length} أسئلة / ${essayTotal(normalized.essay_questions)} درجة` : ""}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {!e.locked && <Button size="sm" variant="outline" onClick={() => setEdit(normalizeExam(e))}><Pencil className="h-4 w-4" /> تعديل</Button>}
                <Button size="sm" variant="outline" onClick={() => startPrint(e, "key")}><FileText className="h-4 w-4" /> نموذج المعلم</Button>
                <Button size="sm" variant="outline" onClick={() => startPrint(e, "students")}><Printer className="h-4 w-4" /> أوراق الطلاب</Button>
                {!e.locked && <Button size="sm" variant="outline" onClick={() => lock(e)}><Lock className="h-4 w-4" /> قفل للتصحيح</Button>}
                {!e.locked && <Button size="sm" variant="ghost" aria-label={`حذف الاختبار ${e.title}`} className="text-destructive" onClick={() => remove(e)}><Trash2 className="h-4 w-4" /></Button>}
              </div>
            </article>
          );
        })}
      </div>
      {print && <SheetsPrint exam={print.exam} mode={print.mode} students={rosterOf(print.exam)} onDone={() => setPrint(null)} />}
    </section>
  );
}

function ExamEditor({ value: v, onChange, onSave, onCancel, saving, teachers, grades, sections }: { value: ExamDraft; onChange: (v: ExamDraft) => void; onSave: () => void; onCancel: () => void; saving: boolean; teachers: Teacher[]; grades: string[]; sections: (g: string) => string[] }) {
  const [imageBusy, setImageBusy] = useState(false);
  const set = (p: Partial<ExamDraft>) => onChange({ ...v, ...p });
  const setPart = (i: number, part: ExamPart) => onChange(withParts(v, v.parts.map((p, j) => j === i ? part : p)));
  const setEssay = (i: number, p: Partial<EssayItem>) => onChange({ ...v, essay_questions: v.essay_questions.map((q, j) => j === i ? { ...q, ...p } : q) });
  const setItem = (partIndex: number, itemIndex: number, p: Partial<KeyItem>) => {
    const part = v.parts[partIndex];
    if (part) setPart(partIndex, { ...part, answer_key: part.answer_key.map((k, j) => j === itemIndex ? { ...k, ...p } : k) });
  };
  const missing = partsMissing(v.parts, v.option_count);
  const distributed = v.parts.reduce((sum, p) => sum + p.question_count, 0);
  return (
    <section className="space-y-4">
      <div className={`${card} grid gap-3 sm:grid-cols-2 lg:grid-cols-3`}>
        <label className="text-sm">عنوان الاختبار<input className={inp} value={v.title} onChange={(e) => set({ title: e.target.value })} placeholder="اختبار نافس" /></label>
        <label className="text-sm">المعلم<select className={inp} value={v.teacher_id ?? ""} onChange={(e) => { const t = teachers.find((x) => x.id === e.target.value); set({ teacher_id: t?.id ?? null, teacher_name: t?.name ?? "" }); }}><option value="">—</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label className="text-sm">الصف<select aria-label="الصف" className={inp} value={v.grade} onChange={(e) => set({ grade: e.target.value, section: "" })}><option value="">اختر</option>{grades.map((g) => <option key={g}>{g}</option>)}</select></label>
        <label className="text-sm">الفصل<select aria-label="الفصل" className={inp} value={v.section} onChange={(e) => set({ section: e.target.value })}><option value="">كل الفصول</option>{sections(v.grade).map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="text-sm">العام الدراسي<input className={inp} value={v.academic_year} onChange={(e) => set({ academic_year: e.target.value })} /></label>
        <label className="text-sm">إجمالي أسئلة الاختبار (من ١ إلى ٦٠)<input aria-label="إجمالي أسئلة الاختبار" type="number" min={1} max={60} className={inp} value={v.question_count} onChange={(e) => { const n = Math.min(60, Math.max(1, Number(e.target.value) || 1)); onChange(withParts(v, rebalanceParts(v.parts, n), n)); }} /></label>
        <label className="text-sm">عدد الخيارات<select className={inp} value={v.option_count} onChange={(e) => { const n = Number(e.target.value); onChange(withParts({ ...v, option_count: n }, v.parts.map((p) => ({ ...p, answer_key: p.answer_key.map((k) => k.answer !== null && k.answer >= n ? { ...k, answer: null } : k) })))); }}>{[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} ({OPTION_LABELS.slice(0, n).join(" ")})</option>)}</select></label>
        <div className={`rounded-lg border px-3 py-2 text-sm ${distributed === v.question_count ? "border-primary/40 bg-primary/5" : "border-destructive bg-destructive/5"}`}>الموزع بين المواد: <strong>{distributed}</strong> من <strong>{v.question_count}</strong>{distributed !== v.question_count && <span className="block text-xs text-destructive">عدّل أعداد المواد حتى يتطابق المجموع.</span>}</div>
      </div>

      <div className={card}>
        <label className="flex items-center gap-3 text-sm font-bold"><input type="checkbox" checked={v.restart_numbering === true} onChange={(e) => set({ restart_numbering: e.target.checked })} />اختبار مدمج: ابدأ ترقيم كل مادة من ١</label>
        <p className="mt-2 text-xs text-muted-foreground">اختياري لهذا الاختبار فقط. مثال نافس: إجمالي ٤٥ سؤالًا، ثلاث مواد، لكل مادة ١٥ سؤالًا و١٥ درجة. تُفصل المواد دائمًا في أقسام معنونة في نموذج المعلم وأوراق الطلاب؛ هذا الخيار يغيّر الترقيم فقط من المتصل إلى البدء من ١ لكل مادة.</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card p-3">
        <div><h3 className="font-bold">مواد الاختبار ودرجاتها</h3><p className="text-xs text-muted-foreground">مثال: الرياضيات والعلوم والقراءة، ودرجة كل مادة ١٥.</p></div>
        <Button variant="outline" size="sm" onClick={() => onChange(withParts(v, rebalanceParts([...v.parts, makePart("", 20)], v.question_count)))}><Plus className="h-4 w-4" /> إضافة مادة</Button>
      </div>

      {v.parts.map((part, partIndex) => {
        const partMissing = partsMissing([part], v.option_count);
        return <div key={part.id} className={`${card} space-y-3`}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(8rem,1fr)_minmax(8rem,1fr)_auto] lg:items-end">
            <label className="text-sm">اسم المادة<input className={inp} value={part.subject} onChange={(e) => setPart(partIndex, { ...part, subject: e.target.value })} placeholder={["الرياضيات", "العلوم", "القراءة"][partIndex] ?? "اسم المادة"} /></label>
            <label className="text-sm">عدد أسئلة المادة<input type="number" min={1} max={v.question_count} className={inp} value={part.question_count} onChange={(e) => setPart(partIndex, resizePartQuestions(part, Number(e.target.value)))} /></label>
            <label className="text-sm">درجة المادة<input type="number" min={0.001} step={0.5} className={inp} value={keyTotal(part.answer_key)} onChange={(e) => setPart(partIndex, { ...part, answer_key: distributePoints(part.answer_key, Number(e.target.value)) })} /></label>
            {v.parts.length > 1 && <Button type="button" variant="ghost" className="text-destructive" onClick={() => onChange(withParts(v, rebalanceParts(v.parts.filter((_, i) => i !== partIndex), v.question_count)))}><Trash2 className="h-4 w-4" /> حذف المادة</Button>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3"><h4 className="font-bold">نموذج إجابة {part.subject || `المادة ${partIndex + 1}`}</h4><span className="text-sm text-muted-foreground">{part.question_count} سؤالًا · {keyTotal(part.answer_key)} درجة{partMissing.length ? ` · ناقص ${partMissing.length}` : ""}</span></div>
          <div className="space-y-2">
            {part.answer_key.map((k, itemIndex) => {
              const previous = v.parts.slice(0, partIndex).reduce((sum, p) => sum + p.question_count, 0);
              const number = (v.restart_numbering ? 0 : previous) + itemIndex + 1;
              return <div key={itemIndex} className="grid gap-2 rounded-xl border border-border p-2 sm:grid-cols-[2.5rem_auto_5rem_minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
                <span className="font-bold text-primary">{number}</span>
                <div className="flex gap-1" dir="ltr">{OPTION_LABELS.slice(0, v.option_count).map((l, o) => <button key={l} type="button" aria-label={`${part.subject} السؤال ${itemIndex + 1} الخيار ${l}`} onClick={() => setItem(partIndex, itemIndex, { answer: o })} className={`h-9 w-9 rounded-full border text-sm font-bold ${k.answer === o ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{l}</button>)}</div>
                <input type="number" min={0.001} step={0.001} className={inp} aria-label={`${part.subject} درجة السؤال ${number}`} value={k.points} onChange={(e) => setItem(partIndex, itemIndex, { points: Number(e.target.value) })} />
                <input className={inp} placeholder="المهارة" value={k.skill} onChange={(e) => setItem(partIndex, itemIndex, { skill: e.target.value })} />
                <input className={inp} placeholder="ناتج التعلم" value={k.outcome} onChange={(e) => setItem(partIndex, itemIndex, { outcome: e.target.value })} />
              </div>;
            })}
          </div>
        </div>;
      })}
      <div className={`${card} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="font-bold">الأسئلة المقالية</h3><p className="text-xs text-muted-foreground">رقم مستقل تكتبه أنت، ونص يظهر في نموذج المعلم وورقة الطالب مع أسطر للكتابة. المرصد يظلل خانات الدرجة: عشرات ثم آحاد ثم نصف درجة.</p></div>
          <Button variant="outline" size="sm" onClick={() => set({ essay_questions: [...v.essay_questions, makeEssay(v.essay_questions.length + 1, v.parts[0]?.subject ?? "")] })}><Plus className="h-4 w-4" /> إضافة سؤال مقالي</Button>
        </div>
        {!v.essay_questions.length && <p className="text-sm text-muted-foreground">لا توجد أسئلة مقالية في هذا الاختبار.</p>}
        {v.essay_questions.map((q, i) => (
          <div key={q.id} className="space-y-2 rounded-xl border border-border p-3">
            <div className="grid gap-2 sm:grid-cols-[5.5rem_minmax(0,1fr)_6rem_6.5rem_auto] sm:items-end">
              <label className="text-sm">رقم السؤال<input aria-label={`رقم السؤال المقالي ${i + 1}`} type="number" min={1} className={inp} value={q.number} onChange={(e) => setEssay(i, { number: Number(e.target.value) })} /></label>
              <label className="text-sm">المادة<select className={inp} value={q.subject} onChange={(e) => setEssay(i, { subject: e.target.value })}><option value="">بدون مادة</option>{v.parts.map((p) => <option key={p.id} value={p.subject}>{p.subject}</option>)}</select></label>
              <label className="text-sm">الدرجة<input aria-label={`درجة السؤال المقالي ${i + 1}`} type="number" min={0.5} step={0.5} className={inp} value={q.points} onChange={(e) => setEssay(i, { points: Number(e.target.value) })} /></label>
              <label className="text-sm">أسطر الإجابة<input aria-label={`أسطر السؤال المقالي ${i + 1}`} type="number" min={1} max={20} className={inp} value={q.lines} onChange={(e) => setEssay(i, { lines: Number(e.target.value) })} /></label>
              <Button type="button" variant="ghost" className="text-destructive" onClick={() => set({ essay_questions: v.essay_questions.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /> حذف</Button>
            </div>
            <label className="block text-sm">نص السؤال<textarea aria-label={`نص السؤال المقالي ${i + 1}`} className={`${inp} min-h-20`} value={q.text} onChange={(e) => setEssay(i, { text: e.target.value })} placeholder="اكتب نص السؤال كما يظهر للطالب" /></label>
            <QuestionImageEditor image={q.image} number={i + 1} onBusy={setImageBusy} onChange={(image) => { const { image: _old, ...rest } = q; onChange({ ...v, essay_questions: v.essay_questions.map((item, j) => j === i ? { ...rest, ...(image ? { image } : {}) } : item) }); }} />
          </div>
        ))}
        {essayIssues(v.essay_questions).length > 0 && <p className="text-xs text-destructive">{essayIssues(v.essay_questions).slice(0, 3).join(" · ")}</p>}
      </div>

      <div className="sticky bottom-3 z-10 flex flex-wrap gap-2 rounded-xl bg-background/90 p-2 backdrop-blur"><Button disabled={saving || imageBusy} onClick={onSave}><Save className="h-4 w-4" />{saving ? "جارٍ الحفظ…" : "حفظ"}</Button><Button disabled={saving} variant="outline" onClick={onCancel}><X className="h-4 w-4" /> إلغاء</Button><span className="self-center text-xs text-muted-foreground">الدرجة الكلية {partsTotal(v.parts)} · الأسئلة الناقصة {missing.length}{v.essay_questions.length ? ` · مقالي ${essayTotal(v.essay_questions)} درجة` : ""}</span></div>
    </section>
  );
}

const mm = (n: number) => `${n}mm`;
type Sheet = { id: string; name: string; grade: string; section: string };
type McqPage = ReturnType<typeof paginateParts>[number];
type PrintPage = { kind: "mcq"; code: number; page: McqPage } | { kind: "essay"; code: number; page: EssayPage };

export function SheetsPrint({ exam, mode, students, onDone }: { exam: Exam; mode: "key" | "students"; students: Student[]; onDone: () => void }) {
  const normalized = useMemo(() => normalizeExam(exam), [exam]);
  const pages = useMemo(() => paginateParts(normalized.parts, exam.option_count, normalized.restart_numbering), [normalized, exam.option_count]);
  const pageMap = useMemo(() => exam.essay_page_map?.version ? exam.essay_page_map : buildEssayPageMap(normalized.parts, exam.option_count, normalized.restart_numbering === true, normalized.essay_questions), [exam, normalized]);
  const essayPages = useMemo(() => resolveEssayPages(normalized.essay_questions, pageMap), [normalized.essay_questions, pageMap]);
  const ranges = useMemo(() => partRanges(normalized.parts, normalized.restart_numbering), [normalized]);
  const sheets = useMemo(() => (mode === "key" ? [{ id: "KEY" as const, name: "نموذج إجابة المعلم", grade: exam.grade, section: exam.section }] : students), [mode, students, exam]);
  // صفحات التظليل تحتفظ بأرقامها القديمة؛ الصفحات المقالية تُرقَّم بعدها فلا تصطدم بنفس الطالب والصفحة.
  const printPages = useMemo<PrintPage[]>(() => [
    ...pages.map((page) => ({ kind: "mcq" as const, code: page.pageIndex, page })),
    ...essayPages.map((page) => ({ kind: "essay" as const, code: pageMap.mcqPageCount + page.pageIndex, page })),
  ], [pages, essayPages, pageMap]);
  const [qrs, setQrs] = useState<Record<string, string> | null>(null);
  const [imageUrls, setImageUrls] = useState<Record<string, string> | null>(null);
  const [imageError, setImageError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setQrs(null);
    void Promise.all(sheets.flatMap((s) => printPages.map(async (p) => [`${s.id}-${p.kind}${p.code}`, await QRCode.toDataURL(pageSheetCode(exam.id, s.id, p.code, p.kind), { margin: 0, width: 300, errorCorrectionLevel: "M" })] as const))).then((pairs) => { if (active) setQrs(Object.fromEntries(pairs)); });
    return () => { active = false; };
  }, [sheets, exam.id, printPages]);
  useEffect(() => {
    let active = true;
    setImageUrls(null); setImageError('');
    const paths = [...new Set(normalized.essay_questions.flatMap((q) => q.image ? [q.image.path] : []))];
    void Promise.all(paths.map(async (path) => {
      const url = await questionImageUrl(path);
      const image = new Image(); image.src = url; await image.decode();
      return [path, url] as const;
    })).then((pairs) => { if (active) setImageUrls(Object.fromEntries(pairs)); }).catch((e: unknown) => {
      if (active) setImageError(e instanceof Error ? e.message : 'تعذر تجهيز صورة السؤال للطباعة.');
    });
    return () => { active = false; };
  }, [normalized.essay_questions]);
  const ready = !!qrs && !!imageUrls;
  async function doPrint() {
    setBusy(true);
    // Keep the sheets mounted after printing: some browsers (iPhone Safari) capture the page after window.print() returns.
    try { await printPage(); } finally { setBusy(false); }
  }
  const sheetCount = sheets.length * printPages.length;
  const essayPoints = essayTotal(normalized.essay_questions);
  return createPortal(<>
    <div className="omr-confirm no-print fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="تجهيز الطباعة">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl">
        <h3 className="text-lg font-bold">{mode === "key" ? "نموذج المعلم جاهز" : "أوراق الطلاب جاهزة"}</h3>
        <p className="mt-2 text-sm text-muted-foreground">{ready ? `تم تجهيز ${sheetCount} صفحة A4${essayPages.length ? `، منها ${sheets.length * essayPages.length} صفحات أسئلة مقالية` : ""}. اضغط «طباعة الآن» واختر المقاس 100٪ دون تصغير.` : "جارٍ تجهيز الرموز والصور والأوراق…"}</p>
        {imageError && <p role="alert" className="mt-2 text-sm text-destructive">{imageError} أغلق النافذة وحاول مجددًا؛ لن تُطبع ورقة بصورة مفقودة.</p>}
        <div className="mt-5 flex gap-2"><Button disabled={!ready || busy} onClick={() => void doPrint()}><Printer className="h-4 w-4" />{busy ? "جارٍ فتح الطباعة…" : "طباعة الآن"}</Button><Button variant="outline" onClick={onDone}><X className="h-4 w-4" /> إغلاق</Button></div>
      </div>
    </div>
    <div className="omr-print" aria-hidden>
      <style>{`.omr-print{position:fixed;left:-10000px;top:0}
@page omr{size:A4 portrait;margin:0}
@media print{html,body{height:auto!important;overflow:visible!important;background:#fff!important}body>*:not(.omr-print){display:none!important}.omr-print,.omr-print *{visibility:visible!important}.omr-print{position:static!important;left:auto!important;display:block!important}.omr-sheet{page:omr;break-after:page;height:296mm!important}.omr-sheet:last-child{break-after:auto}}
.omr-sheet{position:relative;width:${PAGE.w}mm;height:${PAGE.h}mm;background:#fff;color:#000;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-family:inherit}
${qrs ? "@page{size:A4 portrait;margin:0}" : ""}
.omr-abs{position:absolute}.omr-b{position:absolute;border:0.35mm solid #000;border-radius:50%;display:grid;place-items:center;font-size:6.5pt;font-weight:600;line-height:1}`}</style>
      {qrs && imageUrls && sheets.flatMap((s) => printPages.flatMap((p) => {
        const qr = qrs[`${s.id}-${p.kind}${p.code}`];
        if (!qr) return [];
        return p.kind === "mcq"
          ? [<McqSheet key={`${s.id}-m${p.code}`} exam={exam} parts={normalized.parts} restart={normalized.restart_numbering === true} ranges={ranges} sheet={s} qr={qr} page={p.page} pageCount={pages.length} />]
          : [<EssaySheet key={`${s.id}-e${p.code}`} exam={exam} sheet={s} qr={qr} page={p.page} pageCount={essayPages.length} essayPoints={essayPoints} imageUrls={imageUrls} />];
      }))}
    </div>
  </>, document.body);
}

/** الإطار المشترك: المربعات السوداء في الزوايا، رمز الورقة، وترويسة الاختبار والطالب. */
function SheetFrame({ qr, fiducials, sheet, exam, kind, keyLine, children }: { qr: string; fiducials: { x: number; y: number }[]; sheet: Sheet; exam: Exam; kind: "mcq" | "essay"; keyLine: string; children: ReactNode }) {
  return <div className="omr-sheet" dir="rtl">
    {fiducials.map((c, i) => <div key={i} className="omr-abs" style={{ left: mm(c.x - FIDUCIAL.size / 2), top: mm(c.y - FIDUCIAL.size / 2), width: mm(FIDUCIAL.size), height: mm(FIDUCIAL.size), background: "#000" }} />)}
    <img className="omr-abs" src={qr} alt="" style={{ left: mm(QR.x), top: mm(QR.y), width: mm(QR.size), height: mm(QR.size) }} />
    <div className="omr-abs" style={{ right: mm(22), top: mm(20), width: mm(130), fontSize: "9pt", lineHeight: 1.55 }}>
      <div style={{ fontSize: "12pt", fontWeight: 700 }}>{exam.title}{sheet.id === "KEY" ? (kind === "essay" ? " — نموذج الأسئلة المقالية" : " — نموذج الإجابة") : ""}</div>
      <div>العام الدراسي {exam.academic_year}هـ · الصف: {sheet.grade}{sheet.section ? ` / ${sheet.section}` : ""}</div>
      {exam.teacher_name && <div>المعلم: {exam.teacher_name}</div>}
      <div style={{ fontWeight: 700 }}>{sheet.id === "KEY" ? keyLine : `اسم الطالب: ${sheet.name}`}</div>
    </div>
    {children}
  </div>;
}

function McqSheet({ exam, parts, restart, ranges, sheet, qr, page, pageCount }: { exam: Exam; parts: ExamPart[]; restart: boolean; ranges: ReturnType<typeof partRanges>; sheet: Sheet; qr: string; page: McqPage; pageCount: number }) {
  return <SheetFrame qr={qr} fiducials={fiducialCenters(pageRows(page))} sheet={sheet} exam={exam} kind="mcq" keyLine={`الدرجة الكلية: ${partsTotal(parts)}`}>
    <div className="omr-abs" style={{ right: mm(22), left: mm(22), top: mm(59), fontSize: "7.5pt", lineHeight: 1.6 }}>{ranges.map((p) => `${p.subject}: الأسئلة ${p.start}–${p.end}، ${p.total} درجة`).join(" · ")}</div>
    <div className="omr-abs" style={{ right: mm(22), left: mm(22), top: mm(80), fontSize: "8pt", borderTop: "0.2mm solid #000", paddingTop: "1.5mm" }}>ظلّل دائرة واحدة فقط لكل سؤال تظليلًا كاملًا بقلم رصاص أو أزرق داكن، ولا تكتب أو تطوِ الورقة قرب المربعات السوداء أو الرمز.</div>
    <div className="omr-abs" style={{ left: mm(22), top: mm(76), fontSize: "7pt" }}>صفحة {page.pageIndex + 1} من {pageCount}</div>
    {page.items.map((item) => {
      const L = item.layout;
      return <div key={`${item.partIndex}-${item.localIndex}`}>
        {(parts.length > 1 || restart) && item.localIndex % 20 === 0 && <div className="omr-abs" style={{ left: mm(L.numX - 42), top: mm(89), width: mm(48), textAlign: "center", fontSize: "8pt", fontWeight: 700, borderBottom: "0.2mm solid #000", paddingBottom: "1mm" }}>{parts[item.partIndex]?.subject}{item.localIndex > 0 ? " (تابع)" : ""} · {ranges[item.partIndex]?.total} درجة</div>}
        <div className="omr-abs" style={{ left: mm(L.numX - GRID.numW / 2), top: mm(L.y - 2.5), width: mm(GRID.numW), textAlign: "center", fontSize: "8.5pt", fontWeight: 700 }}>{item.number}</div>
        {L.bubbles.map((b, o) => {
          const filled = sheet.id === "KEY" && item.key.answer === o;
          return <div key={o} className="omr-b" style={{ left: mm(b.x - GRID.bubble / 2), top: mm(b.y - GRID.bubble / 2), width: mm(GRID.bubble), height: mm(GRID.bubble), background: filled ? "#000" : "#fff", color: filled ? "#fff" : "#555" }}>{OPTION_LABELS[o]}</div>;
        })}
      </div>;
    })}
  </SheetFrame>;
}

/** صفحة الأسئلة المقالية: نص السؤال، أسطر الكتابة، ثم خانات الدرجة (عشرات، آحاد، نصف). */
function EssaySheet({ exam, sheet, qr, page, pageCount, essayPoints, imageUrls }: { exam: Exam; sheet: Sheet; qr: string; page: EssayPage; pageCount: number; essayPoints: number; imageUrls: Record<string, string> }) {
  return <SheetFrame qr={qr} fiducials={fiducialCenters()} sheet={sheet} exam={exam} kind="essay" keyLine={`درجة المقالي: ${essayPoints}`}>
    <div className="omr-abs" style={{ left: mm(22), top: mm(56), fontSize: "7pt" }}>صفحة {page.pageIndex + 1} من {pageCount}</div>
    <div className="omr-abs" style={{ right: mm(22), left: mm(62), top: mm(56), fontSize: "7.5pt", lineHeight: 1.5 }}>اكتب إجابتك في الأسطر المخصصة. ويضع المصحح درجته بتظليل خانة العشرات ثم الآحاد، وخانة ½ للنصف.</div>
    {page.items.map((block) => (
      <div key={block.essay.id}>
        <div className="omr-abs" style={{ right: mm(22), left: mm(22), top: mm(block.textTop), height: mm(essayTextLines(block.essay) * ESSAY.textH), overflow: "hidden", fontSize: "10pt", lineHeight: `${ESSAY.textH}mm`, fontWeight: 700 }}>
          {`س${block.essay.number}. ${block.essay.text}`}<span style={{ fontWeight: 400, fontSize: "8pt" }}> ({block.essay.subject || "بدون مادة"} · {block.essay.points} درجة)</span>
        </div>
        {block.essay.image && <img className="omr-abs" src={imageUrls[block.essay.image.path]} alt={`صورة السؤال ${block.essay.number}`} width={block.essay.image.width} height={block.essay.image.height} style={{ right: mm(22), top: mm(block.imageTop), width: mm(166), height: mm(essayImageHeight(block.essay)), objectFit: 'contain', objectPosition: 'right center' }} />}
        {Array.from({ length: essayLines(block.essay) }, (_, i) => <div key={i} className="omr-abs" style={{ right: mm(22), left: mm(22), top: mm(block.linesTop + i * ESSAY.lineH), height: 0, borderTop: "0.2mm solid #888" }} />)}
        <div className="omr-abs" style={{ right: mm(22), top: mm(block.gradeTop + 1), width: mm(GRADE.label), fontSize: "7.5pt", fontWeight: 700 }}>الدرجة</div>
        {block.bubbles.map((b, i) => <div key={i} className="omr-b" style={{ left: mm(b.x - GRADE.bubble / 2), top: mm(b.y - GRADE.bubble / 2), width: mm(GRADE.bubble), height: mm(GRADE.bubble), fontSize: "5.5pt", color: "#333" }}>{b.group === "half" ? "½" : b.digit}</div>)}
      </div>
    ))}
  </SheetFrame>;
}
