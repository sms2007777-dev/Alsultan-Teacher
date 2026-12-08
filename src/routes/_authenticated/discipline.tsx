import { ServiceTile } from "@/components/record-presentation";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowRight, CalendarClock, ClipboardCheck, Flag, ShieldCheck, Moon, LogOut, MessageCircle, CalendarClock, Gavel, Timer, UserCheck } from "lucide-react";
import { MyDiscipline } from "@/components/self-views";
import { IconDiscipline } from "@/components/sultan-icons";

export const Route = createFileRoute("/_authenticated/discipline")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher && !context.isStaff) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "الانضباط المدرسي | منصة السلطان المدرسية" },
      { name: "description", content: "متابعة انضباط المعلمين: سجل الدوام والغياب والتأخر." },
      { property: "og:title", content: "الانضباط المدرسي | منصة السلطان المدرسية" },
      { property: "og:description", content: "سجل الدوام والغياب والتأخر للمعلمين." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (Route.useRouteContext().isAdmin ? <DisciplinePage /> : <MyDiscipline />),
});

function DisciplinePage() {
  const { isAdmin } = Route.useRouteContext();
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
        <div className="function-grid">
          <ServiceTile asChild legacy><Link to="/discipline/attendance" className="section-nav-card section-nav-featured ds-rise group" style={{ animationDelay: "80ms" }}>
            <div className="section-nav-glyph"><ClipboardCheck className="h-8 w-8" /></div>
            <div>
              <h2 className="font-display text-xl font-extrabold">سجل الدوام</h2>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{isAdmin ? "الغياب والتأخر والتقارير" : "عرض سجلاتي فقط"}</p>
            </div>
          </Link></ServiceTile>
          <ServiceTile asChild legacy><Link to="/discipline/calendar" className="section-nav-card ds-rise group" style={{ animationDelay: "240ms" }}>
            <div className="section-nav-glyph"><CalendarClock className="h-8 w-8" /></div>
            <div>
              <h2 className="font-display text-xl font-extrabold">التقويم المدرسي</h2>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">الحصص اليومية ومقارنتها بسجل الدوام</p>
            </div>
          </Link></ServiceTile>
          <ServiceTile asChild legacy><Link to="/discipline/assembly" className="section-nav-card ds-rise group" style={{ animationDelay: "320ms" }}>
            <div className="section-nav-glyph"><Flag className="h-8 w-8" /></div>
            <div>
              <h2 className="font-display text-xl font-extrabold">الطابور الصباحي</h2>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">الحضور والفاعلية بضغطة واحدة</p>
            </div>
          </Link></ServiceTile>
          <ServiceTile asChild legacy><Link to="/discipline/supervision" className="section-nav-card ds-rise group" style={{ animationDelay: "400ms" }}>
            <div className="section-nav-glyph"><ShieldCheck className="h-8 w-8" /></div>
            <div>
              <h2 className="font-display text-xl font-extrabold">الإشراف</h2>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">جدول مشرفي الفسحة الأسبوعي</p>
            </div>
          </Link></ServiceTile>
          {isAdmin && <ServiceTile asChild legacy><Link to="/discipline/reminders" className="section-nav-card ds-rise group" style={{ animationDelay: "440ms" }}>
            <div className="section-nav-glyph"><MessageCircle className="h-8 w-8" /></div>
            <div>
              <h2 className="font-display text-xl font-extrabold">تذكير المكلفين</h2>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">رسائل واتساب جاهزة للمناوبة والإشراف والانتظار</p>
            </div>
          </Link></ServiceTile>}
          {isAdmin && <ServiceTile asChild legacy><Link to="/discipline/emergency-leave" className="section-nav-card ds-rise group" style={{ animationDelay: "460ms" }}>
            <div className="section-nav-glyph"><CalendarClock className="h-8 w-8" /></div>
            <div>
              <h2 className="font-display text-xl font-extrabold">رصيد الإجازات الاضطرارية</h2>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">٥ أيام للعام الميلادي وتقرير لكل منسوب</p>
            </div>
          </Link></ServiceTile>}
          <ServiceTile asChild legacy><Link to="/discipline/duty" className="section-nav-card ds-rise group" style={{ animationDelay: "480ms" }}>
            <div className="section-nav-glyph"><Moon className="h-8 w-8" /></div>
            <div>
              <h2 className="font-display text-xl font-extrabold">المناوبة</h2>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">مناوبة نهاية الدوام · جدول شهري وتقارير</p>
            </div>
          </Link></ServiceTile>
          <ServiceTile asChild legacy><Link to="/discipline/permissions" className="section-nav-card section-nav-featured ds-rise group" style={{ animationDelay: "560ms" }}>
            <div className="section-nav-glyph"><LogOut className="h-8 w-8" /></div>
            <div>
              <h2 className="font-display text-xl font-extrabold">الاستئذان</h2>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">بدون حصص · أو مع تأمين الحصص</p>
            </div>
          </Link></ServiceTile>
          {isAdmin && (
            <ServiceTile asChild legacy><Link to="/discipline/periods" className="section-nav-card ds-rise group" style={{ animationDelay: "600ms" }}>
              <div className="section-nav-glyph"><Timer className="h-8 w-8" /></div>
              <div>
                <h2 className="font-display text-xl font-extrabold">متابعة الحصص</h2>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">تأخر الدخول والخروج المبكر والإجراءات</p>
              </div>
            </Link></ServiceTile>
          )}
          {isAdmin && (
            <ServiceTile asChild legacy><Link to="/discipline/accountability" className="section-nav-card ds-rise group" style={{ animationDelay: "640ms" }}>
              <div className="section-nav-glyph"><Gavel className="h-8 w-8" /></div>
              <div>
                <h2 className="font-display text-xl font-extrabold">المساءلات</h2>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">الغياب والتأخر والإفادات والمحاضر</p>
              </div>
            </Link></ServiceTile>
          )}
          {isAdmin && (
            <ServiceTile asChild legacy><Link to="/discipline/conduct" className="section-nav-card ds-rise group" style={{ animationDelay: "680ms" }}>
              <div className="section-nav-glyph"><UserCheck className="h-8 w-8" /></div>
              <div>
                <h2 className="font-display text-xl font-extrabold">السلوك الوظيفي</h2>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">تقييم البنود ونقاط القوة والتوصيات</p>
              </div>
            </Link></ServiceTile>
          )}
        </div>
      </main>
    </div>
  );
}
