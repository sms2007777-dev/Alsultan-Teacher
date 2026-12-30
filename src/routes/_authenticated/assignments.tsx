import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { PrintHeader } from "@/components/print-header";
import { printPageWithOptions } from "@/lib/print";
import { fitAssignmentPages } from "@/lib/assignment-print";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, BookOpen, Building2, CalendarDays, Check, CheckCircle2, FileSignature, Gavel, HandCoins, HeartHandshake, ListChecks, Pencil, Plus, Printer, Search, ShieldCheck, Sparkles, Trash2, TrendingUp, Users, X, FileUser } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { IconCommittees } from "@/components/sultan-icons";
import { JobDescriptions, GUIDE } from "@/components/job-descriptions";
import { TemporaryAssignments } from "@/components/temporary-assignments";
import { CommitteeManagement } from "@/components/committee-management";
import { Button } from "@/components/ui/button";
import { ackState, ackDateText, pendingPeople } from "@/lib/assignment-ack";
import { ASSIGNMENT_YEAR, STATUS_LABEL, assignmentExpiry, assignmentStatus, planTransfer, staleExpiryIds, type YearRange } from "@/lib/assignment-years";
import { deductionAcademicRange } from "@/lib/lateness-deduction";
import { DEFAULT_CALENDAR, type Holiday, type SchoolCalendar } from "@/lib/school-weeks";

export const Route = createFileRoute("/_authenticated/assignments")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher && !context.isStaff) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "التكليفات واللجان | منصة السلطان المدرسية" },
      { name: "description", content: "إصدار قرارات تكليف منسوبي المدرسة وطباعتها، وإدارة اللجان المدرسية الرسمية." },
      { property: "og:title", content: "التكليفات واللجان | منصة السلطان المدرسية" },
      { property: "og:description", content: "قرارات التكليف واللجان المدرسية: الأعضاء والمهام والاجتماعات." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AssignmentsGate,
});

function AssignmentsGate() { const { isAdmin } = Route.useRouteContext(); return isAdmin ? <AssignmentsPage /> : <MyAssignments />; }

const CATEGORIES = ["مدير المدرسة", "معلم", "معلم الموهوبين", "وكيل", "موجه طلابي", "رائد النشاط", "رائد الشراكة المجتمعية", "منسق الوعي الفكري", "أمين مصادر التعلم", "محضر المختبر", "مساعد إداري", "سكرتير", "مستخدم", "حارس المدرسة"] as const;

const COMMITTEES = [
  { code: "admin", name: "اللجنة الإدارية", icon: Gavel, brief: "تنظيم العمل المدرسي واتخاذ القرارات الإدارية", tasks: ["إقرار الخطة التشغيلية للمدرسة ومتابعة تنفيذها", "اعتماد التشكيلات والتكليفات المدرسية", "دراسة احتياجات المدرسة البشرية والمادية", "متابعة تطبيق الأنظمة والتعليمات", "تقويم أداء اللجان والفرق المدرسية"] },
  { code: "guidance", name: "لجنة التوجيه والإرشاد", icon: HeartHandshake, brief: "رعاية الطلاب سلوكيًا ونفسيًا واجتماعيًا", tasks: ["إقرار خطة التوجيه والإرشاد السنوية", "دراسة الحالات الطلابية واتخاذ الإجراءات", "متابعة السلوك والمواظبة", "تنفيذ البرامج الوقائية والإنمائية", "التواصل مع أولياء الأمور"] },
  { code: "achievement", name: "لجنة التحصيل الدراسي", icon: TrendingUp, brief: "رفع مستوى التحصيل ومتابعة النتائج", tasks: ["تحليل نتائج الطلاب في الاختبارات", "إعداد الخطط العلاجية والإثرائية", "متابعة الطلاب المتأخرين دراسيًا", "متابعة الاختبارات الوطنية والدولية", "تكريم المتفوقين"] },
  { code: "excellence", name: "لجنة التميز", icon: Sparkles, brief: "التحسين المستمر والتقويم الذاتي", tasks: ["تطبيق التقويم الذاتي للمدرسة", "إعداد خطة التحسين المدرسي", "متابعة مؤشرات الأداء", "توثيق الشواهد والممارسات المتميزة", "نشر ثقافة الجودة والتميز"] },
  { code: "fund", name: "فريق الصندوق المدرسي", icon: HandCoins, brief: "إدارة موارد الصندوق ومصروفاته", tasks: ["إعداد ميزانية الصندوق وإقرارها", "اعتماد أوجه الصرف وفق اللائحة", "متابعة المقصف المدرسي", "ضبط السجلات والمستندات المالية", "رفع التقارير المالية الدورية"] },
  { code: "safety", name: "فريق الأمن والسلامة المدرسية", icon: ShieldCheck, brief: "سلامة البيئة المدرسية وخطط الطوارئ", tasks: ["إعداد خطة الإخلاء والطوارئ", "تنفيذ الفرضيات الدورية", "فحص وسائل السلامة وصيانتها", "متابعة الإسعافات الأولية والصحة", "رصد المخاطر ومعالجتها"] },
] as const;
type CommitteeMeta = { code: string; name: string; brief: string; icon: typeof Gavel; tasks: readonly string[] };
const ROLE = { chair: "رئيس اللجنة", rapporteur: "المقرر", member: "عضو" } as const;
type Role = keyof typeof ROLE;

type CustomCommittee = { id: string; code: string; name: string; brief: string };

type Assignment = { id: string; person_name: string; category: string; task: string; decision_no: string; decision_date: string; start_date: string | null; end_date: string | null; body: string; signed: boolean; acknowledged_at: string | null; academic_year: number; expires_on: string | null; tasks?: unknown };
const savedTasks = (a: { tasks?: unknown }) => (Array.isArray(a.tasks) ? a.tasks.map((x) => String(x).trim()).filter(Boolean) : []);
type Member = { id: string; committee_code: string; person_name: string; member_role: Role };
type Task = { id: string; committee_code: string; title: string; done: boolean };
type Attendee = { name: string; role: string; present: boolean };
type Meeting = { id: string; committee_code: string; meeting_date: string; title: string; agenda: string; decisions: string; attendees: Attendee[] };
type Profile = { school_name: string; edu_dept: string; principal_name: string };

const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const hijri = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00")); } catch { return ""; } };
const greg = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA-u-ca-gregory", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00")); } catch { return d; } };
const inputCls = "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";
const statusCls = { active: "bg-primary/10 text-primary", ended: "bg-muted text-muted-foreground", upcoming: "bg-gold/20 text-foreground" } as const;
function StatusChip({ a }: { a: Assignment }) {
  const st = assignmentStatus(a, today());
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusCls[st]}`}>{STATUS_LABEL[st]}</span>;
}
type YearCalendar = SchoolCalendar & { academic_year: number };
/** نطاق عام دراسي محسوبًا من عام التقويم المحفوظ (لا من عام ثابت). */
const yearRange = (c: YearCalendar, y: number): YearRange => deductionAcademicRange(c, 1448 + (y - c.academic_year));
async function loadCalendar(): Promise<YearCalendar | null> {
  const { data, error } = await supabase.from("school_calendar").select("first_week_start,total_weeks,holidays,second_semester_start,week_overrides,academic_year").eq("id", 1).maybeSingle();
  if (error) return null;
  return { academic_year: data?.academic_year ?? ASSIGNMENT_YEAR, first_week_start: data?.first_week_start ?? DEFAULT_CALENDAR.first_week_start, total_weeks: data?.total_weeks ?? DEFAULT_CALENDAR.total_weeks, holidays: (data?.holidays as Holiday[] | null) ?? [], week_overrides: (data?.week_overrides as SchoolCalendar["week_overrides"] | null) ?? {} };
}
const areaCls = "w-full rounded-lg border border-border bg-background p-3 text-sm leading-7 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

const decisionText = (a: { person_name: string; category: string; task: string; start_date: string | null; end_date: string | null }) =>
  `ب${a.task || "…"}${a.start_date ? ` اعتبارًا من ${hijri(a.start_date)}` : ""}${a.end_date ? ` وحتى ${hijri(a.end_date)}` : ""} وفق المهام المرفقة.`;

const dayName = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA", { weekday: "long" }).format(new Date(d + "T12:00:00")); } catch { return ""; } };
const hijriNum = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "numeric", year: "numeric" }).format(new Date(d + "T12:00:00")).replace(/\s*هـ/, ""); } catch { return ""; } };

async function lookupNationalId(name: string) {
  const n = name.trim();
  const [t, s] = await Promise.all([
    supabase.from("teachers").select("national_id").eq("full_name", n).limit(1),
    supabase.from("staff").select("national_id").eq("full_name", n).limit(1),
  ]);
  return (t.data?.[0]?.national_id || s.data?.[0]?.national_id || "") as string;
}

async function chooseAssignmentTasks(a: Assignment): Promise<string[]> {
  const own = savedTasks(a);
  if (own.length) return own;
  const norm = (v: string) => v.trim().replace(/[\sـ]+/g, " ").toLocaleLowerCase("ar");
  const { data, error } = await supabase.from("job_descriptions").select("title,tasks");
  if (error) { toast.error("تعذّر جلب الوصف الوظيفي؛ سيُطبع القرار دون ملحق."); return []; }
  const saved = (data ?? []).map((r) => ({ title: r.title, tasks: (r.tasks as string[] | null) ?? [] }));
  const all = [...GUIDE.map((g) => saved.find((r) => norm(r.title) === norm(g.title)) ?? ({ title: g.title, tasks: g.tasks })), ...saved.filter((r) => !GUIDE.some((g) => norm(g.title) === norm(r.title)))];
  const taskText = norm(a.task);
  const category = norm(a.category);
  let candidates = all.filter((r) => norm(r.title) === taskText || taskText.includes(norm(r.title)) || norm(r.title).includes(taskText));
  if (!candidates.length) candidates = all.filter((r) => norm(r.title).includes(category) || category.includes(norm(r.title)));
  if (!candidates.length) {
    toast.warning("لا يوجد وصف وظيفي مطابق لمسمى التكليف «" + a.task + "». سيُطبع القرار دون ملحق.");
    return [];
  }
  if (candidates.length > 1) {
    const menu = candidates.map((r, i) => (i + 1) + " - " + r.title).join("\n");
    const selected = window.prompt("اختر المسمى الوظيفي الذي تُسحب مهامه لهذا القرار بكتابة رقمه:\n" + menu, "1");
    if (selected === null) return [];
    const index = Number(selected) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= candidates.length) {
      toast.warning("لم يتم اختيار مسمى صحيح؛ سيُطبع القرار دون ملحق.");
      return [];
    }
    candidates = candidates.slice(index, index + 1);
  }
  const picked = candidates[0];
  if (!picked) return [];
  const source = picked.tasks.map((x) => String(x).trim()).filter(Boolean);
  if (!source.length) {
    toast.warning("الوصف الوظيفي للمسمى «" + picked.title + "» لا يحتوي مهام محفوظة. سيُطبع القرار دون ملحق.");
    return [];
  }
  const edited = window.prompt("مهام «" + picked.title + "» — عدّلها لهذا القرار فقط، كل مهمة في سطر مستقل:", source.join("\n"));
  if (edited === null) return [];
  return edited.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
}

const decisionNo = (a: Assignment) => a.decision_no?.trim() || `${a.academic_year}/${a.id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;

function DecisionDoc({ a, nid, principal, attachedTasks = [] }: { a: Assignment; nid: string; principal: string; attachedTasks?: string[] }) {
  const body = a.body && a.body.trim() ? a.body : decisionText(a);
  const duration = a.end_date ? `من ${hijri(a.start_date || a.decision_date)} إلى ${hijri(a.end_date)}` : "عام دراسي";
  const red = { color: "var(--danger)" };
  return (
    <div className="assignment-decision ad-form">
      <section className="ad-page ad-decision-page"><div className="ad-page-content" data-school-stamp-target>
      <PrintHeader />
      <h2 className="ad-title">قرار التكليف</h2>
      <p style={{ ...red, margin: "0 0 3mm 0" }}>بشــأن: تكليف {a.category === "معلم" ? "المعلمين" : a.category}</p>
      <div className="ad-meta"><span>رقم القرار: <b>{decisionNo(a)}</b></span><span>اليوم: {dayName(a.decision_date)}</span><span>التاريخ: {hijriNum(a.decision_date)} هـ</span><span>العام الدراسي: {ar(a.academic_year)}هـ</span><span>المدة: {duration}</span></div>
      <table className="ad-table"><thead><tr><th style={{ width: "35%" }}>رقم السجل المدني</th><th>الاسم</th></tr></thead><tbody><tr><td>{nid || " "}</td><td>{a.person_name}</td></tr></tbody></table>
      <p style={{ margin: "2mm 0 0" }}><span style={{ color: "var(--accent-tech)" }}>إن مدير المدرسة :</span> {principal || "……………………………………"}</p>
      <p className="ad-just">بناء على الصلاحيات الممنوحة لنا والواردة بقرار معالي وزير التعليم رقم 37617168 وتاريخ 1/ 4/ 1437هـ ، والقاضي بمنح مديري المدارس الصلاحيات المرفقة بالقرار واستنادًا إلى ما ورد في الدليل التنظيمي لمدارس التعليم العام الصادر ١٤٤٢هـ وبمقتضى النظام ، نقرر بمشيئة الله ما يلي :</p>
      <p className="ad-just" style={{ marginTop: "3mm", whiteSpace: "pre-wrap" }}><span style={red}>تكليف الأستاذ/ </span><b>{a.person_name}</b> {body}</p>
      <p className="ad-just"><u>بهدف</u> الإسهام في بناء شخصية الطالب بكافة جوانبها والارتقاء بمستواه التربوي والتعليمي من خلال توفير بيئة تعليمية وتعلمية محفزة - جميع الرتب التعليمية ودعم المعلمين في تحسين عملية التعليم والتعلم - المعلم المتقدم والخبير - وتطوير الممارسات الإبداعية والمبتكرة التي تحسن من عملية التعليم والتعلم - المعلم الخبير..</p>
      <p>مع علمنا بأنك على قدر هذا الأمر. فإننا نوصيك بتقوى الله تعالى في السر والعلن والله المعين لك في أمرك.</p>
      <p style={{ textAlign: "center" }}>شاكرين لكم تعاونكم والله يحفظكم ويرعاكم..</p>
      <div style={{ marginTop: "2mm", lineHeight: 1.9 }}><div>اسم المكلف: <b>{a.person_name}</b></div><div>التوقيـــع: {a.acknowledged_at ? "اطّلع وأقرّ إلكترونيًا من حسابه" : "……………………………………………"}</div>{a.acknowledged_at && <div>تاريخ الإقرار: {ackDateText(a.acknowledged_at)}</div>}</div>
      <div className="ad-sign"><div><b>يعتمد مدير المدرسة :</b><div style={{ marginTop: "3mm", fontWeight: 800 }}>{principal || "……………………"}</div></div></div>
      <ul className="ad-copies" style={red}><li>صورة لوكيل الشؤون التعليمية مع التحية والتقدير.</li><li>صورة لملفه.</li><li>الأصل في ملف القرارات المدرسية.</li></ul>
      </div></section>
      {attachedTasks.length > 0 && <section className="ad-page ad-tasks-page"><div className="ad-page-content">
        <PrintHeader /><h2 className="ad-title">المهام المرفقة</h2>
        <p>المسمى الوظيفي: <b>{a.task}</b></p><p>اسم المكلف: <b>{a.person_name}</b></p>
        <ol className="ad-task-list">{attachedTasks.map((task, i) => <li key={i}>{task}</li>)}</ol>
      </div></section>}
    </div>
  );
}

function usePrint() {
  const [doc, setDoc] = useState<ReactNode>(null);
  const [busy, setBusy] = useState(false);
  const close = () => { document.body.classList.remove("printing"); setDoc(null); setBusy(false); };
  useEffect(() => {
    if (!doc) return;
    document.body.classList.add("printing");
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.classList.remove("printing"); };
  }, [doc]);
  async function printNow() {
    if (busy) return;
    setBusy(true);
    try {
      const sheet = document.querySelector<HTMLElement>(".print-preview-overlay .print-doc");
      await printPageWithOptions({
        ...(sheet ? { source: sheet } : {}),
        printCss: "@page{size:A4 portrait;margin:11mm 14mm}.print-doc{display:block!important;width:100%!important;max-width:100%!important;margin:0!important;box-shadow:none!important}",
        beforePrint: async () => {
          const el = document.querySelector<HTMLElement>(".print-preview-overlay .print-doc .assignment-decision");
          if (el) await fitAssignmentPages(el);
        },
      });
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "تعذرت الطباعة؛ أعد المحاولة.");
    } finally { setBusy(false); }
  }
  const portal = doc ? createPortal(
    <div className="print-preview-overlay" dir="rtl" role="dialog" aria-modal="true" aria-label="معاينة الطباعة">
      <div className="print-preview-bar">
        <span>معاينة المستند قبل الطباعة</span>
        <button type="button" onClick={() => void printNow()} disabled={busy} className="print-preview-print"><Printer className="h-4 w-4" />{busy ? "جارٍ التجهيز…" : "طباعة الآن"}</button>
        <button type="button" onClick={close} className="print-preview-close"><X className="h-4 w-4" />إغلاق الطباعة</button>
      </div>
      <div className="print-doc" dir="rtl">{doc}</div>
    </div>, document.body) : null;
  return { print: setDoc, portal };
}

function DocHeader({ p, date, title }: { p: Profile; date: string; title: string }) {
  return (
    <>
      <PrintHeader title={title} />
    </>
  );
}
function Signature({ label, name }: { label: string; name: string }) {
  return (
    <div style={{ flex: 1, textAlign: "center", lineHeight: 2.4 }}>
      <b>{label}</b><br />الاسم: {name || "……………………"}<br />التوقيع: ……………………<br />التاريخ: ……/……/……١٤هـ
    </div>
  );
}

function AssignmentsPage() {
  const { user } = Route.useRouteContext();
  const [tab, setTab] = useState<"manage" | "assign" | "committees" | "jobs" | "temporary" | "people">("manage");
  const [profile, setProfile] = useState<Profile>({ school_name: "", edu_dept: "", principal_name: "" });
  const [editProfile, setEditProfile] = useState<Profile | null>(null);
  const [names, setNames] = useState<{ name: string; hint: string }[]>([]);
  const { print, portal } = usePrint();

  useEffect(() => {
    Promise.all([supabase.from("school_profile").select("school_name, edu_dept, principal_name").eq("id", 1).maybeSingle(), supabase.rpc("platform_people_directory", {})]).then(([p, directory]) => {
      if (directory.error) toast.error('تعذّر تحميل جميع أسماء المنصة');
      const principal = directory.data?.find((x) => x.job_title === "مدير المدرسة");
      if (p.data) setProfile({ ...p.data, principal_name: p.data.principal_name || principal?.full_name || "" });
      else if (principal) setProfile((c) => ({ ...c, principal_name: principal.full_name }));
      const list = (directory.data ?? []).map(x => ({name:x.full_name,hint:x.job_title}));
      const pn = p.data?.principal_name?.trim();
      if (pn && !list.some((x) => x.name.trim() === pn)) list.push({ name: pn, hint: "مدير المدرسة" });
      setNames(list);
    });
  }, []);
  async function saveProfile() {
    if (!editProfile) return;
    const { error } = await supabase.from("school_profile").upsert({ id: 1, ...editProfile, updated_at: new Date().toISOString() });
    if (error) return alert("تعذّر الحفظ");
    setProfile(editProfile); setEditProfile(null);
  }

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="العودة إلى الرئيسية"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الرئيسية <span className="mx-1">/</span> <span className="font-medium text-foreground">التكليفات واللجان</span></div>
          <button onClick={() => setEditProfile(profile)} className="mr-auto inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs transition hover:border-primary"><Building2 className="h-4 w-4 text-gold" /><span className="hidden sm:inline">بيانات الترويسة</span></button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-5 pb-16 pt-8 sm:px-8">
        <div className="ds-rise flex items-center gap-4">
          <div className="ds-glyph"><IconCommittees className="h-6 w-6" /></div>
          <div>
            <h1 className="font-display text-3xl sm:text-4xl">التكليفات واللجان</h1>
          </div>
        </div>
        {!profile.school_name && <button onClick={() => setEditProfile(profile)} className="w-full rounded-xl border border-dashed border-gold/60 bg-gold/5 p-4 text-right text-sm">أكمل بيانات الترويسة (اسم المدرسة وإدارة التعليم واسم المدير) لتظهر في القرارات المطبوعة ←</button>}

        <FunctionGrid label="وظائف التكليفات واللجان" className="">
          {([["manage", "متابعة اللجان", ListChecks], ["assign", "قرارات التكليف", FileSignature], ["temporary", "التكليفات المؤقتة", CalendarDays], ["committees", "أرشيف اجتماعات اللجان", Users], ["jobs", "الوصف الوظيفي", BookOpen], ["people", "ملف المنسوبين", FileUser]] as const).map(([k, l, I]) => (
            <FunctionCard key={k} onClick={() => setTab(k)} active={tab === k}><I className="h-4 w-4" />{l}</FunctionCard>
          ))}
        </FunctionGrid>

        {tab === "manage" ? <CommitteeManagement admin userId={user.id} principal={profile.principal_name} /> : tab === "temporary" ? <TemporaryAssignments print={print} principal={profile.principal_name} /> : tab === "assign" ? <AssignTab profile={profile} names={names} print={print} /> : tab === "committees" ? <CommitteesTab profile={profile} names={names} print={print} /> : tab === "people" ? <PersonnelFiles print={print} /> : <JobDescriptions print={print} header={(t) => <DocHeader p={profile} date={today()} title={t} />} />}
      </main>

      <datalist id="people">{names.map((n, i) => <option key={i} value={n.name}>{n.hint}</option>)}</datalist>

      {editProfile && createPortal(
        <Modal title="بيانات الترويسة" onClose={() => setEditProfile(null)}>
          <label className="block text-xs text-muted-foreground">اسم المدرسة<input value={editProfile.school_name} onChange={(e) => setEditProfile({ ...editProfile, school_name: e.target.value })} className={`${inputCls} mt-1`} /></label>
          <label className="block text-xs text-muted-foreground">إدارة التعليم<input placeholder="مثال: الإدارة العامة للتعليم بمنطقة …" value={editProfile.edu_dept} onChange={(e) => setEditProfile({ ...editProfile, edu_dept: e.target.value })} className={`${inputCls} mt-1`} /></label>
          <label className="block text-xs text-muted-foreground">اسم مدير المدرسة<input value={editProfile.principal_name} onChange={(e) => setEditProfile({ ...editProfile, principal_name: e.target.value })} className={`${inputCls} mt-1`} /></label>
          <button onClick={saveProfile} className="h-11 w-full rounded-lg bg-primary text-sm font-medium text-primary-foreground">حفظ</button>
        </Modal>, document.body)}
      {portal}
    </div>
  );
}


type PersonnelRecord = { id:string; name:string; title:string; kind:"teacher"|"staff" };
type PersonnelSummary = PersonnelRecord & { assignments:Assignment[]; committees:{name:string;role:string}[]; temporary:{title:string;from:string;to:string}[]; periods:number };
function PersonnelFiles({print}:{print:(node:ReactNode)=>void}) {
 const [rows,setRows]=useState<PersonnelSummary[]>([]),[selected,setSelected]=useState(""),[loading,setLoading]=useState(true),[error,setError]=useState("");
 useEffect(()=>{let live=true;(async()=>{
  const [teachers,staff,assignments,members,cycles,temporary,schedule]=await Promise.all([
   supabase.from("teachers").select("id,full_name,specialization"),
   supabase.from("staff").select("id,full_name,position,is_active").eq("is_active",true),
   supabase.from("assignments").select("id, person_name, category, task, decision_no, decision_date, start_date, end_date, body, signed, acknowledged_at, academic_year, expires_on, tasks"),
   supabase.from("committee_cycle_members").select("person_key,person_name,member_role,cycle_id"),
   supabase.from("committee_cycles").select("id,name,active,starts_on,ends_on"),
   supabase.from("temporary_assignments").select("person_key,person_name,job_title,start_date,end_date"),
   supabase.from("teacher_schedule").select("teacher_id,period")
  ]);
  const failed=[teachers,staff,assignments,members,cycles,temporary,schedule].find(x=>x.error);
  if(failed){if(live){setError("تعذّر تحميل بيانات ملف المنسوبين؛ تحقق من الصلاحيات ثم أعد المحاولة.");setLoading(false);}return;}
  const people:PersonnelRecord[]=[
   ...(teachers.data??[]).map(p=>({id:p.id,name:p.full_name,title:p.specialization||"معلم",kind:"teacher" as const})),
   ...(staff.data??[]).map(p=>({id:p.id,name:p.full_name,title:p.position||"منسوب",kind:"staff" as const}))
  ];
  const day=today(),cycleMap=new Map((cycles.data??[]).map(c=>[c.id,c]));
  const result=people.map(p=>{
   const assigned=(assignments.data??[] as Assignment[]).filter(a=>a.person_name.trim()===p.name.trim()&&(!a.expires_on||a.expires_on>=day)&&(!a.end_date||a.end_date>=day)) as Assignment[];
   const committee=(members.data??[]).filter(m=>m.person_key===p.id||m.person_name.trim()===p.name.trim()).flatMap(m=>{const c=cycleMap.get(m.cycle_id);if(!c||!c.active||(c.starts_on&&c.starts_on>day)||(c.ends_on&&c.ends_on<day))return[];return[{name:c.name,role:m.member_role==="chair"?"رئيس اللجنة":m.member_role==="rapporteur"?"المقرر":"عضو"}];});
   const temp=(temporary.data??[]).filter(t=>(t.person_key===p.id||t.person_name.trim()===p.name.trim())&&t.start_date<=day&&t.end_date>=day).map(t=>({title:t.job_title,from:t.start_date,to:t.end_date}));
   const periods=p.kind==="teacher"?(schedule.data??[]).filter(x=>x.teacher_id===p.id).length:0;
   return {...p,assignments:assigned,committees:committee,temporary:temp,periods};
  }).sort((a,b)=>(b.assignments.length+b.committees.length+b.temporary.length)-(a.assignments.length+a.committees.length+a.temporary.length)||b.periods-a.periods||a.name.localeCompare(b.name,"ar"));
  if(live){setRows(result);setSelected(x=>result.some(p=>p.id===x)?x:result[0]?.id??"");setLoading(false);}
 })();return()=>{live=false;};},[]);
 const chosen=rows.find(p=>p.id===selected)??null,total=(p:PersonnelSummary)=>p.assignments.length+p.committees.length+p.temporary.length;
 const personDoc=(p:PersonnelSummary)=><div dir="rtl" style={{fontFamily:"inherit",color:"#172033",padding:"8mm"}}><PrintHeader title={"ملف المنسوب: "+p.name}/><p>المسمى: {p.title}　|　النصاب الأسبوعي: {p.periods} حصة</p><h3>التكليفات السارية</h3>{p.assignments.length?<ol>{p.assignments.map(a=><li key={a.id}>{a.task} — {a.category}</li>)}</ol>:<p>لا توجد تكليفات سارية.</p>}<h3>اللجان</h3>{p.committees.length?<ol>{p.committees.map((c,i)=><li key={i}>{c.name} — {c.role}</li>)}</ol>:<p>لا توجد عضوية في لجان نشطة.</p>}<h3>التكليفات المؤقتة</h3>{p.temporary.length?<ol>{p.temporary.map((t,i)=><li key={i}>{t.title} — من {t.from} إلى {t.to}</li>)}</ol>:<p>لا توجد.</p>}</div>;
 return <section className="space-y-5" dir="rtl"><div><h2 className="text-xl font-bold">ملف المنسوب</h2><p className="mt-1 text-sm text-muted-foreground">التكليفات واللجان والنصاب الأسبوعي من الجدول المدرسي.</p></div>
 {loading?<p className="rounded-xl border p-6 text-center text-sm">جارٍ تحميل الملفات…</p>:error?<p className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">{error}</p>:<>
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[{label:"إجمالي المنسوبين",value:rows.length},{label:"بلا تكليف أو لجنة",value:rows.filter(p=>!total(p)).length},{label:"أعلى عدد تكليفات ولجان",value:Math.max(0,...rows.map(total))},{label:"إجمالي الحصص",value:rows.reduce((n,p)=>n+p.periods,0)}].map(x=><div key={x.label} className="rounded-xl border bg-card p-3"><b className="block text-2xl">{ar(x.value)}</b><span className="text-xs text-muted-foreground">{x.label}</span></div>)}</div>
 <div className="grid gap-4 lg:grid-cols-[1.1fr_.9fr]"><div className="space-y-3"><h3 className="font-bold">الترتيب العام — من الأعلى إلى الأقل</h3>
 <div className="hidden overflow-x-auto rounded-xl border md:block"><table className="w-full text-right text-sm"><thead className="bg-muted/60"><tr><th className="p-3">المنسوب</th><th className="p-3">التكليفات</th><th className="p-3">اللجان</th><th className="p-3">النصاب</th></tr></thead><tbody>{rows.map(p=><tr key={p.id} className="border-t"><td className="p-3"><button className="text-primary" onClick={()=>setSelected(p.id)}>{p.name}</button>{!total(p)&&<small className="mr-2 text-muted-foreground">بلا تكليف أو لجنة</small>}{total(p)>=5&&<small className="mr-2 text-destructive">عبء مرتفع</small>}</td><td className="p-3">{p.assignments.length+p.temporary.length}</td><td className="p-3">{p.committees.length}</td><td className="p-3">{p.periods}</td></tr>)}</tbody></table></div>
 <div className="grid gap-2 md:hidden">{rows.map(p=><button key={p.id} onClick={()=>setSelected(p.id)} className="rounded-xl border bg-card p-3 text-right"><b>{p.name}</b><div className="mt-2 grid grid-cols-3 gap-2 text-xs"><span>التكليفات: {p.assignments.length+p.temporary.length}</span><span>اللجان: {p.committees.length}</span><span>النصاب: {p.periods}</span></div>{!total(p)&&<small className="mt-2 block text-muted-foreground">لا يوجد تكليف أو لجنة</small>}{total(p)>=5&&<small className="mt-2 block text-destructive">عدد مرتفع من التكليفات واللجان</small>}</button>)}</div>
 <Button variant="outline" onClick={()=>print(<div dir="rtl"><PrintHeader title="الملف العام للمنسوبين"/><table style={{width:"100%",borderCollapse:"collapse",fontSize:"10pt"}}><thead><tr>{["م","الاسم","المسمى","التكليفات","اللجان","النصاب"].map(x=><th key={x} style={{border:"1px solid #777",padding:6}}>{x}</th>)}</tr></thead><tbody>{rows.map((p,i)=><tr key={p.id}>{[ar(i+1),p.name,p.title,ar(p.assignments.length+p.temporary.length),ar(p.committees.length),ar(p.periods)].map((v,j)=><td key={j} style={{border:"1px solid #777",padding:6}}>{v}</td>)}</tr>)}</tbody></table></div>)}><Printer className="ml-2 size-4"/>طباعة الجدول العام</Button></div>
 <div className="rounded-xl border bg-card p-4">{chosen?<><div className="flex items-start justify-between gap-2"><div><h3 className="font-bold">{chosen.name}</h3><p className="text-xs text-muted-foreground">{chosen.title}</p></div><Button size="sm" onClick={()=>print(personDoc(chosen))}><Printer className="ml-1 size-4"/>طباعة الملف</Button></div><div className="mt-4 grid grid-cols-2 gap-2 text-center">{[{n:chosen.assignments.length+chosen.temporary.length,t:"التكليفات"},{n:chosen.committees.length,t:"اللجان"},{n:chosen.periods,t:"النصاب"},{n:chosen.temporary.length,t:"المؤقتة"}].map(x=><div key={x.t} className="rounded-lg bg-muted p-3"><b className="block text-xl">{x.n}</b><span className="text-xs">{x.t}</span></div>)}</div><h4 className="mt-4 font-bold">التكليفات السارية</h4>{chosen.assignments.length?chosen.assignments.map(a=><p key={a.id} className="border-b py-2 text-sm">{a.task} — {a.category}</p>):<p className="py-2 text-sm text-muted-foreground">لا توجد.</p>}<h4 className="mt-4 font-bold">اللجان والصفة</h4>{chosen.committees.length?chosen.committees.map((c,i)=><p key={i} className="border-b py-2 text-sm">{c.name} — {c.role}</p>):<p className="py-2 text-sm text-muted-foreground">لا توجد.</p>}<h4 className="mt-4 font-bold">التكليفات المؤقتة</h4>{chosen.temporary.length?chosen.temporary.map((t,i)=><p key={i} className="border-b py-2 text-sm">{t.title} — {t.from} إلى {t.to}</p>):<p className="py-2 text-sm text-muted-foreground">لا توجد.</p>}</>:<p className="text-sm text-muted-foreground">لا يوجد منسوبون.</p>}</div></div></>}</section>;
}

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className={`max-h-[92vh] w-full ${wide ? "max-w-2xl" : "max-w-md"} space-y-4 overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xl`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h3 className="font-display text-xl">{title}</h3><button onClick={onClose} aria-label="إغلاق"><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  );
}

/* ---------------- تكليف معلم (إدخال متتابع) ---------------- */
function TeacherBatch({ category, names, year, yearEnd, onClose, onPrint }: { category: string; names: { name: string; hint: string }[]; year: number; yearEnd: string; onClose: () => void; onPrint: (a: Assignment) => void }) {
  const teachers = names.filter((n) => n.hint.includes("معلم"));
  const [info, setInfo] = useState({ task: "", decision_date: today(), start_date: today(), end_date: "" });
  const [person, setPerson] = useState("");
  const [saved, setSaved] = useState<Assignment[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const done = new Set(saved.map((s) => s.person_name));
  async function saveOne() {
    if (!info.task.trim()) return setMsg("اكتب مهمة التكليف أولًا");
    if (!person) return setMsg("اختر المعلم");
    setBusy(true); setMsg("");
    const base = { person_name: person, category, task: info.task.trim(), start_date: info.start_date || null, end_date: info.end_date || null };
    const payload = { ...base, decision_no: "", decision_date: info.decision_date, body: decisionText(base), academic_year: year, expires_on: base.end_date || yearEnd };
    const { data, error } = await supabase.from("assignments").insert(payload).select().single();
    setBusy(false);
    if (error) return setMsg("تعذّر الحفظ");
    setSaved([data as Assignment, ...saved]); setPerson("");
  }
  return (
    <Modal title={`تكليف ${category}`} onClose={onClose} wide>
      <div className="space-y-3 rounded-xl border border-gold/40 bg-gold/5 p-4">
        <div className="text-xs font-medium text-muted-foreground">معلومات التكليف (ثابتة لجميع المكلَّفين)</div>
        <input value={info.task} onChange={(e) => setInfo({ ...info, task: e.target.value })} placeholder="مهمة التكليف، مثل: مراقبة الاختبارات" className={inputCls} />
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs">تاريخ القرار<input type="date" value={info.decision_date} onChange={(e) => setInfo({ ...info, decision_date: e.target.value })} className={inputCls} /></label>
          <label className="text-xs">من<input type="date" value={info.start_date} onChange={(e) => setInfo({ ...info, start_date: e.target.value })} className={inputCls} /></label>
          <label className="text-xs">إلى (اختياري)<input type="date" value={info.end_date} onChange={(e) => setInfo({ ...info, end_date: e.target.value })} className={inputCls} /></label>
        </div>
      </div>
      <div className="flex gap-2">
        <select value={person} onChange={(e) => setPerson(e.target.value)} aria-label="اختر المعلم" className={inputCls}>
          <option value="">— اختر المعلم ({ar(saved.length + 1)}) —</option>
          {teachers.map((t) => <option key={t.name} value={t.name} disabled={done.has(t.name)}>{t.name}{done.has(t.name) ? " ✓" : ""}</option>)}
        </select>
        <button onClick={saveOne} disabled={busy} className="inline-flex h-11 shrink-0 items-center gap-1 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground disabled:opacity-60"><Check className="h-4 w-4" />حفظ</button>
      </div>
      {msg && <p className="text-sm text-destructive">{msg}</p>}
      {saved.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs text-muted-foreground">تم حفظ {ar(saved.length)} تكليف</div>
          {saved.map((s) => (
            <div key={s.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
              <span><CheckCircle2 className="ml-1 inline h-4 w-4 text-primary" />{s.person_name}</span>
              <button onClick={() => onPrint(s)} className="text-primary" aria-label="طباعة"><Printer className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      )}
      <button onClick={onClose} className="w-full rounded-lg border border-border py-2 text-sm">إنهاء</button>
    </Modal>
  );
}

/* ---------------- نقل التكليفات للعام الجديد ---------------- */
function TransferYear({ rows, calendar, sourceYear, onClose, onDone }: { rows: Assignment[]; calendar: YearCalendar; sourceYear: number; onClose: () => void; onDone: (year: number) => void }) {
  const [target, setTarget] = useState<number | null>(null);
  const [dates, setDates] = useState<YearRange>({ from: "", to: "" });
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const options = [1, 2, 3].map((i) => sourceYear + i);
  const valid = !!target && !!dates.from && !!dates.to && dates.from < dates.to;
  const items = useMemo(() => (target && valid ? planTransfer(rows, sourceYear, target, dates, today(), decisionText, hijri) : planTransfer(rows, sourceYear, -1, { from: "", to: "" }, today(), decisionText)), [rows, sourceYear, target, dates, valid]);
  const chosen = items.filter((i) => !i.duplicate && !off.has(i.source.id));
  const toggle = (id: string) => setOff((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  async function run() {
    if (!target || !valid) return setMsg("اختر العام الجديد وتأكد من تاريخي بدايته ونهايته");
    if (!chosen.length) return setMsg("اختر تكليفًا واحدًا على الأقل");
    if (!confirm(`سيُنشأ ${ar(chosen.length)} قرار تكليف جديد لعام ${target}هـ دون تغيير قرارات ${sourceYear}هـ. متابعة؟`)) return;
    setBusy(true); setMsg("");
    const { error } = await supabase.from("assignments").insert(chosen.map((i) => ({ ...i.draft, tasks: savedTasks(i.source as Assignment) })));
    setBusy(false);
    if (error) return setMsg("تعذّر النقل، لم يُنشأ أي قرار");
    toast.success(`أُنشئ ${ar(chosen.length)} قرار تكليف لعام ${target}هـ`);
    onDone(target);
  }
  return (
    <Modal title="نقل التكليفات للعام الجديد" onClose={onClose} wide>
      <div className="space-y-3 rounded-xl border border-gold/40 bg-gold/5 p-4">
        <p className="text-sm">تُنشأ قرارات جديدة من تكليفات <b>{sourceYear}هـ</b> بتواريخ العام الجديد، وتبقى القرارات القديمة كما هي. القرارات الجديدة تنتظر إقرار المكلَّفين.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-xs text-muted-foreground">ما العام الجديد؟<select aria-label="العام الجديد" value={target ?? ""} onChange={(e) => { const y = Number(e.target.value) || null; setMsg(""); setTarget(y); setDates(y ? yearRange(calendar, y) : { from: "", to: "" }); setOff(new Set()); }} className={`${inputCls} mt-1`}><option value="">اختر العام الجديد</option>{options.map((y) => <option key={y} value={y}>{y}هـ</option>)}</select></label>
          <label className="block text-xs text-muted-foreground">بداية العام الجديد<input type="date" disabled={!target} value={dates.from} onChange={(e) => setDates({ ...dates, from: e.target.value })} className={`${inputCls} mt-1`} />{dates.from && <span className="mt-1 block text-[11px] text-gold">{hijri(dates.from)}</span>}</label>
          <label className="block text-xs text-muted-foreground">نهاية العام الجديد<input type="date" disabled={!target} value={dates.to} onChange={(e) => setDates({ ...dates, to: e.target.value })} className={`${inputCls} mt-1`} />{dates.to && <span className="mt-1 block text-[11px] text-gold">{hijri(dates.to)}</span>}</label>
        </div>
        {target && <p className="text-[11px] text-muted-foreground">التاريخان مقترحان من التقويم المدرسي الحالي بعد إزاحته عامًا؛ عدّلهما إن اختلف تقويم {target}هـ.</p>}
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>تكليفات {sourceYear}هـ: {ar(items.length)} — المحدد للنقل: <b className="text-foreground">{ar(chosen.length)}</b></span>
        <span className="flex gap-3"><button className="text-primary" onClick={() => setOff(new Set())}>تحديد الكل</button><button className="text-primary" onClick={() => setOff(new Set(items.map((i) => i.source.id)))}>إلغاء التحديد</button></span>
      </div>
      {items.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لا توجد تكليفات في عام {sourceYear}هـ.</p> : (
        <ul className="max-h-[40vh] space-y-2 overflow-y-auto" aria-label="تكليفات العام الحالي">
          {items.map((i) => (
            <li key={i.source.id}>
              <label className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-lg border border-border px-3 py-2 text-sm ${i.duplicate ? "opacity-60" : ""}`}>
                <input type="checkbox" className="mt-1 h-4 w-4" disabled={i.duplicate} checked={!i.duplicate && !off.has(i.source.id)} onChange={() => toggle(i.source.id)} />
                <span className="min-w-0"><span className="font-medium">{i.source.person_name}</span> <span className="text-muted-foreground">— {i.source.task}</span>
                  <span className="block text-[11px] text-muted-foreground">{i.source.category}{i.duplicate ? " · نُقل سابقًا إلى هذا العام" : i.customBody ? " · نصه مكتوب يدويًا دون تاريخ معروف ويُنسخ كما هو" : ""}</span></span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {msg && <p className="text-sm text-destructive">{msg}</p>}
      <div className="flex gap-2">
        <button onClick={onClose} className="h-11 rounded-lg border border-border px-5 text-sm">إلغاء</button>
        <button onClick={run} disabled={busy} className="h-11 flex-1 rounded-lg bg-primary text-sm font-medium text-primary-foreground disabled:opacity-60">{busy ? "جارٍ النقل…" : `إنشاء ${ar(chosen.length)} قرار للعام الجديد`}</button>
      </div>
    </Modal>
  );
}

/* ---------------- التكليفات ---------------- */
function AssignTab({ profile, names, print }: { profile: Profile; names: { name: string; hint: string }[]; print: (n: ReactNode) => void }) {
  const [rows, setRows] = useState<Assignment[]>([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [form, setForm] = useState<Omit<Assignment, "id" | "signed" | "acknowledged_at" | "expires_on"> & { id?: string; signed?: boolean; acknowledged_at?: string | null; expires_on?: string | null } | null>(null);
  const [step, setStep] = useState(1);
  const [custom, setCustom] = useState(false);
  const [msg, setMsg] = useState("");

  const [loadingRows, setLoadingRows] = useState(true);
  async function load() {
    try {
    const { data } = await supabase.from("assignments").select("id, person_name, category, task, decision_no, decision_date, start_date, end_date, body, signed, acknowledged_at, academic_year, expires_on, tasks").order("created_at", { ascending: false });
    setRows((data ?? []) as Assignment[]);
    } finally { setLoadingRows(false); }
  }
  const [calendar, setCalendar] = useState<YearCalendar | null>(null);
  const [year, setYear] = useState<number | "all">(ASSIGNMENT_YEAR);
  const [transfer, setTransfer] = useState(false);
  useEffect(() => { load(); void loadCalendar().then((c) => { if (c) setCalendar(c); else toast.error("تعذّر تحميل التقويم المدرسي؛ لا يمكن حساب نهاية العام"); }); }, []);
  const range = (y: number): YearRange | null => (calendar ? yearRange(calendar, y) : null);
  const formYear = year === "all" ? ASSIGNMENT_YEAR : year;
  const years = useMemo(() => [...new Set([ASSIGNMENT_YEAR, ...rows.map((r) => r.academic_year)])].sort((a, b) => a - b), [rows]);
  const yearRows = useMemo(() => (year === "all" ? rows : rows.filter((r) => r.academic_year === year)), [rows, year]);
  // القرار بلا تاريخ انتهاء يتبع نهاية عامه في التقويم: إن تغيّر التقويم يُحدَّث تاريخ انتهاء السريان فقط
  useEffect(() => {
    if (!calendar) return;
    const to = yearRange(calendar, calendar.academic_year).to;
    const ids = staleExpiryIds(rows, calendar.academic_year, to, today());
    if (!ids.length) return;
    void supabase.from("assignments").update({ expires_on: to }).in("id", ids).then(({ error }) => { if (!error) load(); });
  }, [calendar, rows]);

  const [onlyPending, setOnlyPending] = useState(false);
  const [accounts, setAccounts] = useState<Set<string> | null>(null);
  useEffect(() => {
    Promise.all([supabase.from("teachers").select("full_name").not("user_id", "is", null), supabase.from("staff").select("full_name").not("user_id", "is", null)]).then(([t, s]) => {
      if (t.error || s.error) return;
      setAccounts(new Set([...(t.data ?? []), ...(s.data ?? [])].map((x) => x.full_name.trim())));
    });
  }, []);
  const pending = useMemo(() => pendingPeople(yearRows), [yearRows]);
  const pendingCount = yearRows.filter((r) => !r.signed).length;
  const list = yearRows.filter((r) => (!onlyPending || !r.signed) && (!cat || r.category === cat) && (!q || `${r.person_name} ${r.task}`.includes(q)));
  const allCats = useMemo(() => [...CATEGORIES, ...Array.from(new Set(rows.map((r) => r.category).filter((c) => c && !(CATEGORIES as readonly string[]).includes(c))))], [rows]);
  const counts = useMemo(() => Object.fromEntries(allCats.map((c) => [c, yearRows.filter((r) => r.category === c).length])), [yearRows, allCats]);
  const [otherCat, setOtherCat] = useState(false);
  const [manualPerson, setManualPerson] = useState(false);
  const sortedNames = useMemo(() => [...names].sort((a, b) => a.name.localeCompare(b.name, "ar-SA", { sensitivity: "base" })), [names]);
  const [batch, setBatch] = useState<string | null>(null);

  function openNew(category = "") {
    setMsg(""); setStep(1); setCustom(false); setManualPerson(false); setOtherCat(!!category && !allCats.includes(category));
    setForm({ person_name: "", category, task: "", decision_no: "", decision_date: today(), start_date: today(), end_date: null, body: "", academic_year: formYear });
  }
  function next() {
    if (!form) return;
    if (step === 1 && (!form.category || !form.person_name.trim())) return setMsg("اختر الفئة واكتب الاسم");
    if (step === 2 && !form.task.trim()) return setMsg("اكتب مهمة التكليف");
    setMsg("");
    if (step === 2 && !custom) setForm({ ...form, body: decisionText(form) });
    setStep(step + 1);
  }
  async function save(andPrint: boolean) {
    if (!form) return;
    const yr = range(form.academic_year);
    if (!yr) return setMsg("تعذّر تحميل التقويم المدرسي لحساب نهاية العام، أعد المحاولة");
    const payload = { person_name: form.person_name.trim(), category: form.category, task: form.task.trim(), decision_no: form.decision_no, decision_date: form.decision_date, start_date: form.start_date || null, end_date: form.end_date || null, body: form.body, academic_year: form.academic_year, expires_on: assignmentExpiry(form.end_date || null, yr), tasks: savedTasks(form) };
    const result = form.id
      ? await supabase.from("assignments").update(payload).eq("id", form.id).select().single()
      : await supabase.from("assignments").insert(payload).select().single();
    const { data, error } = result;
    if (error) return setMsg("تعذّر الحفظ");
    setForm(null);
    await load();
    if (andPrint && data) printDoc(data as Assignment);
  }
  async function printDoc(current: Assignment) {
    const [nid, attachedTasks] = await Promise.all([lookupNationalId(current.person_name), chooseAssignmentTasks(current)]);
    print(<DecisionDoc a={current} nid={nid} principal={profile.principal_name} attachedTasks={attachedTasks} />);
  }
  async function toggleSigned(r: Assignment) {
    const state = ackState(r);
    if (state === "acknowledged" && !confirm(`أقرّ ${r.person_name} بهذا القرار من حسابه. إلغاء التوقيع يمسح تاريخ الإقرار، هل تريد المتابعة؟`)) return;
    if (state === "manual" && !confirm("إلغاء التوقيع اليدوي لهذا القرار؟")) return;
    const { error } = await supabase.from("assignments").update({ signed: !r.signed }).eq("id", r.id);
    if (error) toast.error("تعذّر تغيير حالة التوقيع");
    load();
  }
  async function remove(r: Assignment) { if (!confirm(`حذف قرار تكليف ${r.person_name}؟`)) return; await supabase.from("assignments").delete().eq("id", r.id); load(); }

  return (
    <section className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {allCats.map((c, i) => (
          <button key={c} onClick={() => setCat(cat === c ? "" : c)} style={{ animationDelay: `${i * 40}ms` }} className={`ds-rise group relative overflow-hidden rounded-xl border p-4 text-right transition hover:-translate-y-0.5 ${cat === c ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-gold"}`}>
            <div className="text-sm font-medium">{c}</div>
            <div className={`mt-1 font-display text-2xl ${cat === c ? "" : "text-primary"}`}>{loadingRows ? "…" : ar(counts[c] ?? 0)}</div>
            <span onClick={(e) => { e.stopPropagation(); openNew(c); }} className={`absolute left-2 top-2 grid h-7 w-7 place-items-center rounded-full transition hover:scale-110 ${cat === c ? "bg-primary-foreground/20" : "bg-gold/20 text-foreground"}`} aria-label={`تكليف ${c}`}><Plus className="h-4 w-4" /></span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72"><Search className="absolute right-3 top-3.5 h-4 w-4 text-muted-foreground" /><input placeholder="ابحث بالاسم أو المهمة" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputCls} pr-9`} /></div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">العام الدراسي
          <select aria-label="العام الدراسي" value={String(year)} onChange={(e) => setYear(e.target.value === "all" ? "all" : Number(e.target.value))} className={`${inputCls} w-32`}>
            {years.map((y) => <option key={y} value={y}>{y}هـ</option>)}
            <option value="all">كل الأعوام</option>
          </select>
        </label>
        <button onClick={() => setTransfer(true)} className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-medium transition hover:border-primary"><CalendarDays className="h-4 w-4 text-gold" />نقل التكليفات للعام الجديد</button>
        {cat && <button onClick={() => setCat("")} className="text-xs text-primary">عرض كل الفئات ×</button>}
        <button onClick={() => setBatch("معلم")} className="mr-auto inline-flex h-11 items-center gap-2 rounded-lg border border-gold bg-gold/15 px-5 text-sm font-medium transition hover:-translate-y-0.5"><BookOpen className="h-4 w-4" />تكليف معلم</button>
        <button onClick={() => setBatch("معلم الموهوبين")} className="inline-flex h-11 items-center gap-2 rounded-lg border border-gold bg-gold/15 px-5 text-sm font-medium transition hover:-translate-y-0.5"><Sparkles className="h-4 w-4" />تكليف معلم الموهوبين</button>
        <button onClick={() => openNew(cat)} className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground shadow transition hover:-translate-y-0.5"><Plus className="h-4 w-4" />قرار تكليف جديد</button>
      </div>
      <div className="rounded-2xl border border-border bg-card p-4" data-testid="ack-summary">
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-sm">قرارات لم يُقرّ بها: {loadingRows ? <span className="text-muted-foreground">جارٍ تحميل القرارات…</span> : <><b className="font-display text-xl text-primary">{ar(pendingCount)}</b> <span className="text-muted-foreground">من {ar(yearRows.length)}</span></>}</div>
          <button onClick={() => setOnlyPending(!onlyPending)} aria-pressed={onlyPending} className={`mr-auto inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-medium transition ${onlyPending ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}><FileSignature className="h-3.5 w-3.5" />لم يُقر بعد</button>
        </div>
        {pending.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="أصحاب القرارات التي لم يُقر بها">
            {pending.map((p) => (
              <li key={p.name}><button onClick={() => { setOnlyPending(true); setCat(""); setQ(p.name); }} className="rounded-full border border-border bg-background px-3 py-1 text-xs transition hover:border-gold">{p.name}{p.count > 1 ? ` (${ar(p.count)})` : ""}{accounts && !accounts.has(p.name) ? <span className="mr-1 text-muted-foreground">· بلا حساب</span> : null}</button></li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted-foreground">يقرّ المكلَّف من حسابه بزر «اطلعت وأقر» فيصبح القرار موقّعًا تلقائيًا. لمن ليس له حساب أو وقّع ورقيًا اضغط «توقيع يدوي» على القرار.</p>
      </div>
      {batch && range(formYear) && <TeacherBatch key={batch} category={batch} names={sortedNames} year={formYear} yearEnd={range(formYear)?.to ?? ""} onClose={() => { setBatch(null); load(); }} onPrint={printDoc} />}

      <button onClick={() => openNew(cat)} aria-label="إضافة قرار تكليف" className="fixed bottom-6 left-6 z-40 inline-flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl ring-4 ring-primary/15 transition hover:scale-110 active:scale-95">
        <Plus className="h-6 w-6" />
      </button>

      {loadingRows ? (
        <div role="status" className="space-y-3"><p className="text-sm font-bold text-muted-foreground">جارٍ تحميل قرارات التكليف…</p><div className="grid gap-3 md:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-32 animate-pulse rounded-2xl border border-border bg-muted/60" />)}</div></div>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center">
          <FileSignature className="mx-auto h-10 w-10 text-gold" />
          <p className="mt-3 text-sm text-muted-foreground">{onlyPending ? "لا توجد قرارات لم يُقر بها ضمن هذا العرض" : `لا توجد قرارات تكليف${cat ? ` لفئة «${cat}»` : ""} بعد`}</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((r) => (
            <article key={r.id} className="group relative rounded-2xl border border-border bg-card p-5 transition hover:-translate-y-0.5 hover:border-gold hover:shadow-lg">
              <span className="absolute inset-y-4 right-0 w-1 rounded-l-full bg-gold" />
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">{r.category}</span><StatusChip a={r} /><span className="text-[11px] text-muted-foreground">{r.academic_year}هـ</span></div>
                  <h3 className="mt-2 font-display text-lg">{r.person_name}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{r.task}</p>
                  <p className="mt-2 text-[11px] text-gold">{hijri(r.decision_date)}</p>
                  {r.expires_on && <p className="mt-1 text-[11px] text-muted-foreground">{assignmentStatus(r, today()) === "ended" ? "انتهى" : "ينتهي"} في {hijri(r.expires_on)}{r.end_date ? "" : " (نهاية العام الدراسي)"}</p>}
                  <p className="mt-1 text-[11px] text-muted-foreground">{r.acknowledged_at ? `أقرّ المكلَّف: ${ackDateText(r.acknowledged_at)}` : r.signed ? "وُقّع يدويًا من المدير" : "لم يُقر بعد"}</p>
                </div>
                <button onClick={() => toggleSigned(r)} className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition ${r.signed ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:border-primary"}`}>{r.signed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <FileSignature className="h-3.5 w-3.5" />}{ackState(r) === "acknowledged" ? "موقَّع بإقرار المكلَّف" : r.signed ? "موقَّع يدويًا" : "توقيع يدوي"}</button>
              </div>
              <div className="mt-4 flex gap-2 border-t border-border pt-3">
                <button onClick={() => printDoc(r)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary/10 px-3 py-1.5 text-xs text-primary hover:bg-primary hover:text-primary-foreground"><Printer className="h-3.5 w-3.5" />طباعة</button>
                <button onClick={() => { setMsg(""); setStep(3); setCustom(true); setForm({ ...r }); }} className="rounded-lg px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted">تعديل</button>
                <button onClick={() => remove(r)} aria-label="حذف" className="mr-auto rounded-lg px-2 text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
              </div>
            </article>
          ))}
        </div>
      )}

      {transfer && calendar && createPortal(<TransferYear rows={rows} calendar={calendar} sourceYear={formYear} onClose={() => setTransfer(false)} onDone={(y) => { setTransfer(false); setYear(y); load(); }} />, document.body)}
      {form && createPortal(
        <Modal title={form.id ? "تعديل قرار التكليف" : "قرار تكليف جديد"} onClose={() => setForm(null)} wide>
          <ol className="flex items-center gap-2 text-xs">
            {["المكلَّف", "التكليف", "نص القرار"].map((l, i) => (
              <li key={l} className="flex flex-1 items-center gap-2">
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[11px] ${step > i + 1 ? "border-primary bg-primary text-primary-foreground" : step === i + 1 ? "border-gold bg-gold/15" : "border-border text-muted-foreground"}`}>{step > i + 1 ? <Check className="h-3.5 w-3.5" /> : ar(i + 1)}</span>
                <span className={step === i + 1 ? "font-medium" : "text-muted-foreground"}>{l}</span>
                {i < 2 && <span className="h-px flex-1 bg-border" />}
              </li>
            ))}
          </ol>

          {step === 1 && (
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-xs text-muted-foreground">مسمى المكلَّف</p>
                <div className="flex flex-wrap gap-2">{allCats.map((c) => <button key={c} onClick={() => { setOtherCat(false); setForm({ ...form, category: c }); }} className={`rounded-full border px-3 py-1.5 text-xs transition ${!otherCat && form.category === c ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}>{c}</button>)}
                  <button onClick={() => { setOtherCat(true); setForm({ ...form, category: allCats.includes(form.category) ? "" : form.category }); }} className={`inline-flex items-center gap-1 rounded-full border border-dashed px-3 py-1.5 text-xs transition ${otherCat ? "border-gold bg-gold/20" : "border-gold/60 hover:bg-gold/10"}`}><Plus className="h-3 w-3" />إضافة مسمى يدوي</button></div>
                {otherCat && <input autoFocus aria-label="المسمى اليدوي" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="اكتب المسمى، مثل: مشرف تغذية، مراقب اختبارات…" className={`${inputCls} mt-3`} />}
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground">اسم المكلَّف — من جميع المستخدمين</p>
                  <button type="button" onClick={() => { setManualPerson((v) => !v); setForm({ ...form, person_name: "" }); }} className="shrink-0 text-xs font-medium text-primary transition hover:text-gold">{manualPerson ? "العودة إلى قائمة المستخدمين" : "+ إدخال اسم يدويًا"}</button>
                </div>
                {manualPerson ? (
                  <input autoFocus value={form.person_name} onChange={(e) => setForm({ ...form, person_name: e.target.value })} placeholder="اكتب اسم المكلَّف" className={inputCls} />
                ) : (
                  <select value={form.person_name} aria-label="اختر المكلَّف من جميع المستخدمين" onChange={(e) => { const v = e.target.value; const hit = sortedNames.find((n) => n.name === v); setForm({ ...form, person_name: v, category: form.category || (hit ? (hit.hint === "معلم" ? "معلم" : (CATEGORIES as readonly string[]).find((c) => hit.hint.includes(c)) ?? "") : "") }); }} className={inputCls}>
                    <option value="">اختر من جميع المستخدمين ({ar(sortedNames.length)})</option>
                    {sortedNames.map((n, i) => <option key={`${n.name}-${n.hint}-${i}`} value={n.name}>{n.name} — {n.hint}</option>)}
                  </select>
                )}
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="space-y-4">
              <label className="block text-xs text-muted-foreground">مهمة التكليف<input autoFocus value={form.task} onChange={(e) => setForm({ ...form, task: e.target.value })} placeholder="مثال: رائد فصل ٣/١، الإشراف على الفسحة، مسؤول النشاط…" className={`${inputCls} mt-1`} /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-muted-foreground">العام الدراسي<select value={form.academic_year} onChange={(e) => setForm({ ...form, academic_year: Number(e.target.value) })} className={`${inputCls} mt-1`}>{[...new Set([...years, form.academic_year, ASSIGNMENT_YEAR + 1])].sort((a, b) => a - b).map((y) => <option key={y} value={y}>{y}هـ</option>)}</select></label>
                <label className="block text-xs text-muted-foreground">تاريخ القرار<input type="date" value={form.decision_date} onChange={(e) => setForm({ ...form, decision_date: e.target.value })} className={`${inputCls} mt-1`} /><span className="mt-1 block text-[11px] text-gold">{hijri(form.decision_date)}</span></label>
                <label className="block text-xs text-muted-foreground">رقم القرار (اختياري)<input value={form.decision_no} onChange={(e) => setForm({ ...form, decision_no: e.target.value })} placeholder="يُولَّد تلقائيًا عند الطباعة إن تُرك فارغًا" className={`${inputCls} mt-1`} /></label>
                <label className="block text-xs text-muted-foreground">يبدأ من<input type="date" value={form.start_date ?? ""} onChange={(e) => setForm({ ...form, start_date: e.target.value || null })} className={`${inputCls} mt-1`} />{form.start_date && <span className="mt-1 block text-[11px] text-gold">{hijri(form.start_date)}</span>}</label>
                <label className="block text-xs text-muted-foreground">ينتهي في (اختياري)<input type="date" value={form.end_date ?? ""} onChange={(e) => setForm({ ...form, end_date: e.target.value || null })} className={`${inputCls} mt-1`} /><span className="mt-1 block text-[11px] text-gold">{form.end_date ? hijri(form.end_date) : range(form.academic_year) ? `بلا تاريخ: ينتهي بنهاية العام ${hijri(range(form.academic_year)?.to ?? "")}` : ""}</span></label>
              </div>
            </div>
          )}
          {step === 3 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground"><span>نص القرار — يمكنك تعديله قبل الطباعة</span><button onClick={() => { setCustom(false); setForm({ ...form, body: decisionText(form) }); }} className="text-primary">إعادة توليد النص</button></div>
              <textarea rows={11} value={form.body} onChange={(e) => { setCustom(true); setForm({ ...form, body: e.target.value }); }} className={areaCls} />
              <label className="block text-xs text-muted-foreground">مهام التكليف — تُطبع في صفحة ثانية بعد القرار، كل مهمة في سطر مستقل
                <textarea rows={8} aria-label="مهام التكليف" value={Array.isArray(form.tasks) ? form.tasks.map(String).join("\n") : ""} onChange={(e) => setForm({ ...form, tasks: e.target.value.split(/\r?\n/) })} placeholder="اتركها فارغة لسحب المهام من الوصف الوظيفي عند الطباعة" className={`${areaCls} mt-1`} />
              </label>
            </div>
          )}

          {msg && <p className="text-sm text-destructive">{msg}</p>}
          <div className="flex gap-2">
            {step > 1 && <button onClick={() => setStep(step - 1)} className="h-11 rounded-lg border border-border px-5 text-sm">السابق</button>}
            {step < 3 ? <button onClick={next} className="h-11 flex-1 rounded-lg bg-primary text-sm font-medium text-primary-foreground">التالي</button> : (
              <>
                <button onClick={() => save(false)} className="h-11 flex-1 rounded-lg border border-primary text-sm font-medium text-primary">حفظ</button>
                <button onClick={() => save(true)} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground"><Printer className="h-4 w-4" />حفظ وطباعة</button>
              </>
            )}
          </div>
        </Modal>, document.body)}
    </section>
  );
}

/* ---------------- اللجان ---------------- */
function CommitteesTab({ profile, names, print }: { profile: Profile; names: { name: string; hint: string }[]; print: (n: ReactNode) => void }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [custom, setCustom] = useState<CustomCommittee[]>([]);
  const [open, setOpen] = useState<string | null>(null);

  async function load() {
    const [m, t, g, cc] = await Promise.all([
      supabase.from("committee_members").select("*").order("created_at"),
      supabase.from("committee_tasks").select("*").order("created_at"),
      supabase.from("committee_meetings").select("*").order("meeting_date", { ascending: false }),
      supabase.from("custom_committees").select("*").order("created_at"),
    ]);
    setMembers((m.data ?? []) as Member[]); setTasks((t.data ?? []) as Task[]); setMeetings((g.data ?? []) as unknown as Meeting[]); setCustom((cc.data ?? []) as CustomCommittee[]);
  }
  useEffect(() => { load(); }, []);

  const list: CommitteeMeta[] = [
    ...COMMITTEES,
    ...custom.map((x) => ({ code: x.code, name: x.name, brief: x.brief || "لجنة مدرسية مضافة يدويًا", icon: Users, tasks: [] as readonly string[] })),
  ];


  const c = list.find((x) => x.code === open);
  return (
    <section>
      <p className="mb-4 rounded-xl border border-gold/50 bg-gold/10 p-4 text-sm leading-7">أرشيف للقراءة فقط: السجلات هنا محفوظة كما هي ولا تُعدَّل. إدارة اللجان واجتماعاتها وتكليفاتها تتم من «متابعة اللجان»، وقد نُقلت إليها الاجتماعات السابقة.</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((cm, i) => {
          const mem = members.filter((m) => m.committee_code === cm.code);
          const tk = tasks.filter((t) => t.committee_code === cm.code);
          const done = tk.filter((t) => t.done).length;
          const pct = tk.length ? Math.round((done / tk.length) * 100) : 0;
          const chair = mem.find((m) => m.member_role === "chair");
          const nextMeet = meetings.filter((m) => m.committee_code === cm.code && m.meeting_date >= today()).at(-1);
          const I = cm.icon;
          return (
            <button key={cm.code} onClick={() => setOpen(cm.code)} style={{ animationDelay: `${i * 70}ms` }} className="ds-card ds-rise group flex-col items-stretch gap-5 p-6 text-right">
              <div className="flex items-start justify-between">
                <div className="ds-glyph h-14 w-14"><I className="h-7 w-7" /></div>
                <div className="relative grid h-14 w-14 place-items-center">
                  <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90"><circle cx="18" cy="18" r="15.5" fill="none" className="stroke-border" strokeWidth="3" /><circle cx="18" cy="18" r="15.5" fill="none" className="stroke-gold transition-all duration-700" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${pct * 0.974} 100`} /></svg>
                  <span className="text-[11px] font-semibold">{ar(pct)}٪</span>
                </div>
              </div>
              <div>
                <h3 className="font-display text-xl">{cm.name}</h3>
                <p className="mt-1 text-xs text-muted-foreground">{cm.brief}</p>
              </div>
              <div className="space-y-2 border-t border-border pt-4 text-xs">
                <div className="flex justify-between"><span className="text-muted-foreground">الرئيس</span><span className="font-medium">{chair?.person_name ?? "لم يُحدد"}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">الأعضاء</span><span className="flex -space-x-1.5 space-x-reverse">{mem.slice(0, 5).map((m) => <span key={m.id} className="grid h-6 w-6 place-items-center rounded-full border-2 border-card bg-primary/15 text-[10px] text-primary">{m.person_name.charAt(0)}</span>)}{mem.length === 0 && <span className="text-muted-foreground">—</span>}{mem.length > 5 && <span className="grid h-6 w-6 place-items-center rounded-full border-2 border-card bg-muted text-[10px]">+{ar(mem.length - 5)}</span>}</span></div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">الاجتماع القادم</span>
                  <span className="flex items-center gap-2">
                    <span className="text-gold">{nextMeet ? hijri(nextMeet.meeting_date) : "—"}</span>
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
      {c && createPortal(<CommitteeDrawer c={c} profile={profile} members={members.filter((m) => m.committee_code === c.code)} tasks={tasks.filter((t) => t.committee_code === c.code)} meetings={meetings.filter((m) => m.committee_code === c.code)} onClose={() => setOpen(null)} print={print} />, document.body)}
    </section>
  );
}

function CommitteeDrawer({ c, profile, members, tasks, meetings, onClose, print }: { c: CommitteeMeta; profile: Profile; members: Member[]; tasks: Task[]; meetings: Meeting[]; onClose: () => void; print: (n: ReactNode) => void }) {
  const [tab, setTab] = useState<"members" | "tasks" | "meetings">("members");
  const I = c.icon;
  const sorted = [...members].sort((a, b) => ["chair", "rapporteur", "member"].indexOf(a.member_role) - ["chair", "rapporteur", "member"].indexOf(b.member_role));
  function printFormation() {
    print(
      <div>
        <DocHeader p={profile} date={today()} title={`قرار تشكيل ${c.name}`} />
        <p>إن مدير المدرسة، بناءً على الدليل التنظيمي لمدارس التعليم العام، ولما تقتضيه مصلحة العمل، يقرر تشكيل {c.name} على النحو التالي:</p>
        <table style={{ marginTop: 12 }}><thead><tr><th style={{ width: 40 }}>م</th><th>الاسم</th><th>الصفة</th><th style={{ width: 140 }}>التوقيع</th></tr></thead>
          <tbody>{sorted.map((m, i) => <tr key={m.id}><td>{ar(i + 1)}</td><td>{m.person_name}</td><td>{ROLE[m.member_role]}</td><td /></tr>)}</tbody></table>
        {tasks.length > 0 && <><p style={{ marginTop: 16 }}><b>مهام اللجنة:</b></p><div style={{ paddingRight: 8 }}>{tasks.map((t, i) => <p key={t.id} style={{ margin: "3px 0", display: "flex", gap: 6 }}><b style={{ minWidth: 22 }}>{ar(i + 1)}-</b><span>{t.title}</span></p>)}</div></>}
        <p>ويُبلَّغ هذا القرار لمن يلزم لتنفيذه والعمل بموجبه، والله الموفق،،،</p>
        <div style={{ textAlign: "left", marginTop: 32, lineHeight: 2.4 }}><b>مدير المدرسة</b><br />{profile.principal_name || "……………………"}<br />التوقيع: ……………………</div>
      </div>
    );
  }
  function printMinutes(m: Meeting) {
    print(
      <div>
        <DocHeader p={profile} date={m.meeting_date} title={`محضر اجتماع ${c.name}`} />
        <p><b>عنوان الاجتماع:</b> {m.title || "—"} <span style={{ marginRight: 12 }}><b>اليوم:</b> {dayName(m.meeting_date)} — <b>التاريخ:</b> {hijri(m.meeting_date)}</span></p>
        <p><b>جدول الأعمال:</b></p><div style={{ whiteSpace: "pre-wrap" }}>{m.agenda || "—"}</div>
        <p><b>القرارات والتوصيات:</b></p><div style={{ whiteSpace: "pre-wrap" }}>{m.decisions || "—"}</div>
        {(() => {
          const list = (m.attendees ?? []).length ? m.attendees : sorted.map((x) => ({ name: x.person_name, role: ROLE[x.member_role], present: true }));
          const present = list.filter((a) => a.present);
          const absent = list.filter((a) => !a.present);
          return (<>
            <p style={{ marginTop: 16 }}><b>الحاضرون:</b></p>
            <table><thead><tr><th style={{ width: 40 }}>م</th><th>الاسم</th><th>الصفة</th><th style={{ width: 160 }}>التوقيع</th></tr></thead>
              <tbody>{present.map((a, i) => <tr key={i}><td>{ar(i + 1)}</td><td>{a.name}</td><td>{a.role}</td><td style={{ height: 34 }} /></tr>)}</tbody></table>
            {absent.length > 0 && <p><b>الغائبون:</b> {absent.map((a) => a.name).join("، ")}</p>}
          </>);
        })()}
        <div style={{ display: "flex", marginTop: 28 }}>
          <Signature label="مقرر اللجنة" name={members.find((x) => x.member_role === "rapporteur")?.person_name ?? ""} />
          <Signature label="رئيس اللجنة" name={members.find((x) => x.member_role === "chair")?.person_name ?? ""} />
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex bg-foreground/40 backdrop-blur-sm" onClick={onClose}>
      <aside className="mr-auto flex h-full w-full max-w-xl flex-col overflow-hidden bg-card shadow-2xl animate-in slide-in-from-left duration-300" onClick={(e) => e.stopPropagation()}>
        <div className="relative overflow-hidden bg-primary p-6 text-primary-foreground">
          <div className="absolute -left-10 -top-10 h-40 w-40 rounded-full bg-gold/25 blur-2xl" />
          <div className="relative flex items-start gap-4">
            <div className="grid h-14 w-14 place-items-center rounded-xl border border-gold/50 bg-primary-foreground/10"><I className="h-7 w-7 text-gold" /></div>
            <div className="flex-1"><h2 className="font-display text-2xl">{c.name}</h2><p className="mt-1 text-xs opacity-80">{c.brief}</p></div>
            <button onClick={onClose} aria-label="إغلاق"><X className="h-5 w-5" /></button>
          </div>
          <div className="relative mt-5 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg bg-primary-foreground/10 p-2"><div className="font-display text-xl">{ar(members.length)}</div>عضو</div>
            <div className="rounded-lg bg-primary-foreground/10 p-2"><div className="font-display text-xl">{ar(tasks.filter((t) => t.done).length)}/{ar(tasks.length)}</div>مهام منجزة</div>
            <div className="rounded-lg bg-primary-foreground/10 p-2"><div className="font-display text-xl">{ar(meetings.length)}</div>اجتماع</div>
          </div>
        </div>
        <div className="flex border-b border-border">
          {([["members", "التشكيل", Users], ["tasks", "المهام", ListChecks], ["meetings", "الاجتماعات", CalendarDays]] as const).map(([k, l, TI]) => (
            <button key={k} onClick={() => setTab(k)} className={`flex flex-1 items-center justify-center gap-2 border-b-2 py-3 text-sm transition ${tab === k ? "border-gold font-medium text-foreground" : "border-transparent text-muted-foreground"}`}><TI className="h-4 w-4" />{l}</button>
          ))}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {tab === "members" && (
            <>
              {sorted.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">لا يوجد تشكيل محفوظ في الأرشيف</p> : (
                <ul className="space-y-2">
                  {sorted.map((m) => (
                    <li key={m.id} className="flex items-center gap-3 rounded-xl border border-border p-3">
                      <span className={`grid h-10 w-10 place-items-center rounded-full font-display ${m.member_role === "chair" ? "bg-gold/20 text-foreground ring-2 ring-gold" : m.member_role === "rapporteur" ? "bg-primary/15 text-primary ring-2 ring-primary/40" : "bg-muted"}`}>{m.person_name.charAt(0)}</span>
                      <div className="flex-1"><div className="text-sm font-medium">{m.person_name}</div><div className="text-[11px] text-muted-foreground">{ROLE[m.member_role]}</div></div>
                    </li>
                  ))}
                </ul>
              )}
              <button onClick={printFormation} disabled={!members.length} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-primary text-sm text-primary transition hover:bg-primary hover:text-primary-foreground disabled:opacity-40"><Printer className="h-4 w-4" />طباعة قرار تشكيل اللجنة مع التوقيعات</button>
            </>
          )}

          {tab === "tasks" && (
            <>
              <ul className="space-y-2">
                {tasks.map((t, i) => (
                  <li key={t.id} className="flex items-center gap-3 rounded-xl border border-border p-3">
                    <span className="w-6 shrink-0 text-center text-xs font-bold text-gold">{ar(i + 1)}</span>
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-md border ${t.done ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{t.done && <Check className="h-4 w-4" />}</span>
                    <span className={`flex-1 text-sm ${t.done ? "text-muted-foreground line-through" : ""}`}>{t.title}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {tab === "meetings" && (
            <>
              <ol className="relative space-y-4 border-r-2 border-border pr-5">
                {meetings.map((m) => (
                  <li key={m.id} className="relative">
                    <span className={`absolute -right-[27px] top-1.5 h-3 w-3 rounded-full ring-4 ring-card ${m.meeting_date >= today() ? "bg-gold" : "bg-primary"}`} />
                    <div className="rounded-xl border border-border p-3">
                      <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-medium">{m.title}</span><span className="text-[11px] text-gold">{hijri(m.meeting_date)}</span>{m.meeting_date >= today() && <span className="rounded-full bg-gold/15 px-2 text-[10px]">قادم</span>}</div>
                      {m.agenda && <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground"><b>الأعمال:</b> {m.agenda}</p>}
                      {m.decisions && <p className="mt-1 whitespace-pre-wrap text-xs"><b>القرارات:</b> {m.decisions}</p>}
                      {(m.attendees ?? []).length > 0 && <p className="mt-1 text-xs text-muted-foreground"><b>الحضور:</b> {ar((m.attendees ?? []).filter((a) => a.present).length)} من {ar((m.attendees ?? []).length)}</p>}
                      <div className="mt-2 flex gap-2">
                        <button onClick={() => printMinutes(m)} className="inline-flex items-center gap-1 text-xs text-primary"><Printer className="h-3.5 w-3.5" />طباعة المحضر للتوقيع</button>
                      </div>
                    </div>
                  </li>
                ))}
                {meetings.length === 0 && <li className="text-sm text-muted-foreground">لا توجد اجتماعات مسجلة</li>}
              </ol>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

function MyAssignments() {
  const { user } = Route.useRouteContext();
  const [rows, setRows] = useState<Assignment[]>([]);
  const [members, setMembers] = useState<(Member & { user_id: string | null })[]>([]);
  const [cycleNames, setCycleNames] = useState<Record<string, string>>({});
  const [mine, setMine] = useState<string[]>([]);
  const [profile, setProfile] = useState<Profile>({ school_name: "", edu_dept: "", principal_name: "" });
  const [loading, setLoading] = useState(true);
  const { print, portal } = usePrint();
  useEffect(() => {
    Promise.all([
      supabase.from("assignments").select("id, person_name, category, task, decision_no, decision_date, start_date, end_date, body, signed, acknowledged_at, academic_year, expires_on, tasks").order("decision_date", { ascending: false }),
      supabase.from("committee_cycle_members").select("id, cycle_id, user_id, person_name, member_role, committee_cycles!inner(name, active)").eq("committee_cycles.active", true).order("created_at"),
      supabase.rpc("my_person_names"),
      supabase.from("school_profile").select("school_name, edu_dept, principal_name").eq("id", 1).maybeSingle(),
    ]).then(([a, m, me, p]) => {
      const cycleRows = m.data ?? [];
      setRows((a.data ?? []) as Assignment[]);
      setMembers(cycleRows.map((x) => ({ id: x.id, committee_code: x.cycle_id, person_name: x.person_name, member_role: x.member_role as Role, user_id: x.user_id })));
      setCycleNames(Object.fromEntries(cycleRows.map((x) => [x.cycle_id, x.committee_cycles.name])));
      setMine(((me.data as string[] | null) ?? []).map((n) => n.trim()));
      if (p.data) setProfile({ school_name: p.data.school_name, edu_dept: p.data.edu_dept, principal_name: p.data.principal_name });
      setLoading(false);
    });
  }, []);
  const meta = (code: string) => cycleNames[code] ?? "لجنة";
  const isMe = (m: { person_name: string; user_id: string | null }) => m.user_id === user.id || mine.includes(m.person_name.trim());
  const myCodes = [...new Set(members.filter(isMe).map((m) => m.committee_code))];
  async function printDoc(a: Assignment) {
    const [nid, attachedTasks] = await Promise.all([lookupNationalId(a.person_name), chooseAssignmentTasks(a)]);
    print(<DecisionDoc a={a} nid={nid} principal={profile.principal_name} attachedTasks={attachedTasks} />);
  }
  const [busy, setBusy] = useState("");
  async function acknowledge(a: Assignment) {
    setBusy(a.id);
    const { data, error } = await supabase.rpc("acknowledge_assignment", { _id: a.id });
    setBusy("");
    if (error) { toast.error("تعذّر تسجيل الإقرار، حاول مرة أخرى"); return; }
    setRows((list) => list.map((x) => (x.id === a.id ? { ...x, signed: true, acknowledged_at: (data as string | null) ?? x.acknowledged_at } : x)));
    toast.success("تم تسجيل إقرارك بالقرار");
  }
  return (
    <div className="min-h-screen bg-background font-sans text-foreground" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center gap-3 px-5">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="العودة إلى الرئيسية"><ArrowRight className="h-5 w-5" /></Link>
          <h1 className="font-display text-xl">تكليفاتي ولجاني</h1>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-8 px-5 pb-16 pt-6">
        <CommitteeManagement admin={false} userId={user.id} principal={profile.principal_name} />
        <section>
          <h2 className="mb-3 flex items-center gap-2 font-display text-lg"><FileSignature className="h-5 w-5 text-gold" />قرارات تكليفي</h2>
          {loading ? <p className="text-sm text-muted-foreground">جارٍ التحميل…</p> : rows.length ? <div className="space-y-3">{rows.map((a) => (
            <div key={a.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><div className="font-bold">{a.task}</div><div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>{a.category} · {hijri(a.decision_date)} · {a.academic_year}هـ</span><StatusChip a={a} /></div></div>
                <button onClick={() => printDoc(a)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-bold text-primary hover:border-gold"><Printer className="h-4 w-4" />عرض وطباعة</button>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{a.body}</p>
              {savedTasks(a).length > 0 && <details className="mt-3 rounded-lg border border-border bg-muted/40 p-3 text-sm"><summary className="cursor-pointer font-bold text-primary">المهام المرفقة بالقرار ({ar(savedTasks(a).length)})</summary><ol className="mt-2 list-decimal space-y-1 pr-5 leading-7">{savedTasks(a).map((t, i) => <li key={i}>{t}</li>)}</ol></details>}
              <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border pt-3">
                {!a.signed ? <>
                  <Button onClick={() => acknowledge(a)} disabled={busy === a.id}><CheckCircle2 className="h-4 w-4" />{busy === a.id ? "جارٍ التسجيل…" : "اطلعت وأقر"}</Button>
                  <span className="text-xs text-muted-foreground">بالضغط تقرّ باطلاعك على القرار، ويُسجَّل التاريخ والوقت.</span>
                </> : <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary"><CheckCircle2 className="h-4 w-4" />{a.acknowledged_at ? `أقررت بالقرار: ${ackDateText(a.acknowledged_at)}` : "موقَّع (سُجّل التوقيع من المدير)"}</span>}
              </div>
            </div>))}</div> : <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لا توجد قرارات تكليف باسمك.</p>}
        </section>
        <section>
          <h2 className="mb-3 flex items-center gap-2 font-display text-lg"><Users className="h-5 w-5 text-gold" />اللجان التي أنت عضو فيها</h2>
          {loading ? null : myCodes.length ? <div className="grid gap-3 sm:grid-cols-2">{myCodes.map((code) => (
            <div key={code} className="rounded-xl border border-border bg-card p-4">
              <div className="font-bold">{meta(code)}</div>
              <div className="mt-1 text-xs text-gold">صفتك: {members.filter((m) => m.committee_code === code && isMe(m)).map((m) => ROLE[m.member_role] ?? m.member_role).join("، ")}</div>
              <ul className="mt-3 space-y-1 text-sm">{members.filter((m) => m.committee_code === code).map((m) => <li key={m.id} className="flex justify-between gap-2"><span>{m.person_name}</span><span className="text-xs text-muted-foreground">{ROLE[m.member_role] ?? m.member_role}</span></li>)}</ul>
            </div>))}</div> : <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لست عضوًا في أي لجنة حاليًا.</p>}
        </section>
      </main>
      {portal}
    </div>
  );
}
