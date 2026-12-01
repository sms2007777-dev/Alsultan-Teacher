import { useEffect, useMemo, useState } from "react";
import { includedAttendancePeople } from '@/lib/attendance-roster-browser';
import { createPortal } from "react-dom";
import { History, Pencil, Plus, Printer, Search, Settings, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";

export const ACTIONS = ["تنبيه شفوي", "تنبيه خطي 1", "تنبيه خطي 2", "تنبيه خطي 3", "مساءلة", "مساءلة ولفت نظر 1", "مساءلة ولفت نظر 2"];
const TITLES = ["وكيل", "معلم", "موجه طلابي", "رائد نشاط", "إداري"];
type Level = { minutes: number; action: string };
type Act = { level: number; action: string; date: string; note: string };
type Entry = { id: string; person_id: string | null; is_staff: boolean; person_name: string; national_id: string; specialization: string; assignment: string; job_title: string; manual_minutes: number | null; actions: Act[] };
type Person = { id: string; name: string; nid: string; spec: string; assign: string; staff: boolean };

/** المستوى المستحق: أعلى حدّ بلغه إجمالي الدقائق */
export function dueLevel(levels: Level[], total: number): Level | null {
  return [...levels].sort((a, b) => a.minutes - b.minutes).filter((l) => total >= l.minutes).pop() ?? null;
}

const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const hijri = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00")); } catch { return d; } };
const inp = "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";
const blank = (): Omit<Entry, "id"> => ({ person_id: null, is_staff: false, person_name: "", national_id: "", specialization: "", assignment: "", job_title: "معلم", manual_minutes: null, actions: [] });

function ActionSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const known = ACTIONS.includes(value);
  return (
    <div className="flex gap-2">
      <select className={inp} value={known ? value : "__other"} onChange={(e) => onChange(e.target.value === "__other" ? "" : e.target.value)}>
        {ACTIONS.map((a) => <option key={a}>{a}</option>)}<option value="__other">أخرى (يدوي)</option>
      </select>
      {!known && <input className={inp} placeholder="اكتب الإجراء" value={value} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

export function LateRegister() {
  const [people, setPeople] = useState<Person[]>([]);
  const [mins, setMins] = useState<Record<string, number>>({});
  const [entries, setEntries] = useState<Entry[]>([]);
  const [levels, setLevels] = useState<Level[]>([]);
  const [school, setSchool] = useState("");
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Omit<Entry, "id"> | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [settings, setSettings] = useState<Level[] | null>(null);
  const [hist, setHist] = useState<Entry | null>(null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [print, setPrint] = useState<{ mode: "one"; e: Entry } | { mode: "all" } | null>(null);

  async function load() {
    const y = new Date().getFullYear();
    const [t, s, a, b, e, st, sp] = await Promise.all([
      supabase.from("teachers").select("id, full_name, national_id, specialization"),
      supabase.from("staff").select("id, full_name, national_id, position").eq("is_active", true),
      supabase.from("teacher_lateness").select("teacher_id, minutes").eq("excused", false).gte("late_date", `${y}-01-01`).lte("late_date", `${y}-12-31`).limit(10000),
      supabase.from("staff_lateness").select("teacher_id, minutes").eq("excused", false).gte("late_date", `${y}-01-01`).lte("late_date", `${y}-12-31`).limit(10000),
      supabase.from("late_register_entries").select("*").order("person_name"),
      supabase.from("late_register_settings").select("levels").eq("id", 1).maybeSingle(),
      supabase.from("school_profile").select("school_name").eq("id", 1).maybeSingle(),
    ]);
    const ps: Person[] = (await includedAttendancePeople([
      ...(t.data ?? []).map((r) => ({ id: r.id, name: r.full_name, nid: r.national_id, spec: r.specialization, assign: r.specialization ? `تدريس ${r.specialization}` : "تدريس", staff: false })),
      ...(s.data ?? []).map((r) => ({ id: r.id, name: r.full_name, nid: r.national_id, spec: "", assign: r.position, staff: true })),
    ])).sort((x, z) => x.name.localeCompare(z.name, "ar"));
    setPeople(ps);
    const m: Record<string, number> = {};
    [...(a.data ?? []), ...(b.data ?? [])].forEach((r) => { m[r.teacher_id] = (m[r.teacher_id] ?? 0) + r.minutes; });
    setMins(m);
    setEntries((e.data ?? []) as unknown as Entry[]);
    setLevels(((st.data?.levels ?? []) as Level[]).sort((x, z) => x.minutes - z.minutes));
    setSchool(sp.data?.school_name ?? "");
  }
  useEffect(() => { void load(); }, []);

  const total = (e: Pick<Entry, "person_id" | "manual_minutes">) => e.manual_minutes ?? (e.person_id ? mins[e.person_id] ?? 0 : 0);
  const shown = useMemo(() => entries.filter((e) => !q.trim() || e.person_name.includes(q.trim()) || e.national_id.includes(q.trim())), [entries, q]);

  function choosePerson(name: string) {
    const p = people.find((x) => x.name === name);
    setForm((f) => f && (p ? { ...f, person_name: p.name, person_id: p.id, is_staff: p.staff, national_id: p.nid, specialization: p.spec, assignment: p.assign, job_title: p.staff ? (TITLES.find((t) => p.assign.includes(t)) ?? "إداري") : "معلم" } : { ...f, person_name: name, person_id: null }));
  }
  async function save() {
    if (!form?.person_name.trim()) { toast.error("اكتب اسم الموظف"); return; }
    const { data: u } = await supabase.auth.getUser();
    const payload = { ...form, person_name: form.person_name.trim(), job_title: form.job_title.trim() || "أخرى" };
    const res = editId ? await supabase.from("late_register_entries").update(payload).eq("id", editId) : await supabase.from("late_register_entries").insert({ ...payload, created_by: u.user?.id ?? null });
    if (res.error) { toast.error("تعذّر الحفظ"); return; }
    toast.success("تم الحفظ"); setForm(null); setEditId(null); void load();
  }
  async function remove(id: string) {
    if (!confirm("حذف سجل الموظف وكل إجراءاته؟")) return;
    const { error } = await supabase.from("late_register_entries").delete().eq("id", id);
    if (error) { toast.error("تعذّر الحذف"); return; } toast.success("تم الحذف"); void load();
  }
  async function recordAction(e: Entry, lvl: Level) {
    const action = (pick[e.id] ?? lvl.action).trim();
    if (!action) { toast.error("اكتب الإجراء"); return; }
    let note = "";
    if (e.actions.some((a) => a.action === action && a.level === lvl.minutes)) {
      note = prompt("هذا الإجراء سبق اتخاذه لنفس المستوى. اكتب مبرر التكرار:")?.trim() ?? "";
      if (!note) { toast.error("لا يمكن تكرار الإجراء نفسه دون مبرر"); return; }
    }
    const actions = [...e.actions, { level: lvl.minutes, action, date: today(), note }];
    const { error } = await supabase.from("late_register_entries").update({ actions }).eq("id", e.id);
    if (error) { toast.error("تعذّر تسجيل الإجراء"); return; }
    toast.success("تم تسجيل الإجراء"); void load();
  }
  async function delAction(e: Entry, i: number) {
    if (!confirm("حذف هذا الإجراء من السجل؟")) return;
    const actions = e.actions.filter((_, k) => k !== i);
    await supabase.from("late_register_entries").update({ actions }).eq("id", e.id);
    setHist({ ...e, actions }); void load();
  }
  async function saveSettings() {
    if (!settings) return;
    const clean = settings.filter((l) => l.minutes > 0).sort((a, b) => a.minutes - b.minutes);
    if (new Set(clean.map((l) => l.minutes)).size !== clean.length) { toast.error("يوجد مستوى مكرر"); return; }
    const { error } = await supabase.from("late_register_settings").upsert({ id: 1, levels: clean, updated_at: new Date().toISOString() });
    if (error) { toast.error("تعذّر حفظ الإعدادات"); return; }
    toast.success("تم حفظ المستويات"); setSettings(null); void load();
  }
  function doPrint(p: typeof print) { setPrint(p); setTimeout(() => printPage(), 200); }

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm" dir="rtl">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="ml-auto font-display text-xl">سجل التأخر والتنبيهات</h2>
        <div className="relative"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><input className={inp + " w-64 pr-9"} placeholder="بحث بالاسم أو رقم الهوية" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button onClick={() => { setForm(blank()); setEditId(null); }} className="inline-flex h-11 items-center gap-1 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"><Plus className="h-4 w-4" />إضافة موظف</button>
        <button onClick={() => setSettings(levels.map((l) => ({ ...l })))} className="inline-flex h-11 items-center gap-1 rounded-lg border border-border px-4 text-sm"><Settings className="h-4 w-4" />إعدادات المستويات</button>
        <button onClick={() => doPrint({ mode: "all" })} className="inline-flex h-11 items-center gap-1 rounded-lg border border-border px-4 text-sm"><Printer className="h-4 w-4" />التقرير الإجمالي</button>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">الدقائق تُحسب تلقائيًا من التأخر بدون عذر المسجل في المنصة للعام الحالي، ويمكن إدخالها يدويًا. المستويات: {levels.map((l) => ar(l.minutes)).join("، ")} دقيقة.</p>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-sm">
          <thead><tr className="border-b border-border text-muted-foreground">{["الاسم", "رقم الهوية", "المسمى الوظيفي", "إجمالي الدقائق", "المستوى المستحق", "الإجراء", "آخر إجراء", ""].map((h) => <th key={h} className="p-2 text-right font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {shown.map((e) => {
              const tot = total(e); const lvl = dueLevel(levels, tot); const last = e.actions[e.actions.length - 1];
              return (
                <tr key={e.id} className="border-b border-border/60 align-middle">
                  <td className="p-2 font-medium">{e.person_name}</td>
                  <td className="p-2">{e.national_id || "—"}</td>
                  <td className="p-2">{e.job_title}</td>
                  <td className="p-2">{ar(tot)} د{e.manual_minutes != null && <span className="mr-1 text-[11px] text-gold">(يدوي)</span>}</td>
                  <td className="p-2">{lvl ? <span className="rounded-full bg-destructive/10 px-2 py-1 text-xs font-bold text-destructive">{ar(lvl.minutes)} دقيقة</span> : <span className="text-muted-foreground">لم يبلغ</span>}</td>
                  <td className="p-2 min-w-[260px]">{lvl ? <div className="flex gap-2"><div className="flex-1"><ActionSelect value={pick[e.id] ?? lvl.action} onChange={(v) => setPick((p) => ({ ...p, [e.id]: v }))} /></div><button onClick={() => recordAction(e, lvl)} className="h-11 rounded-lg bg-primary px-3 text-xs text-primary-foreground">تسجيل</button></div> : "—"}</td>
                  <td className="p-2 text-xs">{last ? <>{last.action}<span className="block text-gold">{hijri(last.date)}</span></> : "—"}</td>
                  <td className="p-2"><div className="flex gap-1">
                    <button aria-label="سجل الإجراءات" onClick={() => setHist(e)} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted"><History className="h-4 w-4" /></button>
                    <button aria-label="طباعة" onClick={() => doPrint({ mode: "one", e })} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted"><Printer className="h-4 w-4" /></button>
                    <button aria-label="تعديل" onClick={() => { const { id, ...rest } = e; setForm(rest); setEditId(id); }} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted"><Pencil className="h-4 w-4" /></button>
                    <button aria-label="حذف" onClick={() => remove(e.id)} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted"><Trash2 className="h-4 w-4 text-destructive" /></button>
                  </div></td>
                </tr>
              );
            })}
            {!shown.length && <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">لا توجد سجلات — اضغط «إضافة موظف»</td></tr>}
          </tbody>
        </table>
      </div>

      {form && (
        <Modal title={editId ? "تعديل بيانات الموظف" : "إضافة موظف إلى السجل"} onClose={() => setForm(null)}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Fld label="اسم المعلم/الإداري"><input list="lr-people" className={inp} value={form.person_name} onChange={(e) => choosePerson(e.target.value)} placeholder="اختر من القائمة أو اكتب يدويًا" /><datalist id="lr-people">{people.map((p) => <option key={p.id} value={p.name} />)}</datalist></Fld>
            <Fld label="رقم الهوية"><input className={inp} value={form.national_id} onChange={(e) => setForm({ ...form, national_id: e.target.value })} /></Fld>
            <Fld label="التخصص"><input className={inp} value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} /></Fld>
            <Fld label="العمل المكلف به"><input className={inp} value={form.assignment} onChange={(e) => setForm({ ...form, assignment: e.target.value })} /></Fld>
            <Fld label="المسمى الوظيفي"><div className="flex gap-2"><select className={inp} value={TITLES.includes(form.job_title) ? form.job_title : "__o"} onChange={(e) => setForm({ ...form, job_title: e.target.value === "__o" ? "" : e.target.value })}>{TITLES.map((t) => <option key={t}>{t}</option>)}<option value="__o">أخرى</option></select>{!TITLES.includes(form.job_title) && <input className={inp} placeholder="اكتب المسمى" value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} />}</div></Fld>
            <Fld label="الجهة"><input className={inp + " bg-muted"} value={school || "—"} readOnly /></Fld>
            <Fld label={`دقائق التأخر (من المنصة: ${ar(form.person_id ? mins[form.person_id] ?? 0 : 0)})`}><input type="number" min={0} className={inp} placeholder="اتركه فارغًا للحساب التلقائي" value={form.manual_minutes ?? ""} onChange={(e) => setForm({ ...form, manual_minutes: e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0) })} /></Fld>
          </div>
          <div className="mt-4 flex gap-2"><button onClick={save} className="h-11 rounded-lg bg-primary px-5 text-sm text-primary-foreground">حفظ</button><button onClick={() => setForm(null)} className="h-11 rounded-lg border border-border px-5 text-sm">إلغاء</button></div>
        </Modal>
      )}

      {settings && (
        <Modal title="إعدادات مستويات التنبيه" onClose={() => setSettings(null)}>
          <div className="space-y-2">
            {settings.map((l, i) => (
              <div key={i} className="flex items-center gap-2">
                <input type="number" min={1} className={inp + " w-28"} value={l.minutes || ""} onChange={(e) => setSettings(settings.map((x, k) => k === i ? { ...x, minutes: Number(e.target.value) || 0 } : x))} /><span className="text-xs">دقيقة</span>
                <div className="flex-1"><ActionSelect value={l.action} onChange={(v) => setSettings(settings.map((x, k) => k === i ? { ...x, action: v } : x))} /></div>
                <button aria-label="حذف المستوى" onClick={() => setSettings(settings.filter((_, k) => k !== i))} className="grid h-9 w-9 place-items-center"><Trash2 className="h-4 w-4 text-destructive" /></button>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-2"><button onClick={() => setSettings([...settings, { minutes: 0, action: ACTIONS[0]! }])} className="h-11 rounded-lg border border-border px-4 text-sm"><Plus className="ml-1 inline h-4 w-4" />مستوى جديد</button><button onClick={saveSettings} className="h-11 rounded-lg bg-primary px-5 text-sm text-primary-foreground">حفظ</button></div>
        </Modal>
      )}

      {hist && (
        <Modal title={`سجل إجراءات: ${hist.person_name}`} onClose={() => setHist(null)}>
          {hist.actions.length ? <table className="w-full text-sm"><thead><tr className="text-muted-foreground">{["التاريخ", "المستوى", "الإجراء", "المبرر", ""].map((h) => <th key={h} className="p-2 text-right">{h}</th>)}</tr></thead>
            <tbody>{hist.actions.map((a, i) => <tr key={i} className="border-t border-border"><td className="p-2">{hijri(a.date)}</td><td className="p-2">{ar(a.level)} د</td><td className="p-2">{a.action}</td><td className="p-2">{a.note || "—"}</td><td><button aria-label="حذف" onClick={() => delAction(hist, i)}><Trash2 className="h-4 w-4 text-destructive" /></button></td></tr>)}</tbody></table>
            : <p className="text-sm text-muted-foreground">لا توجد إجراءات سابقة.</p>}
        </Modal>
      )}

      {print && createPortal(
        <div className="lr-print" dir="rtl">
          {print.mode === "one" ? (() => { const e = print.e; const tot = total(e); const lvl = dueLevel(levels, tot); return (<>
            <PrintHeader title="سجل التأخر والتنبيهات" />
            <table><tbody>{[["الاسم", e.person_name], ["رقم الهوية", e.national_id], ["التخصص", e.specialization], ["العمل المكلف به", e.assignment], ["المسمى الوظيفي", e.job_title], ["الجهة", school], ["إجمالي دقائق التأخر", `${ar(tot)} دقيقة`], ["المستوى المستحق", lvl ? `${ar(lvl.minutes)} دقيقة` : "لم يبلغ أي مستوى"]].map(([k, v]) => <tr key={k}><th style={{ width: "32%" }}>{k}</th><td style={{ textAlign: "right" }}>{v || "—"}</td></tr>)}</tbody></table>
            <h3>سجل الإجراءات</h3>
            <table><thead><tr><th>م</th><th>التاريخ</th><th>المستوى</th><th>الإجراء</th><th>المبرر</th></tr></thead><tbody>{e.actions.map((a, i) => <tr key={i}><td>{ar(i + 1)}</td><td>{hijri(a.date)}</td><td>{ar(a.level)} د</td><td>{a.action}</td><td>{a.note}</td></tr>)}{!e.actions.length && <tr><td colSpan={5}>لا توجد إجراءات</td></tr>}</tbody></table>
            <div className="lr-sign"><span>توقيع المنسوب: ................</span><span>مدير المدرسة: ................</span></div>
          </>); })() : (<>
            <PrintHeader title="التقرير الإجمالي لسجل التأخر والتنبيهات" />
            <table><thead><tr><th>م</th><th>الاسم</th><th>رقم الهوية</th><th>المسمى</th><th>الدقائق</th><th>المستوى المستحق</th><th>آخر إجراء</th></tr></thead>
              <tbody>{shown.map((e, i) => { const tot = total(e); const l = dueLevel(levels, tot); const last = e.actions[e.actions.length - 1]; return <tr key={e.id}><td>{ar(i + 1)}</td><td style={{ textAlign: "right" }}>{e.person_name}</td><td>{e.national_id}</td><td>{e.job_title}</td><td>{ar(tot)}</td><td>{l ? ar(l.minutes) : "—"}</td><td>{last ? `${last.action} (${hijri(last.date)})` : "—"}</td></tr>; })}</tbody></table>
            <div className="lr-sign"><span></span><span>مدير المدرسة: ................</span></div>
          </>)}
        </div>, document.body)}
      <style>{`.lr-print{display:none}@media print{@page{size:A4 portrait;margin:10mm}body:has(>.lr-print)>*:not(.lr-print){display:none!important}.lr-print{display:block!important;background:var(--print-paper);color:var(--print-ink);font-size:10.5pt}.lr-print table{width:100%;border-collapse:collapse;margin-top:3mm}.lr-print th,.lr-print td{border:1px solid var(--print-rule);padding:4px 5px;text-align:center}.lr-print th{background:var(--royal-100)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.lr-print tr{break-inside:avoid}.lr-print h3{font-weight:800;margin:5mm 0 1mm}.lr-sign{display:flex;justify-content:space-between;margin-top:12mm;font-weight:700}}`}</style>
    </section>
  );
}

function Fld({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-sm font-medium text-muted-foreground">{label}</span>{children}</label>;
}
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4" dir="rtl" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center"><h3 className="ml-auto text-lg font-bold">{title}</h3><button aria-label="إغلاق" onClick={onClose}><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  );
}
