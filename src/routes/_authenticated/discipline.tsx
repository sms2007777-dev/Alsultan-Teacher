import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowRight, CalendarClock, ClipboardCheck, ChevronLeft, Flag, ShieldCheck, Moon, Send, LogOut } from "lucide-react";
import { IconDiscipline } from "@/components/sultan-icons";

export const Route = createFileRoute("/_authenticated/discipline")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "الانضباط المدرسي | منصة السلطان الذكية" },
      { name: "description", content: "متابعة انضباط المعلمين: سجل الدوام والغياب والتأخر." },
      { property: "og:title", content: "الانضباط المدرسي | منصة السلطان الذكية" },
      { property: "og:description", content: "سجل الدوام والغياب والتأخر للمعلمين." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DisciplinePage,
});

function DisciplinePage() {
  const { isAdmin } = Route.useRouteContext();
  const todayName = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"][new Date().getDay()];
  const todayHijri = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date());
  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5 sm:px-8">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="العودة إلى الرئيسية">
            <ArrowRight className="h-5 w-5" />
          </Link>
          <div className="text-sm text-muted-foreground">الرئيسية <span className="mx-1">/</span> <span className="font-medium text-foreground">الانضباط المدرسي</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 pb-16 pt-10 sm:px-8">
        <div className="ds-rise mb-10 flex items-center gap-4">
          <div className="ds-glyph"><IconDiscipline className="h-6 w-6" /></div>
          <div>
            <h1 className="font-display text-3xl sm:text-4xl">الانضباط المدرسي</h1>
            <p className="mt-2 text-sm text-muted-foreground">متابعة الحضور والانضباط</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Link to="/discipline/today" className="ds-card-hero ds-rise group sm:col-span-3" style={{ animationDelay: "80ms" }}>
            <div className="ds-glyph-hero"><Send className="h-8 w-8" /></div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="hero-dot" aria-hidden="true" />
                <span className="text-[11px] font-bold tracking-widest text-gold">مباشر الآن</span>
              </div>
              <h2 className="mt-1.5 font-display text-2xl sm:text-3xl">أعمالي اليوم</h2>
              <p className="mt-1 text-sm text-primary-foreground/75">مناوب اليوم ومشرفوه · إرسال عبر واتساب</p>
            </div>
            <div className="hidden items-center gap-4 sm:flex">
              <div className="rounded-lg border border-primary-foreground/20 bg-primary-foreground/10 px-4 py-2 text-center backdrop-blur-sm">
                <div className="font-display text-sm font-bold">{todayName}</div>
                <div className="mt-0.5 text-[11px] text-primary-foreground/70">{todayHijri}</div>
              </div>
              <ChevronLeft className="hero-arrow h-7 w-7 text-gold" />
            </div>
          </Link>
          <Link to="/discipline/attendance" className="ds-card ds-rise group flex-col items-start gap-6 p-7" style={{ animationDelay: "160ms" }}>
            <div className="ds-glyph h-16 w-16"><ClipboardCheck className="h-9 w-9" /></div>
            <div>
              <h2 className="font-display text-xl">سجل الدوام</h2>
              <p className="mt-1 text-xs text-muted-foreground">{isAdmin ? "الغياب والتأخر والتقارير" : "عرض سجلاتي فقط"}</p>
            </div>
          </Link>
          <Link to="/discipline/calendar" className="ds-card ds-rise group flex-col items-start gap-6 p-7" style={{ animationDelay: "240ms" }}>
            <div className="ds-glyph h-16 w-16"><CalendarClock className="h-9 w-9" /></div>
            <div>
              <h2 className="font-display text-xl">التقويم المدرسي</h2>
              <p className="mt-1 text-xs text-muted-foreground">الحصص اليومية ومقارنتها بسجل الدوام</p>
            </div>
          </Link>
          <Link to="/discipline/assembly" className="ds-card ds-rise group flex-col items-start gap-6 p-7" style={{ animationDelay: "320ms" }}>
            <div className="ds-glyph h-16 w-16"><Flag className="h-9 w-9" /></div>
            <div>
              <h2 className="font-display text-xl">الطابور الصباحي</h2>
              <p className="mt-1 text-xs text-muted-foreground">الحضور والفاعلية بضغطة واحدة</p>
            </div>
          </Link>
          <Link to="/discipline/supervision" className="ds-card ds-rise group flex-col items-start gap-6 p-7" style={{ animationDelay: "400ms" }}>
            <div className="ds-glyph h-16 w-16"><ShieldCheck className="h-9 w-9" /></div>
            <div>
              <h2 className="font-display text-xl">الإشراف</h2>
              <p className="mt-1 text-xs text-muted-foreground">جدول مشرفي الفسحة الأسبوعي</p>
            </div>
          </Link>
          <Link to="/discipline/duty" className="ds-card ds-rise group flex-col items-start gap-6 p-7" style={{ animationDelay: "480ms" }}>
            <div className="ds-glyph h-16 w-16"><Moon className="h-9 w-9" /></div>
            <div>
              <h2 className="font-display text-xl">المناوبة</h2>
              <p className="mt-1 text-xs text-muted-foreground">مناوبة نهاية الدوام · جدول شهري وتقارير</p>
            </div>
          </Link>
          <Link to="/discipline/permissions" className="ds-card ds-rise group flex-col items-start gap-6 p-7" style={{ animationDelay: "560ms" }}>
            <div className="ds-glyph h-16 w-16"><LogOut className="h-9 w-9" /></div>
            <div>
              <h2 className="font-display text-xl">الاستئذان</h2>
              <p className="mt-1 text-xs text-muted-foreground">بدون حصص · أو مع تأمين الحصص</p>
            </div>
          </Link>
        </div>
      </main>
    </div>
  );
}
