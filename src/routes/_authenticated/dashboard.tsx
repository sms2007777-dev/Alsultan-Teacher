import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowUpLeft,
  Award,
  BookOpenCheck,
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCircle2,
  ClipboardCheck,
  Crown,
  GraduationCap,
  LayoutGrid,
  Menu,
  School,
  ShieldCheck,
  Sparkles,
  UserRoundCog,
  UsersRound,
} from "lucide-react";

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
  { title: "إدارة المستخدمين", description: "المستخدمون والصلاحيات", icon: UsersRound, tone: "azure" },
  { title: "الانضباط المدرسي", description: "متابعة الحضور والانضباط", icon: ShieldCheck, tone: "emerald" },
  { title: "التكليفات واللجان", description: "التكليف والمتابعة المؤسسية", icon: BriefcaseBusiness, tone: "violet" },
  { title: "الجدول المدرسي", description: "تنظيم اليوم الدراسي", icon: CalendarDays, tone: "coral" },
  { title: "منصة مدرستي", description: "تكامل الخدمات التعليمية", icon: School, tone: "sky" },
  { title: "أعمال المعلم", description: "متابعة الممارسات التعليمية", icon: ClipboardCheck, tone: "amber" },
  { title: "النمو المهني", description: "التطوير المستمر للكفاءات", icon: ChartNoAxesCombined, tone: "teal" },
  { title: "الزيارات الصفية", description: "جودة الممارسات الصفية", icon: BookOpenCheck, tone: "indigo" },
  { title: "التحفيز والتكريم", description: "تقدير الإنجاز والتميّز", icon: Award, tone: "gold" },
  { title: "شواهد الأداء الوظيفي", description: "توثيق الأثر والإنجاز", icon: CheckCircle2, tone: "jade" },
  { title: "متابعة الإداريين", description: "الفاعلية والأداء الإداري", icon: UserRoundCog, tone: "rose" },
  { title: "الاختبارات والكنترول", description: "إدارة الاختبارات والنتائج", icon: GraduationCap, tone: "royal" },
] as const;

function Index() {
  return (
    <div className="min-h-screen overflow-hidden bg-background font-sans text-foreground">
      <header className="relative z-20 border-b border-header-border bg-header text-header-foreground">
        <div className="mx-auto flex h-20 max-w-[1440px] items-center justify-between px-5 sm:px-8 lg:px-12">
          <div className="flex items-center gap-3.5">
            <div className="brand-mark" aria-hidden="true">
              <Crown className="h-5 w-5" strokeWidth={1.8} />
            </div>
            <div>
              <div className="text-lg font-extrabold leading-none sm:text-xl">منصة السلطان</div>
              <div className="mt-1.5 text-[10px] font-medium text-header-muted sm:text-xs">وكيل الشؤون التعليمية</div>
            </div>
          </div>

          <div className="hidden items-center gap-5 sm:flex">
            <div className="text-left">
              <div className="text-sm font-bold">سلطان العفري</div>
              <div className="mt-1 text-[11px] text-header-muted">القيادة التعليمية</div>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-full border border-header-border bg-header-raised text-sm font-extrabold text-gold">
              سع
            </div>
          </div>

          <div className="grid h-10 w-10 place-items-center rounded-md border border-header-border text-gold sm:hidden" aria-label="القائمة">
            <Menu className="h-5 w-5" />
          </div>
        </div>
      </header>

      <main>
        <section className="leadership-hero relative overflow-hidden bg-hero text-hero-foreground">
          <div className="hero-grid absolute inset-0" aria-hidden="true" />
          <div className="hero-sigil" aria-hidden="true">
            <Crown />
          </div>
          <div className="relative mx-auto flex min-h-[360px] max-w-[1440px] flex-col justify-center px-5 py-14 sm:min-h-[410px] sm:px-8 lg:px-12">
            <div className="mb-6 flex w-fit items-center gap-2 border border-gold/25 bg-hero-raised px-3 py-2 text-xs font-bold text-gold">
              <Sparkles className="h-4 w-4" />
              مركز القيادة التعليمية
            </div>
            <h1 className="max-w-4xl text-3xl font-black leading-[1.45] sm:text-5xl lg:text-[58px]">
              نصنع أثرًا تعليميًا<br />
              <span className="text-gold">يرتقي بالمستقبل</span>
            </h1>
            <p className="mt-5 max-w-2xl text-sm leading-7 text-hero-muted sm:text-base sm:leading-8">
              منظومة موحّدة تجمع أدوات القيادة والتنظيم والجودة في تجربة رقمية متقدمة وواضحة.
            </p>
            <div className="mt-8 flex items-center gap-3 text-xs text-hero-muted">
              <span className="h-px w-10 bg-gold" />
              العام الدراسي ١٤٤٨ هـ
            </div>
          </div>
        </section>

        <section className="relative bg-canvas px-5 pb-20 pt-12 sm:px-8 sm:pt-16 lg:px-12">
          <div className="mx-auto max-w-[1440px]">
            <div className="mb-8 flex items-end justify-between gap-6 sm:mb-10">
              <div>
                <div className="mb-3 flex items-center gap-2 text-xs font-extrabold text-primary">
                  <LayoutGrid className="h-4 w-4" />
                  مساحة العمل
                </div>
                <h2 className="text-2xl font-black sm:text-3xl">إدارة الشؤون التعليمية</h2>
                <p className="mt-2 text-sm text-muted-foreground">اختر المجال الذي تريد الوصول إليه</p>
              </div>
              <div className="hidden text-left sm:block">
                <div className="text-3xl font-black text-primary">١٢</div>
                <div className="mt-1 text-xs text-muted-foreground">مجالًا متكاملًا</div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {sections.map((section, index) => {
                const Icon = section.icon;
                return (
                  <article key={section.title} className="section-card group" tabIndex={0}>
                    <div className={`section-icon icon-${section.tone}`}>
                      <Icon className="h-6 w-6" strokeWidth={1.8} />
                    </div>
                    <div className="mt-8">
                      <h3 className="text-lg font-extrabold leading-7">{section.title}</h3>
                      <p className="mt-2 text-xs leading-6 text-muted-foreground">{section.description}</p>
                    </div>
                    <div className="mt-7 flex items-end justify-between">
                      <span className="text-[11px] font-bold text-card-number">{String(index + 1).padStart(2, "0")}</span>
                      <ArrowUpLeft className="h-5 w-5 text-card-arrow transition-transform duration-300 group-hover:-translate-x-1 group-hover:-translate-y-1" />
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-background px-5 py-6 sm:px-8 lg:px-12">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>منصة السلطان الذكية © ٢٠٢٦</span>
          <span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-status" /> منظومة القيادة التعليمية</span>
        </div>
      </footer>
    </div>
  );
}
