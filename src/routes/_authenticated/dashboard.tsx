import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Home, Grid2X2, Users, ShieldCheck, BriefcaseBusiness, CalendarDays, FileText, ClipboardList, School, GraduationCap, ChartNoAxesCombined, Eye as PerformanceEye, Award, FlaskConical, Crown, ArrowUpLeft, Bell, Check, ChevronLeft, Eye, FolderUp, EyeOff, Gamepad2, HeartHandshake, Inbox, LibraryBig, LogOut, Menu, NotebookPen, Send, Settings, Type, UserCog, X, ZoomIn, ZoomOut } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getCommunicationAccess } from "@/lib/communication.functions";
import { participationAccess } from "@/lib/school-participation.functions";
import { AxisIcon } from "@/components/axis-icon";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { SchoolLogo } from '@/components/school-logo';
import { LivePeriods } from "@/components/live-periods";
import { DashboardPerfWidget } from "@/components/perf-celebrate";
import { DailyFollowup } from "@/components/daily-followup";
import { MyLatenessCard } from "@/components/my-lateness-card";
import { PendingPlansCard } from "@/components/pending-plans-card";
import { WorldOccasions } from "@/components/world-occasions";
import { AppearanceSwitch } from '@/components/appearance-switch';
import { ServiceTile, ServiceTileContent } from '@/components/record-presentation';

type MyTask = { id: string; task: string; start_date: string | null; end_date: string | null };

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "الرئيسية | منصة السلطان المدرسية" },
      {
        name: "description",
        content: "الواجهة القيادية لوكيل الشؤون التعليمية في منصة السلطان المدرسية.",
      },
      { property: "og:title", content: "منصة السلطان المدرسية – وكيل الشؤون التعليمية" },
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
  { title: "الصندوق والطلبات", description: "المشاركات وطلبات المستندات والملفات", icon: Inbox, group: "الجودة" },
  { title: "الشراكة المجتمعية", description: "الشراكات والبرامج ورضا المجتمع", icon: HeartHandshake, group: "الجودة" },
  { title: "إدارة المستخدمين", description: "المستخدمون والصلاحيات", icon: Users, group: "الإدارة" },
  { title: "الانضباط المدرسي", description: "متابعة الحضور والانضباط", icon: ShieldCheck, group: "الإدارة" },
  { title: "التكليفات واللجان", description: "التكليف والمتابعة المؤسسية", icon: BriefcaseBusiness, group: "الإدارة" },
  { title: "الجدول المدرسي", description: "تنظيم اليوم الدراسي", icon: CalendarDays, group: "الإدارة" },
  { title: "التعاميم والاستبانات", description: "التعاميم والاطلاع الإلزامي بالتوقيع واستبانات الجودة", icon: FileText, group: "الإدارة" },
  { title: "التقويم الخارجي", description: "متطلبات التقويم والشواهد والجاهزية", icon: ClipboardList, group: "الإدارة" },
  { title: "منصة مدرستي", description: "تكامل الخدمات التعليمية", icon: School, group: "التعليم" },
  { title: "المكتبة التعليمية الذكية", description: "استراتيجيات التدريس وأوراق العمل", icon: LibraryBig, group: "التعليم" },
  { title: "أعمال المعلم", description: "متابعة الممارسات التعليمية", icon: GraduationCap, group: "التعليم" },
  { title: "النمو المهني", description: "التطوير المستمر للكفاءات", icon: ChartNoAxesCombined, group: "التعليم" },
  { title: "إدارة الأداء الوظيفي", description: "تقييم أداء منسوبي المدرسة والزيارات والتغذية الراجعة", icon: PerformanceEye, group: "الجودة" },
  { title: "التحفيز والتكريم", description: "تقدير الإنجاز والتميّز", icon: Award, group: "الجودة" },
  { title: "الاختبارات والكنترول", description: "إدارة الاختبارات والنتائج", icon: FlaskConical, group: "الجودة" },
  { title: "الخطط والمتابعة والتقارير", description: "خطط المدرسة ومتابعة إنجازها ومركز التقارير الموثقة", icon: ClipboardList, group: "الجودة" },
  { title: "مركز التواصل", description: "الرسائل والتقارير وقوائم المشاركة عبر واتساب", icon: Send, group: "الإدارة" },
] as const;
const groups = ["الإدارة", "التعليم", "الجودة"] as const;
const arabicDigits = (n: number) => String(n).padStart(2, "0").replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));

function Index() {
  const navigate = useNavigate();
  const [mobileTab, setMobileTab] = useState("الرئيسية");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [profile, setProfile] = useState({ display_name: "سلطان العفري", job_title: "وكيل الشؤون التعليمية" });
  const [message, setMessage] = useState("");
  const [currentEmail, setCurrentEmail] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const [hasFollowup, setHasFollowup] = useState(false);
  const [hasCommunity, setHasCommunity] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newPasswordValue, setNewPasswordValue] = useState("");
  const [zoom, setZoom] = useState(1);
  const { isAdmin, isTeacher, isStaff, user } = Route.useRouteContext();
  const { data: canCommunicate } = useQuery({ queryKey: ["communication-access", user.id], queryFn: () => getCommunicationAccess(), staleTime: 30000 });
  const { data: canManageGames } = useQuery({ queryKey: ["games-owner-access", user.id], queryFn: () => participationAccess(), staleTime: 30000 });
  const [myTasks, setMyTasks] = useState<MyTask[]>([]);
  const [pendingAck, setPendingAck] = useState(0);
  const [capacities, setCapacities] = useState<string[]>([]);
  const [notifs, setNotifs] = useState<{ id: string; title: string; body: string; created_at: string; is_read: boolean }[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const canOpen = (path: string) => isAdmin || path === "/circulars" || path === "/doc-requests" || path === "/external-eval"
    || (isTeacher && ["/discipline", "/schedule", "/madrasati", "/teacher-work", "/growth", "/visits", "/recognition"].includes(path))
    || (isStaff && ["/discipline", "/schedule", "/growth", "/recognition", "/visits"].includes(path))
    || path === "/performance" || path === "/reports-center" || path === "/educational-library"
    || path === "/assignments"
    || (path === "/participation")
    || (path === "/community-partnership" && hasCommunity)
    || path === "/plans"
    || (path === "/admin-followup" && hasFollowup)
    || (path === "/communication" && canCommunicate === true)
    || (path === "/teacher-work" && canCommunicate === true);
  const showSection = (title: string, group: string) => group !== ""
    && (title !== "مركز التواصل" || canCommunicate === true)
    && (title !== "أجندة المتابعة المدرسية" || isAdmin)
    && (title !== "الشراكة المجتمعية" || isAdmin || hasCommunity)
    && (isAdmin || title === "الخطط والمتابعة والتقارير" || !["إدارة المستخدمين", "متابعة الإداريين", "الاختبارات والكنترول", ...(isStaff && !isTeacher && !canCommunicate ? ["أعمال المعلم"] : [])].includes(title));

  useEffect(() => {
    const saved = Number(localStorage.getItem("sultan-zoom"));
    if (saved >= 0.85 && saved <= 1.3) {
      setZoom(saved);
      document.documentElement.style.zoom = saved === 1 ? "" : String(saved);
    }
  }, []);


  function changeZoom(delta: number) {
    const next = Math.min(1.3, Math.max(0.85, Math.round((zoom + delta) * 100) / 100));
    setZoom(next);
    document.documentElement.style.zoom = next === 1 ? "" : String(next);
    localStorage.setItem("sultan-zoom", String(next));
  }

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      setCurrentEmail(data.user.email ?? "");
      setPendingEmail(data.user.new_email ?? "");
      const { data: row } = await supabase.from("profiles").select("display_name, job_title").eq("user_id", data.user.id).maybeSingle();
      if (row) setProfile(row);
      if (!isAdmin) {
        void supabase.rpc("can_manage_community").then(({ data }) => setHasCommunity(data === true));
        void supabase.rpc("my_followup_codes").then(({ data: fc }) => setHasFollowup(((fc as string[] | null) ?? []).length > 0));
        const [{ data: t }, { data: st }] = await Promise.all([
          supabase.from("teachers").select("id").eq("user_id", data.user.id).maybeSingle(),
          supabase.from("staff").select("position").eq("user_id", data.user.id).maybeSingle(),
        ]);
        const { data: asg } = await supabase.rpc("my_assignment_titles");
        const { data: myAsg } = await supabase.from("assignments").select("id, task, start_date, end_date, expires_on, signed").order("start_date", { ascending: false });
        setPendingAck((myAsg ?? []).filter((a) => !a.signed).length);
        const today = new Date().toISOString().slice(0, 10);
        setMyTasks((myAsg ?? []).filter((a) => a.task && (!a.expires_on || a.expires_on >= today)) as MyTask[]);
        const base = [...(t ? ["معلم"] : []), ...(st ? [st.position] : [])];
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
        <SchoolLogo onBrand />
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-4 pb-6" aria-label="الأقسام">
        {groups.map((g) => (
          <div key={g}>
            <div className="mb-2 flex items-center gap-2 px-2 text-[10px] font-semibold tracking-wide text-rail-muted">
              <span className="h-px w-3 bg-rail-muted" />{g}
            </div>
            <ul className="space-y-0.5">
              {sections.filter((s) => s.group === g && showSection(s.title, s.group)).map((s) => {
                const Icon = s.icon;
                return (
                  <li key={s.title}>
                    {(() => {
                      const cls = "group flex cursor-pointer items-center gap-3.5 rounded-lg px-2.5 py-2.5 text-[15px] font-bold text-rail-muted transition-colors duration-300 hover:bg-rail-active hover:text-rail-foreground";
                      const c = (<><AxisIcon icon={Icon} axis={s.group} />{s.title}</>);
                      let lt: string | null = s.title === "مركز التواصل" ? "/communication" : s.title === "أجندة المتابعة المدرسية" ? "/agenda" : s.title === "المكتبة التعليمية الذكية" ? "/educational-library" : s.title === "الشراكة المجتمعية" ? "/community-partnership" : s.title === "إدارة المستخدمين" ? "/users" : s.title === "الانضباط المدرسي" ? "/discipline" : s.title === "التكليفات واللجان" ? "/assignments" : s.title === "الجدول المدرسي" ? "/schedule" : s.title === "منصة مدرستي" ? "/madrasati" : s.title === "أعمال المعلم" ? "/teacher-work" : s.title === "النمو المهني" ? "/growth" : s.title === "إدارة الأداء الوظيفي" ? "/visits" : s.title === "التحفيز والتكريم" ? "/recognition" : s.title === "الخطط والمتابعة والتقارير" ? "/plans" : s.title === "الاختبارات والكنترول" ? "/exams" : s.title === "التعاميم والاستبانات" ? "/circulars" : s.title === "التقويم الخارجي" ? "/external-eval" : null;
                      
                      if (s.title === "الصندوق والطلبات") return <Link to="/participation" className={cls}>{c}</Link>;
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
        <div className="mb-3 flex justify-center lg:hidden"><AppearanceSwitch /></div>
        <div className="flex items-center gap-3 rounded-xl bg-rail-active p-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-tech font-display text-lg text-rail">{initials}</div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{profile.display_name}</div>
            <div className="truncate text-[11px] text-rail-muted">{profile.job_title}</div>
          </div>
          <button onClick={() => { setNavOpen(false); setSettingsOpen(true); }} className="grid h-8 w-8 place-items-center rounded-md text-rail-muted transition-colors hover:bg-rail hover:text-tech" aria-label="إعدادات الحساب"><UserCog className="h-4 w-4" /></button>
          <button onClick={signOut} className="grid h-8 w-8 place-items-center rounded-md text-rail-muted transition-colors hover:bg-rail hover:text-rail-foreground" aria-label="تسجيل الخروج"><LogOut className="h-4 w-4" /></button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background pb-20 font-sans text-foreground md:pb-0">
      <aside className="dashboard-tablet-rail fixed inset-y-0 start-0 z-30 hidden w-20 flex-col items-center gap-4 border-e border-rail-border bg-rail py-5 text-rail-foreground md:flex lg:hidden" aria-label="تنقل التابلت">
        <Button variant="ghost" size="icon" title="الأقسام" aria-label="الأقسام" onClick={() => setNavOpen(true)}><Menu /></Button>
        {groups.map((g, i) => <Button key={g} variant="ghost" size="icon" title={g} aria-label={g} onClick={() => document.getElementById(`services-${i}`)?.scrollIntoView({ behavior: 'smooth' })}>{i === 0 ? <BriefcaseBusiness /> : i === 1 ? <GraduationCap /> : <Award />}</Button>)}
        <Button variant="ghost" size="icon" className="mt-auto" title="حسابي" aria-label="حسابي" onClick={() => setSettingsOpen(true)}><UserCog /></Button>
      </aside>
      <nav className="dashboard-mobile-tabs fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-border bg-card md:hidden" aria-label="تنقل الجوال">
        {([{ label: 'الرئيسية', icon: Home }, { label: 'الخدمات', icon: Grid2X2 }, { label: 'التنبيهات', icon: Bell }, { label: 'حسابي', icon: UserCog }] as const).map(item => <Button key={item.label} variant="ghost" className={`relative h-16 flex-col gap-1 rounded-none text-[11px] ${mobileTab === item.label ? 'text-primary bg-secondary' : 'text-muted-foreground'}`} aria-current={mobileTab === item.label ? 'page' : undefined} onClick={() => { setMobileTab(item.label); if (item.label === 'حسابي') setSettingsOpen(true); else if (item.label === 'الخدمات') document.getElementById('services-0')?.scrollIntoView({ behavior: 'smooth' }); else { window.scrollTo({ top: 0, behavior: 'smooth' }); setNotifOpen(item.label === 'التنبيهات'); } }}><item.icon />{item.label}</Button>)}
      </nav>
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-[272px] lg:block">{rail}</aside>
      {navOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button className="absolute inset-0 bg-overlay" aria-label="إغلاق القائمة" onClick={() => setNavOpen(false)} />
          <aside className="ds-rise absolute inset-y-0 start-0 w-[280px] shadow-2xl">{rail}</aside>
        </div>
      )}

      <div className="md:ps-20 lg:ps-[272px]">
        <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between px-5 sm:px-8 lg:px-10">
            <div className="flex items-center gap-3">
              <button onClick={() => setNavOpen(true)} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary lg:hidden" aria-label="القائمة"><Menu className="h-5 w-5" /></button>
              <div className="whitespace-nowrap text-sm text-muted-foreground font-medium text-foreground">الرئيسية</div>
              <div className="leading-tight text-[11px] text-muted-foreground" suppressHydrationWarning>
                <div className="text-tech">{new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date())}</div>
                <div>{new Intl.DateTimeFormat("ar-SA-u-ca-gregory", { day: "numeric", month: "long", year: "numeric" }).format(new Date())}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
            <div className="hidden sm:block"><AppearanceSwitch /></div>
            <WorldOccasions userId={user.id} />
            {(
              <div className="relative">
                <button onClick={() => setNotifOpen(!notifOpen)} className="relative grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-tech hover:text-tech" aria-label="الإشعارات" title="الإشعارات">
                  <Bell className="h-5 w-5" />
                  {unread > 0 && <span className="absolute -top-1 -end-1 grid h-5 min-w-5 place-items-center rounded-full bg-tech px-1 text-[10px] font-bold text-primary-foreground">{unread}</span>}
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
                        <div key={n.id} className={`rounded-lg border p-2.5 text-xs ${n.is_read ? "border-border bg-background" : "border-tech/50 bg-tech/5"}`}>
                          <div className="flex items-center gap-1.5 font-bold text-foreground">{!n.is_read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-tech" />}{n.title}</div>
                          <p className="mt-1 leading-5 text-muted-foreground">{n.body}</p>
                          <div className="mt-1 text-[10px] text-muted-foreground">{new Date(n.created_at).toLocaleString("ar-SA")}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            <button onClick={() => setSettingsOpen(true)} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-tech hover:text-tech hover:shadow-[0_8px_20px_-8px] hover:shadow-brand" aria-label="الإعدادات" title="الإعدادات"><UserCog className="h-5 w-5" /></button>
            <div className="hidden items-center gap-2 whitespace-nowrap rounded-full sm:flex border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-status" /> العام الدراسي ١٤٤٨ هـ
            </div>
            </div>
          </div>
        </header>

        <main id="dashboard-top" className="px-5 pb-16 pt-6 sm:px-8 lg:px-10 lg:pt-8">
          <section className="brand-banner ds-rise relative overflow-hidden rounded-2xl bg-rail text-rail-foreground">
            <div className="rail-grid absolute inset-0" aria-hidden="true" />
            <Crown className="pointer-events-none absolute -top-8 start-1/3 h-56 w-56 text-tech opacity-[0.07]" strokeWidth={0.8} />
            <div className="relative grid gap-4 p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-end">
              <div>
                <SchoolLogo onBrand className="mb-4 max-w-48 lg:hidden" />
                <h1 className="font-display text-2xl leading-[1.5] sm:text-3xl lg:text-4xl">
                  منصة السلطان المدرسية
                </h1>
                <p className="mt-3 text-base text-brand-muted">مرحبًا، {profile.display_name.split(" ")[0]}</p>
                {capacities.length > 1 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-rail-muted">صفاتك في المنصة:</span>
                    {capacities.map((c) => <span key={c} className="rounded-full border border-tech/60 bg-tech/15 px-3 py-1 font-bold text-tech">{c}</span>)}
                  </div>
                )}
                <p className="mt-4 max-w-xl text-sm leading-7 text-rail-muted">منظومة موحّدة تجمع أدوات القيادة والتنظيم والجودة في تجربة رقمية متقدمة.</p>
              </div>

            </div>
          </section>
          {isAdmin && <DailyFollowup isAdmin={isAdmin} />}
          {!isAdmin && isTeacher && <PendingPlansCard uid={user.id} />}
          {!isAdmin && isTeacher && <MyLatenessCard uid={user.id} />}
          <DashboardPerfWidget uid={user.id} />

          {!isAdmin && pendingAck > 0 && (
            <Link to="/assignments" className="ds-card mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-gold bg-gold/10 p-4 transition hover:-translate-y-0.5">
              <span className="text-sm font-bold">لديك {pendingAck.toLocaleString("ar-SA")} قرار تكليف بانتظار إقرارك</span>
              <span className="mr-auto rounded-full bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground">عرض القرار والإقرار</span>
            </Link>
          )}
          {!isAdmin && myTasks.length > 0 && (
            <section className="ds-card mt-6 rounded-2xl border border-tech/40 bg-card p-5">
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
                    <span className="text-[11px] font-bold text-brand-muted">مباشر الآن</span>
                  </div>
                  <h2 className="mt-1.5 font-display text-2xl sm:text-3xl">أعمالي اليوم</h2>
                  <p className="mt-1 text-sm text-brand-muted">مناوب اليوم ومشرفوه · الطابور · إرسال عبر واتساب</p>
                </div>
                <div className="hidden items-center gap-4 sm:flex">
                  <div className="rounded-lg border border-on-brand/20 bg-on-brand/10 px-4 py-2 text-center backdrop-blur-sm" suppressHydrationWarning>
                    <div className="font-display text-sm font-bold">{["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"][new Date().getDay()]}</div>
                    <div className="mt-0.5 text-[11px] text-brand-muted">{new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date())}</div>
                  </div>
                  <ChevronLeft className="hero-arrow h-7 w-7 text-tech" />
                </div>
              </Link>
              <LivePeriods mine={isTeacher && !isAdmin} staffView={isStaff && !isTeacher && !isAdmin} />
            </section>
          )}

          {groups.map((g, gi) => (
            <section key={g} id={`services-${gi}`} className="mt-10 scroll-mt-20">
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
                        const cls = "ds-rise group";
                        const st = { animationDelay: `${120 + (gi * 4 + i) * 45}ms` };
                        const content = <ServiceTileContent icon={<AxisIcon icon={Icon} axis={s.group} />} title={<h3>{s.title}</h3>} description={s.description} number={arabicDigits(idx + 1)} />;
                        let lt2: string | null = s.title === "مركز التواصل" ? "/communication" : s.title === "أجندة المتابعة المدرسية" ? "/agenda" : s.title === "المكتبة التعليمية الذكية" ? "/educational-library" : s.title === "الشراكة المجتمعية" ? "/community-partnership" : s.title === "إدارة المستخدمين" ? "/users" : s.title === "الانضباط المدرسي" ? "/discipline" : s.title === "التكليفات واللجان" ? "/assignments" : s.title === "الجدول المدرسي" ? "/schedule" : s.title === "منصة مدرستي" ? "/madrasati" : s.title === "أعمال المعلم" ? "/teacher-work" : s.title === "النمو المهني" ? "/growth" : s.title === "إدارة الأداء الوظيفي" ? "/visits" : s.title === "التحفيز والتكريم" ? "/recognition" : s.title === "الخطط والمتابعة والتقارير" ? "/plans" : s.title === "الاختبارات والكنترول" ? "/exams" : s.title === "التعاميم والاستبانات" ? "/circulars" : s.title === "التقويم الخارجي" ? "/external-eval" : null;
                        
                      if (s.title === "الصندوق والطلبات") return <ServiceTile asChild key={s.title}><Link to="/participation" className={cls} style={st}>{content}</Link></ServiceTile>;
                      return lt2 && canOpen(lt2)
                          ? <ServiceTile asChild key={s.title}><Link to={lt2} className={cls} style={st}>{content}</Link></ServiceTile>
                          : <ServiceTile asChild key={s.title}><article tabIndex={0} className={cls} style={st}>{content}</article></ServiceTile>;
                      })()
                   );
                 })}
              </div>
            </section>
          ))}
          <Button asChild variant="ghost" className="section-nav-card mt-10 h-auto w-full justify-start whitespace-normal text-start">
            <a href="https://sultan-smart.shop/login?sso=sultan" target="_blank" rel="noopener noreferrer">
              <span className="section-nav-glyph"><ChevronLeft className="h-6 w-6" /></span>
              <span className="min-w-0"><span className="block font-display text-xl font-extrabold">الدخول إلى المنصة الأخرى</span><span className="mt-0.5 block text-xs font-normal text-muted-foreground">دخول مباشر بحسابك في منصة السلطان</span></span>
            </a>
          </Button>
          {canManageGames === true && (
            <Button asChild variant="ghost" className="section-nav-card mt-4 h-auto w-full justify-start whitespace-normal text-start">
              <Link to="/games">
                <span className="section-nav-glyph"><Gamepad2 className="h-6 w-6" /></span>
                <span className="min-w-0"><span className="block font-display text-xl font-extrabold">الألعاب</span><span className="mt-0.5 block text-xs font-normal text-muted-foreground">تحدي الاتجاهات والشفرات · مشاركة بالرابط أو الباركود</span></span>
              </Link>
            </Button>
          )}
        </main>

        <footer className="border-t border-border px-5 py-5 text-xs text-muted-foreground sm:px-8 lg:px-10">
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
            <span>جميع الحقوق محفوظة © سلطان الخيبري</span>
            <span className="flex items-center gap-3">
              منظومة القيادة التعليمية
              {isAdmin && (
                <Link to="/settings" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 font-bold text-primary transition-colors hover:border-tech hover:text-tech" aria-label="الإعدادات العامة">
                  <Settings className="h-4 w-4" /> الإعدادات العامة
                </Link>
              )}
            </span>
          </div>
        </footer>
      </div>
        {settingsOpen && (
          <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-overlay px-5 py-8" role="dialog" aria-modal="true">
            <section className="ds-rise w-full max-w-lg rounded-[var(--radius-dialog)] border border-border bg-card p-6 shadow-2xl sm:p-8">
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
                <div className="text-sm font-black">المظهر وحجم النص</div>
                <AppearanceSwitch />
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

