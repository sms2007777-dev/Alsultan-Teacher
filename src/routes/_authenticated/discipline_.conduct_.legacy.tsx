import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Loader2, Pencil, Plus, Printer, Save, Search, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { generateConductAnalysis } from "@/lib/conduct-ai.functions";

export const Route = createFileRoute("/_authenticated/discipline_/conduct_/legacy")({
  beforeLoad: ({ context }) => { if (!context.isAdmin) throw redirect({ to: "/discipline" }); },
  head: () => ({ meta: [
    { title: "السجلات السابقة للسلوك الوظيفي | منصة السلطان المدرسية" },
    { name: "description", content: "استمارة متابعة السلوك الوظيفي للمعلمين مع التوصيات الذكية والطباعة." },
    { property: "og:title", content: "السجلات السابقة للسلوك الوظيفي | منصة السلطان المدرسية" },
    { property: "og:description", content: "متابعة السلوك الوظيفي وتقييم البنود والتوصيات." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: ConductPage,
});

const ROLES = { principal: "مدير المدرسة", academic: "وكيل الشؤون التعليمية", school: "وكيل الشؤون المدرسية" } as const;
type Role = keyof typeof ROLES;
const RATINGS = ["ممتاز", "جيد جدًا", "جيد", "يحتاج إلى تحسين"];
const DEFAULT_ITEMS = ["الالتزام بالحضور والانصراف", "الالتزام بالجدول والحصص", "الالتزام بالأنظمة والتعليمات", "التعامل المهني مع الطلاب", "التعاون مع الإدارة والزملاء", "تقبل التوجيهات والملاحظات", "المحافظة على أخلاقيات المهنة", "الانضباط داخل الصف"];
type Item = { text: string; rating: string; note: string };
type Teacher = { id: string; full_name: string; national_id: string; specialization: string };
type Form = { teacher_id: string | null; manual_name: string; manual_national_id: string; manual_specialization: string; follower_role: Role; follower_name: string; followup_date: string; items: Item[]; strengths: string; improvements: string; recommendations: string };
type Rec = Form & { id: string };

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const hijri = (d: string) => d ? new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00")) : "";
const blank = (tpl?: string[]): Form => ({ teacher_id: null, manual_name: "", manual_national_id: "", manual_specialization: "", follower_role: "principal", follower_name: "", followup_date: today(), items: (tpl && tpl.length ? tpl : DEFAULT_ITEMS).map((text) => ({ text, rating: "", note: "" })), strengths: "", improvements: "", recommendations: "" });
const inp = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none";
const ta = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none";

function ConductPage() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [recs, setRecs] = useState<Rec[]>([]);
  const [f, setF] = useState<Form>(blank());
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [tpl, setTpl] = useState<string[]>([]);
  const [tplBusy, setTplBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [q, setQ] = useState("");
  const [printRec, setPrintRec] = useState<Form | null>(null);
  const printRef = useRef<HTMLDivElement>(null);
  const loadedTpl = useRef(false);
  const gen = useServerFn(generateConductAnalysis);

  useEffect(() => {
    if (!printRec) return;
    let cancelled = false;
    async function preparePrint() {
      await document.fonts.ready;
      const sheet = printRef.current;
      if (!sheet || cancelled) return;
      await Promise.all(Array.from(sheet.querySelectorAll("img")).map((img) => img.decode().catch(() => undefined)));
      if (cancelled) return;
      const content = sheet.querySelector<HTMLElement>(".cf-content");
      if (!content) return;
      content.style.removeProperty("zoom");
      content.style.removeProperty("width");
      const available = sheet.clientHeight - 2;
      let size = 10;
      content.style.fontSize = `${size}pt`;
      while (content.scrollHeight > available && size > 7.5) {
        size -= 0.25;
        content.style.fontSize = `${size}pt`;
      }
      // Keep extra-long notes complete rather than truncating them.
      let scale = 1;
      for (let i = 0; i < 8; i++) {
        const height = content.getBoundingClientRect().height;
        if (height <= available) break;
        scale *= available / height;
        content.style.setProperty("zoom", String(scale));
      }
      if (!cancelled) printPage();
    }
    void preparePrint();
    return () => { cancelled = true; };
  }, [printRec]);

  async function load() {
    const [t, r, st] = await Promise.all([
      supabase.from("teachers").select("id,full_name,national_id,specialization"),
      supabase.from("conduct_followups").select("*").order("followup_date", { ascending: false }).order("created_at", { ascending: false }),
      supabase.from("conduct_settings").select("items").eq("id", 1).maybeSingle(),
    ]);
    const saved = Array.isArray(st.data?.items) ? (st.data?.items as unknown[]).filter((x): x is string => typeof x === "string" && !!x.trim()) : [];
    if (saved.length) {
      setTpl(saved);
      if (!loadedTpl.current) { loadedTpl.current = true; setF((x) => (x.items.every((i) => !i.rating && !i.note) ? { ...x, items: saved.map((text) => ({ text, rating: "", note: "" })) } : x)); }
    }
    setTeachers((t.data ?? []).sort((a, b) => a.full_name.localeCompare(b.full_name, "ar")));
    setRecs((r.data ?? []) as unknown as Rec[]);
  }
  useEffect(() => { void load(); }, []);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setDirty(true); setF((p) => ({ ...p, [k]: v })); };
  const setItem = (i: number, patch: Partial<Item>) => set("items", f.items.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  const person = (r: Form) => {
    const t = r.teacher_id ? teachers.find((x) => x.id === r.teacher_id) : null;
    return t ? { name: t.full_name, nid: t.national_id, spec: t.specialization } : { name: r.manual_name, nid: r.manual_national_id, spec: r.manual_specialization };
  };
  const p = person(f);

  async function save(): Promise<boolean> {
    if (busy) return false;
    if (!p.name.trim()) { toast.error("اختر المعلم أو اكتب اسمه"); return false; }
    if (!f.followup_date) { toast.error("حدد التاريخ"); return false; }
    const items = f.items.map((i) => ({ text: i.text.trim(), rating: i.rating, note: i.note })).filter((i) => i.text);
    if (!items.length) { toast.error("أضف بندًا واحدًا على الأقل"); return false; }
    setBusy(true);
    const payload = {
      teacher_id: f.teacher_id,
      manual_name: f.teacher_id ? "" : f.manual_name,
      manual_national_id: f.teacher_id ? "" : f.manual_national_id,
      manual_specialization: f.teacher_id ? "" : f.manual_specialization,
      follower_role: f.follower_role,
      follower_name: f.follower_name,
      followup_date: f.followup_date,
      items,
      strengths: f.strengths,
      improvements: f.improvements,
      recommendations: f.recommendations,
    };
    const { data: u } = await supabase.auth.getUser();
    const res = editId
      ? await supabase.from("conduct_followups").update(payload as never).eq("id", editId).select("id").single()
      : await supabase.from("conduct_followups").insert({ ...payload, created_by: u.user?.id ?? null } as never).select("id").single();
    setBusy(false);
    if (res.error) { toast.error("تعذّر الحفظ: " + res.error.message); return false; }
    toast.success(editId ? "حُفظت التعديلات" : "حُفظت المتابعة");
    setEditId(res.data.id);
    setF((x) => ({ ...x, items }));
    setDirty(false);
    await load();
    return true;
  }
  async function saveAndPrint() { if (await save()) doPrint({ ...f, items: f.items.filter((i) => i.text.trim()) }); }
  async function saveItemsTemplate() {
    const texts = f.items.map((i) => i.text.trim()).filter(Boolean);
    if (!texts.length) { toast.error("أضف بندًا واحدًا على الأقل"); return; }
    setTplBusy(true);
    const { error } = await supabase.from("conduct_settings").upsert({ id: 1, items: texts } as never);
    setTplBusy(false);
    if (error) { toast.error("تعذّر حفظ البنود: " + error.message); return; }
    setTpl(texts); toast.success("حُفظت البنود وستظهر في كل استمارة جديدة");
  }
  async function remove(id: string) {
    if (!confirm("حذف هذه المتابعة نهائيًا؟")) return;
    const { error } = await supabase.from("conduct_followups").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    if (editId === id) { setEditId(null); setF(blank(tpl)); }
    toast.success("حُذفت"); await load();
  }
  async function generate() {
    if ((f.strengths || f.improvements || f.recommendations).trim() && !confirm("سيُستبدل نص نقاط القوة والتحسين والتوصيات. متابعة؟")) return;
    setAiBusy(true);
    try {
      const r = await gen({ data: { teacherId: f.teacher_id, items: f.items.filter((i) => i.text.trim()) } });
      setDirty(true); setF((x) => ({ ...x, ...r })); toast.success("تم التوليد — راجع النص وعدّله قبل الحفظ");
    } catch (e) { toast.error(e instanceof Error ? e.message : "تعذّر التوليد"); }
    finally { setAiBusy(false); }
  }
  function doPrint(r: Form) { setPrintRec({ ...r }); }
  const shown = recs.filter((r) => { const s = q.trim(); return !s || person(r).name.includes(s) || ROLES[r.follower_role]?.includes(s); });

  return (
    <div className="min-h-screen bg-background font-sans text-foreground" dir="rtl">
      <style>{`@media print{
        @page{size:A4 portrait;margin:8mm}
        body *{visibility:hidden!important}
        .cf-print,.cf-print *{visibility:visible!important}
        .cf-print{position:absolute!important;top:0!important;left:0!important}
        body:has(.cf-print) #sultan-print-footer{visibility:visible!important}
      }`}</style>
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-8">
          <Link to="/discipline/conduct" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="العودة"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الانضباط المدرسي <span className="mx-1">/</span> <span className="font-medium text-foreground">السلوك الوظيفي</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-4 pb-16 pt-8 sm:px-8 print:hidden">
        <section className="rounded-2xl border border-border bg-card p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="font-display text-2xl font-extrabold">{editId ? "تعديل متابعة السلوك الوظيفي" : "استمارة متابعة السلوك الوظيفي"}</h1>
            {editId && <Button variant="ghost" onClick={() => { setEditId(null); setDirty(false); setF(blank(tpl)); }}><X className="ml-1 h-4 w-4" />متابعة جديدة</Button>}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-medium sm:col-span-3">المعلم
              <select className={inp} value={f.teacher_id ?? ""} onChange={(e) => set("teacher_id", e.target.value || null)}>
                <option value="">— إدخال يدوي —</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium">اسم المعلم<input className={inp} readOnly={!!f.teacher_id} value={p.name} onChange={(e) => set("manual_name", e.target.value)} maxLength={150} /></label>
            <label className="text-sm font-medium">رقم الهوية<input className={inp} readOnly={!!f.teacher_id} value={p.nid} onChange={(e) => set("manual_national_id", e.target.value)} maxLength={20} /></label>
            <label className="text-sm font-medium">التخصص<input className={inp} readOnly={!!f.teacher_id} value={p.spec} onChange={(e) => set("manual_specialization", e.target.value)} maxLength={100} /></label>
            <label className="text-sm font-medium">مسؤول المتابعة
              <select className={inp} value={f.follower_role} onChange={(e) => set("follower_role", e.target.value as Role)}>
                {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium">اسم مسؤول المتابعة<input className={inp} value={f.follower_name} onChange={(e) => set("follower_name", e.target.value)} maxLength={150} /></label>
            <label className="text-sm font-medium">التاريخ<input type="date" className={inp} value={f.followup_date} onChange={(e) => set("followup_date", e.target.value)} /><span className="text-xs text-muted-foreground">{hijri(f.followup_date)}</span></label>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between"><h2 className="font-bold">أولًا: بنود السلوك الوظيفي</h2>
              <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => set("items", [...f.items, { text: "", rating: "", note: "" }])}><Plus className="ml-1 h-4 w-4" />إضافة بند</Button>
              <Button size="sm" variant="secondary" disabled={tplBusy} onClick={saveItemsTemplate}>{tplBusy ? <Loader2 className="ml-1 h-4 w-4 animate-spin" /> : <Save className="ml-1 h-4 w-4" />}حفظ البنود</Button></div></div>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-muted"><tr><th className="p-2 w-8">م</th><th className="p-2 text-right">البند</th>{RATINGS.map((r) => <th key={r} className="p-2 w-24">{r}</th>)}<th className="p-2 text-right">ملاحظات</th><th className="w-10" /></tr></thead>
                <tbody>{f.items.map((it, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="p-2 text-center">{(i + 1).toLocaleString("ar-SA")}</td>
                    <td className="p-1"><input aria-label={`البند ${i + 1}`} className="h-9 w-full rounded border border-input bg-background px-2" value={it.text} onChange={(e) => setItem(i, { text: e.target.value })} maxLength={300} /></td>
                    {RATINGS.map((r) => <td key={r} className="p-1 text-center"><input type="radio" aria-label={`${it.text} ${r}`} name={`rate-${i}`} checked={it.rating === r} onChange={() => setItem(i, { rating: r })} className="h-4 w-4 accent-primary" /></td>)}
                    <td className="p-1"><input aria-label={`ملاحظة البند ${i + 1}`} className="h-9 w-full rounded border border-input bg-background px-2" value={it.note} onChange={(e) => setItem(i, { note: e.target.value })} maxLength={1000} /></td>
                    <td className="p-1"><Button size="icon" variant="ghost" aria-label="حذف البند" onClick={() => set("items", f.items.filter((_, n) => n !== i))}><Trash2 className="h-4 w-4" /></Button></td>
                  </tr>))}</tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-input p-3">
            <span className="text-sm text-muted-foreground">يولّد الذكاء الاصطناعي النقاط من تقييمات الاستمارة وملاحظاتها والزيارات الصفية المسجلة للمعلم، دون افتراض بيانات غير موجودة.</span>
            <Button variant="outline" disabled={aiBusy} onClick={generate}>{aiBusy ? <Loader2 className="ml-1 h-4 w-4 animate-spin" /> : <Sparkles className="ml-1 h-4 w-4" />}توليد بالذكاء</Button>
          </div>
          {([["strengths", "ثانيًا: نقاط القوة"], ["improvements", "ثالثًا: جوانب تحتاج إلى تحسين"], ["recommendations", "رابعًا: التوصيات"]] as const).map(([k, l]) => (
            <label key={k} className="block text-sm font-bold">{l}<textarea aria-label={l} className={ta + " mt-1 font-normal"} rows={4} maxLength={6000} value={f[k]} onChange={(e) => set(k, e.target.value)} /></label>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void save()}>{busy ? <Loader2 className="ml-1 h-4 w-4 animate-spin" /> : <Save className="ml-1 h-4 w-4" />}{editId ? "حفظ التعديلات" : "حفظ المتابعة"}</Button>
            <Button variant="outline" disabled={busy} onClick={() => void saveAndPrint()}><Printer className="ml-1 h-4 w-4" />حفظ وطباعة</Button>
            {dirty && <span className="self-center text-xs font-medium text-destructive">توجد تعديلات غير محفوظة</span>}
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">سجلات المتابعة ({shown.length.toLocaleString("ar-SA")})</h2>
            <div className="relative"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><input className={inp + " pr-9 w-64"} placeholder="بحث بالاسم أو المسؤول" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          </div>
          <div className="divide-y divide-border">
            {shown.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div><div className="font-medium">{person(r).name}</div><div className="text-xs text-muted-foreground">{hijri(r.followup_date)} · {ROLES[r.follower_role]}{r.follower_name ? ` — ${r.follower_name}` : ""}</div></div>
                <div className="flex gap-1">
                  <Button size="icon" variant="ghost" aria-label="تعديل" onClick={() => { const { id, ...rest } = r; setEditId(id); setDirty(false); setF({ ...blank(), ...rest }); window.scrollTo({ top: 0, behavior: "smooth" }); }}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="طباعة" onClick={() => doPrint(r)}><Printer className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="حذف" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
            {!shown.length && <p className="py-6 text-center text-sm text-muted-foreground">لا توجد سجلات</p>}
          </div>
        </section>
      </main>

      {printRec && (() => { const pp = person(printRec); const items = printRec.items.filter((i) => i.text.trim()); return (
        <div ref={printRef} className="cf-print" dir="rtl"><div className="cf-content">
          <PrintHeader title="استمارة متابعة السلوك الوظيفي" />
          <table><tbody>
            <tr><th style={{ width: "18%" }}>اسم المعلم</th><td>{pp.name}</td><th style={{ width: "14%" }}>رقم الهوية</th><td>{pp.nid}</td></tr>
            <tr><th>التخصص</th><td>{pp.spec}</td><th>التاريخ</th><td>{hijri(printRec.followup_date)}</td></tr>
            <tr><th>مسؤول المتابعة</th><td colSpan={3}>{ROLES[printRec.follower_role]}{printRec.follower_name ? ` — ${printRec.follower_name}` : ""}</td></tr>
          </tbody></table>
          <h3>أولًا: بنود السلوك الوظيفي</h3>
          <table className="cf-ratings">
            <thead><tr><th style={{ width: "6%" }}>م</th><th style={{ width: "30%" }}>البند</th>{RATINGS.map((r) => <th key={r} style={{ width: "10%" }}>{r}</th>)}<th>ملاحظات</th></tr></thead>
            <tbody>{items.map((it, i) => <tr key={i}><td style={{ textAlign: "center" }}>{(i + 1).toLocaleString("ar-SA")}</td><td>{it.text}</td>{RATINGS.map((r) => <td key={r} style={{ textAlign: "center", fontWeight: 800 }}>{it.rating === r ? "✓" : ""}</td>)}<td>{it.note}</td></tr>)}</tbody>
          </table>
          <div className="cf-analysis">{([["strengths", "ثانيًا: نقاط القوة"], ["improvements", "ثالثًا: جوانب تحتاج إلى تحسين"], ["recommendations", "رابعًا: التوصيات"]] as const).map(([k, l]) => (
            <div key={k} className="cf-block"><h3>{l}</h3><div className="cf-text">{printRec[k]}</div></div>
          ))}</div>
          <div className="cf-block cf-signatures"><h3>الاعتماد والتوقيع</h3>
            <table><tbody>
              <tr><th style={{ width: "22%" }}>{ROLES[printRec.follower_role]}</th><td>{printRec.follower_name || "…………………………"}</td><th style={{ width: "12%" }}>التوقيع</th><td style={{ width: "26%" }} /></tr>
              <tr><th>المعلم</th><td>{pp.name}</td><th>التوقيع</th><td style={{ height: "12mm" }} /></tr>
            </tbody></table>
          </div>
        </div></div>); })()}
    </div>
  );
}
