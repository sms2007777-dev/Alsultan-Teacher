import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Printer, Send, Sparkles, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { normName } from "@/lib/schedule-utils";
import { useServerFn } from "@tanstack/react-start";
import { getGiftedStudents } from "@/lib/enrichment-gifted.functions";

type Doc = { id: string; created_by: string; teacher_name: string; subject: string; students: string[]; description: string; doc_date: string; created_at: string };
export function EnrichmentDocs({ isAdmin, onBack }: { isAdmin: boolean; onBack: () => void }) {
  const fetchGifted = useServerFn(getGiftedStudents);
  const [gifted, setGifted] = useState<{ name: string; cls: string; subjects: string[] }[]>([]);
  const [cls, setCls] = useState("");
  const classes = useMemo(() => [...new Set(gifted.map((g) => g.cls))], [gifted]);
  const shownGifted = gifted.filter((g) => g.cls === cls);
  useEffect(() => { fetchGifted().then(setGifted).catch(() => toast.error("تعذّر تحميل الطلاب المتميزين")); }, []);
  const subjects = useMemo(() => [...new Set(gifted.flatMap((g) => g.subjects))], [gifted]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [me, setMe] = useState<{ id: string; name: string } | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [desc, setDesc] = useState("");
  const [subject, setSubject] = useState("");
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ teacher: "", student: "", subject: "", from: "", to: "" });

  const load = async () => {
    const { data } = await supabase.from("enrichment_docs").select("*").order("doc_date", { ascending: false }).order("created_at", { ascending: false });
    setDocs((data ?? []) as Doc[]);
  };
  useEffect(() => {
    void load();
    void (async () => {
      const { data: u } = await supabase.auth.getUser(); if (!u.user) return;
      const { data: p } = await supabase.from("profiles").select("display_name").eq("user_id", u.user.id).maybeSingle();
      setMe({ id: u.user.id, name: p?.display_name || u.user.email || "" });
    })();
  }, []);
  useEffect(() => { if (!subject && subjects.length === 1) setSubject(subjects[0] ?? ""); }, [subjects, subject]);

  const send = async () => {
    if (!sel.length) { toast.error("اختر طالبًا واحدًا على الأقل"); return; };
    if (!desc.trim()) { toast.error("اكتب وصفًا مختصرًا للممارسة الإثرائية"); return; };
    if (!me) return;
    setBusy(true);
    const subj = subject || gifted.find((g) => g.name === sel[0])?.subjects[0] || "";
    const { error } = await supabase.from("enrichment_docs").insert({ created_by: me.id, teacher_name: me.name, subject: subj, students: sel, description: desc.trim() });
    setBusy(false);
    if (error) { toast.error("تعذّر الإرسال: " + error.message); return; };
    toast.success("تم الاعتماد والإرسال لمدير المدرسة ✓");
    setSel([]); setDesc(""); void load();
  };
  const del = async (id: string) => { if (!confirm("حذف هذا التوثيق؟")) return; await supabase.from("enrichment_docs").delete().eq("id", id); void load(); };

  const shown = docs.filter((d) =>
    (!f.teacher || d.teacher_name === f.teacher) && (!f.subject || d.subject === f.subject) &&
    (!f.student || d.students.some((s) => normName(s).includes(normName(f.student)))) &&
    (!f.from || d.doc_date >= f.from) && (!f.to || d.doc_date <= f.to));
  const teachers = [...new Set(docs.map((d) => d.teacher_name).filter(Boolean))];
  const docSubjects = [...new Set(docs.map((d) => d.subject).filter(Boolean))];
  const inp = "h-10 rounded-lg border border-input bg-background px-3 text-sm";
  const card = "rounded-2xl border border-border bg-card p-4 shadow-sm";

  return (
    <div className="space-y-4">
      <style>{`@media print{@page{size:A4 portrait;margin:10mm}body *{visibility:hidden!important}.enr-rep,.enr-rep *{visibility:visible!important}.enr-rep{position:absolute;inset:0;display:block!important}}.enr-rep{display:none}`}</style>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-primary">✨ التوثيق الإثرائي السريع</h1><p className="text-sm text-muted-foreground">اختر الطلاب، اكتب وصفًا مختصرًا، ثم اعتمد وأرسل.</p></div>
        <button onClick={onBack} className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 font-bold text-primary"><ArrowRight className="h-4 w-4" /> رجوع</button>
      </div>

      <section className={card}>
        <h2 className="mb-2 font-extrabold text-primary"><Sparkles className="me-1 inline h-4 w-4 text-gold" />طلابي المتميزون — نقص ≤ ٥ من مجموع جميع المواد ({gifted.length})</h2>
        {!gifted.length ? <p className="text-sm text-muted-foreground">لا يوجد طلاب درجاتهم كاملة أو ناقصة ٥ درجات كحد أقصى من مجموع جميع المواد.</p> : (<>
          <select value={cls} onChange={(e) => { setCls(e.target.value); setSel([]); }} className={`${inp} mb-3 w-full sm:w-72`}><option value="">— اختر الصف أولًا —</option>{classes.map((c) => <option key={c} value={c}>{c} ({gifted.filter((g) => g.cls === c).length})</option>)}</select>
          {cls && <><div className="mb-2 flex gap-2 text-xs"><button className="font-bold text-primary" onClick={() => setSel(shownGifted.map((g) => g.name))}>تحديد الكل</button><button className="text-muted-foreground" onClick={() => setSel([])}>إلغاء</button><span className="ms-auto">المحدد: {sel.length}</span></div>
          <div className="flex max-h-56 flex-wrap gap-2 overflow-auto">
            {shownGifted.map((g) => { const on = sel.includes(g.name); return (
              <button key={g.name} onClick={() => setSel(on ? sel.filter((x) => x !== g.name) : [...sel, g.name])} className={`rounded-full border px-3 py-1.5 text-sm font-bold transition ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"}`}>{on ? "✓ " : ""}{g.name}</button>
            ); })}
          </div></>}
          {subjects.length > 1 && <select value={subject} onChange={(e) => setSubject(e.target.value)} className={`${inp} mt-3 w-full sm:w-60`}><option value="">المادة (تلقائي)</option>{subjects.map((s) => <option key={s}>{s}</option>)}</select>}
          <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} maxLength={500} placeholder="وصف مختصر للممارسة أو النشاط الإثرائي *" className="mt-3 w-full rounded-lg border border-input bg-background p-3 text-sm" />
          <button disabled={busy} onClick={send} className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 font-bold text-primary-foreground disabled:opacity-60 sm:w-auto"><Send className="h-4 w-4" /> اعتماد وإرسال</button>
        </>)}
      </section>

      <section className={card}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="font-extrabold text-primary">{isAdmin ? "لوحة متابعة التوثيق الإثرائي" : "سجل ممارساتي المعتمدة"} ({shown.length})</h2>
          <button onClick={() => printPage()} className="ms-auto inline-flex h-9 items-center gap-1.5 rounded-lg border border-primary px-3 text-xs font-bold text-primary"><Printer className="h-3.5 w-3.5" /> طباعة التقرير</button>
        </div>
        <div className="mb-3 grid gap-2 sm:grid-cols-5">
          {isAdmin && <select value={f.teacher} onChange={(e) => setF({ ...f, teacher: e.target.value })} className={inp}><option value="">كل المعلمين</option>{teachers.map((t) => <option key={t}>{t}</option>)}</select>}
          <input value={f.student} onChange={(e) => setF({ ...f, student: e.target.value })} placeholder="اسم الطالب" className={inp} />
          <select value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} className={inp}><option value="">كل المواد</option>{docSubjects.map((t) => <option key={t}>{t}</option>)}</select>
          <input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={inp} aria-label="من تاريخ" />
          <input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={inp} aria-label="إلى تاريخ" />
        </div>
        {!shown.length ? <p className="text-center text-sm text-muted-foreground">لا توجد إدخالات.</p> : (
          <div className="space-y-2">
            {shown.map((d) => (
              <div key={d.id} className="rounded-xl border border-border bg-muted/30 p-3 text-sm">
                <div className="flex flex-wrap gap-2 text-xs font-bold text-muted-foreground"><span>📅 {d.doc_date}</span><span>👨‍🏫 {d.teacher_name}</span>{d.subject && <span>📘 {d.subject}</span>}{isAdmin && <button onClick={() => del(d.id)} className="ms-auto hover:text-destructive" aria-label="حذف"><Trash2 className="h-3.5 w-3.5" /></button>}</div>
                <p className="mt-1 font-bold text-primary">👥 {d.students.join("، ")}</p>
                <p className="mt-1">{d.description}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="enr-rep bg-background p-4" dir="rtl">
        <PrintHeader title="تقرير التوثيق الإثرائي" sub={[f.teacher, f.subject, f.from && `من ${f.from}`, f.to && `إلى ${f.to}`].filter(Boolean).join(" — ")} />
        <table className="mt-3 w-full border-collapse text-xs">
          <thead><tr className="bg-muted">{["م", "التاريخ", "المعلم", "المادة", "الطلاب", "الممارسة الإثرائية"].map((h) => <th key={h} className="border border-border p-1.5">{h}</th>)}</tr></thead>
          <tbody>{shown.map((d, i) => <tr key={d.id}><td className="border border-border p-1.5 text-center">{i + 1}</td><td className="border border-border p-1.5">{d.doc_date}</td><td className="border border-border p-1.5">{d.teacher_name}</td><td className="border border-border p-1.5">{d.subject}</td><td className="border border-border p-1.5">{d.students.join("، ")}</td><td className="border border-border p-1.5">{d.description}</td></tr>)}</tbody>
        </table>
        <p className="mt-2 text-xs">إجمالي الممارسات: {shown.length}</p>
      </div>
    </div>
  );
}
