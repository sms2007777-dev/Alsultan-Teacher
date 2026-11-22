import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowUpLeft, Bell, Check, ChevronLeft, Eye, FolderUp, EyeOff, HeartHandshake, Inbox, LibraryBig, LogOut, Menu, NotebookPen, Send, Settings, Type, UserCog, X, ZoomIn, ZoomOut } from "lucide-react";
import {
  IconAdmins, IconAward, IconCommittees, IconCrown, IconDiscipline, IconEvidence, IconExams,
  IconGrowth, IconMadrasati, IconPlans, IconSchedule, IconTeacher, IconUsers, IconVisits,
} from "@/components/sultan-icons";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import sultanLogo from "@/assets/sultan-platform-logo.png.asset.json";
import { LivePeriods } from "@/components/live-periods";
import { DashboardPerfWidget } from "@/components/perf-celebrate";
import { DailyFollowup } from "@/components/daily-followup";
import { WorldOccasions } from "@/components/world-occasions";
import { supportingStaff } from "@/lib/staff-performance";

type MyTask = { id: string; task: string; start_date: string | null; end_date: string | null };

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "الرئيسية | منصة السلطان الذكية" },
      {
        name: "description",
        content: "الواجهة القيادية لوكيل الشؤون التعليمية في منصة السلطان الذكية.",
      },
      { property: "og:title", content: "منصة السلطان الذكية – وكيل الشؤون التعليمية" },
      {
        property: "og:description",
        content: "تجربة قيادية متقدمة لتنظيم ومتابعة الشؤون التعليمية.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const sections = [
  { title: "أجندة المتابعة المدرسية", description: "كشكول الأسبوع والمهام الثابتة والمستجدة", icon: NotebookPen, group: "الإدارة" },
  { title: "صندوق المشاركة المدرسية", description: "المشاركات والأفكار والتوصيات", icon: Inbox, group: "الجودة" },
  { title: "الشراكة المجتمعية", description: "الشراكات والبرامج ورضا المجتمع", icon: HeartHandshake, group: "الجودة" },
  { title: "إدارة المستخدمين", description: "المستخدمون والصلاحيات", icon: IconUsers, group: "الإدارة" },
  { title: "الانضباط المدرسي", description: "متابعة الحضور والانضباط", icon: IconDiscipline, group: "الإدارة" },
  { title: "التكليفات واللجان", description: "التكليف والمتابعة المؤسسية", icon: IconCommittees, group: "الإدارة" },
  { title: "الجدول المدرسي", description: "تنظيم اليوم الدراسي", icon: IconSchedule, group: "الإدارة" },
  { title: "التعاميم", description: "التعاميم والاطلاع الإلزامي بالتوقيع", icon: IconEvidence, group: "الإدارة" },
  { title: "طلبات المستندات والملفات", description: "طلب المستندات ومتابعة رفعها واعتمادها", icon: FolderUp, group: "الإدارة" },
  { title: "التقويم الخارجي", description: "متطلبات التقويم والشواهد والجاهزية", icon: IconPlans, group: "الإدارة" },
  { title: "منصة مدرستي", description: "تكامل الخدمات التعليمية", icon: IconMadrasati, group: "التعليم" },
  { title: "المكتبة التعليمية الذكية", description: "استراتيجيات التدريس وأوراق العمل", icon: LibraryBig, group: "التعليم" },
  { title: "أعمال المعلم", description: "متابعة الممارسات التعليمية", icon: IconTeacher, group: "التعليم" },
  { title: "النمو المهني", description: "التطوير المستمر للكفاءات", icon: IconGrowth, group: "التعليم" },
  { title: "إدارة الأداء الوظيفي", description: "تقييم أداء منسوبي المدرسة والزيارات والتغذية الراجعة", icon: IconVisits, group: "التعليم" },
  { title: "أداء الهيئة الإدارية", description: "الأهداف والجدارات والنمو المهني الفردي", icon: IconAdmins, group: "الإدارة" },
  { title: "التحفيز والتكريم", description: "تقدير الإنجاز والتميّز", icon: IconAward, group: "الجودة" },
  { title: "شواهد الأداء والتقارير", description: "توثيق الأثر والإنجاز", icon: IconEvidence, group: "الجودة" },
  { title: "متابعة الإداريين", description: "الفاعلية والأداء الإداري", icon: IconAdmins, group: "الجودة" },
  { title: "الاختبارات والكنترول", description: "إدارة الاختبارات والنتائج", icon: IconExams, group: "الجودة" },
  { title: "الخطط والمتابعة", description: "خطط المدرسة ومتابعة إنجازها", icon: IconPlans, group: "الجودة" },
  { title: "الاستبانات", description: "قياس الرضا والأثر وتحليل النتائج", icon: IconEvidence, group: "الجودة" },
  { title: "مركز التقارير المدرسية الذكي", description: "تقارير موثقة بالصور والإحصاءات", icon: IconEvidence, group: "الجودة" },
] as const;
const groups = ["الإدارة", "التعليم", "الجودة"] as const;
const fontThemes = [
  { id: "kufi", name: "الكوفي الحديث" },
  { id: "reem", name: "الملكي الفخم" },
  { id: "cairo", name: "العصري الواضح" },
] as const;
const arabicDigits = (n: number) => String(n).padStart(2, "0").replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));

function Index() {
  const navigate = useNavigate();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fontTheme, setFontTheme] = useState("kufi");
  const [navOpen, setNavOpen] = useState(false);
  const [profile, setProfile] = useState({ display_name: "سلطان العفري", job_title: "وكيل الشؤون التعليمية" });
  const [message, setMessage] = useState("");
  const [currentEmail, setCurrentEmail] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const [hasPlans, setHasPlans] = useState(false);
  const [hasFollowup, setHasFollowup] = useState(false);
  const [hasStaffPerformance, setHasStaffPerformance] = useState(false);
  const [hasCommunity, setHasCommunity] = useState(false);
  const [hasParticipation, setHasParticipation] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newPasswordValue, setNewPasswordValue] = useState("");
  const [zoom, setZoom] = useState(1);
  const { isAdmin, isTeacher, isStaff, user } = Route.useRouteContext();
  const [myTasks, setMyTasks] = useState<MyTask[]>([]);
  const [capacities, setCapacities] = useState<string[]>([]);
  const [notifs, setNotifs] = useState<{ id: string; title: string; body: string; created_at: string; is_read: boolean }[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const canOpen = (path: string) => isAdmin || path === "/circulars" || path === "/doc-requests" || path === "/external-eval"
    || (isTeacher && ["/discipline", "/schedule", "/madrasati", "/teacher-work", "/growth", "/visits", "/recognition"].includes(path))
    || (isStaff && ["/discipline", "/schedule", "/growth", "/recognition", "/visits"].includes(path))
    || path === "/performance" || path === "/reports-center" || path === "/educational-library"
    || path === "/assignments"
    || (path === "/participation" && hasParticipation)
    || (path === "/community-partnership" && hasCommunity)
    || (path === "/plans" && hasPlans)
    || (path === "/admin-followup" && hasFollowup);
  const showSection = (title: string, group: string) => group !== ""
    && (title !== "أداء الهيئة الإدارية" || isAdmin || hasStaffPerformance)
    && (title !== "أجندة المتابعة المدرسية" || isAdmin)
    && (title !== "صندوق المشاركة المدرسية" || hasParticipation)
    && (title !== "الشراكة المجتمعية" || isAdmin || hasCommunity)
    && (isAdmin || (title === "الخطط والمتابعة" ? hasPlans : title === "متابعة الإداريين" ? hasFollowup : !["إدارة المستخدمين", "متابعة الإداريين", "الاختبارات والكنترول", "الاستبانات", ...(isStaff && !isTeacher ? ["أعمال المعلم"] : [])].includes(title)));

  useEffect(() => {
    const saved = Number(localStorage.getItem("sultan-zoom"));
    if (saved >= 0.85 && saved <= 1.3) {
      setZoom(saved);
      document.documentElement.style.zoom = saved === 1 ? "" : String(saved);
    }
    const savedFont = localStorage.getItem("sultan-font-theme");
    if (savedFont === "reem" || savedFont === "cairo") {
      setFontTheme(savedFont);
      document.documentElement.dataset["fontTheme"] = savedFont;
    }
  }, []);

  function chooseFont(id: string) {
    setFontTheme(id);
    localStorage.setItem("sultan-font-theme", id);
    if (id === "kufi") delete document.documentElement.dataset["fontTheme"];
    else document.documentElement.dataset["fontTheme"] = id;
  }


  function changeZoom(delta: number) {
    const next = Math.min(1.3, Math.max(0.85, Math.round((zoom + delta) * 100) / 100));
    setZoom(next);
    document.documentElement.style.zoom = next === 1 ? "" : String(next);
    localStorage.setItem("sultan-zoom", String(next));
  }

  useEffect(() => {
    void supabase.rpc("can_manage_participation").then(({ data }) => setHasParticipation(data === true));
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      setCurrentEmail(data.user.email ?? "");
      setPendingEmail(data.user.new_email ?? "");
      const { data: row } = await supabase.from("profiles").select("display_name, job_title").eq("user_id", data.user.id).maybeSingle();
      if (row) setProfile(row);
      if (!isAdmin) {
        void supabase.rpc("can_manage_community").then(({ data }) => setHasCommunity(data === true));
        void Promise.all([supabase.rpc("my_plan_categories"), supabase.rpc("my_plan_execution_tasks")]).then(([cats, tasks]) => setHasPlans(((cats.data as string[] | null) ?? []).length > 0 || (Array.isArray(tasks.data) && tasks.data.length > 0)));
        void supabase.rpc("my_followup_codes").then(({ data: fc }) => setHasFollowup(((fc as string[] | null) ?? []).length > 0));
        const [{ data: t }, { data: st }] = await Promise.all([
          supabase.from("teachers").select("id").eq("user_id", data.user.id).maybeSingle(),
          supabase.from("staff").select("position").eq("user_id", data.user.id).maybeSingle(),
        ]);
        const { data: asg } = await supabase.rpc("my_assignment_titles");
        const { data: myAsg } = await supabase.from("assignments").select("id, task, start_date, end_date").order("start_date", { ascending: false });
        const today = new Date().toISOString().slice(0, 10);
        setMyTasks((myAsg ?? []).filter((a) => a.task && (!a.end_date || a.end_date >= today)) as MyTask[]);
        const base = [...(t ? ["معلم"] : []), ...(st ? [st.position] : [])];
        setHasStaffPerformance(Boolean(st && supportingStaff(st.position)));
        setCapacities([...new Set([...base, ...(((asg as string[] | null) ?? []).filter((x) => (myAsg ?? []).some((a) => a.task === x)))])]);
      }
    });
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    supabase.from("admin_notifications").select("id, title, body, created_at, is_read").order("created_at", { ascending: false }).limit(30).then(({ data }) => setNotifs((data ?? []) as never));
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    import("@/lib/recognition").then(({ pendingAlerts }) => pendingAlerts()).then((list) => {
      for (const r of list) {
        toast("معلم يستحق التحفيز 🎖️", { description: `${r.name} — ${r.reason}${r.last ? ` · آخر تكريم: ${r.last.kind}` : ""}`, duration: 10000, action: { label: "عرض", onClick: () => navigate({ to: "/recognition" }) } });
        supabase.from("admin_notifications").insert({ kind: "recognition", title: "معلم يستحق التحفيز 🎖️", body: `${r.name} — ${r.reason}`, details: {}, created_by_email: "" }).then(() => {});
      }
    }).catch(() => {});
  }, [isAdmin]);

  const unread = notifs.filter((n) => !n.is_read).length;

  async function markAllRead() {
    const ids = notifs.filter((n) => !n.is_read).map((n) => n.id);
    if (!ids.length) return;
    await supabase.from("admin_notifications").update({ is_read: true }).in("id", ids);
    setNotifs(notifs.map((n) => ({ ...n, is_read: true })));
  }

  async function signOut() {
    await supabase.auth.signOut();
    await navigate({ to: "/", replace: true });
  }

  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage("");
    const form = new FormData(event.currentTarget);
    const displayName = String(form.get("displayName") ?? "").trim();
    const jobTitle = String(form.get("jobTitle") ?? "").trim();
    const currentPassword = String(form.get("currentPassword") ?? "");
    const newPassword = String(form.get("newPassword") ?? "");
    if (displayName.length < 2 || displayName.length > 100 || jobTitle.length < 2 || jobTitle.length > 120) { setMessage("تحقق من الاسم والمسمى الوظيفي."); return; }
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;
    const { error } = await supabase.from("profiles").update({ display_name: displayName, job_title: jobTitle }).eq("user_id", data.user.id);
    if (error) { setMessage("تعذر حفظ الملف الشخصي."); return; }
    const newEmail = String(form.get("newEmail") ?? "").trim().toLowerCase();
    let emailNote = "";
    if (newEmail && newEmail !== data.user.email?.toLowerCase()) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail) || newEmail.length > 255) { setMessage("أدخل بريدًا إلكترونيًا صحيحًا."); return; }
      const { error: emailError } = await supabase.auth.updateUser({ email: newEmail }, { emailRedirectTo: `${window.location.origin}/dashboard` });
      if (emailError) { setMessage("تعذر طلب تغيير البريد. تأكد أنه غير مستخدم وحاول لاحقًا."); return; }
      setPendingEmail(newEmail);
      emailNote = ` أُرسل رابط تأكيد إلى ${newEmail}، ويبقى الدخول بالبريد الحالي حتى إتمام التحقق.`;
    }
    if (newPassword) {
      if (!currentPassword || newPassword.length < 10 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) { setMessage("أدخل كلمة المرور الحالية، واجعل الجديدة 10 أحرف على الأقل وتتضمن حروفًا وأرقامًا."); return; }
      const { error: passwordError } = await supabase.auth.updateUser({ password: newPassword, current_password: currentPassword });
      if (passwordError) {
        const code = (passwordError as { code?: string }).code;
        setMessage(code === "current_password_invalid" ? "كلمة المرور الحالية غير صحيحة. أدخل كلمة المرور التي تسجّل بها الدخول الآن (مثل 123456 إن لم تغيّرها)."
          : code === "same_password" ? "كلمة المرور الجديدة يجب أن تختلف عن الحالية."
          : code === "weak_password" ? "كلمة المرور الجديدة ضعيفة أو مسرّبة سابقًا في الإنترنت. اختر كلمة أقوى وغير شائعة."
          : "تعذر تغيير كلمة المرور: " + passwordError.message);
        return;
      }
    }
    setProfile({ display_name: displayName, job_title: jobTitle }); setMessage("تم حفظ التغييرات بنجاح." + emailNote);
  }

  const initials = profile.display_name.trim().charAt(0) || "س";

  const rail = (
    <div className="rail-grid flex h-full flex-col bg-rail text-rail-foreground">
      <div className="flex items-center gap-3 px-6 pb-8 pt-7">
        <div className="rail-logo-frame"><img src={sultanLogo.url} alt="منصة السلطان الذكية" className="h-auto w-36" /></div>
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-4 pb-6" aria-label="الأقسام">
        {groups.map((g) => (
          <div key={g}>
            <div className="mb-2 flex items-center gap-2 px-2 text-[10px] font-semibold tracking-wide text-gold">
              <span className="h-px w-3 bg-gold" />{g}
            </div>
            <ul className="space-y-0.5">
              {sections.filter((s) => s.group === g && showSection(s.title, s.group)).map((s) => {
                const Icon = s.icon;
                return (
                  <li key={s.title}>
                    {(() => {
                      const cls = "group flex cursor-pointer items-center gap-3.5 rounded-lg px-2.5 py-2.5 text-[15px] font-bold text-rail-muted transition-colors duration-300 hover:bg-rail-active hover:text-rail-foreground";
                      const c = (<><Icon className="h-8 w-8 shrink-0 transition-colors group-hover:text-gold" strokeWidth={2.2} />{s.title}</>);
                      let lt: string | null = s.title === "أجندة المتابعة المدرسية" ? "/agenda" : s.title === "المكتبة التعليمية الذكية" ? "/educational-library" : s.title === "الشراكة المجتمعية" ? "/community-partnership" : s.title === "إدارة المستخدمين" ? "/users" : s.title === "الانضباط المدرسي" ? "/discipline" : s.title === "التكليفات واللجان" ? "/assignments" : s.title === "الجدول المدرسي" ? "/schedule" : s.title === "منصة مدرستي" ? "/madrasati" : s.title === "أعمال المعلم" ? "/teacher-work" : s.title === "النمو المهني" ? "/growth" : s.title === "إدارة الأداء الوظيفي" ? "/visits" : s.title === "التحفيز والتكريم" ? "/recognition" : s.title === "شواهد الأداء والتقارير" ? "/performance" : s.title === "متابعة الإداريين" ? "/admin-followup" : s.title === "الخطط والمتابعة" ? "/plans" : s.title === "الاختبارات والكنترول" ? "/exams" : s.title === "الاستبانات" ? "/surveys" : s.title === "التعاميم" ? "/circulars" : s.title === "طلبات المستندات والملفات" ? "/doc-requests" : s.title === "التقويم الخارجي" ? "/external-eval" : s.title === "مركز التقارير المدرسية الذكي" ? "/reports-center" : null;
                      
                      if (s.title === "أداء الهيئة الإدارية") return <Link to="/staff-performance" className={cls}>{c}</Link>;
                      if (s.title === "صندوق المشاركة المدرسية") return <Link to="/participation" className={cls}>{c}</Link>;
                      return lt && canOpen(lt) ? <Link to={lt as "/discipline"} className={cls}>{c}</Link> : <span className={cls}>{c}</span>;
                    })()}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-rail-border p-4">
        <div className="flex items-center gap-3 rounded-xl bg-rail-active p-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gold font-display text-lg text-rail">{initials}</div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{profile.display_name}</div>
            <div className="truncate text-[11px] text-rail-muted">{profile.job_title}</div>
          </div>
          <button onClick={() => { setNavOpen(false); setSettingsOpen(true); }} className="grid h-8 w-8 place-items-center rounded-md text-rail-muted transition-colors hover:bg-rail hover:text-gold" aria-label="إعدادات الحساب"><UserCog className="h-4 w-4" /></button>
          <button onClick={signOut} className="grid h-8 w-8 place-items-center rounded-md text-rail-muted transition-colors hover:bg-rail hover:text-rail-foreground" aria-label="تسجيل الخروج"><LogOut className="h-4 w-4" /></button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-[272px] lg:block">{rail}</aside>
      {navOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button className="absolute inset-0 bg-overlay" aria-label="إغلاق القائمة" onClick={() => setNavOpen(false)} />
          <aside className="ds-rise absolute inset-y-0 start-0 w-[280px] shadow-2xl">{rail}</aside>
        </div>
      )}

      <div className="lg:ps-[272px]">
        <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between px-5 sm:px-8 lg:px-10">
            <div className="flex items-center gap-3">
              <button onClick={() => setNavOpen(true)} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary lg:hidden" aria-label="القائمة"><Menu className="h-5 w-5" /></button>
              <div className="whitespace-nowrap text-sm text-muted-foreground font-medium text-foreground">الرئيسية</div>
              <div className="leading-tight text-[11px] text-muted-foreground" suppressHydrationWarning>
                <div className="text-gold">{new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date())}</div>
                <div>{new Intl.DateTimeFormat("ar-SA-u-ca-gregory", { day: "numeric", month: "long", year: "numeric" }).format(new Date())}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
            <WorldOccasions userId={user.id} />
            {isAdmin && (
              <div className="relative">
                <button onClick={() => setNotifOpen(!notifOpen)} className="relative grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="الإشعارات" title="الإشعارات">
                  <Bell className="h-5 w-5" />
                  {unread > 0 && <span className="absolute -top-1 -end-1 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[10px] font-bold text-primary-foreground">{unread}</span>}
                </button>
                {notifOpen && (
                  <div className="absolute end-0 top-12 z-40 w-80 max-w-[85vw] rounded-xl border border-border bg-card p-3 shadow-xl">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-display text-sm font-bold">إشعارات الإدارة</span>
                      {unread > 0 && <button onClick={markAllRead} className="text-xs text-primary underline underline-offset-2">تحديد الكل كمقروء</button>}
                    </div>
                    <div className="max-h-80 space-y-2 overflow-y-auto">
                      {!notifs.length && <p className="py-4 text-center text-xs text-muted-foreground">لا توجد إشعارات بعد</p>}
                      {notifs.map((n) => (
                        <div key={n.id} className={`rounded-lg border p-2.5 text-xs ${n.is_read ? "border-border bg-background" : "border-gold/50 bg-gold/5"}`}>
                          <div className="flex items-center gap-1.5 font-bold text-foreground">{!n.is_read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold" />}{n.title}</div>
                          <p className="mt-1 leading-5 text-muted-foreground">{n.body}</p>
                          <div className="mt-1 text-[10px] text-muted-foreground">{new Date(n.created_at).toLocaleString("ar-SA")}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            <button onClick={() => setSettingsOpen(true)} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-gold hover:text-gold hover:shadow-[0_8px_20px_-8px] hover:shadow-gold/40" aria-label="الإعدادات" title="الإعدادات"><UserCog className="h-5 w-5" /></button>
            <div className="hidden items-center gap-2 whitespace-nowrap rounded-full sm:flex border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-status" /> العام الدراسي ١٤٤٨ هـ
            </div>
            </div>
          </div>
        </header>

        <main className="px-5 pb-16 pt-8 sm:px-8 lg:px-10 lg:pt-10">
          <section className="ds-rise relative overflow-hidden rounded-2xl bg-rail text-rail-foreground">
            <div className="rail-grid absolute inset-0" aria-hidden="true" />
            <IconCrown className="pointer-events-none absolute -top-8 start-1/3 h-56 w-56 text-gold opacity-[0.07]" strokeWidth={0.8} />
            <div className="relative grid gap-8 p-7 sm:p-10 lg:grid-cols-[1fr_auto] lg:items-end">
              <div>
                <img src={sultanLogo.url} alt="منصة السلطان الذكية" className="mb-7 h-auto w-32 rounded-xl bg-white p-2 shadow-[0_14px_30px_-16px_oklch(0.08_0.04_264/0.5)] ring-1 ring-white/40 sm:w-36 lg:hidden" />
                <h1 className="font-display text-2xl leading-[1.5] sm:text-3xl lg:text-4xl">
                  مرحبًا، {profile.display_name.split(" ")[0]}
                </h1>
                {capacities.length > 1 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-rail-muted">صفاتك في المنصة:</span>
                    {capacities.map((c) => <span key={c} className="rounded-full border border-gold/60 bg-gold/15 px-3 py-1 font-bold text-gold">{c}</span>)}
                  </div>
                )}
                <p className="mt-4 max-w-xl text-sm leading-7 text-rail-muted">منظومة موحّدة تجمع أدوات القيادة والتنظيم والجودة في تجربة رقمية متقدمة.</p>
              </div>
              <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-rail-border bg-rail-border text-center">
                {[["١٢", "مجالًا"], ["٣", "محاور"], ["١", "منصة موحّدة"]].map(([n, l]) => (
                  <div key={l} className="bg-rail px-5 py-4">
                    <dt className="font-display text-2xl text-gold">{n}</dt>
                    <dd className="mt-1 text-[11px] text-rail-muted">{l}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>
          <DailyFollowup isAdmin={isAdmin} />
          <DashboardPerfWidget uid={user.id} />

          {!isAdmin && myTasks.length > 0 && (
            <section className="ds-card mt-6 rounded-2xl border border-gold/40 bg-card p-5">
              <h2 className="font-display text-lg font-extrabold">تكاليفي</h2>
              <p className="mt-1 text-xs text-muted-foreground">تظهر لك خطط ومتابعة ومتطلبات وتعاميم كل تكليف تلقائيًا في أقسام المنصة.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {myTasks.map((a) => <span key={a.id} className="rounded-full bg-primary/10 px-3 py-1 text-sm font-bold text-primary">{a.task}{a.start_date ? <span className="mr-2 text-[11px] font-normal text-muted-foreground">منذ {a.start_date}</span> : null}</span>)}
              </div>
            </section>
          )}

          {(isAdmin || isTeacher || isStaff) && (
            <section className="mt-6">
              <Link
                to="/discipline/today"
                className="ds-card-hero ds-card-hero-royal ds-rise group"
                style={{ animationDelay: "60ms" }}
              >
                <div className="ds-glyph-hero"><Send className="h-8 w-8" /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="hero-dot" aria-hidden="true" />
                    <span className="text-[11px] font-bold tracking-widest text-gold">مباشر الآن</span>
                  </div>
                  <h2 className="mt-1.5 font-display text-2xl sm:text-3xl">أعمالي اليوم</h2>
                  <p className="mt-1 text-sm text-primary-foreground/75">مناوب اليوم ومشرفوه · الطابور · إرسال عبر واتساب</p>
                </div>
                <div className="hidden items-center gap-4 sm:flex">
                  <div className="rounded-lg border border-primary-foreground/20 bg-primary-foreground/10 px-4 py-2 text-center backdrop-blur-sm" suppressHydrationWarning>
                    <div className="font-display text-sm font-bold">{["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"][new Date().getDay()]}</div>
                    <div className="mt-0.5 text-[11px] text-primary-foreground/70">{new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date())}</div>
                  </div>
                  <ChevronLeft className="hero-arrow h-7 w-7 text-gold" />
                </div>
              </Link>
              <a
                href="https://sultan-smart.shop/login?sso=sultan"
                target="_blank"
                rel="noopener noreferrer"
                className="section-nav-card mt-4"
              >
                <span className="section-nav-glyph"><ChevronLeft className="h-6 w-6" /></span>
                <div>
                  <h3 className="font-display text-xl font-extrabold">الدخول إلى المنصة الأخرى</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">دخول مباشر بحسابك في منصة السلطان</p>
                </div>
              </a>
              <LivePeriods mine={isTeacher && !isAdmin} staffView={isStaff && !isTeacher && !isAdmin} />
            </section>
          )}

          {groups.map((g, gi) => (
            <section key={g} className="mt-10">
              <div className="mb-4 flex items-center gap-3">
                <h2 className="font-display text-xl">{g}</h2>
                <span className="h-px flex-1 bg-border" />
                <span className="text-xs text-muted-foreground">{arabicDigits(gi + 1)} / ٠٣</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 min-[1440px]:grid-cols-4">
                {sections.filter((s) => s.group === g && showSection(s.title, s.group)).map((s, i) => {
                  const Icon = s.icon;
                  const idx = sections.indexOf(s);
                  return (
                    (() => {
                        const cls = "section-nav-card ds-rise group min-h-0 p-4";
                        const st = { animationDelay: `${120 + (gi * 4 + i) * 45}ms` };
                        const content = (<>
                      <div className="section-nav-glyph h-10 w-10"><Icon className="h-5 w-5" /></div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-medium text-gold">{arabicDigits(idx + 1)}</div>
                        <h3 className="mt-0.5 text-xl font-extrabold leading-7">{s.title}</h3>
                        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{s.description}</p>
                      </div>
                      <ArrowUpLeft className="h-4 w-4 shrink-0 text-muted-foreground opacity-40 transition-all duration-300 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary group-hover:opacity-100" />
                    </>);
                        let lt2: string | null = s.title === "أجندة المتابعة المدرسية" ? "/agenda" : s.title === "المكتبة التعليمية الذكية" ? "/educational-library" : s.title === "الشراكة المجتمعية" ? "/community-partnership" : s.title === "إدارة المستخدمين" ? "/users" : s.title === "الانضباط المدرسي" ? "/discipline" : s.title === "التكليفات واللجان" ? "/assignments" : s.title === "الجدول المدرسي" ? "/schedule" : s.title === "منصة مدرستي" ? "/madrasati" : s.title === "أعمال المعلم" ? "/teacher-work" : s.title === "النمو المهني" ? "/growth" : s.title === "إدارة الأداء الوظيفي" ? "/visits" : s.title === "التحفيز والتكريم" ? "/recognition" : s.title === "شواهد الأداء والتقارير" ? "/performance" : s.title === "متابعة الإداريين" ? "/admin-followup" : s.title === "الخطط والمتابعة" ? "/plans" : s.title === "الاختبارات والكنترول" ? "/exams" : s.title === "الاستبانات" ? "/surveys" : s.title === "التعاميم" ? "/circulars" : s.title === "طلبات المستندات والملفات" ? "/doc-requests" : s.title === "التقويم الخارجي" ? "/external-eval" : s.title === "مركز التقارير المدرسية الذكي" ? "/reports-center" : null;
                        
                      if (s.title === "أداء الهيئة الإدارية") return <Link key={s.title} to="/staff-performance" className={cls} style={st}>{content}</Link>;
                      if (s.title === "صندوق المشاركة المدرسية") return <Link key={s.title} to="/participation" className={cls} style={st}>{content}</Link>;
                      return lt2 && canOpen(lt2)
                          ? <Link key={s.title} to={lt2} className={cls} style={st}>{content}</Link>
                          : <article key={s.title} tabIndex={0} className={cls} style={st}>{content}</article>;
                      })()
                   );
                 })}
              </div>
            </section>
          ))}
        </main>

        <footer className="border-t border-border px-5 py-5 text-xs text-muted-foreground sm:px-8 lg:px-10">
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
            <span>جميع الحقوق محفوظة © سلطان الخيبري</span>
            <span className="flex items-center gap-3">
              منظومة القيادة التعليمية
              {isAdmin && (
                <Link to="/settings" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 font-bold text-primary transition-colors hover:border-gold hover:text-gold" aria-label="الإعدادات العامة">
                  <Settings className="h-4 w-4" /> الإعدادات العامة
                </Link>
              )}
            </span>
          </div>
        </footer>
      </div>
        {settingsOpen && (
          <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-overlay px-5 py-8" role="dialog" aria-modal="true">
            <section className="ds-rise w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl sm:p-8">
              <div className="mb-6 flex items-start justify-between">
                <div>
                  <h2 className="font-display text-2xl">إعدادات الحساب</h2>
                  <p className="mt-2 text-sm text-muted-foreground">الملف الشخصي والبريد الإلكتروني وكلمة المرور</p>
                </div>
                <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(false)} aria-label="إغلاق"><X /></Button>
              </div>
              <form onSubmit={saveSettings} className="space-y-4">
                <div>
                  <label className="mb-2 block text-sm font-bold">الاسم</label>
                  <Input name="displayName" defaultValue={profile.display_name} minLength={2} maxLength={100} required className="h-11" />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-bold">المسمى الوظيفي</label>
                  <Input name="jobTitle" defaultValue={profile.job_title} minLength={2} maxLength={120} required className="h-11" />
                </div>
                <div className="my-5 border-t border-border" />
                <div className="text-sm font-black">البريد الإلكتروني</div>
                <p className="text-xs text-muted-foreground">الحالي: <span dir="ltr">{currentEmail}</span></p>
                {pendingEmail && <p className="rounded-md bg-muted p-2 text-xs text-muted-foreground">بانتظار تأكيد: <span dir="ltr">{pendingEmail}</span> — افتح الرابط المرسل للبريد الجديد لاعتماده.</p>}
                <Input name="newEmail" type="email" dir="ltr" placeholder="البريد الجديد (اختياري)" maxLength={255} className="h-11" autoComplete="email" />
                <div className="my-5 border-t border-border" />
                <div className="text-sm font-black">الخط وحجم النص</div>
                <div className="grid grid-cols-3 gap-2">
                  {fontThemes.map((f) => (
                    <button key={f.id} type="button" onClick={() => chooseFont(f.id)} aria-pressed={fontTheme === f.id} className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-2 py-3 text-xs font-medium transition-all duration-300 ${fontTheme === f.id ? "border-gold bg-gold/10 text-gold" : "border-border bg-background text-foreground hover:border-gold/50 hover:text-primary"}`}>
                      <span className="font-display text-sm">{f.name}</span>
                      {fontTheme === f.id && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2">
                  <span className="text-xs text-muted-foreground">حجم النص</span>
                  <div className="flex items-center gap-1">
                    <Button type="button" variant="ghost" size="icon" onClick={() => changeZoom(-0.05)} className="h-8 w-8 rounded-md" aria-label="تصغير حجم النص" title="تصغير النص"><ZoomOut className="h-4 w-4" /></Button>
                    <button type="button" onClick={() => changeZoom(1 - zoom)} className="min-w-12 rounded-md px-1 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-primary" aria-label="إرجاع حجم النص الافتراضي" title="إرجاع الحجم الافتراضي">{arabicDigits(Math.round(zoom * 100))}٪</button>
                    <Button type="button" variant="ghost" size="icon" onClick={() => changeZoom(0.05)} className="h-8 w-8 rounded-md" aria-label="تكبير حجم النص" title="تكبير النص"><ZoomIn className="h-4 w-4" /></Button>
                  </div>
                </div>
                <div className="my-5 border-t border-border" />
                <div className="text-sm font-black">تغيير كلمة المرور</div>
                <div className="relative">
                  <Input name="currentPassword" type={showCurrent ? "text" : "password"} placeholder="كلمة المرور الحالية" minLength={6} maxLength={128} className="h-11 pe-11" autoComplete="current-password" />
                  <button type="button" onClick={() => setShowCurrent((v) => !v)} aria-label={showCurrent ? "إخفاء كلمة المرور الحالية" : "إظهار كلمة المرور الحالية"} aria-pressed={showCurrent} className="absolute inset-y-0 end-1 grid h-9 w-9 place-items-center rounded-md text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-primary">
                    {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <div className="relative">
                  <Input name="newPassword" type={showNew ? "text" : "password"} placeholder="كلمة المرور الجديدة" minLength={10} maxLength={128} value={newPasswordValue} onChange={(e) => setNewPasswordValue(e.target.value)} className="h-11 pe-11" autoComplete="new-password" />
                  <button type="button" onClick={() => setShowNew((v) => !v)} aria-label={showNew ? "إخفاء كلمة المرور الجديدة" : "إظهار كلمة المرور الجديدة"} aria-pressed={showNew} className="absolute inset-y-0 end-1 grid h-9 w-9 place-items-center rounded-md text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-primary">
                    {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 rounded-lg bg-muted/60 px-3 py-2.5" aria-live="polite">
                  {[
                    { met: newPasswordValue.length >= 10, label: "١٠ أحرف على الأقل" },
                    { met: /[A-Za-z]/.test(newPasswordValue), label: "تتضمن حروفًا" },
                    { met: /\d/.test(newPasswordValue), label: "تتضمن أرقامًا" },
                  ].map((r) => (
                    <span key={r.label} className={`flex items-center gap-1.5 text-[11px] transition-colors duration-300 ${r.met ? "text-status" : "text-muted-foreground"}`}>
                      <Check className="h-3 w-3" strokeWidth={2.5} />
                      {r.label}
                    </span>
                  ))}
                </div>
                {message && <p className="text-sm text-primary" role="status">{message}</p>}
                <div className="flex gap-3 pt-2">
                  <Button className="flex-1">حفظ التغييرات</Button>
                  <Button type="button" variant="outline" onClick={() => setSettingsOpen(false)}>إلغاء</Button>
                </div>
              </form>
            </section>
          </div>
        )}
    </div>
  );
}
