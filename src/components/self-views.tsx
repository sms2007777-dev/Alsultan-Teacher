import { VisitExchangePage } from "@/components/visit-exchange";
import { PD_ANNUAL_TARGET, inYear, participates, pdPoints } from "@/lib/pd-points";
import { TeacherFollowup } from "@/components/teacher-followup";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowRight, Eye, FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { newestFirst } from "@/components/pd-programs";
import { countedAbsences, isTrainingAbsence } from "@/lib/absence-accountability";
import { automaticAbsenceRecords, absenceRecordStatus, projectAssembly } from "@/lib/attendance-links";
import { GradingTeacherSummary } from "@/components/grading-followup";
import { useAttendanceRefresh } from "@/hooks/use-attendance-refresh";

/** عروض شخصية للقراءة فقط: يرى المستخدم بياناته وحده، وRLS يقصر القراءة على سجلاته. */
const hij = (d: string | null) => { if (!d) return "—"; try { return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d.slice(0, 10) + "T12:00:00")); } catch { return d; } };
const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });

export function SelfShell({ title, children, embedded = false }: { title: string; children: ReactNode; embedded?: boolean }) {
  if (embedded) return <div className="space-y-6" dir="rtl"><div className="flex items-center justify-between gap-3"><h2 className="font-display text-xl">{title}</h2><span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Eye className="h-3.5 w-3.5" />عرض فقط</span></div>{children}</div>;
  return (
    <div className="min-h-screen bg-background font-sans text-foreground" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center gap-3 px-5">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="العودة إلى الرئيسية"><ArrowRight className="h-5 w-5" /></Link>
          <h1 className="font-display text-xl">{title}</h1>
          <span className="mr-auto inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground"><Eye className="h-3.5 w-3.5" />عرض فقط</span>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-6 px-5 pb-16 pt-6">{children}</main>
    </div>
  );
}
const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{children}</p>;
const Card = ({ title, children }: { title: string; children: ReactNode }) => <section className="rounded-2xl border border-border bg-card p-4"><h2 className="mb-3 font-display text-lg">{title}</h2>{children}</section>;

function useMe() {
  const [me, setMe] = useState<{ id: string; full_name: string } | null | undefined>(undefined);
  useEffect(() => { void supabase.auth.getUser().then(async ({ data }) => { const { data: t } = await supabase.from("teachers").select("id, full_name").eq("user_id", data.user?.id ?? "").maybeSingle(); setMe(t ?? null); }); }, []);
  return me;
}

const MCATS: [string, string][] = [["prep", "التحضير"], ["homework", "الواجبات"], ["enrichment", "الإثراءات"], ["exams", "الاختبارات"], ["other", "أعمال المنصة"]];
const MST: Record<string, string> = { done: "منجز", partial: "جزئي", missed: "لم يُنفذ" };
export function MyMadrasati() {
  const me = useMe();
  const [weeks, setWeeks] = useState<{ week: string; rec: Record<string, { status: string; note: string }> }[]>([]);
  useEffect(() => {
    if (!me) return;
    void supabase.from("madrasati_records").select("week_start, category, status, note").eq("teacher_id", me.id).order("week_start", { ascending: false }).limit(500).then(({ data }) => {
      const m = new Map<string, Record<string, { status: string; note: string }>>();
      for (const r of data ?? []) { const w = m.get(r.week_start) ?? {}; w[r.category] = { status: r.status, note: r.note }; m.set(r.week_start, w); }
      setWeeks([...m.entries()].map(([week, rec]) => ({ week, rec })));
    });
  }, [me]);
  return (
    <SelfShell title="تقارير أعمالي في منصة مدرستي">
      {me === undefined ? <p className="text-sm text-muted-foreground">جارٍ التحميل…</p> : !me ? <Empty>لم يُربط حسابك بسجل معلم بعد.</Empty> : !weeks.length ? <Empty>لا توجد تقارير مرصودة لك بعد.</Empty> : weeks.map(({ week, rec }) => {
        const vals = MCATS.map(([k]) => rec[k]?.status).filter(Boolean) as string[];
        const pct = vals.length ? Math.round((vals.reduce((s, v) => s + (v === "done" ? 1 : v === "partial" ? 0.5 : 0), 0) / vals.length) * 100) : null;
        return (
          <Card key={week} title={`أسبوع ${hij(week)}`}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{MCATS.map(([k, l]) => <div key={k} className="rounded-lg border border-border bg-muted/40 p-2 text-center text-xs"><div className="text-muted-foreground">{l}</div><div className="mt-1 font-bold">{MST[rec[k]?.status ?? ""] ?? "لم يُرصد"}</div></div>)}</div>
            <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs"><span>نسبة الإنجاز: <b className="text-primary">{pct === null ? "—" : `${ar(pct)}٪`}</b></span>{rec["note"]?.note && <span className="text-muted-foreground">ملاحظة: {rec["note"].note}</span>}</div>
          </Card>
        );
      })}
    </SelfShell>
  );
}

const WLABEL: Record<string, string> = { sent: "أُرسلت", late: "متأخرة", not: "لم تُرسل", done: "سُلِّم", excellent: "ممتاز", vgood: "جيد جدًا", good: "جيد", none: "لا يوجد متابعة" };
const ITEM: Record<string, string> = { plan: "الخطة الأسبوعية", curriculum: "توزيع المنهج", books: "الكتب المدرسية", notebooks: "دفاتر الطلاب", tasks: "المهام الأدائية", grades: "سجل المتابعة والدرجات", strategies: "استراتيجيات التدريس", tech: "توظيف التقنية والوسائل", remedial: "تسليم الخطط العلاجية", results_p1: "تسليم تحليل النتائج — الفترة الأولى", results_p2: "تسليم تحليل النتائج — الفترة الثانية", grades_p1: "رصد الدرجات — الفترة الأولى", grades_p2: "رصد الدرجات — الفترة الثانية" };
export function MyTeacherWork() {
  const me = useMe();
  const [groups, setGroups] = useState<[string, { item: string; value: string }[]][]>([]);
  useEffect(() => {
    if (!me) return;
    void supabase.from("teacher_work_records").select("period_key, item, value, updated_at").eq("teacher_id", me.id).order("updated_at", { ascending: false }).limit(1000).then(({ data }) => {
      const m = new Map<string, { item: string; value: string }[]>();
      for (const r of data ?? []) { if (!r.value) continue; const a = m.get(r.period_key) ?? []; a.push({ item: r.item, value: r.value }); m.set(r.period_key, a); }
      setGroups([...m.entries()]);
    });
  }, [me]);
  const label = (k: string) => k.startsWith("sem") ? `الفصل الدراسي ${k.slice(3, 4) === "2" ? "الثاني" : "الأول"}` : /^\d{4}-\d{2}-\d{2}$/.test(k) ? `أسبوع ${hij(k)}` : k;
  return (
    <SelfShell title="متابعة أعمالي">
      <TeacherFollowup ownOnly />
      {me && <GradingTeacherSummary teacherId={me.id} />}
      <Link to="/teacher-work/curriculum" className="mb-4 me-2 inline-flex h-11 items-center gap-2 rounded-lg border border-gold/60 bg-gold/10 px-4 text-sm font-bold text-foreground">متابعة تنفيذ المنهج — درس حصتك ومبرراتك</Link>
      <Link to="/teacher-work/results" className="mb-4 inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground">تحليل النتائج — حلّل نتائج طلابك وابنِ خططهم</Link>
      {me === undefined ? <p className="text-sm text-muted-foreground">جارٍ التحميل…</p> : !me ? <Empty>لم يُربط حسابك بسجل معلم بعد.</Empty> : !groups.length ? <Empty>لا توجد متابعة مرصودة لك بعد.</Empty> : groups.map(([k, rows]) => (
        <Card key={k} title={label(k)}>
          <ul className="grid gap-2 sm:grid-cols-2">{rows.map((r) => <li key={r.item} className="flex justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm"><span>{ITEM[r.item] ?? r.item}</span><b className="text-primary">{WLABEL[r.value] ?? r.value}</b></li>)}</ul>
        </Card>
      ))}
    </SelfShell>
  );
}

type Plan = { id: string; task: string; activity_type: string; exec_date: string; method: string; targets: string; owner: string; indicator: string };
type Meet = { id: string; title: string; meeting_date: string | null; day_name: string; status: string; leader_id: string | null; member_ids: string[]; notes: string };
type Prog = { id: string; name: string; provider: string; program_type: string; mode: string; duration: number; duration_unit: string; year: number; date_from: string | null; created_at?: string | null };
export function MyGrowth() {
  const [personIds, setPersonIds] = useState<string[] | null>(null);
  const [plan, setPlan] = useState<Plan[]>([]); const [plc, setPlc] = useState<Meet[]>([]); const [progs, setProgs] = useState<Prog[]>([]);
  useEffect(() => {
    void supabase.rpc("my_growth_overview").then(({ data }) => {
      const x = data as { person_ids?: string[]; plan?: Plan[]; communities?: Meet[]; programs?: Prog[] } | null;
      setPersonIds(x?.person_ids ?? []); setPlan(x?.plan ?? []); setPlc(x?.communities ?? []); setProgs((x?.programs ?? []).slice().sort(newestFirst));
    });
  }, []);
  const hours = (p: Prog) => (p.duration_unit === "days" ? p.duration * 5 : p.duration);
  const year = new Date().getFullYear();
  const yearHours = progs.filter((p) => p.year === year).reduce((s, p) => s + hours(p), 0);
  const myComms = plc.filter((m) => m.status === "done" && inYear(m, year)).length;
  const done = yearHours >= PD_ANNUAL_TARGET;
  return (
    <SelfShell title="نموي المهني">
      <Link to="/growth/forms" className="section-nav-card flex items-center gap-3 p-4"><FileText className="section-nav-glyph h-6 w-6" /><b>نماذج النمو المهني</b><span className="text-xs text-muted-foreground">فتح النماذج وتحميلها</span><ArrowRight className="ms-auto h-4 w-4 rotate-180" /></Link>
      {personIds === null ? <p className="text-sm text-muted-foreground">جارٍ التحميل…</p> : !personIds.length ? <Empty>لم يُربط حسابك بسجل معلم أو إداري بعد.</Empty> : <>
        <Card title="خطة النمو المهني للمدرسة">
          {!plan.length ? <p className="text-sm text-muted-foreground">لم تُعتمد خطة بعد.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead><tr className="border-b border-border text-xs text-muted-foreground"><th className="p-2 text-right">المهمة</th><th className="p-2">النشاط</th><th className="p-2">التنفيذ</th><th className="p-2">الأسلوب</th><th className="p-2">المستهدفون</th><th className="p-2">المسؤول</th></tr></thead>
            <tbody>{plan.map((p) => <tr key={p.id} className="border-b border-border/60"><td className="p-2">{p.task}</td><td className="p-2 text-center">{p.activity_type}</td><td className="p-2 text-center">{p.exec_date}</td><td className="p-2 text-center">{p.method}</td><td className="p-2 text-center">{p.targets}</td><td className="p-2 text-center">{p.owner}</td></tr>)}</tbody></table></div>}
        </Card>
        <Card title="مجتمعات التعلم المهنية">
          {!plc.length ? <p className="text-sm text-muted-foreground">لست مدرجًا في أي مجتمع تعلم حاليًا.</p> : <ul className="space-y-2">{plc.map((m) => <li key={m.id} className="rounded-lg border border-border bg-muted/40 p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><b>{m.title}</b><span className={`rounded-full px-2 py-0.5 text-[11px] ${m.status === "done" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{m.status === "done" ? "منجز" : "مجدول"}</span></div><div className="mt-1 text-xs text-muted-foreground">{m.day_name} {hij(m.meeting_date)} · صفتك: {personIds.includes(m.leader_id ?? "") ? "قائد المجتمع" : "عضو"}</div>{m.notes && <p className="mt-1 text-xs">{m.notes}</p>}</li>)}</ul>}
        </Card>
        <Card title="تبادل الزيارات الصفية"><VisitExchangePage mode="self" /></Card>
        <Card title="التطوير المهني المستمر">
          <div className={`mb-3 grid grid-cols-2 gap-2 rounded-lg border p-3 text-center text-sm sm:grid-cols-4 ${done ? "border-info bg-info dark:bg-info/30" : "border-destructive/40 bg-destructive/5"}`}>
            <div><div className="text-xs text-muted-foreground">الحالة</div><b className={done ? "text-info dark:text-info" : "text-destructive"}>{done ? "منجز" : "لم ينجز"}</b></div>
            <div><div className="text-xs text-muted-foreground">الساعات</div><b>{ar(+yearHours.toFixed(1))} / {ar(PD_ANNUAL_TARGET)}</b></div>
            <div><div className="text-xs text-muted-foreground">المجتمعات المهنية</div><b>{ar(myComms)}</b></div>
            <div><div className="text-xs text-muted-foreground">النقاط</div><b className="text-gold">{ar(pdPoints(yearHours, myComms))}</b></div>
          </div>
          <div className="mb-3 rounded-lg border border-border bg-muted/40 p-3 text-sm">ساعاتك هذا العام: <b className="text-primary">{ar(yearHours)}</b> من ٢٥ ساعة<div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${Math.min(100, (yearHours / 25) * 100)}%` }} /></div></div>
          {!progs.length ? <p className="text-sm text-muted-foreground">لا توجد برامج مسجلة لك.</p> : <ul className="space-y-2">{progs.map((p) => <li key={p.id} className="flex flex-wrap justify-between gap-2 border-b border-border py-2 text-sm"><span><b>{p.name}</b><span className="block text-xs text-muted-foreground">{p.provider} · {p.program_type} · {p.mode}</span></span><span className="text-xs">{ar(hours(p))} ساعة · {hij(p.date_from)}</span></li>)}</ul>}
        </Card>
      </>}
    </SelfShell>
  );
}

const KIND_L: Record<string, string> = { morning: "تأخر صباحي", early_leave: "خروج مبكر", period: "تأخر عن الحصة", class: "تأخر عن الحصة" };
const PST: Record<string, string> = { pending: "قيد المراجعة", approved: "مقبول", rejected: "مرفوض" };
const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس"];
type PersonRef = { id: string; full_name: string; staff: boolean };
export function MyDiscipline() {
  const [me, setMe] = useState<PersonRef | null | undefined>(undefined);
  const [d, setD] = useState<{ abs: any[]; late: any[]; acc: any[]; asm: any[]; sup: any[]; duty: any[]; perm: any[] } | null>(null);
  const loadDiscipline = async () => {
    const { data: u } = await supabase.auth.getUser(); const uid = u.user?.id ?? "";
    const [t, s] = await Promise.all([supabase.from("teachers").select("id, full_name").eq("user_id", uid).maybeSingle(), supabase.from("staff").select("id, full_name").eq("user_id", uid).maybeSingle()]);
    const p = t.data ? { ...t.data, staff: false } : s.data ? { ...s.data, staff: true } : null; setMe(p); if (!p) return;
    const absT = p.staff ? "staff_absences" : "teacher_absences", lateT = p.staff ? "staff_lateness" : "teacher_lateness", asmT = p.staff ? "staff_assembly" : "morning_assembly";
    const [abs, late, acc, asm, sup, duty, perm] = await Promise.all([
      supabase.from(absT as "teacher_absences").select("*").eq("teacher_id", p.id).order("absence_date", { ascending: false }),
      supabase.from(lateT as "teacher_lateness").select("teacher_id, late_date, kind, minutes, excused, note, period_no").eq("teacher_id", p.id).order("late_date", { ascending: false }),
      supabase.from("accountability_records").select("*").eq("person_id", p.id).order("record_date", { ascending: false }),
      supabase.from(asmT as "morning_assembly").select("assembly_date, absent, inactive").eq("teacher_id", p.id).order("assembly_date", { ascending: false }),
      supabase.from("recess_supervision").select("day, location, person_name").eq("person_id", p.id).order("day"),
      supabase.from("duty_roster").select("duty_date, status").eq("person_id", p.id).order("duty_date"),
      supabase.from("permission_requests").select("id, request_date, permission_type, start_time, end_time, status, admin_note").order("request_date", { ascending: false }),
    ]);
    const absences = (abs.data ?? []).map(a => ({ ...a, is_staff: p.staff }));
    const saved = (acc.data ?? []).map(r => ({ ...r, kind: r.kind as "absence" | "lateness" | "statement" | "minutes", values: (r.values ?? {}) as Record<string, string> }));
    const automatic = automaticAbsenceRecords(absences, saved, [{ id: p.id, name: p.full_name, nid: "", position: p.staff ? "إداري" : "معلم", specialty: "", staff: p.staff }]);
    const assembly = projectAssembly((asm.data ?? []).map(a => ({ ...a, teacher_id: p.id })), late.data ?? [], absences).sort((a, b) => b.assembly_date.localeCompare(a.assembly_date));
    setD({ abs: absences, late: late.data ?? [], acc: [...saved, ...automatic].sort((a,b) => b.record_date.localeCompare(a.record_date)), asm: assembly, sup: sup.data ?? [], duty: duty.data ?? [], perm: perm.data ?? [] });
  };
  useEffect(() => { void loadDiscipline(); }, []);
  useAttendanceRefresh(loadDiscipline);
  const Row = ({ a, b, tone }: { a: ReactNode; b: ReactNode; tone?: "bad" | "ok" | undefined }) => <li className="flex flex-wrap justify-between gap-2 border-b border-border py-2 text-sm"><span>{a}</span><span className={tone === "bad" ? "text-destructive" : tone === "ok" ? "text-primary" : "text-muted-foreground"}>{b}</span></li>;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <SelfShell title="انضباطي">
      <Button asChild variant="outline"><Link to="/discipline/conduct"><FileText className="h-4 w-4" />السلوك الوظيفي — المتابعة والنتائج</Link></Button>
      {me === undefined || (me && !d) ? <p className="text-sm text-muted-foreground">جارٍ التحميل…</p> : !me || !d ? <Empty>لم يُربط حسابك بسجل في المنصة بعد.</Empty> : <>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[["أيام الغياب", countedAbsences(d.abs).length], ["مرات التأخر", d.late.length], ["المساءلات", d.acc.length], ["غياب الطابور", d.asm.filter((r) => r.absent).length]].map(([l, v]) => <div key={l as string} className="rounded-xl border border-border bg-card p-3 text-center"><div className="text-xs text-muted-foreground">{l}</div><div className="mt-1 font-display text-2xl text-primary">{ar(v as number)}</div></div>)}
        </div>
        <Card title="سجل الغياب والدورات">{!d.abs.length ? <p className="text-sm text-muted-foreground">لا يوجد غياب مسجل.</p> : <ul>{d.abs.map((r) => <Row key={r.absence_date} a={<><b>{hij(r.absence_date)}</b><span className="block text-xs text-muted-foreground">{isTrainingAbsence(r) ? "حاضر — دورة تدريبية" : r.excused ? `بعذر${r.excuse_note ? `: ${r.excuse_note}` : ""}` : "بدون عذر"}</span></>} b={isTrainingAbsence(r) ? <span className="text-xs text-primary">حاضر — دورة تدريبية</span> : <span className="flex flex-col items-end gap-0.5 text-xs"><span className={r.leave_uploaded ? "text-primary" : "text-destructive"}>{r.leave_uploaded ? "✓ تم رفع الإجازة" : "✗ لم تُرفع الإجازة"}</span><span className={r.accountability_done ? "text-primary" : "text-muted-foreground"}>{r.accountability_done ? "✓ تمت المساءلة" : "لم تُسجل مساءلة"}</span></span>} />)}</ul>}</Card>
        <Card title="سجل التأخر">{!d.late.length ? <p className="text-sm text-muted-foreground">لا يوجد تأخر مسجل.</p> : <ul>{d.late.map((r, i) => <Row key={i} a={<><b>{KIND_L[r.kind] ?? r.kind}{r.period_no ? ` — الحصة ${ar(r.period_no)}` : ""}</b><span className="block text-xs text-muted-foreground">{hij(r.late_date)}{r.note ? ` · ${r.note}` : ""}</span></>} b={`${ar(r.minutes || 0)} دقيقة${r.excused ? " · بعذر" : ""}`} tone={r.excused ? "ok" : "bad"} />)}</ul>}</Card>
        <Card title="التنبيهات والمساءلات">{!d.acc.length ? <p className="text-sm text-muted-foreground">لا توجد مساءلات أو تنبيهات.</p> : <ul>{d.acc.map((r) => <Row key={r.id} a={<><b>{r.kind === "absence" ? "مساءلة غياب" : r.kind === "lateness" ? "مساءلة تأخر" : r.kind === "statement" ? "إفادة" : "محضر"}</b><span className="block text-xs text-muted-foreground">{hij(r.record_date)}{r.late_type ? ` · ${r.late_type}` : ""}</span>{r.kind === "absence" && <span className="block text-xs text-primary">{absenceRecordStatus(r, d.abs)}</span>}</>} b={r.kind === "absence" ? `${ar(r.days ?? 1)} يوم` : r.late_duration || ""} tone={r.kind === "absence" && absenceRecordStatus(r, d.abs).startsWith("بعذر") ? "ok" : "bad"} />)}</ul>}</Card>
        <Card title="سجل حضور الطابور">{!d.asm.length ? <p className="text-sm text-muted-foreground">لا توجد ملاحظات على حضورك للطابور.</p> : <ul>{d.asm.map((r) => <Row key={r.assembly_date} a={hij(r.assembly_date)} b={countedAbsences(d.abs).some(a => a.absence_date === r.assembly_date) ? "غائب" : r.absent ? r.excused ? "لم يحضر ( يوجد عذر )" : "لم يحضر" : r.inactive ? "حضور غير فاعل" : "حاضر"} tone={r.excused ? "ok" : r.absent || r.inactive ? "bad" : "ok"} />)}</ul>}</Card>
        <div className="grid gap-4 sm:grid-cols-2">
          <Card title="إشرافي على الفسحة">{!d.sup.length ? <p className="text-sm text-muted-foreground">ليس لديك إشراف.</p> : <ul>{d.sup.map((r, i) => <Row key={i} a={<b>{DAYS[r.day] ?? r.day}</b>} b={r.location || "—"} />)}</ul>}</Card>
          <Card title="مناوباتي">{!d.duty.filter((r) => r.duty_date >= today).length ? <p className="text-sm text-muted-foreground">لا توجد مناوبات قادمة.</p> : <ul>{d.duty.filter((r) => r.duty_date >= today).map((r) => <Row key={r.duty_date} a={hij(r.duty_date)} b={r.duty_date === today ? "اليوم" : ""} tone="ok" />)}</ul>}</Card>
        </div>
        <Card title="استئذاناتي">
          <Link to="/discipline/permissions" className="mb-3 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground">تقديم استئذان جديد</Link>
          {!d.perm.length ? <p className="text-sm text-muted-foreground">لم تقدّم أي استئذان.</p> : <ul>{d.perm.map((r) => <Row key={r.id} a={<><b>{r.permission_type}</b><span className="block text-xs text-muted-foreground">{hij(r.request_date)} · {r.start_time}–{r.end_time}{r.admin_note ? ` · ${r.admin_note}` : ""}</span></>} b={PST[r.status] ?? r.status} tone={r.status === "approved" ? "ok" : r.status === "rejected" ? "bad" : undefined} />)}</ul>}
        </Card>
      </>}
    </SelfShell>
  );
}

type SnapItem = { text: string; max: number };
type SnapSection = { title?: string; items: SnapItem[] };
type MyVisit = { id: string; visit_date: string; grade: string; section: string; subject: string; topic: string; total: number; max_total: number; notes: string; scores: Record<string, number>; template_snapshot: { title?: string; sections?: SnapSection[] } };
type MyEntry = { id: string; plan_id: string; visit_no: number; day_name: string; visit_date: string | null };
type MyPlan = { id: string; academic_year: string; semester: number; visit_round: number };

export function MyVisits({ embedded = false }: { embedded?: boolean } = {}) {
  const me = useMe();
  const [plans, setPlans] = useState<MyPlan[]>([]);
  const [entries, setEntries] = useState<MyEntry[]>([]);
  const [visits, setVisits] = useState<MyVisit[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!me) return;
    void (async () => {
      const [p, e, v] = await Promise.all([
        supabase.from("class_visit_plans").select("id, academic_year, semester, visit_round"),
        supabase.from("class_visit_plan_entries").select("id, plan_id, visit_no, day_name, visit_date").eq("teacher_id", me.id).order("visit_date"),
        supabase.from("class_visits").select("id, visit_date, grade, section, subject, topic, total, max_total, notes, scores, template_snapshot").eq("teacher_id", me.id).order("visit_date", { ascending: false }),
      ]);
      setPlans((p.data ?? []) as MyPlan[]); setEntries((e.data ?? []) as MyEntry[]); setVisits((v.data ?? []) as unknown as MyVisit[]);
    })();
  }, [me]);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <SelfShell title="زياراتي الصفية" embedded={embedded}>
      {me === undefined || (me && !visits) ? <p className="text-sm text-muted-foreground">جارٍ التحميل…</p> : !me || !visits ? <Empty>لم يُربط حسابك بسجل معلم بعد.</Empty> : <>
        <Card title="خطة زياراتي">
          {!entries.length ? <p className="text-sm text-muted-foreground">لا توجد خطة زيارات معتمدة باسمك بعد.</p> : <ul>{entries.map((en) => {
            const pl = plans.find((x) => x.id === en.plan_id);
            return <li key={en.id} className="flex flex-wrap justify-between gap-2 border-b border-border py-2 text-sm">
              <span><b>{en.visit_no === 1 ? "الزيارة الأولى" : "الزيارة الثانية"}</b>{pl && <span className="block text-xs text-muted-foreground">الفصل الدراسي {ar(pl.semester)} · العام {pl.academic_year}{pl.visit_round > 1 ? ` · الجولة ${ar(pl.visit_round)}` : ""}</span>}</span>
              <span className={en.visit_date && en.visit_date >= today ? "text-primary" : "text-muted-foreground"}>{en.day_name}{en.visit_date ? ` · ${hij(en.visit_date)}` : ""}</span>
            </li>;
          })}</ul>}
        </Card>
        <Card title="استمارات زياراتي">
          {!visits.length ? <p className="text-sm text-muted-foreground">لم تُسجَّل زيارة صفية لك بعد.</p> : <ul className="space-y-2">{visits.map((v) => {
            const secs = v.template_snapshot?.sections ?? [];
            const pct = v.max_total ? Math.round((Number(v.total) / Number(v.max_total)) * 100) : 0;
            return <li key={v.id} className="rounded-xl border border-border p-3 text-sm">
              <button onClick={() => setOpen(open === v.id ? null : v.id)} className="flex w-full flex-wrap items-center justify-between gap-2 text-start">
                <span><b>{hij(v.visit_date)}</b><span className="block text-xs text-muted-foreground">{v.subject || "—"}{v.topic ? ` · ${v.topic}` : ""}{v.grade ? ` · ${v.grade} ${v.section}` : ""}</span></span>
                <span className="font-bold text-primary">{ar(Number(v.total))} / {ar(Number(v.max_total))} ({ar(pct)}٪)</span>
              </button>
              {open === v.id && <div className="mt-3 space-y-3 border-t border-border pt-3">
                {secs.map((s, si) => <div key={si}>
                  <div className="mb-1 text-xs font-bold text-muted-foreground">{s.title || `المجال ${ar(si + 1)}`}</div>
                  {s.items.map((it, ii) => <div key={ii} className="flex justify-between gap-3 border-b border-border/60 py-1.5 text-xs"><span>{it.text}</span><b className="shrink-0">{v.scores?.[`${si}-${ii}`] ?? "—"} / {it.max}</b></div>)}
                </div>)}
                {v.notes && <p className="rounded-lg bg-muted/40 p-2 text-xs"><b>ملاحظات الزائر:</b> {v.notes}</p>}
              </div>}
            </li>;
          })}</ul>}
        </Card>
      </>}
    </SelfShell>
  );
}

type RecLog = { id: string; rec_date: string; reason: string; kind: string; notes: string; teacher_name: string; is_mine: boolean };
export function MyRecognition() {
  const [rows, setRows] = useState<RecLog[] | null>(null);
  useEffect(() => { void supabase.rpc("recognition_log").then(({ data }) => setRows((data ?? []) as RecLog[])); }, []);
  return (
    <SelfShell title="سجل التحفيز والتكريم">
      {!rows ? <p className="text-sm text-muted-foreground">جارٍ التحميل…</p> : !rows.length ? <Empty>لا توجد سجلات تكريم مرصودة بعد.</Empty> : <ul className="space-y-2">{rows.map((r) => (
        <li key={r.id} className={`rounded-xl border bg-card p-3 text-sm ${r.is_mine ? "border-gold" : "border-border"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2"><b>{r.teacher_name}{r.is_mine && <span className="ms-2 rounded-full bg-gold/15 px-2 py-0.5 text-[11px] text-gold">أنت</span>}</b><span className="rounded-full border border-border px-2 py-0.5 text-xs">{r.kind}</span></div>
          <p className="mt-1">{r.reason}</p>
          <p className="mt-1 text-xs text-muted-foreground">{hij(r.rec_date)}{r.notes ? ` · ${r.notes}` : ""}</p>
        </li>
      ))}</ul>}
    </SelfShell>
  );
}
