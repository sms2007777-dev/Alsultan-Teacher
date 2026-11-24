import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { format } from "date-fns";
import { arSA } from "date-fns/locale";
import { CalendarDays, Check, FileDown, Loader2, Plus, Printer, Save, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PrintHeader } from "@/components/print-header";
import { safePrint, printPage } from "@/lib/print";
import { ar } from "@/lib/schedule-utils";

type Teacher = { id: string; full_name: string };
type Plan = { id: string; academic_year: string; semester: number; visit_round: number; is_approved: boolean };
type Day = { key: string; date: string | null; teacherIds: string[] };

const YEAR = "1448";
const MAX_PER_DAY = 4;
const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dateFromIso = (v: string | null) => (v ? new Date(`${v}T12:00:00`) : undefined);
const dayName = (v: string | null) => (v ? dateFromIso(v)!.toLocaleDateString("ar-SA", { weekday: "long" }) : "—");
const hijriDate = (v: string | null) => (v ? dateFromIso(v)!.toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }) : "—");
const semesterName = (s: number) => (s === 1 ? "الفصل الدراسي الأول" : "الفصل الدراسي الثاني");
const roundName = (r: number) => (r === 1 ? "الزيارة الأولى" : "الزيارة الثانية");
const WEEKDAYS = [{ v: 0, l: "الأحد" }, { v: 1, l: "الاثنين" }, { v: 2, l: "الثلاثاء" }, { v: 3, l: "الأربعاء" }, { v: 4, l: "الخميس" }, { v: 5, l: "الجمعة" }, { v: 6, l: "السبت" }];
const newKey = () => Math.random().toString(36).slice(2);

export function VisitPlan({ teachers }: { teachers: Teacher[] }) {
  const [semester, setSemester] = useState(1);
  const [round, setRound] = useState(1);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [days, setDays] = useState<Day[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [printing, setPrinting] = useState(false);
  const autoPrinted = useRef(false);
  const [genOpen, setGenOpen] = useState(false);
  const [genPerDay, setGenPerDay] = useState(3);
  const [genWeekdays, setGenWeekdays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [genFrom, setGenFrom] = useState<string | null>(null);
  const [genTo, setGenTo] = useState<string | null>(null);
  const sorted = useMemo(() => [...teachers].sort((a, b) => a.full_name.localeCompare(b.full_name, "ar")), [teachers]);

  async function load(sem: number, rnd: number) {
    setLoading(true);
    const q = () => supabase.from("class_visit_plans").select("*").eq("academic_year", YEAR).eq("semester", sem).eq("visit_round", rnd).maybeSingle();
    let { data } = await q();
    if (!data) {
      const { data: u } = await supabase.auth.getUser();
      const created = await supabase.from("class_visit_plans").insert({ academic_year: YEAR, semester: sem, visit_round: rnd, created_by: u.user?.id ?? null }).select("*").single();
      data = created.data ?? (await q()).data;
    }
    if (!data) { toast.error("تعذّر تحميل خطة الزيارات"); setLoading(false); return; }
    const rows = await supabase.from("class_visit_plan_entries").select("*").eq("plan_id", data.id).order("visit_no");
    const grouped = new Map<string, Day>();
    for (const r of rows.data ?? []) {
      const k = r.visit_date ?? "none";
      if (!grouped.has(k)) grouped.set(k, { key: newKey(), date: r.visit_date, teacherIds: [] });
      if (r.teacher_id) grouped.get(k)!.teacherIds.push(r.teacher_id);
    }
    const list = [...grouped.values()];
    setPlan(data as Plan); setDays(list.length ? list : [{ key: newKey(), date: null, teacherIds: [] }]);
    setDirty(false); setLoading(false);
  }
  useEffect(() => { void load(semester, round); }, [semester, round]);

  useEffect(() => {
    const auto = new URLSearchParams(window.location.search).get("autoprint");
    if (!auto?.startsWith("visit-plan:")) return;
    const [, s, r] = auto.split(":");
    const ts = Number(s) || 1, tr = Number(r) || 1;
    if (ts !== semester) { setSemester(ts); return; }
    if (tr !== round) { setRound(tr); return; }
    if (!loading && plan && !autoPrinted.current) { autoPrinted.current = true; setPrinting(true); setTimeout(() => printPage(), 900); }
  }, [loading, plan, semester, round]);

  const assigned = new Set(days.flatMap((d) => d.teacherIds));
  const remaining = sorted.filter((t) => !assigned.has(t.id));
  const name = (id: string) => teachers.find((t) => t.id === id)?.full_name ?? "—";

  function edit(next: Day[]) { setDays(next); setDirty(true); }
  function setDate(i: number, v: Date | undefined) {
    const iso = v ? isoDate(v) : null;
    if (iso && days.some((d, j) => j !== i && d.date === iso)) { toast.error("هذا اليوم مضاف مسبقًا في الخطة"); return; }
    edit(days.map((d, j) => (j === i ? { ...d, date: iso } : d)));
  }
  function addTeacher(i: number, id: string) {
    if (!id) return;
    if ((days[i]?.teacherIds.length ?? 0) >= MAX_PER_DAY) { toast.info(`الحد الأقصى ${ar(MAX_PER_DAY)} معلمين في اليوم`); return; }
    edit(days.map((d, j) => (j === i ? { ...d, teacherIds: [...d.teacherIds, id] } : d)));
  }
  function removeTeacher(i: number, id: string) { edit(days.map((d, j) => (j === i ? { ...d, teacherIds: d.teacherIds.filter((x) => x !== id) } : d))); }
  function addDay() {
    const last = days[days.length - 1];
    if (last && (!last.date || last.teacherIds.length < 2)) { toast.info("اختر تاريخ اليوم الحالي ومعلمَين على الأقل قبل الانتقال لليوم التالي"); return; }
    let nextDate: string | null = null;
    if (last?.date) { const d = dateFromIso(last.date)!; do { d.setDate(d.getDate() + 1); } while (d.getDay() === 5 || d.getDay() === 6); nextDate = isoDate(d); }
    edit([...days, { key: newKey(), date: nextDate, teacherIds: [] }]);
  }
  function generate() {
    if (!genFrom || !genTo) { toast.error("حدّد تاريخ البداية والنهاية"); return; }
    if (genFrom > genTo) { toast.error("تاريخ البداية يجب أن يسبق تاريخ النهاية"); return; }
    if (!genWeekdays.length) { toast.error("اختر يومًا واحدًا على الأقل"); return; }
    if (!sorted.length) { toast.error("لا يوجد معلمون مسجلون"); return; }
    if (days.some((d) => d.teacherIds.length) && !window.confirm("سيتم استبدال الخطة الحالية بخطة مولّدة جديدة. متابعة؟")) return;
    const dates: string[] = [];
    const cur = dateFromIso(genFrom)!; const end = dateFromIso(genTo)!;
    while (cur <= end) { if (genWeekdays.includes(cur.getDay())) dates.push(isoDate(cur)); cur.setDate(cur.getDate() + 1); }
    if (!dates.length) { toast.error("لا توجد أيام مطابقة ضمن الفترة المحددة"); return; }
    const out: Day[] = []; let idx = 0;
    for (const date of dates) {
      if (idx >= sorted.length) break;
      out.push({ key: newKey(), date, teacherIds: sorted.slice(idx, idx + genPerDay).map((t) => t.id) });
      idx += genPerDay;
    }
    // معلم واحد متبقٍ: يُضم لليوم السابق إن أمكن
    const lastDay = out[out.length - 1];
    const prevDay = out[out.length - 2];
    if (lastDay && prevDay && lastDay.teacherIds.length === 1 && prevDay.teacherIds.length < MAX_PER_DAY) {
      prevDay.teacherIds.push(...lastDay.teacherIds); out.pop();
    }
    const left = sorted.length - out.reduce((a, d) => a + d.teacherIds.length, 0);
    edit(out); setGenOpen(false);
    if (left > 0) toast.warning(`لم تكفِ الأيام: بقي ${ar(left)} معلمًا دون توزيع. وسّع الفترة أو زد عدد المعلمين في اليوم.`);
    else toast.success(`تم توليد الخطة: ${ar(out.length)} أيام. راجعها ثم احفظها.`);
  }
  function removeDay(i: number) {
    if (days[i]?.teacherIds.length && !window.confirm("حذف هذا اليوم ومعلميه من الخطة؟")) return;
    const next = days.filter((_, j) => j !== i);
    edit(next.length ? next : [{ key: newKey(), date: null, teacherIds: [] }]);
  }

  async function save() {
    if (!plan) return;
    const filled = days.filter((d) => d.teacherIds.length);
    if (filled.some((d) => !d.date)) { toast.error("حدّد التاريخ لكل يوم فيه معلمون"); return; }
    setSaving(true);
    const del = await supabase.from("class_visit_plan_entries").delete().eq("plan_id", plan.id);
    if (del.error) { toast.error("تعذّر حفظ الخطة"); setSaving(false); return; }
    const ordered = [...filled].sort((a, b) => (a.date! < b.date! ? -1 : 1));
    let n = 0;
    const rows = ordered.flatMap((d) => d.teacherIds.map((tid) => ({ plan_id: plan.id, visit_no: ++n, visit_date: d.date, day_name: dayName(d.date), teacher_id: tid, signature: "" })));
    if (rows.length) {
      const ins = await supabase.from("class_visit_plan_entries").insert(rows);
      if (ins.error) { toast.error("تعذّر حفظ الخطة"); setSaving(false); return; }
    }
    await supabase.from("class_visit_plans").update({ is_approved: rows.length > 0 }).eq("id", plan.id);
    setPlan({ ...plan, is_approved: rows.length > 0 });
    setDays(ordered.length ? ordered : [{ key: newKey(), date: null, teacherIds: [] }]);
    setDirty(false); setSaving(false); toast.success("حُفظت الخطة في سجل الخطة");
  }

  if (printing && plan) return <PlanPrint plan={plan} days={days.filter((d) => d.teacherIds.length)} name={name} onClose={() => setPrinting(false)} />;
  if (loading || !plan) return <div className="grid min-h-52 place-items-center rounded-lg border border-border bg-card"><Loader2 className="h-7 w-7 animate-spin text-gold" /></div>;

  const pct = sorted.length ? Math.round((assigned.size / sorted.length) * 100) : 0;
  return (
    <section className="space-y-4">
      <div className="grid gap-4 rounded-lg border border-border bg-card p-4 md:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-bold text-muted-foreground">الفصل الدراسي</p>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
            {[1, 2].map((v) => <Button key={v} type="button" variant={semester === v ? "default" : "ghost"} onClick={() => { if (!dirty || window.confirm("توجد تعديلات غير محفوظة. متابعة؟")) setSemester(v); }}>الفصل {v === 1 ? "الأول" : "الثاني"}</Button>)}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-bold text-muted-foreground">الزيارة</p>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
            {[1, 2].map((v) => <Button key={v} type="button" variant={round === v ? "default" : "ghost"} onClick={() => { if (!dirty || window.confirm("توجد تعديلات غير محفوظة. متابعة؟")) setRound(v); }}>{roundName(v)}</Button>)}
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-gold/40 bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p className="font-bold">توليد الخطة تلقائيًا</p><p className="text-xs text-muted-foreground">يوزّع جميع المعلمين على الأيام المختارة ضمن الفترة، ويمكنك تعديل النتيجة بعد ذلك.</p></div>
          <Button type="button" variant={genOpen ? "outline" : "default"} onClick={() => setGenOpen((v) => !v)}><Sparkles /> {genOpen ? "إخفاء" : "توليد الخطة"}</Button>
        </div>
        {genOpen && (
          <div className="mt-4 space-y-4">
            <div>
              <p className="mb-2 text-xs font-bold text-muted-foreground">عدد المعلمين في اليوم</p>
              <div className="grid max-w-xs grid-cols-3 gap-1 rounded-lg bg-muted p-1">
                {[2, 3, 4].map((v) => <Button key={v} type="button" variant={genPerDay === v ? "default" : "ghost"} onClick={() => setGenPerDay(v)}>{ar(v)}</Button>)}
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-bold text-muted-foreground">أيام الزيارة</p>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((w) => { const on = genWeekdays.includes(w.v); return <button key={w.v} type="button" onClick={() => setGenWeekdays(on ? genWeekdays.filter((x) => x !== w.v) : [...genWeekdays, w.v])} className={`rounded-full border px-3 py-1.5 text-sm transition ${on ? "border-gold bg-gold/20 font-bold" : "border-border text-muted-foreground"}`}>{w.l}</button>; })}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {([["من تاريخ", genFrom, setGenFrom], ["إلى تاريخ", genTo, setGenTo]] as const).map(([label, val, set]) => (
                <div key={label}>
                  <p className="mb-2 text-xs font-bold text-muted-foreground">{label}</p>
                  <Popover>
                    <PopoverTrigger asChild><Button type="button" variant="outline" className="h-10 w-full justify-start font-normal"><CalendarDays />{val ? `${format(dateFromIso(val)!, "dd/MM/yyyy")} — ${hijriDate(val)}` : "اختر التاريخ"}</Button></PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={dateFromIso(val)} onSelect={(v) => set(v ? isoDate(v) : null)} initialFocus className="pointer-events-auto p-3" locale={arSA} /></PopoverContent>
                  </Popover>
                </div>
              ))}
            </div>
            <Button type="button" onClick={generate}><Sparkles /> توليد الآن</Button>
          </div>
        )}
      </div>

      <div className="rounded-lg border border-border bg-card p-4">
        <div className="mb-2 flex items-center justify-between text-sm"><span className="font-bold">تم توزيع {ar(assigned.size)} من {ar(sorted.length)} معلمًا</span><span className="text-muted-foreground">المتبقون: {ar(remaining.length)}</span></div>
        <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-gold transition-all" style={{ width: `${pct}%` }} /></div>
      </div>

      <div className="space-y-3">
        {days.map((d, i) => (
          <div key={d.key} className="rounded-lg border border-border bg-card p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-primary font-display text-primary-foreground">{ar(i + 1)}</span>
              <span className="font-bold">اليوم {ar(i + 1)}{d.date ? ` — ${dayName(d.date)}` : ""}</span>
              <Popover>
                <PopoverTrigger asChild><Button type="button" variant="outline" className="h-9 font-normal"><CalendarDays />{d.date ? format(dateFromIso(d.date)!, "dd/MM/yyyy") : "اختر التاريخ"}</Button></PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={dateFromIso(d.date)} onSelect={(v) => setDate(i, v)} initialFocus className="pointer-events-auto p-3" locale={arSA} /></PopoverContent>
              </Popover>
              {d.date && <span className="rounded-md bg-gold/10 px-2 py-1 text-xs text-muted-foreground">هجري: {hijriDate(d.date)}</span>}
              <Button type="button" variant="ghost" size="icon" className="ms-auto text-destructive" aria-label="حذف اليوم" onClick={() => removeDay(i)}><Trash2 /></Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {d.teacherIds.map((id) => (
                <span key={id} className="inline-flex items-center gap-1.5 rounded-full border border-gold/50 bg-gold/10 px-3 py-1.5 text-sm">{name(id)}<button type="button" aria-label="إزالة" onClick={() => removeTeacher(i, id)} className="text-muted-foreground hover:text-destructive"><X className="h-3.5 w-3.5" /></button></span>
              ))}
              {d.teacherIds.length < MAX_PER_DAY && (
                <select className="h-9 min-w-48 rounded-md border border-dashed border-border bg-background px-2 text-sm" value="" onChange={(e) => addTeacher(i, e.target.value)}>
                  <option value="">+ إضافة معلم ({ar(d.teacherIds.length)}/{ar(MAX_PER_DAY)})</option>
                  {remaining.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                </select>
              )}
            </div>
            {d.teacherIds.length === 1 && <p className="mt-2 text-xs text-muted-foreground">يُفضّل اختيار ٢ إلى ٤ معلمين في اليوم.</p>}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {remaining.length > 0 && <Button type="button" variant="outline" onClick={addDay}><Plus /> الانتقال لليوم التالي</Button>}
        <Button type="button" onClick={() => void save()} disabled={saving}>{saving ? <Loader2 className="animate-spin" /> : <Save />} حفظ في سجل الخطة</Button>
        <Button type="button" variant="outline" onClick={() => { if (dirty) { toast.info("احفظ الخطة أولًا"); return; } setPrinting(true); }}><Printer /> طباعة للتوقيع</Button>
        {plan.is_approved && !dirty && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Check className="h-4 w-4 text-status" /> محفوظة</span>}
        {dirty && <span className="inline-flex items-center text-xs text-destructive">تعديلات غير محفوظة</span>}
      </div>
    </section>
  );
}

function PlanPrint({ plan, days, name, onClose }: { plan: Plan; days: Day[]; name: (id: string) => string; onClose: () => void }) {
  const cell = { border: "1px solid var(--print-rule)", padding: "8px 6px", textAlign: "center" as const };
  let n = 0;
  const key = `visit-plan:${plan.semester}:${plan.visit_round}`;
  return createPortal(<div className="vplan-root fixed inset-0 z-[100] overflow-auto bg-background" dir="rtl">
    <style>{`@media print{body>*:not(.vplan-root){display:none!important}.vplan-root{position:static!important;overflow:visible!important;background:var(--print-paper)!important}}.vplan-print{width:190mm;min-height:277mm;margin:auto;background:var(--print-paper);color:var(--print-ink);padding:10mm;box-sizing:border-box}.vplan-print table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11pt}.vplan-print th{background:var(--royal-100)}@media print{@page{size:A4 portrait;margin:0}html,body{background:var(--print-paper)!important}.no-print{display:none!important}.vplan-print{width:210mm;min-height:0;padding:10mm;box-shadow:none}.vplan-print tr{break-inside:avoid}.vplan-print thead{display:table-header-group}}`}</style>
    <header className="no-print sticky top-0 z-20 border-b border-border bg-background/90"><div className="mx-auto flex h-16 max-w-5xl items-center gap-2 px-4"><Button type="button" variant="outline" size="icon" onClick={onClose} aria-label="إغلاق"><X /></Button><span className="text-sm font-bold">معاينة خطة الزيارات</span><Button type="button" variant="outline" className="ms-auto" onClick={() => safePrint(key)}><FileDown /> تصدير PDF</Button><Button type="button" onClick={() => safePrint(key)}><Printer /> طباعة</Button></div></header>
    <main className="p-3"><section className="vplan-print shadow-sm"><PrintHeader title="خطة الزيارات الصفية" sub={`${semesterName(plan.semester)} — ${roundName(plan.visit_round)} — العام الدراسي ${plan.academic_year}هـ`} />
      <table><thead><tr><th style={{ ...cell, width: "8%" }}>م</th><th style={{ ...cell, width: "12%" }}>اليوم</th><th style={{ ...cell, width: "16%" }}>التاريخ الهجري</th><th style={{ ...cell, width: "14%" }}>التاريخ الميلادي</th><th style={cell}>اسم المعلم</th><th style={{ ...cell, width: "20%" }}>التوقيع</th></tr></thead>
        <tbody>{days.map((d) => d.teacherIds.map((id, j) => <tr key={`${d.key}-${id}`}>
          <td style={cell}>{ar(++n)}</td>
          {j === 0 && <td style={{ ...cell, fontWeight: 700 }} rowSpan={d.teacherIds.length}>{dayName(d.date)}</td>}
          {j === 0 && <td style={cell} rowSpan={d.teacherIds.length}>{hijriDate(d.date)}</td>}
          {j === 0 && <td style={cell} rowSpan={d.teacherIds.length}>{d.date ? dateFromIso(d.date)!.toLocaleDateString("ar-SA-u-ca-gregory") : "—"}</td>}
          <td style={cell}>{name(id)}</td><td style={{ ...cell, height: 34 }}></td>
        </tr>))}</tbody></table>
      <div style={{ marginTop: 32, display: "flex", justifyContent: "flex-end", fontWeight: 700 }}><span>مدير المدرسة: ........................................</span></div>
    </section></main>
  </div>, document.body);
}
