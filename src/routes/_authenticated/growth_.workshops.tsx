import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Pencil, Plus, Printer, Save, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getPdAnnualOverview } from "@/lib/pd-annual.functions";
import { ar } from "@/lib/schedule-utils";
import { printPage } from "@/lib/print";
import { PrintHeader } from "@/components/print-header";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/growth_/workshops")({
  beforeLoad: ({ context }) => { if (!context.isAdmin) throw redirect({ to: "/growth" }); },
  head: () => ({
    meta: [
      { title: "الورش والدورات التدريبية | منصة السلطان المدرسية" },
      { name: "description", content: "إدارة الورش والدورات التدريبية وسجلات الحضور وطباعتها رسميًا." },
      { property: "og:title", content: "الورش والدورات التدريبية | منصة السلطان المدرسية" },
      { property: "og:description", content: "سجل حضور رسمي للورش والدورات التدريبية بالمدرسة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: WorkshopsPage,
});

type Att = { id: string; name: string; role: string };
type W = { id?: string; kind: string; title: string; place: string; exec_date: string; start_time: string; end_time: string; presenter: string; presenter_role: string; attendees: Att[] };
type Person = { id: string; full_name: string; role: string };
const KINDS = ["ورشة عمل", "دورة تدريبية"];
const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const today = () => new Date().toISOString().slice(0, 10);
const blank = (): W => ({ kind: KINDS[0]!, title: "", place: "", exec_date: today(), start_time: "", end_time: "", presenter: "", presenter_role: "", attendees: [] });
const dayName = (d: string) => (d ? DAYS[new Date(d + "T12:00:00").getDay()] ?? "" : "");
const hijri = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00")); } catch { return ""; } };
export function durationHours(s: string, e: string) {
  if (!s || !e) return 0;
  const [a, b] = s.split(":").map(Number); const [c, d] = e.split(":").map(Number);
  const m = (c! * 60 + d!) - (a! * 60 + b!);
  return m > 0 ? Math.round((m / 60) * 100) / 100 : 0;
}
const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";

function WorkshopsPage() {
  const fetchOverview = useServerFn(getPdAnnualOverview);
  const [people, setPeople] = useState<Person[]>([]);
  const [list, setList] = useState<W[]>([]);
  const [f, setF] = useState<W | null>(null);
  const [printing, setPrinting] = useState<W | null>(null);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    const { data } = await supabase.from("pd_workshops").select("*").order("exec_date", { ascending: false });
    setList((data ?? []) as unknown as W[]);
  }
  useEffect(() => {
    void load();
    void fetchOverview().then((o) => {
      const t = (o.teachers as any[]).map((x) => ({ id: x.id, full_name: x.full_name, role: "معلم", nid: x.national_id }));
      const ids = new Set(t.map((x) => x.nid)); const nm = new Set(t.map((x) => x.full_name.trim()));
      const s = (o.staff as any[]).filter((x) => !ids.has(x.national_id) && !nm.has(x.full_name.trim())).map((x) => ({ id: x.id, full_name: x.full_name, role: x.position || "إداري" }));
      setPeople([...t, ...s].sort((a, b) => a.full_name.localeCompare(b.full_name, "ar")));
    }).catch(() => toast.error("تعذر تحميل أسماء المنسوبين"));
  }, []);

  useEffect(() => {
    if (!printing) return;
    const t = setTimeout(() => { printPage(); }, 300);
    const done = () => setPrinting(null);
    window.addEventListener("afterprint", done, { once: true });
    return () => clearTimeout(t);
  }, [printing]);

  const shown = useMemo(() => { const s = q.trim(); return s ? list.filter((w) => [w.title, w.place, w.presenter, w.kind, w.exec_date].join(" ").includes(s)) : list; }, [q, list]);

  async function save() {
    if (!f) return;
    if (!f.title.trim()) { toast.error("اكتب عنوان النشاط"); return; }
    setSaving(true);
    const row = { kind: f.kind, title: f.title.trim(), place: f.place, exec_date: f.exec_date || today(), start_time: f.start_time, end_time: f.end_time, presenter: f.presenter, presenter_role: f.presenter_role, attendees: f.attendees as any, updated_at: new Date().toISOString() };
    const { error } = f.id ? await supabase.from("pd_workshops").update(row).eq("id", f.id) : await supabase.from("pd_workshops").insert(row);
    setSaving(false);
    if (error) { toast.error("تعذر الحفظ"); return; }
    toast.success("تم حفظ السجل"); setF(null); void load();
  }
  async function remove(w: W) {
    if (!w.id || !confirm(`حذف «${w.title}»؟`)) return;
    await supabase.from("pd_workshops").delete().eq("id", w.id); void load();
  }
  function addAtt(id: string) {
    if (!f || !id) return;
    if (id === "__all") { const ex = new Set(f.attendees.map((a) => a.id)); setF({ ...f, attendees: [...f.attendees, ...people.filter((p) => !ex.has(p.id)).map((p) => ({ id: p.id, name: p.full_name, role: p.role }))] }); return; }
    const p = people.find((x) => x.id === id); if (!p || f.attendees.some((a) => a.id === id)) return;
    setF({ ...f, attendees: [...f.attendees, { id: p.id, name: p.full_name, role: p.role }] });
  }

  if (printing) return <PrintDoc w={printing} />;

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          <Link to="/growth" className="grid h-10 w-10 place-items-center rounded-xl border border-border bg-card hover:text-primary" aria-label="العودة إلى النمو المهني"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">النمو المهني <span className="mx-1">/</span> <span className="font-medium text-foreground">الورش والدورات التدريبية</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-5 px-5 pb-16 pt-8 sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl">الورش والدورات التدريبية</h1>
          {!f && <Button className="ms-auto" onClick={() => setF(blank())}><Plus className="h-4 w-4" /> نشاط جديد</Button>}
        </div>

        {f && (
          <section className="ds-card space-y-4 p-5">
            <div className="flex items-center gap-2"><b className="font-display text-lg">{f.id ? "تعديل السجل" : "إنشاء نشاط"}</b><button className="ms-auto text-muted-foreground" onClick={() => setF(null)} aria-label="إغلاق"><X className="h-5 w-5" /></button></div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-xs text-muted-foreground">النوع<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className={`${inp} mt-1 text-foreground`}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
              <label className="text-xs text-muted-foreground sm:col-span-2">عنوان النشاط<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={`${inp} mt-1 text-foreground`} /></label>
              <label className="text-xs text-muted-foreground">مكان التنفيذ<input value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} className={`${inp} mt-1 text-foreground`} /></label>
              <label className="text-xs text-muted-foreground">التاريخ ({dayName(f.exec_date)})<input type="date" value={f.exec_date} onChange={(e) => setF({ ...f, exec_date: e.target.value })} className={`${inp} mt-1 text-foreground`} /></label>
              <div className="grid grid-cols-3 gap-2">
                <label className="text-xs text-muted-foreground">البداية<input type="time" value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} className={`${inp} mt-1 px-1 text-foreground`} /></label>
                <label className="text-xs text-muted-foreground">النهاية<input type="time" value={f.end_time} onChange={(e) => setF({ ...f, end_time: e.target.value })} className={`${inp} mt-1 px-1 text-foreground`} /></label>
                <div className="text-xs text-muted-foreground">المدة<div className="mt-1 rounded-lg border border-gold/50 bg-gold/10 px-2 py-2 text-sm font-bold text-foreground">{ar(durationHours(f.start_time, f.end_time))} س</div></div>
              </div>
              <label className="text-xs text-muted-foreground sm:col-span-3">منفذ النشاط
                <select value={people.find((p) => p.full_name === f.presenter)?.id ?? ""} onChange={(e) => { const p = people.find((x) => x.id === e.target.value); setF({ ...f, presenter: p?.full_name ?? "", presenter_role: p?.role ?? "" }); }} className={`${inp} mt-1 text-foreground`}>
                  <option value="">{f.presenter || "اختر من منسوبي المدرسة"}</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.full_name} — {p.role}</option>)}
                </select></label>
            </div>
            <div className="rounded-xl border border-border p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2"><b>سجل الحضور ({ar(f.attendees.length)})</b>
                <select value={pick} onChange={(e) => { addAtt(e.target.value); setPick(""); }} className={`${inp} ms-auto max-w-xs`}>
                  <option value="">+ إضافة حاضر</option><option value="__all">إضافة جميع المنسوبين</option>
                  {people.filter((p) => !f.attendees.some((a) => a.id === p.id)).map((p) => <option key={p.id} value={p.id}>{p.full_name} — {p.role}</option>)}
                </select></div>
              <table className="w-full text-sm"><thead><tr className="border-b border-border text-right"><th className="p-2 w-10">م</th><th className="p-2">الاسم</th><th className="p-2">المسمى الوظيفي</th><th className="p-2 w-10" /></tr></thead>
                <tbody>{f.attendees.map((a, i) => (
                  <tr key={a.id} className="border-b border-border/60"><td className="p-2">{ar(i + 1)}</td><td className="p-2">{a.name}</td><td className="p-2 text-xs text-muted-foreground">{a.role}</td>
                    <td className="p-2"><button onClick={() => setF({ ...f, attendees: f.attendees.filter((x) => x.id !== a.id) })} className="text-destructive" aria-label="إزالة"><Trash2 className="h-4 w-4" /></button></td></tr>))}</tbody></table>
            </div>
            <div className="flex gap-2"><Button onClick={() => void save()} disabled={saving}><Save className="h-4 w-4" /> حفظ</Button><Button variant="outline" onClick={() => setPrinting(f)}><Printer className="h-4 w-4" /> طباعة</Button></div>
          </section>
        )}

        <div className="relative"><Search className="absolute top-2.5 right-3 h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالعنوان أو المكان أو المنفذ أو التاريخ" className={`${inp} pr-9`} /></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((w) => (
            <div key={w.id} className="ds-card p-4">
              <span className="rounded-full border border-gold/50 bg-gold/15 px-2 py-0.5 text-xs font-bold text-gold">{w.kind}</span>
              <div className="mt-2 font-bold">{w.title}</div>
              <div className="mt-1 text-xs text-muted-foreground">{dayName(w.exec_date)} {w.exec_date} · {w.place || "—"} · {ar(durationHours(w.start_time, w.end_time))} س</div>
              <div className="text-xs text-muted-foreground">المنفذ: {w.presenter || "—"} · الحضور: {ar(w.attendees?.length ?? 0)}</div>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setF({ ...w, attendees: w.attendees ?? [] })}><Pencil className="h-3.5 w-3.5" /> تعديل</Button>
                <Button size="sm" variant="outline" onClick={() => setPrinting(w)}><Printer className="h-3.5 w-3.5" /> طباعة</Button>
                <Button size="sm" variant="outline" className="ms-auto text-destructive" onClick={() => void remove(w)} aria-label="حذف"><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            </div>))}
          {!shown.length && <p className="text-sm text-muted-foreground">لا توجد سجلات.</p>}
        </div>
      </main>
    </div>
  );
}

function PrintDoc({ w }: { w: W }) {
  const cell = "border border-foreground/60 p-2";
  const [principal, setPrincipal] = useState("");
  useEffect(() => { void supabase.from("school_profile").select("principal_name").eq("id", 1).maybeSingle().then(({ data }) => setPrincipal(data?.principal_name ?? "")); }, []);
  return (
    <div dir="rtl" className="ws-print mx-auto max-w-[210mm] bg-background p-6 text-foreground">
      <style>{`@media print{@page{size:A4 portrait;margin:10mm}html,body{background:var(--print-paper)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.ws-print{padding:0!important;max-width:none!important}.ws-print tr{break-inside:avoid}}`}</style>
      <PrintHeader title={`سجل حضور ${w.kind}`} />
      <table className="mb-4 w-full border-collapse text-sm"><tbody>
        <tr><td className={`${cell} w-[18%] font-bold`}>عنوان النشاط</td><td className={cell} colSpan={3}>{w.title}</td></tr>
        <tr><td className={`${cell} font-bold`}>النوع</td><td className={cell}>{w.kind}</td><td className={`${cell} w-[18%] font-bold`}>مكان التنفيذ</td><td className={cell}>{w.place || "—"}</td></tr>
        <tr><td className={`${cell} font-bold`}>اليوم والتاريخ</td><td className={cell}>{dayName(w.exec_date)} {hijri(w.exec_date)} ({w.exec_date})</td><td className={`${cell} font-bold`}>الوقت والمدة</td><td className={cell}>{w.start_time || "—"} – {w.end_time || "—"} ({ar(durationHours(w.start_time, w.end_time))} ساعة)</td></tr>
        <tr><td className={`${cell} font-bold`}>منفذ النشاط</td><td className={cell} colSpan={3}>{w.presenter || "—"}{w.presenter_role ? ` — ${w.presenter_role}` : ""}</td></tr>
      </tbody></table>
      <table className="w-full border-collapse text-sm"><thead><tr className="bg-muted"><th className={`${cell} w-10`}>م</th><th className={cell}>الاسم</th><th className={cell}>المسمى الوظيفي</th><th className={`${cell} w-[28%]`}>التوقيع</th></tr></thead>
        <tbody>{w.attendees.map((a, i) => <tr key={a.id} className="h-10"><td className={`${cell} text-center`}>{ar(i + 1)}</td><td className={cell}>{a.name}</td><td className={cell}>{a.role}</td><td className={cell} /></tr>)}</tbody></table>
      <div className="mt-12 flex justify-end"><div className="w-64 text-center font-bold"><div>مدير المدرسة / {principal || "…"}{principal ? "" : ""}</div><div className="mt-10 border-t border-dashed border-foreground/60 pt-1 text-xs font-normal">التوقيع</div></div></div>
    </div>
  );
}
