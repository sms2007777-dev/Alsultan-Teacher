import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, BookOpen, Building2, CalendarDays, Check, CheckCircle2, FileSignature, Gavel, HandCoins, HeartHandshake, ListChecks, Pencil, Plus, Printer, Search, ShieldCheck, Sparkles, Trash2, TrendingUp, Users, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { generateCommitteeTasks, generateMeetingContent } from "@/lib/meetings-ai.functions";
import { IconCommittees } from "@/components/sultan-icons";
import { JobDescriptions } from "@/components/job-descriptions";
import { TemporaryAssignments } from "@/components/temporary-assignments";
import { CommitteeManagement } from "@/components/committee-management";
import { Button } from "@/components/ui/button";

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

type Assignment = { id: string; person_name: string; category: string; task: string; decision_no: string; decision_date: string; start_date: string | null; end_date: string | null; body: string; signed: boolean };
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

function DecisionDoc({ a, nid, principal }: { a: Assignment; nid: string; principal: string }) {
  const body = a.body && a.body.trim() ? a.body : decisionText(a);
  const duration = a.end_date ? `من ${hijri(a.start_date || a.decision_date)} إلى ${hijri(a.end_date)}` : "عام دراسي";
  const red = { color: "var(--danger)" };
  return (
    <div className="assignment-decision ad-form">
      <PrintHeader />
      <h2 className="ad-title">قرار التكليف</h2>
      <p style={{ ...red, margin: "0 0 3mm 0" }}>بشــأن: تكليف {a.category === "معلم" ? "المعلمين" : a.category}</p>
      <div className="ad-meta"><span>اليوم: {dayName(a.decision_date)}</span><span>التاريخ: {hijriNum(a.decision_date)} هـ</span><span>المدة: {duration}</span></div>
      <table className="ad-table"><thead><tr><th style={{ width: "35%" }}>رقم السجل المدني</th><th>الاسم</th></tr></thead><tbody><tr><td>{nid || " "}</td><td>{a.person_name}</td></tr></tbody></table>
      <p style={{ margin: "2mm 0 0" }}><span style={{ color: "var(--accent-tech)" }}>إن مدير المدرسة :</span> {principal || "……………………………………"}</p>
      <p className="ad-just">بناء على الصلاحيات الممنوحة لنا والواردة بقرار معالي وزير التعليم رقم 37617168 وتاريخ 1/ 4/ 1437هـ ، والقاضي بمنح مديري المدارس الصلاحيات المرفقة بالقرار واستنادًا إلى ما ورد في الدليل التنظيمي لمدارس التعليم العام الصادر ١٤٤٢هـ وبمقتضى النظام ، نقرر بمشيئة الله ما يلي :</p>
      <p className="ad-just" style={{ marginTop: "3mm", whiteSpace: "pre-wrap" }}><span style={red}>تكليف الأستاذ/ </span><b>{a.person_name}</b> {body}</p>
      <p className="ad-just"><u>بهدف</u> الإسهام في بناء شخصية الطالب بكافة جوانبها والارتقاء بمستواه التربوي والتعليمي من خلال توفير بيئة تعليمية وتعلمية محفزة - جميع الرتب التعليمية ودعم المعلمين في تحسين عملية التعليم والتعلم - المعلم المتقدم والخبير - وتطوير الممارسات الإبداعية والمبتكرة التي تحسن من عملية التعليم والتعلم - المعلم الخبير..</p>
      <p>مع علمنا بأنك على قدر هذا الأمر. فإننا نوصيك بتقوى الله تعالى في السر والعلن والله المعين لك في أمرك.</p>
      <p style={{ textAlign: "center" }}>شاكرين لكم تعاونكم والله يحفظكم ويرعاكم..</p>
      <div style={{ marginTop: "2mm", lineHeight: 1.9 }}><div>اسم المكلف: <b>{a.person_name}</b></div><div>التوقيـــع: ……………………………………………</div></div>
      <div className="ad-sign"><div><b>يعتمد مدير المدرسة :</b><div style={{ marginTop: "3mm", fontWeight: 800 }}>{principal || "……………………"}</div></div></div>
      <ul className="ad-copies" style={red}><li>صورة لوكيل الشؤون التعليمية مع التحية والتقدير.</li><li>صورة لملفه.</li><li>الأصل في ملف القرارات المدرسية.</li></ul>
    </div>
  );
}

function usePrint() {
  const [doc, setDoc] = useState<ReactNode>(null);
  useEffect(() => {
    if (!doc) return;
    document.body.classList.add("printing");
    const done = () => { document.body.classList.remove("printing"); setDoc(null); };
    window.addEventListener("afterprint", done, { once: true });
    const t = setTimeout(() => {
      void (async () => {
        try { await document.fonts.ready; } catch { /* تجاهل */ }
        // ضغط قرار التكليف تلقائيًا ليبقى في صفحة A4 واحدة مهما طال النص
        const el = document.querySelector<HTMLElement>(".print-doc .assignment-decision");
        if (el) {
          el.style.zoom = "1";
          const avail = el.clientHeight || 1;
          const need = el.scrollHeight;
          if (need > avail) el.style.zoom = String(Math.max(0.5, avail / need));
        }
        printPage();
      })();
    }, 120);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", done); };
  }, [doc]);
  const portal = doc ? createPortal(<div className="print-doc" dir="rtl">{doc}</div>, document.body) : null;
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
  const [tab, setTab] = useState<"manage" | "assign" | "committees" | "jobs" | "temporary">("manage");
  const [profile, setProfile] = useState<Profile>({ school_name: "", edu_dept: "", principal_name: "" });
  const [editProfile, setEditProfile] = useState<Profile | null>(null);
  const [names, setNames] = useState<{ name: string; hint: string }[]>([]);
  const { print, portal } = usePrint();

  useEffect(() => {
    Promise.all([supabase.from("school_profile").select("*").eq("id", 1).maybeSingle(), supabase.rpc("platform_people_directory", {})]).then(([p, directory]) => {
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
          {([["manage", "متابعة اللجان", ListChecks], ["assign", "قرارات التكليف", FileSignature], ["temporary", "التكليفات المؤقتة", CalendarDays], ["committees", "السجل السابق للجان", Users], ["jobs", "الوصف الوظيفي", BookOpen]] as const).map(([k, l, I]) => (
            <FunctionCard key={k} onClick={() => setTab(k)} active={tab === k}><I className="h-4 w-4" />{l}</FunctionCard>
          ))}
        </FunctionGrid>

        {tab === "manage" ? <CommitteeManagement admin userId={user.id} principal={profile.principal_name} /> : tab === "temporary" ? <TemporaryAssignments print={print} principal={profile.principal_name} /> : tab === "assign" ? <AssignTab profile={profile} names={names} print={print} /> : tab === "committees" ? <CommitteesTab profile={profile} names={names} print={print} /> : <JobDescriptions print={print} header={(t) => <DocHeader p={profile} date={today()} title={t} />} />}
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
function TeacherBatch({ category, names, onClose, onPrint }: { category: string; names: { name: string; hint: string }[]; onClose: () => void; onPrint: (a: Assignment) => void }) {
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
    const payload = { ...base, decision_no: "", decision_date: info.decision_date, body: decisionText(base) };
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

/* ---------------- التكليفات ---------------- */
function AssignTab({ profile, names, print }: { profile: Profile; names: { name: string; hint: string }[]; print: (n: ReactNode) => void }) {
  const [rows, setRows] = useState<Assignment[]>([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [form, setForm] = useState<Omit<Assignment, "id" | "signed"> & { id?: string; signed?: boolean } | null>(null);
  const [step, setStep] = useState(1);
  const [custom, setCustom] = useState(false);
  const [msg, setMsg] = useState("");

  async function load() {
    const { data } = await supabase.from("assignments").select("*").order("created_at", { ascending: false });
    setRows((data ?? []) as Assignment[]);
  }
  useEffect(() => { load(); }, []);

  const list = rows.filter((r) => (!cat || r.category === cat) && (!q || `${r.person_name} ${r.task}`.includes(q)));
  const allCats = useMemo(() => [...CATEGORIES, ...Array.from(new Set(rows.map((r) => r.category).filter((c) => c && !(CATEGORIES as readonly string[]).includes(c))))], [rows]);
  const counts = useMemo(() => Object.fromEntries(allCats.map((c) => [c, rows.filter((r) => r.category === c).length])), [rows, allCats]);
  const [otherCat, setOtherCat] = useState(false);
  const [manualPerson, setManualPerson] = useState(false);
  const sortedNames = useMemo(() => [...names].sort((a, b) => a.name.localeCompare(b.name, "ar-SA", { sensitivity: "base" })), [names]);
  const [batch, setBatch] = useState<string | null>(null);

  function openNew(category = "") {
    setMsg(""); setStep(1); setCustom(false); setManualPerson(false); setOtherCat(!!category && !allCats.includes(category));
    setForm({ person_name: "", category, task: "", decision_no: "", decision_date: today(), start_date: today(), end_date: null, body: "" });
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
    const payload = { person_name: form.person_name.trim(), category: form.category, task: form.task.trim(), decision_no: form.decision_no, decision_date: form.decision_date, start_date: form.start_date || null, end_date: form.end_date || null, body: form.body };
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
    const nid = await lookupNationalId(current.person_name);
    print(<DecisionDoc a={current} nid={nid} principal={profile.principal_name} />);
  }
  async function toggleSigned(r: Assignment) { await supabase.from("assignments").update({ signed: !r.signed }).eq("id", r.id); load(); }
  async function remove(r: Assignment) { if (!confirm(`حذف قرار تكليف ${r.person_name}؟`)) return; await supabase.from("assignments").delete().eq("id", r.id); load(); }

  return (
    <section className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {allCats.map((c, i) => (
          <button key={c} onClick={() => setCat(cat === c ? "" : c)} style={{ animationDelay: `${i * 40}ms` }} className={`ds-rise group relative overflow-hidden rounded-xl border p-4 text-right transition hover:-translate-y-0.5 ${cat === c ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-gold"}`}>
            <div className="text-sm font-medium">{c}</div>
            <div className={`mt-1 font-display text-2xl ${cat === c ? "" : "text-primary"}`}>{ar(counts[c] ?? 0)}</div>
            <span onClick={(e) => { e.stopPropagation(); openNew(c); }} className={`absolute left-2 top-2 grid h-7 w-7 place-items-center rounded-full transition hover:scale-110 ${cat === c ? "bg-primary-foreground/20" : "bg-gold/20 text-foreground"}`} aria-label={`تكليف ${c}`}><Plus className="h-4 w-4" /></span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72"><Search className="absolute right-3 top-3.5 h-4 w-4 text-muted-foreground" /><input placeholder="ابحث بالاسم أو المهمة" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputCls} pr-9`} /></div>
        {cat && <button onClick={() => setCat("")} className="text-xs text-primary">عرض كل الفئات ×</button>}
        <button onClick={() => setBatch("معلم")} className="mr-auto inline-flex h-11 items-center gap-2 rounded-lg border border-gold bg-gold/15 px-5 text-sm font-medium transition hover:-translate-y-0.5"><BookOpen className="h-4 w-4" />تكليف معلم</button>
        <button onClick={() => setBatch("معلم الموهوبين")} className="inline-flex h-11 items-center gap-2 rounded-lg border border-gold bg-gold/15 px-5 text-sm font-medium transition hover:-translate-y-0.5"><Sparkles className="h-4 w-4" />تكليف معلم الموهوبين</button>
        <button onClick={() => openNew(cat)} className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground shadow transition hover:-translate-y-0.5"><Plus className="h-4 w-4" />قرار تكليف جديد</button>
      </div>
      {batch && <TeacherBatch key={batch} category={batch} names={sortedNames} onClose={() => { setBatch(null); load(); }} onPrint={printDoc} />}

      <button onClick={() => openNew(cat)} aria-label="إضافة قرار تكليف" className="fixed bottom-6 left-6 z-40 inline-flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl ring-4 ring-primary/15 transition hover:scale-110 active:scale-95">
        <Plus className="h-6 w-6" />
      </button>

      {list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center">
          <FileSignature className="mx-auto h-10 w-10 text-gold" />
          <p className="mt-3 text-sm text-muted-foreground">لا توجد قرارات تكليف{cat ? ` لفئة «${cat}»` : ""} بعد</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((r) => (
            <article key={r.id} className="group relative rounded-2xl border border-border bg-card p-5 transition hover:-translate-y-0.5 hover:border-gold hover:shadow-lg">
              <span className="absolute inset-y-4 right-0 w-1 rounded-l-full bg-gold" />
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">{r.category}</span></div>
                  <h3 className="mt-2 font-display text-lg">{r.person_name}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{r.task}</p>
                  <p className="mt-2 text-[11px] text-gold">{hijri(r.decision_date)}</p>
                </div>
                <button onClick={() => toggleSigned(r)} className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition ${r.signed ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:border-primary"}`}>{r.signed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <FileSignature className="h-3.5 w-3.5" />}{r.signed ? "موقَّع" : "بانتظار التوقيع"}</button>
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
                <label className="block text-xs text-muted-foreground">تاريخ القرار<input type="date" value={form.decision_date} onChange={(e) => setForm({ ...form, decision_date: e.target.value })} className={`${inputCls} mt-1`} /><span className="mt-1 block text-[11px] text-gold">{hijri(form.decision_date)}</span></label>
                <label className="block text-xs text-muted-foreground">يبدأ من<input type="date" value={form.start_date ?? ""} onChange={(e) => setForm({ ...form, start_date: e.target.value || null })} className={`${inputCls} mt-1`} />{form.start_date && <span className="mt-1 block text-[11px] text-gold">{hijri(form.start_date)}</span>}</label>
                <label className="block text-xs text-muted-foreground">ينتهي في (اختياري)<input type="date" value={form.end_date ?? ""} onChange={(e) => setForm({ ...form, end_date: e.target.value || null })} className={`${inputCls} mt-1`} />{form.end_date && <span className="mt-1 block text-[11px] text-gold">{hijri(form.end_date)}</span>}</label>
              </div>
            </div>
          )}
          {step === 3 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground"><span>نص القرار — يمكنك تعديله قبل الطباعة</span><button onClick={() => { setCustom(false); setForm({ ...form, body: decisionText(form) }); }} className="text-primary">إعادة توليد النص</button></div>
              <textarea rows={11} value={form.body} onChange={(e) => { setCustom(true); setForm({ ...form, body: e.target.value }); }} className={areaCls} />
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
  const [newC, setNewC] = useState<{ name: string; brief: string } | null>(null);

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

  async function saveNew() {
    if (!newC?.name.trim()) return;
    const code = `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const { error } = await supabase.from("custom_committees").insert({ code, name: newC.name.trim(), brief: newC.brief.trim() });
    if (error) return alert("تعذّر إضافة اللجنة");
    setNewC(null); await load(); setOpen(code);
  }
  async function deleteCustom(x: CustomCommittee) {
    if (!confirm(`حذف ${x.name}؟ سيُحذف تشكيلها ومهامها واجتماعاتها.`)) return;
    await supabase.from("committee_members").delete().eq("committee_code", x.code);
    await supabase.from("committee_tasks").delete().eq("committee_code", x.code);
    await supabase.from("committee_meetings").delete().eq("committee_code", x.code);
    await supabase.from("custom_committees").delete().eq("id", x.id);
    if (open === x.code) setOpen(null);
    reloadTab();
  }
  const reloadTab = () => { load(); };

  const c = list.find((x) => x.code === open);
  return (
    <section>
      <div className="mb-4 flex justify-start">
        <button onClick={() => setNewC({ name: "", brief: "" })} className="inline-flex h-10 items-center gap-2 rounded-lg border border-gold/60 bg-gold/10 px-4 text-sm transition hover:bg-gold/20"><Plus className="h-4 w-4 text-gold" />لجنة جديدة</button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((cm, i) => {
          const mem = members.filter((m) => m.committee_code === cm.code);
          const tk = tasks.filter((t) => t.committee_code === cm.code);
          const done = tk.filter((t) => t.done).length;
          const pct = tk.length ? Math.round((done / tk.length) * 100) : 0;
          const chair = mem.find((m) => m.member_role === "chair");
          const nextMeet = meetings.filter((m) => m.committee_code === cm.code && m.meeting_date >= today()).at(-1);
          const isCustom = cm.code.startsWith("custom-");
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
                    {isCustom && <span onClick={(e) => { e.stopPropagation(); void deleteCustom(custom.find((x) => x.code === cm.code)!); }} aria-label={`حذف ${cm.name}`} className="text-muted-foreground transition hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></span>}
                    <span className="text-gold">{nextMeet ? hijri(nextMeet.meeting_date) : "—"}</span>
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
      {newC && createPortal(
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4 backdrop-blur-sm" onClick={() => setNewC(null)}>
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display text-xl">لجنة جديدة</h3>
            <p className="mt-1 text-xs text-muted-foreground">أضف لجنة غير مذكورة في اللجان الست الرسمية، وستحصل على التشكيل والمهام والاجتماعات كغيرها.</p>
            <label className="mt-4 block text-xs text-muted-foreground">اسم اللجنة<input value={newC.name} onChange={(e) => setNewC({ ...newC, name: e.target.value })} placeholder="مثال: لجنة التربية الخاصة" className={`${inputCls} mt-1`} /></label>
            <label className="mt-3 block text-xs text-muted-foreground">وصف مختصر (اختياري)<input value={newC.brief} onChange={(e) => setNewC({ ...newC, brief: e.target.value })} className={`${inputCls} mt-1`} /></label>
            <div className="mt-5 flex gap-2">
              <button onClick={() => setNewC(null)} className="h-11 rounded-lg border border-border px-5 text-sm">إلغاء</button>
              <button onClick={saveNew} className="h-11 flex-1 rounded-lg bg-primary text-sm text-primary-foreground">إضافة اللجنة</button>
            </div>
          </div>
        </div>, document.body)}
      {c && createPortal(<CommitteeDrawer c={c} profile={profile} names={names} members={members.filter((m) => m.committee_code === c.code)} tasks={tasks.filter((t) => t.committee_code === c.code)} meetings={meetings.filter((m) => m.committee_code === c.code)} reload={reloadTab} onClose={() => setOpen(null)} print={print} />, document.body)}
    </section>
  );
}

function CommitteeDrawer({ c, profile, names, members, tasks, meetings, reload, onClose, print }: { c: CommitteeMeta; profile: Profile; names: { name: string; hint: string }[]; members: Member[]; tasks: Task[]; meetings: Meeting[]; reload: () => void; onClose: () => void; print: (n: ReactNode) => void }) {
  const [tab, setTab] = useState<"members" | "tasks" | "meetings">("members");
  const [name, setName] = useState("");
  const [manualName, setManualName] = useState(false);
  const [role, setRole] = useState<Role>("member");
  const [taskTitle, setTaskTitle] = useState("");
  const [editTask, setEditTask] = useState<{ id: string; title: string } | null>(null);
  async function saveTaskEdit() { if (editTask && editTask.title.trim()) { await supabase.from("committee_tasks").update({ title: editTask.title.trim() }).eq("id", editTask.id); } setEditTask(null); reload(); }
  const [meet, setMeet] = useState<Omit<Meeting, "id" | "committee_code"> | null>(null);
  const genMeeting = useServerFn(generateMeetingContent);
  const [genBusy, setGenBusy] = useState(false);
  const [idea, setIdea] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const genTasksFn = useServerFn(generateCommitteeTasks);
  const [taskIdea, setTaskIdea] = useState("");
  const [taskGenBusy, setTaskGenBusy] = useState(false);
  async function generateTasks() {
    if (!taskIdea.trim()) { toast.error("اكتب فكرة المهام أولًا ثم اضغط توليد"); return; }
    setTaskGenBusy(true);
    try {
      const r = await genTasksFn({ data: { committee: c.name, brief: c.brief, idea: taskIdea.trim(), existing: tasks.map((t) => t.title).slice(0, 80) } });
      setTaskTitle((old) => [old.trim(), ...r.tasks].filter(Boolean).join("\n"));
      toast.success("تم توليد المهام، راجعها وعدّلها ثم اضغط إضافة");
    } catch (e) { toast.error((e as Error).message); }
    setTaskGenBusy(false);
  }
  async function generateMeet() {
    if (!meet) return;
    if (!idea.trim()) { toast.error("اكتب فكرة الاجتماع أولًا ثم اضغط توليد"); return; }
    if ((meet.agenda.trim() || meet.decisions.trim()) && !confirm("سيُحسَّن جدول الأعمال والقرارات الحاليان ويُستبدلان بالنص المولّد. متابعة؟")) return;
    setGenBusy(true);
    try {
      const r = await genMeeting({ data: { committee: c.name, brief: c.brief, title: meet.title, idea: idea.trim(), tasks: (tasks.length ? tasks.map((t) => t.title) : c.tasks).slice(0, 40), present: meet.attendees.filter((x) => x.present).map((x) => x.name), agenda: meet.agenda, decisions: meet.decisions } });
      const num = (xs: string[]) => xs.map((x, i) => `${ar(i + 1)}- ${x}`).join("\n");
      setMeet({ ...meet, agenda: r.agenda.length ? num(r.agenda) : meet.agenda, decisions: r.decisions.length ? num(r.decisions) : meet.decisions });
      toast.success("تم توليد جدول الأعمال والقرارات، راجعها وعدّلها قبل الحفظ");
    } catch (e) { toast.error((e as Error).message); }
    setGenBusy(false);
  }
  const [guest, setGuest] = useState("");
  const I = c.icon;
  const sorted = [...members].sort((a, b) => ["chair", "rapporteur", "member"].indexOf(a.member_role) - ["chair", "rapporteur", "member"].indexOf(b.member_role));
  const people = [...names].sort((a, b) => a.name.localeCompare(b.name, "ar-SA", { sensitivity: "base" }));

  async function addMember() {
    if (!name.trim()) return;
    if (members.some((m) => m.person_name.trim() === name.trim())) return alert("هذا المستخدم مضاف بالفعل إلى تشكيل اللجنة");
    if (role !== "member" && members.some((m) => m.member_role === role)) return alert(`يوجد ${ROLE[role]} بالفعل — احذفه أولًا أو غيّر الدور`);
    const { error } = await supabase.from("committee_members").insert({ committee_code: c.code, person_name: name.trim(), member_role: role });
    if (error) return alert("تعذّرت إضافة العضو: " + error.message);
    setName(""); setRole("member"); setManualName(false); reload();
  }
  function parseTasks(text: string) {
    return text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[\d\u0660-\u0669\u06F0-\u06F9]+\s*[.)\-–:،]|[-•*▪●○■□✓✔]|\(\s*[\d\u0660-\u0669]+\s*\))\s*/, "").trim()).filter(Boolean);
  }
  async function addTask(title: string) {
    const lines = parseTasks(title);
    if (!lines.length) return;
    const base = Date.now();
    const { error } = await supabase.from("committee_tasks").insert(lines.map((t, i) => ({ committee_code: c.code, title: t, created_at: new Date(base + i * 10).toISOString() })));
    if (error) return alert("تعذر إضافة المهام: " + error.message);
    setTaskTitle(""); reload();
  }
  async function addSuggested() { const have = new Set(tasks.map((t) => t.title)); const base = Date.now(); const rows = c.tasks.filter((t) => !have.has(t)).map((title, i) => ({ committee_code: c.code, title, created_at: new Date(base + i * 10).toISOString() })); if (rows.length) await supabase.from("committee_tasks").insert(rows); reload(); }
  async function saveMeeting() {
    if (!meet) return;
    const { error } = editId
      ? await supabase.from("committee_meetings").update({ meeting_date: meet.meeting_date, title: meet.title, agenda: meet.agenda, decisions: meet.decisions, attendees: meet.attendees as never }).eq("id", editId)
      : await supabase.from("committee_meetings").insert({ committee_code: c.code, ...meet });
    if (error) return alert("تعذر حفظ الاجتماع: " + error.message);
    toast.success(editId ? "تم حفظ تعديلات المحضر" : "تم حفظ الاجتماع");
    setMeet(null); setEditId(null); reload();
  }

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
              <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-medium">اختيار المكلَّف من جميع المستخدمين</p>
                  <button type="button" onClick={() => { setManualName((value) => !value); setName(""); }} className="shrink-0 text-xs font-medium text-primary transition hover:text-gold">
                    {manualName ? "العودة إلى قائمة المستخدمين" : "+ إدخال اسم يدويًا"}
                  </button>
                </div>
                {manualName ? (
                  <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="اكتب اسم العضو" className={inputCls} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void addMember(); } }} />
                ) : (
                  <select value={name} onChange={(e) => setName(e.target.value)} className={inputCls} aria-label="اختر مستخدمًا من منسوبي المدرسة">
                    <option value="">اختر من جميع المستخدمين ({ar(people.length)})</option>
                    {people.map((person, index) => {
                      const alreadyAdded = members.some((m) => m.person_name.trim() === person.name.trim());
                      return <option key={`${person.name}-${person.hint}-${index}`} value={person.name} disabled={alreadyAdded}>{person.name} — {person.hint}{alreadyAdded ? " (مضاف)" : ""}</option>;
                    })}
                  </select>
                )}
                <div className="flex gap-2">
                  <select value={role} onChange={(e) => setRole(e.target.value as Role)} className={`${inputCls} flex-1`}>{(Object.keys(ROLE) as Role[]).map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}</select>
                  <button onClick={addMember} disabled={!name.trim()} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm text-primary-foreground transition disabled:cursor-not-allowed disabled:opacity-40"><Plus className="h-4 w-4" />إضافة</button>
                </div>
              </div>
              {sorted.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">أضف رئيس اللجنة والمقرر والأعضاء</p> : (
                <ul className="space-y-2">
                  {sorted.map((m) => (
                    <li key={m.id} className="flex items-center gap-3 rounded-xl border border-border p-3">
                      <span className={`grid h-10 w-10 place-items-center rounded-full font-display ${m.member_role === "chair" ? "bg-gold/20 text-foreground ring-2 ring-gold" : m.member_role === "rapporteur" ? "bg-primary/15 text-primary ring-2 ring-primary/40" : "bg-muted"}`}>{m.person_name.charAt(0)}</span>
                      <div className="flex-1"><div className="text-sm font-medium">{m.person_name}</div><div className="text-[11px] text-muted-foreground">{ROLE[m.member_role]}</div></div>
                      <button onClick={async () => { await supabase.from("committee_members").delete().eq("id", m.id); reload(); }} aria-label="حذف" className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                    </li>
                  ))}
                </ul>
              )}
              <button onClick={printFormation} disabled={!members.length} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-primary text-sm text-primary transition hover:bg-primary hover:text-primary-foreground disabled:opacity-40"><Printer className="h-4 w-4" />طباعة قرار تشكيل اللجنة مع التوقيعات</button>
            </>
          )}

          {tab === "tasks" && (
            <>
              <div className="space-y-2 rounded-xl border-2 border-dashed border-gold/60 bg-gold/5 p-3">
                <p className="text-xs font-medium text-foreground">إضافة مهام اللجنة — الصق القائمة كاملة وتتحول إلى بنود مرقمة (كل سطر مهمة)</p>
                <div className="space-y-2 rounded-lg border border-gold/40 bg-card p-2">
                  <textarea rows={2} value={taskIdea} onChange={(e) => setTaskIdea(e.target.value)} placeholder="اكتب فكرة مهام اللجنة ثم اضغط توليد، مثال: متابعة الانضباط المدرسي وتعزيز الحضور" className={`${areaCls} w-full`} />
                  <button type="button" onClick={generateTasks} disabled={taskGenBusy} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-gold text-sm font-bold text-primary-foreground disabled:opacity-60"><Sparkles className="h-4 w-4" />{taskGenBusy ? "جارٍ التوليد…" : "توليد المهام بالذكاء الاصطناعي"}</button>
                </div>
                <textarea rows={6} value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder={"الصق المهام هنا، كل مهمة في سطر مستقل\n1- المهمة الأولى\n2- المهمة الثانية"} className={`${areaCls} w-full`} />
                {parseTasks(taskTitle).length > 0 && (
                  <ol className="max-h-40 list-decimal space-y-1 overflow-auto rounded-lg border border-border bg-card p-3 pe-6 ps-8 text-xs">
                    {parseTasks(taskTitle).map((t, i) => <li key={i}>{t}</li>)}
                  </ol>
                )}
                <button onClick={() => addTask(taskTitle)} disabled={!parseTasks(taskTitle).length} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm text-primary-foreground transition disabled:opacity-50 sm:w-auto"><Plus className="h-4 w-4" />{parseTasks(taskTitle).length > 1 ? `إضافة ${ar(parseTasks(taskTitle).length)} مهام مرقمة` : "إضافة مهمة"}</button>
              </div>
              {c.tasks.some((t) => !tasks.find((x) => x.title === t)) && (
                <div className="space-y-2">
                  <button onClick={addSuggested} className="inline-flex items-center gap-2 rounded-lg bg-gold/10 px-3 py-2 text-xs"><Sparkles className="h-3.5 w-3.5 text-gold" />إضافة كل المهام المقترحة من الدليل التنظيمي</button>
                  <div className="flex flex-wrap gap-2">
                    {c.tasks.filter((t) => !tasks.find((x) => x.title === t)).map((t) => (
                      <button key={t} onClick={() => addTask(t)} className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs transition hover:border-primary"><Plus className="h-3 w-3" />{t}</button>
                    ))}
                  </div>
                </div>
              )}
              <ul className="space-y-2">
                {tasks.map((t, i) => (
                  <li key={t.id} className="flex items-center gap-3 rounded-xl border border-border p-3">
                    <span className="w-6 shrink-0 text-center text-xs font-bold text-gold">{ar(i + 1)}</span>
                    <button onClick={async () => { await supabase.from("committee_tasks").update({ done: !t.done }).eq("id", t.id); reload(); }} className={`grid h-6 w-6 shrink-0 place-items-center rounded-md border transition ${t.done ? "border-primary bg-primary text-primary-foreground" : "border-border"}`} aria-label="إنجاز">{t.done && <Check className="h-4 w-4" />}</button>
                    {editTask?.id === t.id ? (
                      <input autoFocus value={editTask.title} onChange={(e) => setEditTask({ id: t.id, title: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") saveTaskEdit(); if (e.key === "Escape") setEditTask(null); }} className={`${inputCls} h-8 flex-1 text-sm`} />
                    ) : (
                      <span className={`flex-1 text-sm ${t.done ? "text-muted-foreground line-through" : ""}`}>{t.title}</span>
                    )}
                    {editTask?.id === t.id ? (
                      <button onClick={saveTaskEdit} aria-label="حفظ التعديل" className="text-primary hover:opacity-80"><Check className="h-4 w-4" /></button>
                    ) : (
                      <button onClick={() => setEditTask({ id: t.id, title: t.title })} aria-label="تعديل" className="text-muted-foreground hover:text-primary"><Pencil className="h-4 w-4" /></button>
                    )}
                    <button onClick={async () => { await supabase.from("committee_tasks").delete().eq("id", t.id); if (editTask?.id === t.id) setEditTask(null); reload(); }} aria-label="حذف" className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {tab === "meetings" && (
            <>
              {!meet ? <button onClick={() => setMeet({ meeting_date: today(), title: `الاجتماع ${ar(meetings.length + 1)}`, agenda: "", decisions: "", attendees: sorted.map((x) => ({ name: x.person_name, role: ROLE[x.member_role], present: true })) })} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm text-primary-foreground"><Plus className="h-4 w-4" />تسجيل اجتماع</button> : (
                <div className="space-y-3 rounded-xl border border-gold/50 bg-gold/5 p-4">
                  {editId && <p className="text-xs font-bold text-gold">تعديل المحضر — عدّل ما تريد ثم اضغط «حفظ التعديلات»</p>}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-muted-foreground">العنوان<input value={meet.title} onChange={(e) => setMeet({ ...meet, title: e.target.value })} className={`${inputCls} mt-1`} /></label>
                    <label className="text-xs text-muted-foreground">التاريخ<input type="date" value={meet.meeting_date} onChange={(e) => setMeet({ ...meet, meeting_date: e.target.value })} className={`${inputCls} mt-1`} /><span className="mt-1 block text-[11px] text-gold">{hijri(meet.meeting_date)}</span></label>
                  </div>
                  <label className="block text-xs text-muted-foreground">فكرة الاجتماع (اكتب الفكرة ثم اضغط توليد)<textarea rows={2} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="مثال: مناقشة خطة تحسين الانضباط المدرسي ومتابعة الغياب" className={`${areaCls} mt-1`} /></label>
                  <button type="button" onClick={generateMeet} disabled={genBusy} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-gold text-sm font-bold text-primary-foreground disabled:opacity-60"><Sparkles className="h-4 w-4" />{genBusy ? "جارٍ التوليد…" : "توليد جدول الأعمال والقرارات بالذكاء الاصطناعي"}</button>
                  <label className="block text-xs text-muted-foreground">جدول الأعمال<textarea rows={3} value={meet.agenda} onChange={(e) => setMeet({ ...meet, agenda: e.target.value })} className={`${areaCls} mt-1`} /></label>
                  <label className="block text-xs text-muted-foreground">القرارات والتوصيات<textarea rows={3} value={meet.decisions} onChange={(e) => setMeet({ ...meet, decisions: e.target.value })} className={`${areaCls} mt-1`} /></label>
                  <div className="rounded-lg border border-border bg-card p-3">
                    <p className="mb-2 text-xs font-medium">الحاضرون (من تشكيل اللجنة) — ألغِ التحديد عن الغائب</p>
                    {meet.attendees.length === 0 && <p className="text-xs text-muted-foreground">لا يوجد أعضاء في التشكيل بعد</p>}
                    <ul className="space-y-1">
                      {meet.attendees.map((a, i) => (
                        <li key={i} className="flex items-center gap-2 text-sm">
                          <input type="checkbox" checked={a.present} onChange={() => setMeet({ ...meet, attendees: meet.attendees.map((y, j) => j === i ? { ...y, present: !y.present } : y) })} className="h-4 w-4 accent-primary" />
                          <span className={a.present ? "" : "text-muted-foreground line-through"}>{a.name}</span>
                          <span className="text-[11px] text-muted-foreground">{a.role}</span>
                          <button onClick={() => setMeet({ ...meet, attendees: meet.attendees.filter((_, j) => j !== i) })} className="mr-auto text-muted-foreground hover:text-destructive" aria-label="حذف"><X className="h-3.5 w-3.5" /></button>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-2 flex gap-2">
                      <input value={guest} onChange={(e) => setGuest(e.target.value)} placeholder="إضافة حاضر من خارج التشكيل" className={`${inputCls} flex-1`} />
                      <button onClick={() => { if (!guest.trim()) return; setMeet({ ...meet, attendees: [...meet.attendees, { name: guest.trim(), role: "مدعو", present: true }] }); setGuest(""); }} className="h-11 rounded-lg border border-primary px-3 text-sm text-primary"><Plus className="h-4 w-4" /></button>
                    </div>
                  </div>
                  <div className="flex gap-2"><button onClick={() => { setMeet(null); setEditId(null); }} className="h-10 rounded-lg border border-border px-4 text-sm">إلغاء</button><button onClick={saveMeeting} className="h-10 flex-1 rounded-lg bg-primary text-sm text-primary-foreground">{editId ? "حفظ التعديلات" : "حفظ الاجتماع"}</button></div>
                </div>
              )}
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
                        <button onClick={() => { setEditId(m.id); setIdea(""); setMeet({ meeting_date: m.meeting_date, title: m.title, agenda: m.agenda, decisions: m.decisions, attendees: (m.attendees ?? []).map((a) => ({ ...a })) }); window.scrollTo?.({ top: 0 }); }} className="inline-flex items-center gap-1 text-xs text-primary"><Pencil className="h-3.5 w-3.5" />تعديل</button>
                        <button onClick={async () => { if (!confirm("حذف الاجتماع؟")) return; await supabase.from("committee_meetings").delete().eq("id", m.id); reload(); }} className="mr-auto text-muted-foreground hover:text-destructive" aria-label="حذف"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                  </li>
                ))}
                {meetings.length === 0 && !meet && <li className="text-sm text-muted-foreground">لا توجد اجتماعات مسجلة</li>}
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
  const [members, setMembers] = useState<Member[]>([]);
  const [custom, setCustom] = useState<CustomCommittee[]>([]);
  const [mine, setMine] = useState<string[]>([]);
  const [profile, setProfile] = useState<Profile>({ school_name: "", edu_dept: "", principal_name: "" });
  const [loading, setLoading] = useState(true);
  const { print, portal } = usePrint();
  useEffect(() => {
    Promise.all([
      supabase.from("assignments").select("*").order("decision_date", { ascending: false }),
      supabase.from("committee_members").select("*"),
      supabase.from("custom_committees").select("*"),
      supabase.rpc("my_person_names"),
      supabase.from("school_profile").select("*").eq("id", 1).maybeSingle(),
    ]).then(([a, m, c, me, p]) => {
      setRows((a.data ?? []) as Assignment[]); setMembers((m.data ?? []) as Member[]); setCustom((c.data ?? []) as CustomCommittee[]);
      setMine(((me.data as string[] | null) ?? []).map((n) => n.trim()));
      if (p.data) setProfile({ school_name: p.data.school_name, edu_dept: p.data.edu_dept, principal_name: p.data.principal_name });
      setLoading(false);
    });
  }, []);
  const meta = (code: string) => COMMITTEES.find((c) => c.code === code)?.name ?? custom.find((c) => c.code === code)?.name ?? code;
  const myCodes = [...new Set(members.filter((m) => mine.includes(m.person_name.trim())).map((m) => m.committee_code))];
  async function printDoc(a: Assignment) {
    const nid = await lookupNationalId(a.person_name);
    print(<DecisionDoc a={a} nid={nid} principal={profile.principal_name} />);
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
                <div><div className="font-bold">{a.task}</div><div className="mt-1 text-xs text-muted-foreground">{a.category} · {hijri(a.decision_date)}</div></div>
                <button onClick={() => printDoc(a)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-bold text-primary hover:border-gold"><Printer className="h-4 w-4" />عرض وطباعة</button>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{a.body}</p>
            </div>))}</div> : <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لا توجد قرارات تكليف باسمك.</p>}
        </section>
        <section>
          <h2 className="mb-3 flex items-center gap-2 font-display text-lg"><Users className="h-5 w-5 text-gold" />اللجان التي أنت عضو فيها</h2>
          {loading ? null : myCodes.length ? <div className="grid gap-3 sm:grid-cols-2">{myCodes.map((code) => (
            <div key={code} className="rounded-xl border border-border bg-card p-4">
              <div className="font-bold">{meta(code)}</div>
              <div className="mt-1 text-xs text-gold">صفتك: {members.filter((m) => m.committee_code === code && mine.includes(m.person_name.trim())).map((m) => ROLE[m.member_role] ?? m.member_role).join("، ")}</div>
              <ul className="mt-3 space-y-1 text-sm">{members.filter((m) => m.committee_code === code).map((m) => <li key={m.id} className="flex justify-between gap-2"><span>{m.person_name}</span><span className="text-xs text-muted-foreground">{ROLE[m.member_role] ?? m.member_role}</span></li>)}</ul>
            </div>))}</div> : <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لست عضوًا في أي لجنة حاليًا.</p>}
        </section>
      </main>
      {portal}
    </div>
  );
}
