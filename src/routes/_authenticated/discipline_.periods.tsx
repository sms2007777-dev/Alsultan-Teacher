import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { DayOffBanner } from "@/hooks/use-school-day-off";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Pencil, Printer, Save, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { DAYS, ar, classLabel, compareClasses } from "@/lib/schedule-utils";
import { MissedDuty } from "@/components/missed-duty";

export const Route = createFileRoute("/_authenticated/discipline_/periods")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin) throw redirect({ to: "/discipline" });
  },
  head: () => ({ meta: [
    { title: "متابعة الحصص | منصة السلطان المدرسية" },
    { name: "description", content: "استمارة متابعة تأخر دخول الحصص والخروج قبل انتهائها مع التقارير والإحصائيات." },
    { property: "og:title", content: "متابعة الحصص | منصة السلطان المدرسية" },
    { property: "og:description", content: "رصد مخالفات الحصص والإجراءات المتخذة وتقارير الانضباط." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: PeriodsPage,
});

const VIOLATIONS = { late_entry: "تأخر الدخول للحصة", early_exit: "الخروج قبل انتهاء الحصة" } as const;
const LESSONS = { basic: "أساسية", substitute: "انتظار", activity: "نشاط" } as const;
const ACTIONS = { alert_sign: "تنبيه المعلم والتوقيع على استمارة المتابعة", count_minutes: "حصر دقائق التأخر عند التكرار", manual: "إجراء آخر (يُكتب يدويًا)" } as const;
type V = keyof typeof VIOLATIONS; type L = keyof typeof LESSONS; type A = keyof typeof ACTIONS;
type Rec = { id: string; teacher_id: string; followup_date: string; day_name: string; grade: string; section: string; violation: V; lesson_type: L; minutes: number; action: A; action_note: string; signature: string; notes: string };
type Form = Omit<Rec, "id">;

const coll = new Intl.Collator("ar-SA");
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const dayOf = (d: string) => { const w = new Date(d + "T12:00:00").getDay(); return w <= 4 ? DAYS[w] ?? "" : ""; };
const hijri = (d: string) => new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00"));
const blank = (): Form => ({ teacher_id: "", followup_date: today(), day_name: dayOf(today()), grade: "", section: "", violation: "late_entry", lesson_type: "basic", minutes: 0, action: "alert_sign", action_note: "", signature: "", notes: "" });
const actionText = (r: Pick<Rec, "action" | "action_note">) => (r.action === "manual" ? r.action_note || "—" : ACTIONS[r.action]);
const inp = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none";

function PeriodsPage() {
  const [teachers, setTeachers] = useState<{ id: string; full_name: string }[]>([]);
  const [classes, setClasses] = useState<{ grade: string; section: string }[]>([]);
  const [recs, setRecs] = useState<Rec[]>([]);
  const [f, setF] = useState<Form>(blank());
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState({ teacher: "", from: "", to: "" });
  const [printMode, setPrintMode] = useState<"form" | "report" | null>(null);
  const [printRec, setPrintRec] = useState<Form | null>(null);
  const [duties, setDuties] = useState<{id:string;teacher_id:string;late_date:string;minutes:number;excused:boolean;note:string;person_name:string}[]>([]);

  async function load() {
    const [t, c, r] = await Promise.all([
      supabase.from("teachers").select("id,full_name"),
      supabase.from("classes").select("grade,section"),
      supabase.from("period_followups").select("*").order("followup_date", { ascending: false }).order("created_at", { ascending: false }),
    ]);
    setTeachers((t.data ?? []).sort((a, b) => coll.compare(a.full_name, b.full_name)));
    const seen = new Set<string>();
    setClasses((c.data ?? []).filter((x) => { const k = x.grade + "|" + x.section; if (seen.has(k)) return false; seen.add(k); return true; }).sort(compareClasses));
    setRecs((r.data ?? []) as Rec[]);
    const [tl,sl,dr] = await Promise.all([
      supabase.from("teacher_lateness").select("id,teacher_id,late_date,minutes,excused,note").eq("kind","missed_duty"),
      supabase.from("staff_lateness").select("id,teacher_id,late_date,minutes,excused,note").eq("kind","missed_duty"),
      supabase.from("duty_roster").select("duty_date,person_id,person_name,is_staff"),
    ]);
    if(tl.error||sl.error||dr.error)toast.error("تعذر تحميل تفاصيل عدم حضور المناوبة");
    setDuties([...(tl.data??[]).map(x=>({...x,person_name:dr.data?.find(d=>!d.is_staff&&d.person_id===x.teacher_id&&d.duty_date===x.late_date)?.person_name??t.data?.find(p=>p.id===x.teacher_id)?.full_name??"—"})),...(sl.data??[]).map(x=>({...x,person_name:dr.data?.find(d=>d.is_staff&&d.person_id===x.teacher_id&&d.duty_date===x.late_date)?.person_name??"—"}))]);
  }
  useEffect(() => { void load(); }, []);

  const grades = useMemo(() => [...new Set(classes.map((c) => c.grade))], [classes]);
  const sections = useMemo(() => classes.filter((c) => c.grade === f.grade).map((c) => c.section), [classes, f.grade]);
  const name = (id: string) => teachers.find((t) => t.id === id)?.full_name ?? "—";
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  async function save(): Promise<void> {
    if (!f.teacher_id || !f.followup_date || !f.grade || !f.section) { toast.error("اختر المعلم والتاريخ والصف والفصل"); return; }
    if (f.minutes <= 0) { toast.error("أدخل مدة التأخر بالدقائق"); return; }
    if (f.action === "manual" && !f.action_note.trim()) { toast.error("اكتب الإجراء المتخذ"); return; }
    if (!confirm(editId ? "تأكيد حفظ التعديلات؟" : "تأكيد حفظ الاستمارة؟")) return;
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const payload = { ...f, day_name: dayOf(f.followup_date) || f.day_name, action_note: f.action === "manual" ? f.action_note.trim() : "" };
    const res = editId
      ? await supabase.from("period_followups").update(payload).eq("id", editId)
      : await supabase.from("period_followups").insert({ ...payload, created_by: u.user?.id ?? null });
    setBusy(false);
    if (res.error) { toast.error(res.error.code === "23505" ? "يوجد سجل مطابق لنفس المعلم والتاريخ والفصل ونوع المخالفة والحصة" : "تعذّر الحفظ"); return; }
    toast.success(editId ? "تم حفظ التعديلات" : "تم حفظ الاستمارة");
    setF(blank()); setEditId(null); void load();
  }
  async function remove(id: string): Promise<void> {
    if (!confirm("حذف هذا السجل نهائيًا؟")) return;
    const { error } = await supabase.from("period_followups").delete().eq("id", id);
    if (error) { toast.error("تعذّر الحذف"); return; }
    toast.success("تم الحذف"); void load();
  }
  function edit(r: Rec) { const { id, ...rest } = r; setF(rest); setEditId(id); window.scrollTo({ top: 0, behavior: "smooth" }); }

  const filtered = recs.filter((r) => (!q.teacher || r.teacher_id === q.teacher) && (!q.from || r.followup_date >= q.from) && (!q.to || r.followup_date <= q.to));
  const reportPeople = [...new Map([...teachers,...duties.map(r=>({id:r.teacher_id,full_name:r.person_name}))].map(p=>[p.id,p])).values()].sort((a,b)=>coll.compare(a.full_name,b.full_name));
  const filteredDuties = duties.filter(r=>(!q.teacher||r.teacher_id===q.teacher)&&(!q.from||r.late_date>=q.from)&&(!q.to||r.late_date<=q.to));
  const dutyMinutes = filteredDuties.reduce((sum,r)=>sum+r.minutes,0);
  const stats = useMemo(() => {
    const by = new Map<string, { count: number; minutes: number }>();
    filtered.forEach((r) => { const s = by.get(r.teacher_id) ?? { count: 0, minutes: 0 }; s.count++; s.minutes += r.minutes; by.set(r.teacher_id, s); });
    filteredDuties.forEach(r=>{const s=by.get(r.teacher_id)??{count:0,minutes:0};s.count++;s.minutes+=r.minutes;by.set(r.teacher_id,s);});
    const pool = q.teacher ? reportPeople.filter((t) => t.id === q.teacher) : reportPeople;
    return {
      bad: pool.filter((t) => by.has(t.id)).map((t) => ({ ...t, ...(by.get(t.id)??{count:0,minutes:0}) })).sort((a, b) => b.minutes - a.minutes),
      good: pool.filter((t) => !by.has(t.id)),
      total: filtered.length, minutes: filtered.reduce((s, r) => s + r.minutes, 0),
    };
  }, [filtered, filteredDuties, reportPeople, q.teacher]);

  function doPrint(mode: "form" | "report", rec?: Form) {
    setPrintRec(rec ?? null); setPrintMode(mode);
    setTimeout(() => { printPage(); }, 150);
  }
  const range = q.from || q.to ? `الفترة: ${q.from ? hijri(q.from) : "البداية"} — ${q.to ? hijri(q.to) : "اليوم"}` : "جميع السجلات";

  return (
    <div className="min-h-screen bg-background font-sans text-foreground" dir="rtl">
      <style>{`@media print{
        @page{size:A4 ${printMode === "report" ? "landscape" : "portrait"};margin:10mm}
        body *{visibility:hidden!important}
        .pf-print,.pf-print *{visibility:visible!important}
        .pf-print{display:block!important;position:absolute;inset:0;width:100%;font-size:10.5pt;color:var(--print-ink)}
        .pf-print table{width:100%;border-collapse:collapse;table-layout:fixed}
        .pf-print th,.pf-print td{border:1px solid var(--print-rule);padding:4px 5px;text-align:center;word-break:break-word;vertical-align:middle}
        .pf-print th{background:var(--royal-100)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .pf-print tr{break-inside:avoid}
        .pf-print h3{font-size:11.5pt;font-weight:800;margin:4mm 0 2mm}
      }`}</style>

      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-8">
          <Link to="/discipline" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="العودة إلى الانضباط"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الانضباط المدرسي <span className="mx-1">/</span> <span className="font-medium text-foreground">متابعة الحصص</span></div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 pb-16 pt-8 sm:px-8 print:hidden">
        <h1 className="font-display text-3xl">متابعة الحصص</h1>

        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold">{editId ? "تعديل استمارة متابعة" : "استمارة متابعة جديدة"}</h2>
          <DayOffBanner date={f.followup_date} note="لا يُسمح بالإدخال في أيام الإجازات حسب التقويم المدرسي." />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Fld label="المعلم"><select className={inp} value={f.teacher_id} onChange={(e) => set("teacher_id", e.target.value)}><option value="">اختر المعلم</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select></Fld>
            <Fld label="التاريخ"><input type="date" className={inp} value={f.followup_date} onChange={(e) => setF((p) => ({ ...p, followup_date: e.target.value, day_name: dayOf(e.target.value) || p.day_name }))} /></Fld>
            <Fld label="اليوم"><select className={inp} value={f.day_name} onChange={(e) => set("day_name", e.target.value)}><option value="">اختر اليوم</option>{DAYS.map((d) => <option key={d}>{d}</option>)}</select></Fld>
            <Fld label="الصف"><select className={inp} value={f.grade} onChange={(e) => setF((p) => ({ ...p, grade: e.target.value, section: "" }))}><option value="">اختر الصف</option>{grades.map((g) => <option key={g}>{g}</option>)}</select></Fld>
            <Fld label="الفصل"><select className={inp} value={f.section} onChange={(e) => set("section", e.target.value)} disabled={!f.grade}><option value="">اختر الفصل</option>{sections.map((s) => <option key={s} value={s}>{classLabel(f.grade, s)}</option>)}</select></Fld>
            <Fld label="مدة التأخر (بالدقائق)"><input type="number" min={1} inputMode="numeric" className={inp} value={f.minutes || ""} onChange={(e) => set("minutes", Math.max(0, Number(e.target.value) || 0))} /></Fld>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Choice label="نوع المخالفة" opts={VIOLATIONS} value={f.violation} onChange={(v) => set("violation", v)} />
            <Choice label="نوع الحصة" opts={LESSONS} value={f.lesson_type} onChange={(v) => set("lesson_type", v)} />
            <Choice label="الإجراء المتخذ" opts={ACTIONS} value={f.action} onChange={(v) => set("action", v)} />
          </div>
          {f.action === "manual" && <Fld label="الإجراء (يدوي)" className="mt-4"><input className={inp} value={f.action_note} onChange={(e) => set("action_note", e.target.value)} placeholder="اكتب الإجراء المتخذ" /></Fld>}
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Fld label="التوقيع"><input className={inp} value={f.signature} onChange={(e) => set("signature", e.target.value)} placeholder="اسم الموقّع أو توقيع المعلم" /></Fld>
            <Fld label="ملاحظات"><textarea className={inp + " h-11 py-2"} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Fld>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={save} disabled={busy}><Save className="ml-1 h-4 w-4" />{editId ? "حفظ التعديلات" : "حفظ الاستمارة"}</Button>
            <Button variant="outline" onClick={() => doPrint("form", f)}><Printer className="ml-1 h-4 w-4" />طباعة الاستمارة</Button>
            {editId && <Button variant="ghost" onClick={() => { setEditId(null); setF(blank()); }}><X className="ml-1 h-4 w-4" />إلغاء التعديل</Button>}
          </div>
        </section>

        <MissedDuty onSaved={()=>void load()} />
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <h2 className="ml-auto text-lg font-bold">التقارير والإحصائيات</h2>
            <Fld label="المنسوب"><select className={inp + " min-w-48"} value={q.teacher} onChange={(e) => setQ({ ...q, teacher: e.target.value })}><option value="">جميع المنسوبين</option>{reportPeople.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select></Fld>
            <Fld label="من"><input type="date" className={inp} value={q.from} onChange={(e) => setQ({ ...q, from: e.target.value })} /></Fld>
            <Fld label="إلى"><input type="date" className={inp} value={q.to} onChange={(e) => setQ({ ...q, to: e.target.value })} /></Fld>
            <Button variant="outline" onClick={() => setQ({ teacher: "", from: "", to: "" })}><Search className="ml-1 h-4 w-4" />الكل</Button>
            <Button onClick={() => doPrint("report")}><Printer className="ml-1 h-4 w-4" />طباعة التقرير</Button>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="المنضبطون" v={stats.good.length} />
            <Stat label="غير المنضبطين" v={stats.bad.length} />
            <Stat label="عدد المخالفات" v={stats.total+filteredDuties.length} />
            <Stat label="مجموع الدقائق" v={stats.minutes+dutyMinutes} />
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-border p-3"><h3 className="mb-2 font-bold">غير المنضبطين</h3>
              {stats.bad.length ? <ul className="space-y-1 text-sm">{stats.bad.map((t) => <li key={t.id} className="flex justify-between gap-2"><span>{t.full_name}</span><span className="text-muted-foreground">{ar(t.count)} مخالفة · {ar(t.minutes)} د</span></li>)}</ul> : <p className="text-sm text-muted-foreground">لا يوجد</p>}</div>
            <div className="rounded-xl border border-border p-3"><h3 className="mb-2 font-bold">المنضبطون</h3>
              <p className="text-sm leading-7">{stats.good.map((t) => t.full_name).join("، ") || "لا يوجد"}</p></div>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead><tr className="border-b border-border text-muted-foreground">{["التاريخ", "المعلم", "الفصل", "المخالفة", "الحصة", "الدقائق", "الإجراء", "ملاحظات", ""].map((h) => <th key={h} className="p-2 text-right font-medium">{h}</th>)}</tr></thead>
              <tbody>{filtered.map((r) => (
                <tr key={r.id} className="border-b border-border/60">
                  <td className="p-2 whitespace-nowrap">{r.day_name} {hijri(r.followup_date)}</td>
                  <td className="p-2">{name(r.teacher_id)}</td>
                  <td className="p-2">{classLabel(r.grade, r.section)}</td>
                  <td className="p-2">{VIOLATIONS[r.violation]}</td>
                  <td className="p-2">{LESSONS[r.lesson_type]}</td>
                  <td className="p-2">{ar(r.minutes)}</td>
                  <td className="p-2">{actionText(r)}</td>
                  <td className="p-2">{r.notes || "—"}</td>
                  <td className="p-2"><div className="flex gap-1">
                    <Button size="icon" variant="ghost" aria-label="طباعة" onClick={() => doPrint("form", r)}><Printer className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="تعديل" onClick={() => edit(r)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="حذف" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </div></td>
                </tr>))}
                {!filtered.length && <tr><td colSpan={9} className="p-6 text-center text-muted-foreground">لا توجد سجلات</td></tr>}
              </tbody>
            </table>
          </div>
          <h3 className="mt-5 mb-3 font-bold">عدم حضور المناوبة · {ar(dutyMinutes)} دقيقة</h3>
          <DutyDetails rows={filteredDuties} />
        </section>
      </main>

      {printMode && (
        <div className="pf-print hidden" dir="rtl">
          {printMode === "form" && printRec ? (
            <>
              <PrintHeader title="استمارة متابعة الحصص" />
              <table style={{ marginTop: "4mm" }}><tbody>
                {[["اسم المعلم", name(printRec.teacher_id)], ["اليوم والتاريخ", `${printRec.day_name} ${hijri(printRec.followup_date)}`], ["الصف / الفصل", printRec.grade ? classLabel(printRec.grade, printRec.section) : ""], ["نوع المخالفة", VIOLATIONS[printRec.violation]], ["نوع الحصة", LESSONS[printRec.lesson_type]], ["مدة التأخر", printRec.minutes ? `${ar(printRec.minutes)} دقيقة` : ""], ["الإجراء المتخذ", actionText(printRec)], ["ملاحظات", printRec.notes]].map(([k, v]) => (
                  <tr key={k}><th style={{ width: "32%" }}>{k}</th><td style={{ textAlign: "right", height: "11mm" }}>{v}</td></tr>))}
              </tbody></table>
              <table style={{ marginTop: "12mm" }}><tbody><tr>
                <td style={{ border: "none", height: "24mm", verticalAlign: "top" }}>توقيع المعلم<br /><br />{printRec.signature || "........................"}</td>
                <td style={{ border: "none", verticalAlign: "top" }}>مدير المدرسة<br /><br />........................</td>
              </tr></tbody></table>
            </>
          ) : (
            <>
              <PrintHeader title="تقرير متابعة الحصص" sub={range} />
              <table style={{ marginTop: "3mm" }}><tbody><tr>
                <th>المنضبطون</th><td>{ar(stats.good.length)}</td><th>غير المنضبطين</th><td>{ar(stats.bad.length)}</td><th>عدد المخالفات</th><td>{ar(stats.total+filteredDuties.length)}</td><th>مجموع الدقائق</th><td>{ar(stats.minutes+dutyMinutes)}</td>
              </tr></tbody></table>
              <h3>تفاصيل المخالفات</h3>
              <table><thead><tr><th style={{ width: "4%" }}>م</th><th style={{ width: "13%" }}>التاريخ</th><th style={{ width: "17%" }}>المعلم</th><th style={{ width: "9%" }}>الفصل</th><th style={{ width: "12%" }}>المخالفة</th><th style={{ width: "7%" }}>الحصة</th><th style={{ width: "6%" }}>الدقائق</th><th style={{ width: "18%" }}>الإجراء</th><th>ملاحظات</th></tr></thead>
                <tbody>{filtered.map((r, i) => <tr key={r.id}><td>{ar(i + 1)}</td><td>{r.day_name} {hijri(r.followup_date)}</td><td>{name(r.teacher_id)}</td><td>{classLabel(r.grade, r.section)}</td><td>{VIOLATIONS[r.violation]}</td><td>{LESSONS[r.lesson_type]}</td><td>{ar(r.minutes)}</td><td>{actionText(r)}</td><td>{r.notes}</td></tr>)}
                  {!filtered.length && <tr><td colSpan={9}>لا توجد مخالفات</td></tr>}</tbody></table>
              <h3>عدم حضور المناوبة · {ar(dutyMinutes)} دقيقة</h3>
              <DutyDetails rows={filteredDuties} />
              <h3>غير المنضبطين</h3>
              <p>{stats.bad.map((t) => `${t.full_name} (${ar(t.count)} مخالفة، ${ar(t.minutes)} دقيقة)`).join("، ") || "لا يوجد"}</p>
              <h3>المنضبطون</h3>
              <p>{stats.good.map((t) => t.full_name).join("، ") || "لا يوجد"}</p>
              <table style={{ marginTop: "8mm" }}><tbody><tr><td style={{ border: "none" }}>مدير المدرسة: ........................</td><td style={{ border: "none" }}>التوقيع: ........................</td></tr></tbody></table>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Fld({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={"block " + className}><span className="mb-1.5 block text-sm font-medium text-muted-foreground">{label}</span>{children}</label>;
}
function Choice<T extends string>({ label, opts, value, onChange }: { label: string; opts: Record<T, string>; value: T; onChange: (v: T) => void }) {
  return (
    <div><span className="mb-1.5 block text-sm font-medium text-muted-foreground">{label}</span>
      <div className="flex flex-col gap-2">{(Object.keys(opts) as T[]).map((k) => (
        <button type="button" key={k} onClick={() => onChange(k)} className={"rounded-lg border px-3 py-2.5 text-right text-sm transition " + (value === k ? "border-primary bg-primary/10 font-bold text-primary" : "border-border hover:border-primary/50")}>{opts[k]}</button>
      ))}</div>
    </div>
  );
}
function Stat({ label, v }: { label: string; v: number }) {
  return <div className="rounded-xl border border-border bg-background p-4 text-center"><div className="font-display text-2xl font-extrabold text-primary">{ar(v)}</div><div className="mt-1 text-xs text-muted-foreground">{label}</div></div>;
}
function DutyDetails({rows}:{rows:{id:string;late_date:string;person_name:string;minutes:number;excused:boolean;note:string}[]}) {
  return <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{["اليوم والتاريخ","المنسوب","الدقائق","العذر","الملاحظات"].map(t=><th className="p-2 text-start" key={t}>{t}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id} className="border-b border-border"><td className="p-2">{dayOf(r.late_date)} {hijri(r.late_date)}</td><td className="p-2">{r.person_name}</td><td className="p-2">{ar(r.minutes)}</td><td className="p-2">{r.excused?"بعذر":"بدون عذر"}</td><td className="p-2">{r.note||"—"}</td></tr>)}{!rows.length&&<tr><td className="p-4 text-center text-muted-foreground" colSpan={5}>لا توجد سجلات</td></tr>}</tbody></table></div>;
}
