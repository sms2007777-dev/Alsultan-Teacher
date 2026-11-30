import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Copy, FileText, Pencil, Plus, Printer, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { hijri } from "@/lib/accountability";
import { printPage } from "@/lib/print";
import { Button } from "@/components/ui/button";
import { shareUrl } from "@/lib/circulars";
import { prepareStampedDocument } from '@/lib/school-stamp';

type Letter = {
  id: string; letter_no: string; letter_date: string; subject: string; recipient: string; body: string;
  signers: string; deputy_name: string; deputy_title: string;
};
type Signer = "principal" | "deputy" | "both";
const today = () => new Date().toISOString().slice(0, 10);
const blank = (): Partial<Letter> => ({ letter_no: "", letter_date: today(), subject: "", recipient: "", body: "", signers: "principal", deputy_name: "", deputy_title: "وكيل المدرسة" });

export function CircularLetters({ onSend, sharedIds = [] }: { onSend?: (file: File, title: string, date: string, letterId: string) => void; sharedIds?: string[] }) {
  const docRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  function fitLetter() {
    const sheet = docRef.current, content = contentRef.current;
    if (!sheet || !content) return;
    content.style.removeProperty("zoom");
    sheet.classList.remove("letter-compact");
    const available = sheet.clientHeight - 2 * (4 * 96 / 25.4);
    if (content.getBoundingClientRect().height > available) sheet.classList.add("letter-compact");
    const height = content.getBoundingClientRect().height;
    if (height > available) content.style.setProperty("zoom", String((available - 2) / height));
  }
  const [sending, setSending] = useState(false);
  const [preparingLink, setPreparingLink] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  async function copyLink(l: Letter) {
    const url = shareUrl(l.id);
    setLink(url);
    try { await navigator.clipboard.writeText(url); toast.success("تم نسخ رابط الخطاب"); }
    catch { toast.error("تعذّر النسخ التلقائي؛ انسخ الرابط من الخانة الظاهرة"); }
  }
  async function send(l: Letter) {
    if (!docRef.current || !onSend) return;
    const stampTarget = contentRef.current;
    if (!stampTarget) return;
    const cleanupSeal = await prepareStampedDocument(stampTarget);
    if (!cleanupSeal) return;
    setSending(true);
    // ختم «تعميم داخلي» بالأحمر — يظهر على الملف المرسل إلى التعاميم فقط
    const stamp = document.createElement("div");
    stamp.setAttribute("dir", "rtl");
    stamp.textContent = "تعميم داخلي";
    stamp.style.cssText = "margin:0 auto 10px;width:max-content;box-sizing:border-box;border:2.5px double var(--destructive);border-radius:10px;color:var(--destructive);font-weight:800;font-size:15px;letter-spacing:.5px;padding:3px 26px;white-space:nowrap";
    try {
      contentRef.current?.prepend(stamp);
      fitLetter();
      const { toPng } = await import("html-to-image");
      const { jsPDF } = await import("jspdf");
      const el = docRef.current;
      const { toJpeg } = await import("html-to-image");
      const w = 186, h = Math.min(273, (el.offsetHeight / el.offsetWidth) * w);
      let blob: Blob | null = null;
      // JPEG مضغوط بدل PNG الثقيل؛ يخفّض الدقة تدريجيًا حتى يكون أقل من ١٠ ميجا
      for (const [ratio, q] of [[2, 0.9], [1.6, 0.8], [1.2, 0.7]] as const) {
        const url = await toJpeg(el, { pixelRatio: ratio, quality: q, backgroundColor: getComputedStyle(document.documentElement).getPropertyValue("--print-paper").trim() });
        const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
        pdf.addImage(url, "JPEG", 12, 12, w, h, undefined, "FAST");
        blob = pdf.output("blob");
        if (blob.size < 9 * 1024 * 1024) break;
      }
      void toPng;
      if (!blob) throw new Error('تعذّر تجهيز الملف');
      const file = new File([blob], `خطاب-${l.letter_no || l.id.slice(0, 6)}.pdf`, { type: "application/pdf" });
      setPrinting(null); onSend(file, l.subject, l.letter_date, l.id);
    } catch { toast.error("تعذّر تجهيز الخطاب للإرسال"); } finally { cleanupSeal(); stamp.remove(); fitLetter(); setSending(false); }
  }
  const [list, setList] = useState<Letter[]>([]);
  const [principal, setPrincipal] = useState("");
  const [deputies, setDeputies] = useState<{ name: string; title: string }[]>([]);
  const [edit, setEdit] = useState<Partial<Letter> | null>(null);
  const [printing, setPrinting] = useState<Letter | null>(null);
  useEffect(() => {
    if (!printing) return;
    let cancelled = false;
    const ready = async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(docRef.current?.querySelectorAll("img") ?? []).map((img) => img.decode().catch(() => undefined)));
      if (!cancelled) fitLetter();
    };
    void ready();
    const observer = new ResizeObserver(() => fitLetter());
    if (contentRef.current) observer.observe(contentRef.current);
    window.addEventListener("beforeprint", fitLetter);
    window.addEventListener('school-stamp-ready', fitLetter);
    return () => { cancelled = true; observer.disconnect(); window.removeEventListener("beforeprint", fitLetter); window.removeEventListener('school-stamp-ready', fitLetter); };
  }, [printing]);
  useEffect(() => {
    if (!printing || preparingLink !== printing.id) return;
    let cancelled = false;
    const prepare = async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(docRef.current?.querySelectorAll("img") ?? []).map((img) => img.decode().catch(() => undefined)));
      if (cancelled) return;
      fitLetter();
      setPreparingLink(null);
      await send(printing);
    };
    void prepare();
    return () => { cancelled = true; };
  }, [printing, preparingLink]);

  async function load() {
    const { data } = await supabase.from("circular_letters").select("*").order("letter_date", { ascending: false });
    setList((data ?? []) as Letter[]);
  }
  useEffect(() => {
    void load();
    supabase.from("school_profile").select("principal_name").eq("id", 1).maybeSingle().then(({ data }) => setPrincipal(data?.principal_name ?? ""));
    supabase.from("staff").select("full_name, position").ilike("position", "%وكيل%").then(({ data }) => setDeputies((data ?? []).map((s) => ({ name: s.full_name, title: s.position }))));
  }, []);
  useEffect(() => { const f = () => setPrinting(null); window.addEventListener("afterprint", f); return () => window.removeEventListener("afterprint", f); }, []);

  async function save() {
    if (!edit) return;
    if (!edit.subject?.trim()) return void toast.error("اكتب موضوع الخطاب");
    if (edit.signers !== "principal" && !edit.deputy_name?.trim()) return void toast.error("اختر الوكيل");
    const { data: u } = await supabase.auth.getUser();
    let letterNo = edit.letter_no ?? "";
    if (!edit.id) {
      const nums = list.map((x) => parseInt(x.letter_no, 10)).filter((n) => !Number.isNaN(n));
      letterNo = String((nums.length ? Math.max(...nums) : 0) + 1);
    }
    const row = { letter_no: letterNo, letter_date: edit.letter_date || today(), subject: edit.subject.trim(), recipient: edit.recipient ?? "", body: edit.body ?? "", signers: edit.signers ?? "principal", deputy_name: edit.deputy_name ?? "", deputy_title: edit.deputy_title || "وكيل المدرسة", updated_at: new Date().toISOString() };
    const { error } = edit.id ? await supabase.from("circular_letters").update(row).eq("id", edit.id) : await supabase.from("circular_letters").insert({ ...row, created_by: u.user?.id ?? null });
    if (error) return void toast.error("تعذّر الحفظ");
    toast.success("تم حفظ الخطاب"); setEdit(null); void load();
  }
  async function del(l: Letter) {
    if (!window.confirm(`حذف خطاب «${l.subject}»؟`)) return;
    await supabase.from("circular_letters").delete().eq("id", l.id); void load();
  }

  if (printing) {
    const l = printing; const s = l.signers as Signer;
    const Sig = ({ title, name }: { title: string; name: string }) => (
      <div style={{ textAlign: "center", minWidth: "60mm" }}><div style={{ fontWeight: 700 }}>{title}</div><div style={{ marginTop: 6 }}>{name || "................"}</div><div style={{ marginTop: 10 }}>التوقيع: ................</div></div>
    );
    return createPortal(
      <div className="letter-host letter-print fixed inset-0 z-[100] overflow-auto bg-print-paper p-6 text-print-ink" dir="rtl">
        <style>{`.letter-sheet{box-sizing:border-box;width:186mm;height:271mm;padding:4mm;margin:0 auto;background:var(--print-paper);color:var(--print-ink);break-inside:avoid;page-break-inside:avoid}.letter-content{display:flow-root;overflow-wrap:anywhere}.letter-print .lb{white-space:pre-wrap;line-height:1.85;font-size:14px;text-align:justify}.letter-print .sigs{break-inside:avoid;display:flex;justify-content:space-between;gap:16px;margin-top:26px}.letter-compact .lb{font-size:13px;line-height:1.6}.letter-compact .sigs{margin-top:16px}.letter-sheet .ph-hint{display:none!important}.letter-sheet .ph-side{font-size:10pt}.letter-sheet .ph-row{gap:20px}.letter-sheet .ph-logo{height:92px;max-width:190px}.letter-sheet .ph-in{background:transparent!important;border:none!important}@media print{@page{size:A4 portrait;margin:12mm}html,body{margin:0!important;padding:0!important;background:var(--print-paper)!important;height:auto!important;min-height:0!important}body>*:not(.letter-host):not(#sultan-print-footer){display:none!important}.no-print{display:none!important}.letter-print{position:static!important;padding:0!important;overflow:visible!important;inset:auto!important;min-height:0!important}.letter-sheet{margin:0!important}}`}</style>
        <div className="no-print mb-4 flex flex-wrap gap-2"><button onClick={() => setPrinting(null)} className="rounded-lg border px-4 py-2 text-sm">رجوع</button><button onClick={() => { fitLetter(); printPage(); }} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">طباعة</button>{onSend && <Button disabled={sending || preparingLink !== null} onClick={() => sharedIds.includes(l.id) ? void copyLink(l) : void send(l)} variant="outline"><Copy />{sending || preparingLink ? "جارٍ تجهيز الرابط…" : "نسخ رابط الخطاب"}</Button>}</div>
        {link && <label className="no-print mb-4 block text-sm">رابط الخطاب<input readOnly dir="ltr" value={link} onFocus={(e) => e.target.select()} className="mt-1 w-full rounded-md border border-border bg-background p-2 text-foreground" /></label>}
        <div ref={docRef} className="letter-sheet">
        <div ref={contentRef} className="letter-content" data-school-stamp-target>
        <PrintHeader />
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, margin: "8px 0 14px" }}>
          <div><b>الرقم:</b> {l.letter_no || "—"}</div>
          <div><b>التاريخ:</b> {hijri(l.letter_date)} الموافق {l.letter_date}م</div>
        </div>
        {l.recipient && <p style={{ fontWeight: 700, fontSize: 14 }}>{l.recipient}</p>}
        <p style={{ textAlign: "center", fontWeight: 800, fontSize: 16, margin: "12px 0" }}>الموضوع: {l.subject}</p>
        <div className="lb">{l.body}</div>
        <div className="sigs" style={{ justifyContent: s === "both" ? "space-between" : "flex-end" }}>
          {(s === "deputy" || s === "both") && <Sig title={l.deputy_title || "وكيل المدرسة"} name={l.deputy_name} />}
          {(s === "principal" || s === "both") && <Sig title="مدير المدرسة" name={principal} />}
        </div>
        </div>
        </div>
      </div>, document.body);
  }

  const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
  return (
    <section>
      <div className="mb-4 flex items-center gap-3">
        <FileText className="h-5 w-5 text-gold" /><h2 className="flex-1 font-display text-2xl">الخطابات</h2>
        <button onClick={() => setEdit(blank())} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"><Plus className="h-4 w-4" />خطاب جديد</button>
      </div>
      {link && <label className="mb-4 block text-sm">رابط الخطاب<input readOnly dir="ltr" value={link} onFocus={(e) => e.target.select()} className="mt-1 w-full rounded-md border border-border bg-background p-2" /></label>}
      <div className="grid gap-3">
        {list.length === 0 && <div className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">لا توجد خطابات</div>}
        {list.map((l) => (
          <div key={l.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4">
            <div className="min-w-0 basis-full break-words sm:flex-1 sm:basis-0"><div className="font-bold">{l.subject}</div><div className="text-xs text-muted-foreground">رقم {l.letter_no || "—"} · {hijri(l.letter_date)} · {l.signers === "both" ? "المدير والوكيل" : l.signers === "deputy" ? "الوكيل" : "المدير"}</div></div>
            {onSend && <Button size="sm" variant="outline" disabled={sending || preparingLink !== null} onClick={() => { if (sharedIds.includes(l.id)) void copyLink(l); else { setPreparingLink(l.id); setPrinting(l); } }}><Copy />نسخ رابط الخطاب</Button>}
            <button onClick={() => setPrinting(l)} className="rounded-lg border border-border p-2" aria-label="طباعة"><Printer className="h-4 w-4" /></button>
            <button onClick={() => setEdit(l)} className="rounded-lg border border-border p-2" aria-label="تعديل"><Pencil className="h-4 w-4" /></button>
            <button onClick={() => del(l)} className="rounded-lg border border-border p-2 text-destructive" aria-label="حذف"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
      </div>

      {edit && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4" dir="rtl">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-auto rounded-2xl border border-border bg-card p-5">
            <div className="mb-4 flex items-center"><h3 className="flex-1 font-display text-xl">{edit.id ? "تعديل خطاب" : "خطاب جديد"}</h3><button onClick={() => setEdit(null)} aria-label="إغلاق"><X className="h-5 w-5" /></button></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">رقم الخطاب<input className={`${inp} bg-muted`} readOnly value={edit.id ? edit.letter_no ?? "" : String(Math.max(0, ...list.map((x) => parseInt(x.letter_no, 10) || 0)) + 1)} /><span className="text-xs text-muted-foreground">تسلسل تلقائي</span></label>
              <label className="text-sm">التاريخ<input type="date" className={inp} value={edit.letter_date ?? ""} onChange={(e) => setEdit({ ...edit, letter_date: e.target.value })} /><span className="text-xs text-muted-foreground">{edit.letter_date ? `${hijri(edit.letter_date)}` : ""}</span></label>
              <label className="text-sm sm:col-span-2">الموجّه إليه (اختياري)<input className={inp} placeholder="المكرم/ ... حفظه الله" value={edit.recipient ?? ""} onChange={(e) => setEdit({ ...edit, recipient: e.target.value })} /></label>
              <label className="text-sm sm:col-span-2">الموضوع<input className={inp} value={edit.subject ?? ""} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} /></label>
              <label className="text-sm sm:col-span-2">نص الخطاب (اكتب أو الصق)<textarea rows={10} className={inp} value={edit.body ?? ""} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></label>
              <label className="text-sm">التوقيع
                <select className={inp} value={edit.signers ?? "principal"} onChange={(e) => setEdit({ ...edit, signers: e.target.value })}>
                  <option value="principal">مدير المدرسة</option><option value="deputy">الوكيل</option><option value="both">المدير والوكيل معًا</option>
                </select>
                <span className="text-xs text-muted-foreground">المدير: {principal || "غير مسجل"}</span>
              </label>
              {edit.signers !== "principal" && (
                <label className="text-sm">الوكيل
                  <select className={inp} value={edit.deputy_name ?? ""} onChange={(e) => { const d = deputies.find((x) => x.name === e.target.value); setEdit({ ...edit, deputy_name: e.target.value, deputy_title: d?.title || "وكيل المدرسة" }); }}>
                    <option value="">— اختر —</option>
                    {deputies.map((d) => <option key={d.name} value={d.name}>{d.name} · {d.title}</option>)}
                  </select>
                </label>
              )}
            </div>
            <div className="mt-5 flex gap-2"><button onClick={save} className="rounded-lg bg-primary px-5 py-2 text-sm font-bold text-primary-foreground">حفظ</button><button onClick={() => setEdit(null)} className="rounded-lg border border-border px-5 py-2 text-sm">إلغاء</button></div>
          </div>
        </div>
      )}
    </section>
  );
}
