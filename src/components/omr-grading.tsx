import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { FileText, Lock, Pencil, Plus, Printer, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { printPage } from "@/lib/print";
import { FIDUCIAL, GRID, OPTION_LABELS, PAGE, QR, blankKey, fiducialCenters, keyMissing, keyTotal, questionLayout, resizeKey, sheetCode, type KeyItem, type QuestionCount } from "@/lib/omr-layout";

type Exam = { id: string; title: string; subject: string; grade: string; section: string; teacher_id: string | null; teacher_name: string; academic_year: string; question_count: number; option_count: number; answer_key: KeyItem[]; locked: boolean };
type Student = { id: string; name: string; grade: string; section: string };
type Teacher = { id: string; name: string };
const card = "rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5";
const inp = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const empty = (): Omit<Exam, "id"> => ({ title: "", subject: "", grade: "", section: "", teacher_id: null, teacher_name: "", academic_year: "1448", question_count: 20, option_count: 4, answer_key: blankKey(20), locked: false });

function splitGrade(label: string) { const [g, s] = label.split("/").map((x) => x.trim()); return { grade: g ?? "", section: s ?? "" }; }

export function OmrGrading({ teachers }: { teachers: Teacher[] }) {
  const [exams, setExams] = useState<Exam[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [edit, setEdit] = useState<(Omit<Exam, "id"> & { id?: string }) | null>(null);
  const [print, setPrint] = useState<{ exam: Exam; mode: "key" | "students" } | null>(null);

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

  const grades = useMemo(() => [...new Set(students.map((s) => s.grade).filter(Boolean))], [students]);
  const sections = (g: string) => [...new Set(students.filter((s) => s.grade === g).map((s) => s.section).filter(Boolean))].sort();

  async function save() {
    if (!edit) return;
    if (!edit.title.trim() || !edit.subject.trim() || !edit.grade) { toast.error("أكمل عنوان الاختبار والمادة والصف."); return; }
    const missing = keyMissing(edit.answer_key, edit.option_count);
    const { id, ...row } = edit;
    const payload = { ...row, answer_key: edit.answer_key, updated_at: new Date().toISOString() };
    const res = id ? await supabase.from("omr_exams").update(payload).eq("id", id).eq("locked", false) : await supabase.from("omr_exams").insert(payload);
    if (res.error) { toast.error("تعذر حفظ الاختبار."); return; }
    toast.success(missing.length ? `حُفظ الاختبار، وبقيت أسئلة بلا إجابة: ${missing.slice(0, 8).join("، ")}${missing.length > 8 ? "…" : ""}` : "حُفظ الاختبار ونموذج الإجابة.");
    setEdit(null); void load();
  }
  async function remove(e: Exam) {
    if (!confirm(`حذف اختبار «${e.title}»؟`)) return;
    const { error } = await supabase.from("omr_exams").delete().eq("id", e.id).eq("locked", false);
    if (error) toast.error("تعذر الحذف."); else void load();
  }
  async function lock(e: Exam) {
    if (keyMissing(e.answer_key, e.option_count).length) { toast.error("أكمل نموذج الإجابة قبل قفله."); return; }
    if (!confirm("قفل نموذج الإجابة لبدء التصحيح؟ لن يمكن تعديله بعد ذلك.")) return;
    const { error } = await supabase.from("omr_exams").update({ locked: true }).eq("id", e.id);
    if (error) toast.error("تعذر القفل."); else void load();
  }
  function startPrint(exam: Exam, mode: "key" | "students") {
    if (mode === "key" && keyMissing(exam.answer_key, exam.option_count).length) { toast.error("أكمل نموذج الإجابة أولًا."); return; }
    if (mode === "students" && !rosterOf(exam).length) { toast.error("لا يوجد طلاب مسجلون لهذا الصف والفصل في مركز التواصل."); return; }
    setPrint({ exam, mode });
  }
  const rosterOf = (e: Exam) => students.filter((s) => s.grade === e.grade && (!e.section || s.section === e.section)).sort((a, b) => a.section.localeCompare(b.section, "ar") || a.name.localeCompare(b.name, "ar"));

  if (edit) return <ExamEditor value={edit} onChange={setEdit} onSave={save} onCancel={() => setEdit(null)} teachers={teachers} grades={grades} sections={sections} />;

  return (
    <section className="space-y-4">
      <div className={`${card} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3`}>
        <div className="min-w-0"><h2 className="font-display text-lg font-bold">التصحيح الآلي</h2><p className="text-sm text-muted-foreground">المرحلة الأولى: إنشاء الاختبار ونموذج الإجابة وطباعة أوراق التظليل. التصحيح بالجوال والسكانر في المرحلة التالية.</p></div>
        <Button onClick={() => setEdit(empty())}><Plus className="h-4 w-4" /> اختبار جديد</Button>
      </div>
      {!exams.length && <p className={`${card} text-center text-sm text-muted-foreground`}>لا توجد اختبارات بعد.</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {exams.map((e) => {
          const missing = keyMissing(e.answer_key, e.option_count).length;
          return (
            <article key={e.id} className={card}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <div className="min-w-0"><h3 className="truncate font-bold">{e.title}</h3><p className="text-sm text-muted-foreground">{e.subject} · {e.grade}{e.section ? ` / ${e.section}` : " (كل الفصول)"}{e.teacher_name ? ` · ${e.teacher_name}` : ""}</p></div>
                {e.locked ? <span className="h-fit rounded-full bg-primary/10 px-2 py-1 text-xs text-primary"><Lock className="inline h-3 w-3" /> مقفل للتصحيح</span> : missing ? <span className="h-fit rounded-full bg-destructive/10 px-2 py-1 text-xs text-destructive">ناقص {missing}</span> : <span className="h-fit rounded-full bg-emerald-500/10 px-2 py-1 text-xs text-emerald-700">مكتمل</span>}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{e.question_count} سؤالًا · {e.option_count} خيارات · الدرجة الكلية {keyTotal(e.answer_key)} · طلاب الورق {rosterOf(e).length}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {!e.locked && <Button size="sm" variant="outline" onClick={() => setEdit({ ...e })}><Pencil className="h-4 w-4" /> تعديل</Button>}
                <Button size="sm" variant="outline" onClick={() => startPrint(e, "key")}><FileText className="h-4 w-4" /> نموذج المعلم</Button>
                <Button size="sm" variant="outline" onClick={() => startPrint(e, "students")}><Printer className="h-4 w-4" /> أوراق الطلاب</Button>
                {!e.locked && <Button size="sm" variant="outline" onClick={() => lock(e)}><Lock className="h-4 w-4" /> قفل للتصحيح</Button>}
                {!e.locked && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => remove(e)}><Trash2 className="h-4 w-4" /></Button>}
              </div>
            </article>
          );
        })}
      </div>
      {print && <SheetsPrint exam={print.exam} mode={print.mode} students={rosterOf(print.exam)} onDone={() => setPrint(null)} />}
    </section>
  );
}

function ExamEditor({ value: v, onChange, onSave, onCancel, teachers, grades, sections }: { value: Omit<Exam, "id"> & { id?: string }; onChange: (v: Omit<Exam, "id"> & { id?: string }) => void; onSave: () => void; onCancel: () => void; teachers: Teacher[]; grades: string[]; sections: (g: string) => string[] }) {
  const set = (p: Partial<Exam>) => onChange({ ...v, ...p });
  const setItem = (i: number, p: Partial<KeyItem>) => set({ answer_key: v.answer_key.map((k, j) => (j === i ? { ...k, ...p } : k)) });
  const missing = keyMissing(v.answer_key, v.option_count);
  return (
    <section className="space-y-4">
      <div className={`${card} grid gap-3 sm:grid-cols-2 lg:grid-cols-3`}>
        <label className="text-sm">عنوان الاختبار<input className={inp} value={v.title} onChange={(e) => set({ title: e.target.value })} placeholder="اختبار الفترة الأولى" /></label>
        <label className="text-sm">المادة<input className={inp} value={v.subject} onChange={(e) => set({ subject: e.target.value })} /></label>
        <label className="text-sm">المعلم<select className={inp} value={v.teacher_id ?? ""} onChange={(e) => { const t = teachers.find((x) => x.id === e.target.value); set({ teacher_id: t?.id ?? null, teacher_name: t?.name ?? "" }); }}><option value="">—</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label className="text-sm">الصف<select className={inp} value={v.grade} onChange={(e) => set({ grade: e.target.value, section: "" })}><option value="">اختر</option>{grades.map((g) => <option key={g}>{g}</option>)}</select></label>
        <label className="text-sm">الفصل<select className={inp} value={v.section} onChange={(e) => set({ section: e.target.value })}><option value="">كل الفصول</option>{sections(v.grade).map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="text-sm">العام الدراسي<input className={inp} value={v.academic_year} onChange={(e) => set({ academic_year: e.target.value })} /></label>
        <label className="text-sm">عدد الأسئلة<select className={inp} value={v.question_count} onChange={(e) => { const n = Number(e.target.value) as QuestionCount; set({ question_count: n, answer_key: resizeKey(v.answer_key, n) }); }}>{[20, 40, 60].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="text-sm">عدد الخيارات<select className={inp} value={v.option_count} onChange={(e) => { const n = Number(e.target.value); set({ option_count: n, answer_key: v.answer_key.map((k) => (k.answer !== null && k.answer >= n ? { ...k, answer: null } : k)) }); }}>{[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} ({OPTION_LABELS.slice(0, n).join(" ")})</option>)}</select></label>
        <label className="text-sm">درجة موحدة لكل الأسئلة<input type="number" min={0.25} step={0.25} className={inp} placeholder="تطبيق على الجميع" onChange={(e) => { const p = Number(e.target.value); if (p > 0) set({ answer_key: v.answer_key.map((k) => ({ ...k, points: p })) }); }} /></label>
      </div>
      <div className={card}>
        <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><h3 className="font-bold">نموذج الإجابة</h3><span className="text-sm text-muted-foreground">الدرجة الكلية {keyTotal(v.answer_key)}{missing.length ? ` · ناقص ${missing.length}` : ""}</span></div>
        <div className="space-y-2">
          {v.answer_key.map((k, i) => (
            <div key={i} className="grid gap-2 rounded-xl border border-border p-2 sm:grid-cols-[2.5rem_auto_5rem_minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
              <span className="font-bold text-primary">{i + 1}</span>
              <div className="flex gap-1" dir="ltr">{OPTION_LABELS.slice(0, v.option_count).map((l, o) => (
                <button key={l} type="button" aria-label={`السؤال ${i + 1} الخيار ${l}`} onClick={() => setItem(i, { answer: o })} className={`h-9 w-9 rounded-full border text-sm font-bold ${k.answer === o ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{l}</button>
              ))}</div>
              <input type="number" min={0.25} step={0.25} className={inp} aria-label="الدرجة" value={k.points} onChange={(e) => setItem(i, { points: Number(e.target.value) })} />
              <input className={inp} placeholder="المهارة" value={k.skill} onChange={(e) => setItem(i, { skill: e.target.value })} />
              <input className={inp} placeholder="ناتج التعلم" value={k.outcome} onChange={(e) => setItem(i, { outcome: e.target.value })} />
            </div>
          ))}
        </div>
      </div>
      <div className="sticky bottom-3 flex gap-2"><Button onClick={onSave}><Save className="h-4 w-4" /> حفظ</Button><Button variant="outline" onClick={onCancel}><X className="h-4 w-4" /> إلغاء</Button></div>
    </section>
  );
}

const mm = (n: number) => `${n}mm`;
function SheetsPrint({ exam, mode, students, onDone }: { exam: Exam; mode: "key" | "students"; students: Student[]; onDone: () => void }) {
  const sheets = useMemo(() => (mode === "key" ? [{ id: "KEY" as const, name: "نموذج إجابة المعلم", grade: exam.grade, section: exam.section }] : students), [mode, students, exam]);
  const [qrs, setQrs] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    void Promise.all(sheets.map(async (s) => [s.id, await QRCode.toDataURL(sheetCode(exam.id, s.id), { margin: 0, width: 300, errorCorrectionLevel: "M" })] as const)).then((p) => setQrs(Object.fromEntries(p)));
  }, [sheets, exam.id]);
  useEffect(() => {
    if (!qrs) return;
    void (async () => { await document.fonts.ready; await new Promise((r) => requestAnimationFrame(() => r(null))); await printPage(); onDone(); })();
  }, [qrs]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = exam.question_count as QuestionCount;
  return (
    <div className="omr-print" aria-hidden>
      <style>{`.omr-print{position:fixed;left:-10000px;top:0}
@page omr{size:A4 portrait;margin:0}
@media print{body *{visibility:hidden!important}.omr-print,.omr-print *{visibility:visible!important}.omr-print{position:absolute;left:0;top:0}.omr-sheet{page:omr;break-after:page}.omr-sheet:last-child{break-after:auto}}
.omr-sheet{position:relative;width:${PAGE.w}mm;height:${PAGE.h}mm;background:#fff;color:#000;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-family:inherit}
.omr-abs{position:absolute}.omr-b{position:absolute;border:0.35mm solid #000;border-radius:50%;display:grid;place-items:center;font-size:6.5pt;font-weight:600;line-height:1}`}</style>
      {qrs && sheets.map((s) => (
        <div key={s.id} className="omr-sheet" dir="rtl">
          {fiducialCenters().map((c, i) => <div key={i} className="omr-abs" style={{ left: mm(c.x - FIDUCIAL.size / 2), top: mm(c.y - FIDUCIAL.size / 2), width: mm(FIDUCIAL.size), height: mm(FIDUCIAL.size), background: "#000" }} />)}
          <img className="omr-abs" src={qrs[s.id]} alt="" style={{ left: mm(QR.x), top: mm(QR.y), width: mm(QR.size), height: mm(QR.size) }} />
          <div className="omr-abs" style={{ right: mm(22), top: mm(22), width: mm(130), fontSize: "10pt", lineHeight: 1.7 }}>
            <div style={{ fontSize: "13pt", fontWeight: 700 }}>{exam.title}{s.id === "KEY" ? " — نموذج الإجابة" : ""}</div>
            <div>المادة: {exam.subject} · العام الدراسي {exam.academic_year}هـ</div>
            <div>الصف: {s.grade}{s.section ? ` / ${s.section}` : ""}{exam.teacher_name ? ` · المعلم: ${exam.teacher_name}` : ""}</div>
            <div style={{ fontWeight: 700 }}>{s.id === "KEY" ? `الدرجة الكلية: ${keyTotal(exam.answer_key)}` : `اسم الطالب: ${s.name}`}</div>
          </div>
          <div className="omr-abs" style={{ right: mm(22), left: mm(22), top: mm(80), fontSize: "8pt", borderTop: "0.2mm solid #000", paddingTop: "1.5mm" }}>ظلّل دائرة واحدة فقط لكل سؤال تظليلًا كاملًا بقلم رصاص أو أزرق داكن، ولا تكتب أو تطوِ الورقة قرب المربعات السوداء أو الرمز.</div>
          {Array.from({ length: count }, (_, q) => {
            const L = questionLayout(q, count, exam.option_count);
            return (
              <div key={q}>
                <div className="omr-abs" style={{ left: mm(L.numX - GRID.numW / 2), top: mm(L.y - 2.5), width: mm(GRID.numW), textAlign: "center", fontSize: "8.5pt", fontWeight: 700 }}>{q + 1}</div>
                {L.bubbles.map((b, o) => {
                  const filled = s.id === "KEY" && exam.answer_key[q]?.answer === o;
                  return <div key={o} className="omr-b" style={{ left: mm(b.x - GRID.bubble / 2), top: mm(b.y - GRID.bubble / 2), width: mm(GRID.bubble), height: mm(GRID.bubble), background: filled ? "#000" : "#fff", color: filled ? "#fff" : "#555" }}>{OPTION_LABELS[o]}</div>;
                })}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
