import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, CheckCircle2, Copy, FileText, Loader2, Pencil, Printer, Search, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PrintHeader } from "@/components/print-header";
import { supabase } from "@/integrations/supabase/client";
import { getCircularRecipients } from "@/lib/circular-recipients.functions";
import { annualTraining, type AnnualProgram, type AnnualTeacher } from "@/lib/pd-annual-report";
import { ar, arDigits } from "@/lib/schedule-utils";
import { shareUrl } from "@/lib/circulars";
import { printPage } from "@/lib/print";
import { prepareStampedDocument } from '@/lib/school-stamp';

const num = (n: number) => ar(Number(n.toFixed(1)));
const date = (s: string | null) => s ? new Date(`${s}T12:00:00`).toLocaleDateString("ar-SA-u-ca-islamic-umalqura") : "غير مسجل";

export function PdAnnualReport({ teachers, programs, principal }: { teachers: AnnualTeacher[]; programs: AnnualProgram[]; principal: string }) {
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [teacher, setTeacher] = useState<AnnualTeacher | null>(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, { body: string; closing: string }>>({});
  const root = useRef<HTMLDivElement>(null);
  const recipients = useServerFn(getCircularRecipients);
  const years = [...new Set([currentYear, ...programs.map((p) => p.year)])].sort((a, b) => b - a);
  const rows = useMemo(() => teachers.map((t) => ({ teacher: t, report: annualTraining(programs, t.id, year) })), [teachers, programs, year]);
  const shown = rows.filter((r) => r.teacher.full_name.includes(q.trim()) && (filter === "all" || (filter === "done" ? r.report.done : !r.report.done)));
  const report = teacher ? annualTraining(programs, teacher.id, year) : null;
  const draftKey = `${teacher?.id ?? ""}:${year}`;
  const letter = drafts[draftKey] ?? {
    body: report ? `السلام عليكم ورحمة الله وبركاته، وبعد:\n\nنرفق لكم تقرير إنجازكم في النمو المهني للسنة الميلادية ${arDigits(String(year))} م، وفق البرامج المسجلة في المنصة حتى تاريخ ${date(new Date().toISOString().slice(0, 10))}.\n\n${report.done ? `أكملتم المتطلب السنوي البالغ ٢٥ ساعة تدريبية، بإجمالي ${num(report.hours)} ساعة. نشكر لكم حرصكم على تطوير قدراتكم المهنية، ونثمّن جهودكم وأثرها في تحسين تعلم الطلاب.` : `بلغ إنجازكم ${num(report.hours)} ساعة تدريبية من المتطلب السنوي البالغ ٢٥ ساعة، وتبقى ${num(report.remaining)} ساعة لاستكماله. نأمل المبادرة باستكمال الساعات وتوثيق البرامج، وثقتنا بكم كبيرة في مواصلة التطوير وتحقيق المتطلب.`}\n\nالنمو المهني متطلب أساسي لتطوير الممارسات التعليمية، ويُعد من عناصر الأداء الوظيفي؛ لما له من أثر في رفع جودة التعليم وتحسين نواتج التعلم.` : "",
    closing: "شكرًا لعطائكم، فكل خطوة في تطويركم المهني تنعكس أثرًا إيجابيًا على طلابكم ومدرستكم. وتقبلوا خالص التقدير.",
  };
  function updateLetter(field: "body" | "closing", value: string) {
    setDrafts((previous) => ({ ...previous, [draftKey]: { ...letter, [field]: value } }));
    setLink("");
  }

  async function prepare() {
    await document.fonts.ready;
    const el = root.current;
    if (!el) throw new Error("تعذّر تجهيز التقرير");
    await Promise.all(Array.from(el.querySelectorAll("img")).map((img) => img.decode().catch(() => undefined)));
    return el;
  }
  async function print() {
    setBusy(true);
    try { await prepare(); await printPage(); } catch { toast.error("تعذّر تجهيز الطباعة"); }
    finally { setBusy(false); }
  }
  async function send() {
    if (!teacher?.user_id || busy) return;
    const stampTarget = root.current?.querySelector<HTMLElement>('[data-school-stamp-target]');
    if (!stampTarget) return;
    const cleanupSeal = await prepareStampedDocument(stampTarget);
    if (!cleanupSeal) return;
    setBusy(true);
    const id = crypto.randomUUID();
    const path = `${id}/annual-training.pdf`;
    let uploaded = false, created = false;
    try {
      const people = await recipients();
      const person = people.find((p) => p.user_id === teacher.user_id);
      if (!person) throw new Error("لا يوجد حساب مرتبط بهذا المعلم يمكن إرسال الخطاب إليه");
      const el = await prepare();
      const { toJpeg } = await import("html-to-image");
      const { jsPDF } = await import("jspdf");
      el.classList.add("pd-letter-export");
      let blob: Blob | null = null;
      try {
        for (const [pixelRatio, quality] of [[1.8, 0.8], [1.2, 0.65]] as const) {
          const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
          const pages = Array.from(el.querySelectorAll<HTMLElement>(".pd-letter-page"));
          for (let i = 0; i < pages.length; i++) {
            const page = pages[i];
            if (!page) continue;
            if (i) pdf.addPage();
            const image = await toJpeg(page, { pixelRatio, quality });
            pdf.addImage(image, "JPEG", 10, 10, 190, 277, undefined, "FAST");
          }
          blob = pdf.output("blob");
          if (blob.size <= 10 * 1024 * 1024) break;
        }
      } finally { el.classList.remove("pd-letter-export"); }
      if (!blob || blob.size > 10 * 1024 * 1024) throw new Error("حجم التقرير كبير؛ تعذّر إرساله ضمن الحد المسموح");
      const upload = await supabase.storage.from("circulars").upload(path, blob, { contentType: "application/pdf" });
      if (upload.error) throw new Error("تعذّر رفع ملف التقرير");
      uploaded = true;
      const title = `تقرير النمو المهني السنوي — ${teacher.full_name} — ${year}`;
      const saved = await supabase.from("circulars").insert({ id, title, circular_date: new Date().toISOString().slice(0, 10), audience: "selected", file_path: path, file_name: `${title}.pdf`, attachments: [], internal_letter: false, letter_stamp: false });
      if (saved.error) throw new Error("تعذّر حفظ خطاب التقرير");
      created = true;
      const sent = await supabase.from("circular_recipients").insert({ circular_id: id, user_id: person.user_id, person_name: teacher.full_name, person_kind: "معلم" });
      if (sent.error) throw new Error("تعذّر إرسال الخطاب للمعلم");
      setLink(shareUrl(id));
      toast.success("أُرسل الخطاب للمعلم في التعاميم للتوقيع بالعلم");
    } catch (error) {
      let cleanupFailed = false;
      if (created) { const cleanup = await supabase.from("circulars").delete().eq("id", id); cleanupFailed = Boolean(cleanup.error); }
      if (uploaded && !cleanupFailed) { const cleanup = await supabase.storage.from("circulars").remove([path]); cleanupFailed = Boolean(cleanup.error); }
      toast.error(`${error instanceof Error ? error.message : "تعذّر إرسال التقرير"}${cleanupFailed ? "؛ بقي ملف غير مرسل يحتاج مراجعة في التعاميم" : ""}`);
    } finally { cleanupSeal(); setBusy(false); }
  }

  const modal = teacher && report ? (() => {
    const chunks = report.items.length ? Array.from({ length: Math.ceil(report.items.length / 8) }, (_, i) => report.items.slice(i * 8, i * 8 + 8)) : [[]];
    const cell = "border border-border p-2 text-center";
    return createPortal(<div className="pd-letter-host fixed inset-0 z-[100] overflow-y-auto bg-background" dir="rtl" role="dialog" aria-modal="true" aria-label="تقرير النمو المهني السنوي">
      <style>{`
        .pd-letter-page{box-sizing:border-box;width:190mm;height:277mm;padding:6mm;margin:0 auto 16px;font-size:12px;line-height:1.8;overflow-wrap:anywhere}
        .pd-letter-page .ph-title{font-size:15pt}.pd-letter-page .ph-logo{height:80px}
        .pd-letter-export .ph-hint{display:none}.pd-letter-export .ph-in{background:transparent;border:none}
        @media(max-width:760px){.pd-letter-page{zoom:.65}}@media(max-width:500px){.pd-letter-page{zoom:.45}}@media(max-width:360px){.pd-letter-page{zoom:.38}}
        @media print{@page{size:A4 portrait;margin:10mm}body>*:not(.pd-letter-host){display:none!important}.pd-letter-host{position:static!important;overflow:visible!important}.pd-letter-controls{display:none!important}.pd-letter-pages{padding:0!important}.pd-letter-page{zoom:1!important;margin:0!important;break-after:page;box-shadow:none!important;border:0!important}.pd-letter-page:last-child{break-after:auto} .pd-letter-page tr{break-inside:avoid}}
      `}</style>
      <div className="pd-letter-controls sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-border bg-background p-3">
        <Button variant="outline" disabled={busy} onClick={() => { setTeacher(null); setLink(""); }}><ArrowRight />رجوع</Button>
        <Button variant={editing ? "default" : "outline"} disabled={busy} onClick={() => setEditing(!editing)}><Pencil />{editing ? "معاينة الخطاب" : "تعديل النص"}</Button>
        <Button variant="outline" disabled={busy} onClick={() => void print()}><Printer />طباعة / حفظ PDF</Button>
        <Button disabled={busy || !teacher.user_id || Boolean(link)} onClick={() => void send()}>{busy ? <Loader2 className="animate-spin" /> : <Send />}إرسال للتوقيع بالعلم</Button>
        {!teacher.user_id && <span className="text-sm text-muted-foreground">لا يوجد حساب مرتبط؛ الطباعة متاحة</span>}
        {link && <div className="flex w-full min-w-0 items-center gap-2"><input aria-label="رابط التوقيع بالعلم" readOnly value={link} dir="ltr" className="min-w-0 flex-1 rounded-lg border border-input bg-background p-2 text-sm" /><Button size="icon" variant="outline" aria-label="نسخ رابط التقرير" onClick={() => void navigator.clipboard.writeText(link).then(() => toast.success("نُسخ الرابط"), () => toast.error("انسخ الرابط من الحقل"))}><Copy /></Button></div>}
      </div>
      {editing && <div className="pd-letter-controls mx-auto max-w-3xl space-y-4 border-b border-border p-4">
        <div className="space-y-2"><label htmlFor="pd-letter-body" className="text-sm font-bold">نص الخطاب</label><Textarea id="pd-letter-body" value={letter.body} disabled={busy} onChange={(e) => updateLetter("body", e.target.value)} rows={12} /></div>
        <div className="space-y-2"><label htmlFor="pd-letter-closing" className="text-sm font-bold">خاتمة الخطاب</label><Textarea id="pd-letter-closing" value={letter.closing} disabled={busy} onChange={(e) => updateLetter("closing", e.target.value)} rows={3} /></div>
      </div>}
      <div ref={root} className="pd-letter-pages px-2 py-6">
        {chunks.map((items, page) => <article key={page} data-school-stamp-target={page === chunks.length - 1 ? '' : undefined} className="pd-letter-page border border-border bg-card text-foreground shadow-sm">
          <PrintHeader title="تقرير النمو المهني السنوي" sub={`السنة الميلادية ${arDigits(String(year))} م${chunks.length > 1 ? ` · صفحة ${ar(page + 1)} من ${ar(chunks.length)}` : ""}`} />
          <p className="mb-2 font-bold">المكرم المعلم / {teacher.full_name} — وفقه الله</p>
          {page === 0 && <>
            <p className="my-2 whitespace-pre-wrap">{letter.body}</p>
            <div className="my-3 grid grid-cols-4 border border-border text-center">{[["المطلوب", report.target], ["المنجز", report.hours], ["المتبقي", report.remaining], ["نسبة الإنجاز", report.pct]].map(([label, value]) => <div key={String(label)} className="p-2"><p className="text-muted-foreground">{label}</p><b>{num(Number(value))}{label === "نسبة الإنجاز" ? "٪" : " ساعة"}</b></div>)}</div>
          </>}
          <h3 className="mb-2 font-bold">{page ? "تابع البرامج التدريبية المسجلة" : "البرامج التدريبية المسجلة"}</h3>
          <table className="w-full table-fixed border-collapse text-xs"><thead><tr className="bg-muted"><th className={`${cell} w-8`}>م</th><th className={`${cell} w-[35%]`}>البرنامج</th><th className={cell}>الجهة المنفذة</th><th className={`${cell} w-[20%]`}>تاريخ البداية</th><th className={`${cell} w-[14%]`}>الساعات</th></tr></thead>
            <tbody>{items.length ? items.map((p, i) => <tr key={p.id}><td className={cell}>{ar(page * 8 + i + 1)}</td><td className={cell}>{p.name}</td><td className={cell}>{p.provider || "غير مسجلة"}</td><td className={cell}>{date(p.date_from)}</td><td className={cell}>{num(Number(p.duration) * (p.duration_unit === "days" ? 5 : 1))}</td></tr>) : <tr><td colSpan={5} className={cell}>لا توجد برامج تدريبية مسجلة لهذا العام.</td></tr>}</tbody>
          </table>
          {page === chunks.length - 1 && <><p className="my-4 whitespace-pre-wrap">{letter.closing}</p>
            <div className="grid grid-cols-2 gap-8"><div><b>أحطت علمًا بما ورد في التقرير</b><p>الاسم: {teacher.full_name}</p><p className="mt-3">التوقيع: ........................</p><p className="mt-3">التاريخ: ..../..../....هـ</p></div><div className="text-center"><b>مدير المدرسة</b><p>{principal || "........................"}</p><p className="mt-5">التوقيع: ........................</p></div></div></>}
        </article>)}
      </div>
    </div>, document.body);
  })() : null;

  return <section className="space-y-4 border-y border-border py-5">
    <div className="flex flex-wrap items-center gap-3"><FileText className="h-6 w-6 text-gold" /><h2 className="font-display text-xl">تقارير النمو المهني السنوية</h2><label className="ms-auto flex items-center gap-2 text-sm">السنة الميلادية<select aria-label="سنة التقرير السنوي" value={year} onChange={(e) => setYear(Number(e.target.value))} className="rounded-lg border border-input bg-background p-2">{years.map((y) => <option key={y} value={y}>{arDigits(String(y))} م</option>)}</select></label></div>
    <div className="flex flex-wrap gap-2"><div className="relative min-w-0 flex-1"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><input aria-label="بحث تقارير المعلمين" placeholder="ابحث باسم المعلم" value={q} onChange={(e) => setQ(e.target.value)} className="w-full rounded-lg border border-input bg-background p-2 pr-9" /></div>{[["all", "الجميع"], ["done", "أكمل المتطلب"], ["not", "لم يكمل"]].map(([key, label]) => <Button key={key} variant={filter === key ? "default" : "outline"} onClick={() => setFilter(key ?? "all")}>{label}</Button>)}</div>
    <div className="grid gap-3 sm:grid-cols-2">{shown.map(({ teacher: t, report: r }) => <div key={t.id} className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-4"><div className="flex items-start gap-2"><h3 className="min-w-0 flex-1 break-words font-bold">{t.full_name}</h3>{r.done && <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />}</div><p className={`text-sm ${r.done ? "text-success" : "text-muted-foreground"}`}>{r.done ? "أكمل المتطلب السنوي" : "لم يكتمل المتطلب السنوي"} · {num(r.hours)} / ٢٥ ساعة</p><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground">المتبقي: {num(r.remaining)} ساعة</span><Button size="sm" variant="outline" onClick={() => { setTeacher(t); setLink(""); }}><FileText />عرض الخطاب</Button></div></div>)}</div>
    {!shown.length && <p className="text-sm text-muted-foreground">لا توجد أسماء مطابقة.</p>}{modal}
  </section>;
}