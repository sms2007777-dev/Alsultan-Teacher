import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { arSA } from "date-fns/locale";
import { CalendarDays, Check, FileDown, Loader2, PenLine, Plus, Printer, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PrintHeader } from "@/components/print-header";
import { safePrint } from "@/lib/print";
import { ar } from "@/lib/schedule-utils";

type Teacher = { id: string; full_name: string };
type Plan = { id: string; academic_year: string; semester: number; visit_count: number; is_approved: boolean };
type Entry = {
  id?: string; plan_id: string; visit_no: number; day_name: string; visit_date: string | null; teacher_id: string | null;
  signature: string; allow_teacher_duplicate: boolean; allow_date_duplicate: boolean;
};

const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس"];
const YEAR = "1448";
const blankEntry = (planId: string, visitNo: number): Entry => ({
  plan_id: planId, visit_no: visitNo, day_name: "", visit_date: null, teacher_id: null, signature: "",
  allow_teacher_duplicate: false, allow_date_duplicate: false,
});
const isoDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const dateFromIso = (value: string | null) => value ? new Date(`${value}T12:00:00`) : undefined;
const semesterName = (semester: number) => semester === 1 ? "الفصل الدراسي الأول" : "الفصل الدراسي الثاني";

export function VisitPlan({ teachers }: { teachers: Teacher[] }) {
  const [semester, setSemester] = useState(1);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [printing, setPrinting] = useState(false);
  const ready = useRef(false);
  const autoPrinted = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function load(selectedSemester: number) {
    setLoading(true); ready.current = false;
    const { data: existing, error } = await supabase.from("class_visit_plans").select("*").eq("academic_year", YEAR).eq("semester", selectedSemester).maybeSingle();
    if (error) { toast.error("تعذّر تحميل خطة الزيارات"); setLoading(false); return; }
    let current = existing as Plan | null;
    if (!current) {
      const { data: user } = await supabase.auth.getUser();
      const created = await supabase.from("class_visit_plans").insert({ academic_year: YEAR, semester: selectedSemester, visit_count: 2, created_by: user.user?.id ?? null }).select("*").single();
      if (created.error || !created.data) {
        const raced = await supabase.from("class_visit_plans").select("*").eq("academic_year", YEAR).eq("semester", selectedSemester).maybeSingle();
        if (!raced.data) { toast.error("تعذّر إنشاء خطة الزيارات"); setLoading(false); return; }
        current = raced.data as Plan;
      } else current = created.data as Plan;
    }
    const rows = await supabase.from("class_visit_plan_entries").select("*").eq("plan_id", current.id).order("visit_no");
    const loaded = (rows.data ?? []) as Entry[];
    const normalized = Array.from({ length: current.visit_count }, (_, i) => loaded.find((x) => x.visit_no === i + 1) ?? blankEntry(current.id, i + 1));
    setPlan(current); setEntries(normalized); setLoading(false);
    setTimeout(() => { ready.current = true; }, 0);
  }
  useEffect(() => { void load(semester); return () => { if (saveTimer.current) clearTimeout(saveTimer.current); }; }, [semester]);
  useEffect(() => {
    const auto = new URLSearchParams(window.location.search).get("autoprint");
    if (!auto?.startsWith("visit-plan:")) return;
    const target = Number(auto.split(":")[1]) || 1;
    if (target !== semester) { setSemester(target); return; }
    if (!loading && plan && !autoPrinted.current) {
      autoPrinted.current = true; setPrinting(true); setTimeout(() => window.print(), 900);
    }
  }, [loading, plan, semester]);

  async function persist(nextPlan: Plan, nextEntries: Entry[]) {
    setSaving(true); setSaved(false);
    const planResult = await supabase.from("class_visit_plans").update({ visit_count: nextPlan.visit_count, is_approved: nextPlan.is_approved }).eq("id", nextPlan.id);
    if (planResult.error) { toast.error("تعذّر حفظ الخطة"); setSaving(false); return; }
    for (const entry of nextEntries) {
      const row = { plan_id: nextPlan.id, visit_no: entry.visit_no, day_name: entry.day_name, visit_date: entry.visit_date, teacher_id: entry.teacher_id, signature: entry.signature, allow_teacher_duplicate: entry.allow_teacher_duplicate, allow_date_duplicate: entry.allow_date_duplicate };
      const result = entry.id
        ? await supabase.from("class_visit_plan_entries").update(row).eq("id", entry.id).select("*").single()
        : await supabase.from("class_visit_plan_entries").insert(row).select("*").single();
      if (result.error) { toast.error("تعذّر حفظ أحد صفوف الخطة"); setSaving(false); return; }
      if (!entry.id && result.data) entry.id = result.data.id;
    }
    setEntries([...nextEntries]); setSaving(false); setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  }
  function scheduleSave(nextPlan: Plan, nextEntries: Entry[]) {
    setPlan(nextPlan); setEntries(nextEntries); setSaved(false);
    if (!ready.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void persist(nextPlan, nextEntries), 650);
  }
  function updateEntry(index: number, changes: Partial<Entry>) {
    if (!plan) return;
    const next = entries.map((entry, i) => i === index ? { ...entry, ...changes } : entry);
    scheduleSave(plan, next);
  }
  function chooseTeacher(index: number, teacherId: string) {
    const duplicate = teacherId && entries.some((entry, i) => i !== index && entry.teacher_id === teacherId);
    if (duplicate && !window.confirm("هذا المعلم موجود في زيارة أخرى ضمن الخطة. هل تريد تكراره يدويًا؟")) return;
    updateEntry(index, { teacher_id: teacherId || null, allow_teacher_duplicate: Boolean(duplicate) });
  }
  function chooseDate(index: number, value: Date | undefined) {
    if (!value) { updateEntry(index, { visit_date: null, day_name: "", allow_date_duplicate: false }); return; }
    const iso = isoDate(value);
    const duplicate = entries.some((entry, i) => i !== index && entry.visit_date === iso);
    if (duplicate && !window.confirm("هذا التاريخ موجود في زيارة أخرى ضمن الخطة. هل تريد تكراره يدويًا؟")) return;
    const dayName = value.toLocaleDateString("ar-SA", { weekday: "long" });
    updateEntry(index, { visit_date: iso, day_name: DAYS.includes(dayName) ? dayName : "", allow_date_duplicate: Boolean(duplicate) });
  }
  async function changeCount(count: number) {
    if (!plan || count === plan.visit_count) return;
    if (count === 1 && entries[1] && (entries[1].teacher_id || entries[1].visit_date || entries[1].signature) && !window.confirm("سيُحذف صف الزيارة الثانية. هل تريد المتابعة؟")) return;
    const nextPlan = { ...plan, visit_count: count, is_approved: false };
    if (count === 1 && entries[1]?.id) await supabase.from("class_visit_plan_entries").delete().eq("id", entries[1].id);
    const nextEntries = count === 1 ? entries.slice(0, 1) : [entries[0] ?? blankEntry(plan.id, 1), blankEntry(plan.id, 2)];
    scheduleSave(nextPlan, nextEntries);
  }
  function deleteEntry(index: number) {
    if (!plan || plan.visit_count === 1) { toast.info("يجب أن تحتوي الخطة على زيارة واحدة على الأقل"); return; }
    if (!window.confirm("حذف هذه الزيارة من الخطة؟")) return;
    const removed = entries[index];
    if (removed?.id) void supabase.from("class_visit_plan_entries").delete().eq("id", removed.id);
    const kept = entries.filter((_, i) => i !== index).map((entry, i) => ({ ...entry, visit_no: i + 1 }));
    scheduleSave({ ...plan, visit_count: 1, is_approved: false }, kept);
  }
  function approve() {
    if (!plan) return;
    if (entries.some((entry) => !entry.day_name || !entry.visit_date || !entry.teacher_id)) { toast.error("أكمل اليوم والتاريخ والمعلم لكل زيارة قبل اعتماد الخطة"); return; }
    const next = { ...plan, is_approved: true };
    scheduleSave(next, entries); toast.success("اعتُمدت خطة الزيارات");
  }

  if (printing && plan) return <PlanPrint plan={plan} entries={entries} teachers={teachers} onClose={() => setPrinting(false)} />;
  if (loading || !plan) return <div className="grid min-h-52 place-items-center rounded-lg border border-border bg-card"><Loader2 className="h-7 w-7 animate-spin text-gold" /></div>;

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 lg:flex-row lg:items-end">
        <div className="flex-1">
          <p className="mb-2 text-xs font-bold text-muted-foreground">الفصل الدراسي</p>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
            {[1, 2].map((value) => <Button key={value} type="button" variant={semester === value ? "default" : "ghost"} onClick={() => setSemester(value)}>الفصل {value === 1 ? "الأول" : "الثاني"}</Button>)}
          </div>
        </div>
        <div className="flex-1">
          <p className="mb-2 text-xs font-bold text-muted-foreground">عدد الزيارات</p>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
            {[2, 1].map((value) => <Button key={value} type="button" variant={plan.visit_count === value ? "default" : "ghost"} onClick={() => void changeCount(value)}>{value === 1 ? "زيارة واحدة" : "زيارتان"}</Button>)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <span className="inline-flex h-9 items-center gap-1.5 text-xs text-muted-foreground">{saving ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> جارٍ الحفظ…</> : saved ? <><Check className="h-3.5 w-3.5 text-status" /> حُفظ تلقائيًا</> : <><Save className="h-3.5 w-3.5" /> حفظ تلقائي</>}</span>
          <Button type="button" variant="outline" onClick={() => setPrinting(true)}><Printer /> طباعة / PDF</Button>
          <Button type="button" onClick={approve} disabled={plan.is_approved}><Check /> {plan.is_approved ? "الخطة معتمدة" : "اعتماد الخطة"}</Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="hidden grid-cols-[4rem_8rem_12rem_minmax(13rem,1fr)_minmax(13rem,1fr)_4rem] items-center gap-3 border-b border-border bg-primary px-4 py-3 text-xs font-bold text-primary-foreground lg:grid">
          <span>الزيارة</span><span>اليوم</span><span>التاريخ</span><span>المعلم</span><span>التوقيع الإلكتروني</span><span>حذف</span>
        </div>
        <div className="divide-y divide-border">
          {entries.map((entry, index) => (
            <div key={entry.id ?? entry.visit_no} className="grid grid-cols-1 gap-3 p-4 lg:grid-cols-[4rem_8rem_12rem_minmax(13rem,1fr)_minmax(13rem,1fr)_4rem] lg:items-center">
              <div className="flex items-center justify-between lg:block"><span className="text-xs font-bold text-muted-foreground lg:hidden">الزيارة</span><span className="grid h-9 w-9 place-items-center rounded-full bg-gold font-display text-primary">{ar(index + 1)}</span></div>
              <label><span className="mb-1 block text-xs font-bold text-muted-foreground lg:hidden">اليوم</span><select className="h-10 w-full rounded-md border border-border bg-background px-2 text-sm" value={entry.day_name} onChange={(e) => updateEntry(index, { day_name: e.target.value })}><option value="">اختر</option>{DAYS.map((day) => <option key={day}>{day}</option>)}</select></label>
              <div><span className="mb-1 block text-xs font-bold text-muted-foreground lg:hidden">التاريخ</span><Popover><PopoverTrigger asChild><Button type="button" variant="outline" className="h-10 w-full justify-start font-normal"><CalendarDays />{entry.visit_date ? format(dateFromIso(entry.visit_date) as Date, "dd/MM/yyyy") : "اختر التاريخ"}</Button></PopoverTrigger><PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={dateFromIso(entry.visit_date)} onSelect={(date) => chooseDate(index, date)} initialFocus className="pointer-events-auto p-3" locale={arSA} /></PopoverContent></Popover></div>
              <label><span className="mb-1 block text-xs font-bold text-muted-foreground lg:hidden">المعلم</span><select className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm" value={entry.teacher_id ?? ""} onChange={(e) => chooseTeacher(index, e.target.value)}><option value="">اختر المعلم</option>{teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.full_name}</option>)}</select></label>
              <label><span className="mb-1 block text-xs font-bold text-muted-foreground lg:hidden">التوقيع الإلكتروني</span><span className="relative block"><PenLine className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-gold" /><input className="h-10 w-full rounded-md border border-border bg-background pr-9 pl-3 text-sm" value={entry.signature} onChange={(e) => updateEntry(index, { signature: e.target.value })} placeholder="اكتب الاسم للتوقيع" /></span></label>
              <Button type="button" variant="ghost" size="icon" title="حذف الزيارة" aria-label="حذف الزيارة" className="text-destructive" onClick={() => deleteEntry(index)}><Trash2 /></Button>
            </div>
          ))}
        </div>
      </div>
      {plan.visit_count === 1 && <Button type="button" variant="outline" onClick={() => void changeCount(2)}><Plus /> إضافة زيارة ثانية</Button>}
      <p className="text-xs leading-6 text-muted-foreground">يُحفظ كل تعديل تلقائيًا. عند تكرار معلم أو تاريخ ستظهر رسالة تأكيد قبل السماح بالتكرار.</p>
    </section>
  );
}

function PlanPrint({ plan, entries, teachers, onClose }: { plan: Plan; entries: Entry[]; teachers: Teacher[]; onClose: () => void }) {
  const teacherName = (id: string | null) => teachers.find((teacher) => teacher.id === id)?.full_name ?? "—";
  const cell = { border: "1px solid #555", padding: "9px 7px", textAlign: "center" as const };
  return <div className="min-h-screen bg-background" dir="rtl">
    <style>{`.vplan-print{width:190mm;min-height:277mm;margin:auto;background:#fff;color:#000;padding:10mm;box-sizing:border-box}.vplan-print table{width:100%;border-collapse:collapse;table-layout:fixed}.vplan-print th{background:#e8eef8}.vplan-sign{font-family:'Reem Kufi',sans-serif;font-size:13pt}@media print{@page{size:A4 portrait;margin:0}html,body{background:#fff!important}.no-print{display:none!important}.vplan-print{width:210mm;height:297mm;min-height:0;padding:10mm;box-shadow:none}.vplan-print tr{break-inside:avoid}}`}</style>
    <header className="no-print sticky top-0 z-20 border-b border-border bg-background/90"><div className="mx-auto flex h-16 max-w-5xl items-center gap-2 px-4"><Button type="button" variant="outline" size="icon" onClick={onClose} aria-label="إغلاق"><X /></Button><span className="text-sm font-bold">معاينة خطة الزيارات</span><Button type="button" variant="outline" className="ms-auto" onClick={() => safePrint(`visit-plan:${plan.semester}`)}><FileDown /> تصدير PDF</Button><Button type="button" onClick={() => safePrint(`visit-plan:${plan.semester}`)}><Printer /> طباعة</Button></div></header>
    <p className="no-print py-3 text-center text-xs text-muted-foreground">للتصدير اختر «حفظ بتنسيق PDF» من نافذة الطباعة.</p>
    <main className="p-3"><section className="vplan-print shadow-sm"><PrintHeader title="خطة الزيارات الصفية" sub={`${semesterName(plan.semester)} — العام الدراسي ${plan.academic_year}هـ`} />
      <table><thead><tr><th style={{ ...cell, width: "9%" }}>م</th><th style={{ ...cell, width: "15%" }}>اليوم</th><th style={{ ...cell, width: "20%" }}>التاريخ</th><th style={cell}>المعلم</th><th style={{ ...cell, width: "25%" }}>التوقيع</th></tr></thead><tbody>{entries.map((entry, index) => <tr key={entry.id ?? index}><td style={cell}>{ar(index + 1)}</td><td style={cell}>{entry.day_name || "—"}</td><td style={cell}>{entry.visit_date ? new Date(`${entry.visit_date}T12:00:00`).toLocaleDateString("ar-SA-u-ca-gregory") : "—"}</td><td style={cell}>{teacherName(entry.teacher_id)}</td><td className="vplan-sign" style={cell}>{entry.signature || ""}</td></tr>)}</tbody></table>
      <div style={{ marginTop: 32, display: "flex", justifyContent: "flex-end", fontWeight: 700 }}><span>مدير المدرسة: ........................................</span></div>
    </section></main>
  </div>;
}