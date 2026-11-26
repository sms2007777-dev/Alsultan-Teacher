import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { FileText, Plus, Printer, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { ar, normName } from "@/lib/schedule-utils";

export const PLC_CATEGORIES = ["المعلمون", "الوكلاء", "الموجهون", "رواد النشاط", "الإداريون"];
const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const dayOf = (d: string | null) => (d ? DAYS[new Date(d + "T00:00:00").getDay()] ?? "" : "");
const hijri = (d: string | null) => (d ? new Date(d + "T00:00:00").toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }) : "");
const PRINCIPAL = "عبدالحكيم الأحمري";

type Person = { name: string; role: string };
type Report = {
  id?: string; session_no: number | null; topic: string; pd_tool: string; executor_categories: string[]; target_categories: string[];
  specialization: string; session_date: string | null; day_name: string; attendees_count: number | null; venue: string;
  executor_name: string; objectives: string[]; results: string[]; attendee_names: string[];
};
const blank = (): Report => ({ session_no: null, topic: "", pd_tool: "", executor_categories: [], target_categories: [], specialization: "", session_date: null, day_name: "", attendees_count: null, venue: "", executor_name: "", objectives: ["", "", ""], results: ["", "", ""], attendee_names: [] });
const fld = "rounded-lg border border-input bg-background px-3 py-2 text-sm";

export function PlcReports() {
  const [rows, setRows] = useState<Report[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [specs, setSpecs] = useState<string[]>([]);
  const [form, setForm] = useState<Report | null>(null);
  const [offLabel, setOffLabel] = useState("");
  const [printing, setPrinting] = useState<Report | null>(null);
  const [pick, setPick] = useState("");

  const load = async () => {
    const [r, t, s] = await Promise.all([
      supabase.from("plc_session_reports").select("*").order("session_date", { ascending: false, nullsFirst: false }),
      supabase.from("teachers").select("full_name, specialization").order("full_name"),
      supabase.from("staff").select("full_name, position").eq("is_active", true).order("full_name"),
    ]);
    setRows((r.data as Report[]) ?? []);
    const seen = new Set<string>(); const list: Person[] = [];
    for (const x of t.data ?? []) { const k = normName(x.full_name); if (!seen.has(k)) { seen.add(k); list.push({ name: x.full_name, role: x.specialization || "معلم" }); } }
    for (const x of s.data ?? []) { const k = normName(x.full_name); if (!seen.has(k)) { seen.add(k); list.push({ name: x.full_name, role: x.position || "إداري" }); } }
    setPeople(list.sort((a, b) => a.name.localeCompare(b.name, "ar")));
    setSpecs([...new Set((t.data ?? []).map((x) => (x.specialization ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar")));
  };
  useEffect(() => { load(); }, []);

  useEffect(() => {
    const d = form?.session_date; setOffLabel("");
    if (!d) return;
    supabase.rpc("school_day_off_label", { _d: d }).then(({ data }) => setOffLabel((data as string) ?? ""));
  }, [form?.session_date]);

  const set = (p: Partial<Report>) => setForm((f) => (f ? { ...f, ...p } : f));
  const toggle = (key: "executor_categories" | "target_categories", c: string) => form && set({ [key]: form[key].includes(c) ? form[key].filter((x) => x !== c) : [...form[key], c] });
  const avail = useMemo(() => people.filter((p) => !form?.attendee_names.includes(p.name)), [people, form?.attendee_names]);

  const save = async () => {
    if (!form) return;
    if (!form.topic.trim()) { toast.error("اكتب موضوع الجلسة"); return; }
    if (offLabel) { toast.error(`التاريخ المختار إجازة: ${offLabel}`); return; }
    const payload = { ...form, objectives: form.objectives.map((x) => x.trim()).filter(Boolean), results: form.results.map((x) => x.trim()).filter(Boolean), day_name: dayOf(form.session_date) };
    const { id, ...data } = payload;
    const { error } = id ? await supabase.from("plc_session_reports").update(data).eq("id", id) : await supabase.from("plc_session_reports").insert(data);
    if (error) { toast.error("تعذّر الحفظ"); return; }
    toast.success("تم حفظ تقرير الجلسة"); setForm(null); load();
  };
  const remove = async (id?: string) => { if (!id || !confirm("حذف التقرير؟")) return; await supabase.from("plc_session_reports").delete().eq("id", id); load(); };

  const listEditor = (key: "objectives" | "results", title: string) => form && (
    <div className="grid gap-2">
      <div className="text-sm font-semibold">{title}</div>
      {form[key].map((v, i) => (
        <div key={i} className="flex gap-2">
          <input value={v} onChange={(e) => set({ [key]: form[key].map((x, j) => (j === i ? e.target.value : x)) })} className={`${fld} flex-1`} placeholder={`${ar(i + 1)}.`} />
          <button onClick={() => set({ [key]: form[key].filter((_, j) => j !== i) })} className="px-2 text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
      ))}
      {form[key].length < 8 && <button onClick={() => set({ [key]: [...form[key], ""] })} className="justify-self-start text-xs text-primary">+ إضافة</button>}
    </div>
  );

  const chips = (key: "executor_categories" | "target_categories", title: string) => form && (
    <div className="grid gap-1 text-sm">{title}
      <div className="flex flex-wrap gap-2">{PLC_CATEGORIES.map((c) => (
        <button key={c} type="button" onClick={() => toggle(key, c)} className={`rounded-full border px-3 py-1 text-xs ${form[key].includes(c) ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{c}</button>
      ))}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">تقرير جلسة مجتمعات التعلم المهنية — يُعبّأ لكل جلسة ويُطبع بنموذج الوزارة.</p>
        <button onClick={() => setForm(blank())} className="ms-auto inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm text-primary-foreground"><Plus className="h-4 w-4" /> تقرير جلسة جديد</button>
      </div>

      {form && (
        <div className="grid gap-4 rounded-2xl border border-primary/40 bg-card p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-sm">رقم الجلسة<input type="number" min={1} value={form.session_no ?? ""} onChange={(e) => set({ session_no: e.target.value ? +e.target.value : null })} className={fld} /></label>
            <label className="grid gap-1 text-sm sm:col-span-2">موضوع الجلسة<input value={form.topic} onChange={(e) => set({ topic: e.target.value })} className={fld} /></label>
            <label className="grid gap-1 text-sm sm:col-span-3">أوعية وأدوات التطوير المهني<input value={form.pd_tool} onChange={(e) => set({ pd_tool: e.target.value })} list="plc-tools" className={fld} />
              <datalist id="plc-tools">{["مجتمع تعلم مهني", "ورشة عمل", "درس تطبيقي", "قراءة موجهة", "تبادل زيارات", "دراسة درس", "حلقة نقاش"].map((x) => <option key={x} value={x} />)}</datalist></label>
          </div>
          {chips("executor_categories", "الفئة المنفذة")}
          {chips("target_categories", "الفئة المستهدفة")}
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-sm">التخصص<select value={form.specialization} onChange={(e) => set({ specialization: e.target.value })} className={fld}><option value="">—</option><option value="متنوع">متنوع</option>{specs.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
            <label className="grid gap-1 text-sm">التاريخ<input type="date" value={form.session_date ?? ""} onChange={(e) => set({ session_date: e.target.value || null })} className={fld} />
              <span className="text-xs text-accent">{form.session_date ? `${dayOf(form.session_date)} — ${hijri(form.session_date)}` : ""}</span>
              {offLabel && <span className="text-xs text-destructive">إجازة: {offLabel}</span>}</label>
            <label className="grid gap-1 text-sm">اسم المنفذ<select value={form.executor_name} onChange={(e) => set({ executor_name: e.target.value })} className={fld}><option value="">—</option>{people.map((p) => <option key={p.name} value={p.name}>{p.name} — {p.role}</option>)}</select></label>
            <label className="grid gap-1 text-sm">عدد الحاضرين<input type="number" min={0} value={form.attendees_count ?? ""} onChange={(e) => set({ attendees_count: e.target.value ? +e.target.value : null })} className={fld} /></label>
            <label className="grid gap-1 text-sm sm:col-span-2">مقر التنفيذ<input value={form.venue} onChange={(e) => set({ venue: e.target.value })} className={fld} /></label>
          </div>
          <div className="grid gap-4 md:grid-cols-2">{listEditor("objectives", "أهداف الجلسة")}{listEditor("results", "نتائج الجلسة")}</div>
          <div className="grid gap-2">
            <div className="text-sm font-semibold">الحاضرون ({ar(form.attendee_names.length)})</div>
            <div className="flex flex-wrap gap-1.5">{form.attendee_names.map((n) => (
              <span key={n} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs">{n}<button onClick={() => set({ attendee_names: form.attendee_names.filter((x) => x !== n) })}><X className="h-3 w-3" /></button></span>
            ))}</div>
            <div className="flex flex-wrap gap-2">
              <select value={pick} onChange={(e) => { const v = e.target.value; if (v) set({ attendee_names: [...form.attendee_names, v], attendees_count: form.attendees_count ?? null }); setPick(""); }} className={`${fld} flex-1`}>
                <option value="">+ إضافة حاضر من المنصة</option>{avail.map((p) => <option key={p.name} value={p.name}>{p.name} — {p.role}</option>)}
              </select>
              <button onClick={() => set({ attendees_count: form.attendee_names.length })} className="rounded-lg border border-border px-3 text-xs">اعتماد العدد من القائمة</button>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={save} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2 text-sm text-primary-foreground"><Save className="h-4 w-4" /> حفظ</button>
            <button onClick={() => setForm(null)} className="rounded-xl border border-border px-5 py-2 text-sm">إلغاء</button>
          </div>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {!rows.length && !form && <p className="rounded-2xl border border-dashed border-border p-8 text-center text-muted-foreground md:col-span-2">لا توجد تقارير جلسات بعد.</p>}
        {rows.map((r) => (
          <article key={r.id} className="grid gap-2 rounded-2xl border border-border bg-card p-4">
            <div className="flex items-start gap-2"><FileText className="mt-0.5 h-4 w-4 text-primary" /><h3 className="flex-1 font-semibold">{r.session_no ? `الجلسة ${ar(r.session_no)} — ` : ""}{r.topic}</h3></div>
            <div className="text-xs text-muted-foreground">{r.session_date ? `${r.day_name} — ${hijri(r.session_date)}` : "بدون تاريخ"}{r.executor_name ? ` • المنفذ: ${r.executor_name}` : ""} • الحاضرون {ar(r.attendees_count ?? r.attendee_names.length)}</div>
            <div className="flex gap-2 border-t border-border pt-2">
              <button onClick={() => setPrinting(r)} className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs text-primary-foreground"><Printer className="h-3.5 w-3.5" /> طباعة</button>
              <button onClick={() => setForm({ ...r, objectives: r.objectives.length ? r.objectives : [""], results: r.results.length ? r.results : [""] })} className="rounded-lg border border-border px-3 py-1.5 text-xs">تعديل</button>
              <button onClick={() => remove(r.id)} className="ms-auto px-2 text-destructive"><Trash2 className="h-4 w-4" /></button>
            </div>
          </article>
        ))}
      </div>

      {printing && createPortal(<PlcReportPrint r={printing} onClose={() => setPrinting(null)} />, document.body)}
    </div>
  );
}

function PlcReportPrint({ r, onClose }: { r: Report; onClose: () => void }) {
  const names = r.attendee_names.length ? r.attendee_names : [];
  const total = Math.max(6, names.length + (names.length % 2));
  const half = total / 2;
  const lines = (xs: string[]) => { const a = [...xs]; while (a.length < 5) a.push(""); return a; };
  return (
    <div className="plcr-root fixed inset-0 z-[100] overflow-auto bg-background p-4">
      <style>{`.plcr-sheet{background:var(--print-paper);color:var(--print-ink);max-width:210mm;margin:auto;padding:10mm;box-sizing:border-box;font-size:10.5pt}.plcr-sheet h2{text-align:center;font-weight:700;font-size:14pt;margin:3mm 0}.plcr-sheet h3{font-weight:700;margin:4mm 0 1.5mm;background:var(--royal-100);padding:1.5mm 3mm;border:1px solid var(--print-ink)}.plcr-sheet table{width:100%;border-collapse:collapse;table-layout:fixed}.plcr-sheet th,.plcr-sheet td{border:1px solid var(--print-ink);padding:2mm;text-align:center;vertical-align:middle}.plcr-sheet th,.plcr-k{background:var(--royal-100);font-weight:700}.plcr-v{text-align:right!important}.plcr-ol li{border-bottom:1px dotted var(--print-ink);min-height:7mm;padding:1mm 2mm}.plcr-sign td{height:9mm}
@media print{@page{size:A4 portrait;margin:10mm}body>*:not(.plcr-root){display:none!important}.plcr-root{position:static!important;padding:0!important;overflow:visible!important}.plcr-noprint{display:none!important}.plcr-sheet{padding:0;max-width:none}}`}</style>
      <div className="plcr-noprint mx-auto mb-3 flex max-w-[210mm] gap-2">
        <button onClick={() => printPage()} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">طباعة</button>
        <button onClick={onClose} className="rounded-lg border border-border px-4 py-2 text-sm">إغلاق</button>
      </div>
      <div className="plcr-sheet" dir="rtl">
        <PrintHeader title="تقرير جلسة مجتمعات التعلم المهنية" />
        <table>
          <thead><tr><th colSpan={4}>تقرير جلسات مجتمعات التعلم المهنية ( {r.session_no ? ar(r.session_no) : "رقم الجلسة"} )</th></tr></thead>
          <tbody>
            <tr><td className="plcr-k">موضوع الجلسة</td><td className="plcr-v">{r.topic}</td><td className="plcr-k">أوعية وأدوات التطوير المهني</td><td className="plcr-v">{r.pd_tool}</td></tr>
            <tr><td className="plcr-k">الفئة المنفذة</td><td className="plcr-v">{r.executor_categories.join("، ")}</td><td className="plcr-k">نوع الفئة المستهدفة (التخصص)</td><td className="plcr-v">{r.target_categories.join("، ")}{r.specialization ? ` — ${r.specialization}` : ""}</td></tr>
            <tr><td className="plcr-k">اليوم</td><td className="plcr-v">{r.day_name}</td><td className="plcr-k">التاريخ</td><td className="plcr-v">{r.session_date ? `${hijri(r.session_date)} — ${r.session_date} م` : ""}</td></tr>
            <tr><td className="plcr-k">مقر التنفيذ</td><td className="plcr-v">{r.venue}</td><td className="plcr-k">عدد الحاضرين</td><td className="plcr-v">{r.attendees_count != null ? ar(r.attendees_count) : ""}</td></tr>
          </tbody>
        </table>
        <h3>أهداف الجلسة</h3><ol className="plcr-ol">{lines(r.objectives).map((x, i) => <li key={i}>{ar(i + 1)}. {x}</li>)}</ol>
        <h3>نتائج الجلسة</h3><ol className="plcr-ol">{lines(r.results).map((x, i) => <li key={i}>{ar(i + 1)}. {x}</li>)}</ol>
        <h3>توقيع الحاضرين</h3>
        <table className="plcr-sign">
          <colgroup><col style={{ width: "6%" }} /><col style={{ width: "30%" }} /><col style={{ width: "14%" }} /><col style={{ width: "6%" }} /><col style={{ width: "30%" }} /><col style={{ width: "14%" }} /></colgroup>
          <thead><tr><th>م</th><th>الاسم رباعيًا</th><th>التوقيع</th><th>م</th><th>الاسم رباعيًا</th><th>التوقيع</th></tr></thead>
          <tbody>{Array.from({ length: half }, (_, i) => (
            <tr key={i}><td>{ar(i + 1)}</td><td className="plcr-v">{names[i] ?? ""}</td><td /><td>{ar(i + half + 1)}</td><td className="plcr-v">{names[i + half] ?? ""}</td><td /></tr>
          ))}</tbody>
        </table>
        <h3>توقيع الجهة المنفذة</h3>
        <table className="plcr-sign">
          <thead><tr><th>اسم المنفذ</th><th>التوقيع</th><th>الختم</th><th>اسم مدير المدرسة</th><th>التوقيع</th></tr></thead>
          <tbody><tr><td>{r.executor_name}</td><td /><td /><td>{PRINCIPAL}</td><td /></tr></tbody>
        </table>
      </div>
    </div>
  );
}
