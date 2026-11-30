import { useMemo, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, Printer, Search, Send, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { shareUrl } from "@/lib/circulars";
import { teacherDeliveryItems, type DRec, type DSt } from "@/lib/delivery-report";
import { prepareStampedDocument } from '@/lib/school-stamp';

type U = { id: string; name: string; role: string };
const ad = (n: number | string) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));
const hijri = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00")); } catch { return d; } };
const today = () => new Date().toISOString().slice(0, 10);
const LBL: Record<DSt, string> = { finished: "تم الانتهاء", delivered: "تم التسليم", not: "لم يتم", not_delivered: "لم يتم التسليم", no_students: "لا يوجد طلاب", excellent: "ممتاز", very_good: "جيد جدًا", good: "جيد" };

export function DeliveryTeacherReport({ list, users, onBack }: { list: DRec[]; users: U[]; onBack: () => void }) {
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "late">("all");
  const [sel, setSel] = useState<U | null>(null);
  const [printing, setPrinting] = useState(false);
  const [sending, setSending] = useState(false);
  const [link, setLink] = useState("");
  const docRef = useRef<HTMLDivElement>(null);

  const cards = useMemo(() => users.map((u) => ({ u, r: teacherDeliveryItems(list, u.id) })).filter((x) => x.r.items.length), [users, list]);
  const shown = cards.filter((c) => (!q.trim() || c.u.name.includes(q.trim())) && (only === "all" || c.r.remaining > 0));

  async function send() {
    if (!sel || !docRef.current) return;
    const cleanupSeal = await prepareStampedDocument(docRef.current);
    if (!cleanupSeal) return;
    setSending(true);
    try {
      const { toJpeg } = await import("html-to-image");
      const { jsPDF } = await import("jspdf");
      const el = docRef.current;
      let blob: Blob | null = null;
      for (const [ratio, qq] of [[2, 0.85], [1.5, 0.75], [1.1, 0.65]] as const) {
        const url = await toJpeg(el, { pixelRatio: ratio, quality: qq, backgroundColor: getComputedStyle(document.documentElement).getPropertyValue("--print-paper").trim() });
        const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
        const w = 186, h = Math.min(273, (el.offsetHeight / el.offsetWidth) * w);
        pdf.addImage(url, "JPEG", 12, 12, w, h, undefined, "FAST");
        blob = pdf.output("blob");
        if (blob.size < 9 * 1024 * 1024) break;
      }
      const id = crypto.randomUUID();
      const path = `${id}/${Date.now()}.pdf`;
      if (!blob) throw new Error('تعذّر تجهيز الملف');
      const { error: e1 } = await supabase.storage.from("circulars").upload(path, blob, { contentType: "application/pdf" });
      if (e1) throw e1;
      const title = `تقرير متابعة المعلم — ${sel.name}`;
      const { error: e2 } = await supabase.from("circulars").insert({ id, title, circular_date: today(), audience: "selected", file_path: path, file_name: `${title}.pdf`, attachments: [], internal_letter: false, letter_stamp: false } as never);
      if (e2) throw e2;
      const { error: e3 } = await supabase.from("circular_recipients").insert({ circular_id: id, user_id: sel.id, person_name: sel.name, person_kind: sel.role || "معلم" });
      if (e3) throw e3;
      const url = shareUrl(id);
      setLink(url);
      try { await navigator.clipboard.writeText(url); toast.success("أُرسل التقرير للمعلم ونُسخ رابطه للتوقيع بالعلم"); } catch { toast.success("أُرسل التقرير؛ الرابط ظاهر للنسخ"); }
    } catch (e) { toast.error((e as Error).message || "تعذّر إرسال التقرير"); } finally { cleanupSeal(); setSending(false); }
  }

  if (sel) {
    const r = teacherDeliveryItems(list, sel.id);
    const cell = "border border-foreground/60 p-1.5";
    const doc = (
      <div ref={docRef} data-school-stamp-target dir="rtl" className="dtr-doc mx-auto w-full max-w-[210mm] bg-background p-6 text-foreground">
        <PrintHeader title="تقرير متابعة المعلم" />
        <p className="mb-2 text-sm font-bold">المكرم المعلم / {sel.name}{sel.role ? ` — ${sel.role}` : ""} &nbsp; وفقه الله</p>
        <p className="mb-1 text-sm">السلام عليكم ورحمة الله وبركاته، وبعد:</p>
        <p className="mb-3 text-sm leading-7">مرفق لكم تقرير المتابعة الخاص بكم حتى تاريخ {hijri(today())}، آملين استكمال ما لم يتم تسليمه، شاكرين لكم جهودكم.</p>
        <table className="mb-3 w-full border-collapse text-center text-sm"><thead><tr className="bg-muted"><th className={cell}>إجمالي البنود</th><th className={cell}>المنجز</th><th className={cell}>لم يتم</th><th className={cell}>نسبة الإنجاز</th></tr></thead>
          <tbody><tr className="font-bold"><td className={cell}>{ad(r.items.length)}</td><td className={cell}>{ad(r.done)}</td><td className={cell}>{ad(r.remaining)}</td><td className={cell}>{ad(r.pct)}٪</td></tr></tbody></table>
        <table className="mb-4 w-full border-collapse text-sm"><thead><tr className="bg-muted"><th className={`${cell} w-8`}>م</th><th className={cell}>البند</th><th className={`${cell} w-32`}>تاريخ المتابعة</th><th className={`${cell} w-28`}>الحالة</th></tr></thead>
          <tbody>{r.items.map((it, i) => <tr key={i}><td className={`${cell} text-center`}>{ad(i + 1)}</td><td className={cell}>{it.title}</td><td className={`${cell} text-center text-xs`}>{hijri(it.date)}</td><td className={`${cell} text-center font-bold ${it.status === "not" || it.status === "not_delivered" ? "text-destructive" : it.status === "no_students" ? "text-muted-foreground" : "text-success"}`}>{LBL[it.status]}</td></tr>)}</tbody></table>
        <div className="grid grid-cols-2 gap-6 text-sm">
          <div className="rounded-lg border border-foreground/50 p-3"><p className="mb-2 font-extrabold">أحطت علمًا بما ورد</p><p>الاسم: {sel.name}</p><p className="mt-3">التوقيع: ..................</p><p className="mt-3">التاريخ: ..../..../....هـ</p></div>
          <div className="p-3 text-center"><p className="font-extrabold">مدير المدرسة</p><p className="mt-8">..................</p></div>
        </div>
      </div>
    );
    if (printing) return <div><style>{`@media print{@page{size:A4 portrait;margin:8mm}html,body{background:var(--print-paper)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.dtr-doc{padding:0!important}}`}</style>{doc}</div>;
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => { setSel(null); setLink(""); }} className="flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-sm font-bold"><ArrowRight className="h-4 w-4" /> كل المعلمين</button>
          <button onClick={() => { setPrinting(true); setTimeout(() => { void printPage().finally(() => setPrinting(false)); }, 300); }} className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-bold"><Printer className="h-4 w-4" /> طباعة</button>
          <button onClick={() => void send()} disabled={sending} className="flex items-center gap-2 rounded-lg bg-gold px-4 py-2 text-sm font-extrabold text-primary disabled:opacity-60">{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} إرسال كخطاب للتوقيع بالعلم</button>
        </div>
        {link && <div className="rounded-xl border border-gold bg-gold/10 p-3 text-sm"><p className="mb-1 font-bold">رابط التوقيع بالعلم (يظهر أيضًا للمعلم في التعاميم):</p><input readOnly value={link} onFocus={(e) => e.target.select()} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-left" dir="ltr" /></div>}
        <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm">{doc}</div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onBack} className="flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-sm font-bold"><ArrowRight className="h-4 w-4" /> البنود</button>
        <div className="relative flex-1"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث باسم المعلم" className="w-full rounded-lg border border-input bg-background py-2 pl-3 pr-9" /></div>
        {(["all", "late"] as const).map((k) => <button key={k} onClick={() => setOnly(k)} className={`rounded-lg border px-3 py-2 text-sm font-bold ${only === k ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{k === "all" ? "الكل" : "عليهم متبقٍ"}</button>)}
      </div>
      {!shown.length && <p className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">لا توجد بيانات</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {shown.map(({ u, r }) => (
          <button key={u.id} onClick={() => setSel(u)} className="group flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-right transition hover:-translate-y-0.5 hover:border-gold hover:shadow-md">
            <div className="relative grid h-14 w-14 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(var(--gold) ${r.pct * 3.6}deg, var(--muted) 0)` }}><span className="grid h-11 w-11 place-items-center rounded-full bg-card text-xs font-extrabold text-primary">{ad(r.pct)}٪</span></div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-extrabold">{u.name}</p>
              <p className="text-xs text-muted-foreground">{u.role || "—"}</p>
              <p className="mt-1 flex gap-3 text-xs font-bold"><span className="flex items-center gap-1 text-success"><CheckCircle2 className="h-3.5 w-3.5" />{ad(r.done)} منجز</span><span className="flex items-center gap-1 text-destructive"><XCircle className="h-3.5 w-3.5" />{ad(r.remaining)} لم يتم</span></p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
