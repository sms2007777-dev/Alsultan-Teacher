import { Link, useNavigate } from "@tanstack/react-router";
import {
  Award,
  BarChart3,
  BellRing,
  BookOpenCheck,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardCheck,
  Gamepad2,
  GraduationCap,
  HeartHandshake,
  LibraryBig,
  Mail,
  Megaphone,
  MessageCircle,
  Phone,
  School,
  ShieldCheck,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { AppearanceSwitch } from "@/components/appearance-switch";
import { Logo } from "@/components/school-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

const PHONE_DISPLAY = "0534982212";
const PHONE_TEL = "tel:+966534982212";
const WHATSAPP = "https://wa.me/966534982212";
const EMAIL = "Sultan21.tv@gmail.com";

const navLinks = [
  { href: "#features", label: "المميزات" },
  { href: "#roles", label: "للأدوار" },
  { href: "#pricing", label: "الاشتراك" },
  { href: "#faq", label: "الأسئلة الشائعة" },
  { href: "#contact", label: "تواصل معنا" },
];

const features: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: ClipboardCheck,
    title: "الحضور والانضباط",
    text: "رصد الحضور والغياب والتأخر، ومتابعة الإشراف والمناوبة والسلوك من شاشة واحدة واضحة.",
  },
  {
    icon: BookOpenCheck,
    title: "الواجبات والاختبارات والتصحيح",
    text: "إنشاء الواجبات والاختبارات، متابعة التسليم، التصحيح ورصد الدرجات ومستويات الطلاب.",
  },
  {
    icon: CalendarDays,
    title: "الجدول المدرسي",
    text: "بناء جدول الحصص وعرضه للمعلمين والطلاب، مع متابعة الحصص اليومية والتغييرات.",
  },
  {
    icon: Megaphone,
    title: "التعاميم والتواصل",
    text: "إرسال التعاميم والرسائل للمعلمين وأولياء الأمور، ومتابعة الاطّلاع والردود.",
  },
  {
    icon: HeartHandshake,
    title: "متابعة أولياء الأمور والاستبيانات",
    text: "روابط خاصة لولي الأمر لمتابعة ابنه، واستبيانات رضا وشراكة مجتمعية بلا حسابات معقدة.",
  },
  {
    icon: BarChart3,
    title: "التقارير ونتائج نافس",
    text: "مركز تقارير وتحليلات للأداء ومؤشرات نافس، تساعد الإدارة على قرارات مبنية على بيانات.",
  },
  {
    icon: Award,
    title: "شهادات التكريم",
    text: "إصدار شهادات تكريم للطلاب والمعلمين بهوية المدرسة، جاهزة للطباعة والمشاركة.",
  },
  {
    icon: LibraryBig,
    title: "المكتبة التعليمية والألعاب",
    text: "محتوى تعليمي وأنشطة وألعاب تفاعلية تدعم التعلم وتزيد تفاعل الطلاب.",
  },
];

const roles: { icon: LucideIcon; title: string; points: string[] }[] = [
  {
    icon: School,
    title: "إدارة المدرسة",
    points: [
      "لوحة متابعة شاملة للحضور والانضباط والأداء",
      "التعاميم والتقارير ومؤشرات نافس في مكان واحد",
      "إدارة المستخدمين والفصول والجدول المدرسي",
    ],
  },
  {
    icon: GraduationCap,
    title: "المعلم",
    points: [
      "واجبات واختبارات وتصحيح ورصد درجات بسهولة",
      "متابعة مستويات الطلاب وخطط المعالجة",
      "جدول حصصه وتعاميم الإدارة دون أوراق",
    ],
  },
  {
    icon: Users,
    title: "الطالب وولي الأمر",
    points: [
      "متابعة الواجبات والنتائج والحضور أولًا بأول",
      "رسائل وتنبيهات المدرسة تصل مباشرة",
      "الدخول عبر رابط خاص ترسله المدرسة، بلا كلمة مرور",
    ],
  },
];

const planIncludes = [
  "كل وحدات المنصة: الحضور والانضباط والواجبات والاختبارات",
  "الجدول المدرسي والتعاميم والتواصل مع أولياء الأمور",
  "التقارير ومؤشرات نافس وشهادات التكريم",
  "حسابات للإدارة والمعلمين وروابط خاصة للطلاب وأولياء الأمور",
  "تعمل على الجوال والحاسوب، بوضع فاتح وداكن",
  "دعم وتواصل مباشر عبر واتساب والبريد",
];

const faqs = [
  {
    q: "كيف أشترك في المنصة؟",
    a: "تواصل معنا عبر واتساب أو نموذج طلب الاشتراك في هذه الصفحة، وسنجهّز حساب مدرستك ونفعّل الاشتراك الموحد السنوي بقيمة 500 ريال سنويًا.",
  },
  {
    q: "كيف يدخل الطالب وولي الأمر؟",
    a: "لا يحتاج الطالب وولي الأمر إلى حساب أو كلمة مرور؛ ترسل لهم المدرسة رابطًا خاصًا يفتح صفحة المتابعة مباشرة.",
  },
  {
    q: "هل تعمل المنصة على الجوال؟",
    a: "نعم، المنصة مصممة لتعمل بسلاسة على الجوال والحاسوب، وتدعم الوضع الفاتح والداكن.",
  },
  {
    q: "كيف أتواصل للدعم؟",
    a: `عبر واتساب أو الاتصال على ${PHONE_DISPLAY}، أو بالبريد الإلكتروني ${EMAIL}.`,
  },
];

function DashboardPreview() {
  const bars = [42, 58, 50, 72, 64, 86, 78];
  const rows = [
    { label: "الحصة الأولى — رياضيات", state: "تم الرصد" },
    { label: "الحصة الثانية — لغتي", state: "جارٍ الآن" },
    { label: "الحصة الثالثة — علوم", state: "قادمة" },
  ];
  return (
    <div className="relative mx-auto w-full max-w-xl">
      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-brand">
        <div className="flex items-center gap-2 border-b border-border bg-muted/60 px-4 py-3" aria-hidden="true">
          <span className="size-3 rounded-full bg-destructive/70" />
          <span className="size-3 rounded-full bg-gold" />
          <span className="size-3 rounded-full bg-success" />
          <span className="ms-3 rounded-md bg-background px-3 py-1 text-xs text-muted-foreground" dir="ltr">
            alsultan-teacher.pages.dev
          </span>
        </div>
        <div className="grid grid-cols-[64px_1fr] sm:grid-cols-[92px_1fr]">
          <div className="space-y-3 bg-sidebar p-3" aria-hidden="true">
            <div className="h-8 rounded-lg bg-white/15" />
            <div className="h-3 rounded bg-white/25" />
            <div className="h-3 rounded bg-white/15" />
            <div className="h-3 rounded bg-white/15" />
            <div className="h-3 rounded bg-white/15" />
            <div className="h-3 rounded bg-gold/70" />
          </div>
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="font-bold text-foreground">لوحة متابعة المدرسة</p>
              <span className="rounded-full bg-tech-soft px-3 py-1 text-xs font-semibold text-tech">اليوم</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center sm:gap-3">
              {[
                { label: "الحضور", value: "مرتفع" },
                { label: "الواجبات", value: "مكتملة" },
                { label: "التعاميم", value: "وصلت" },
              ].map((item) => (
                <div key={item.label} className="rounded-2xl bg-muted/70 px-2 py-3">
                  <p className="text-sm font-bold text-primary">{item.value}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{item.label}</p>
                </div>
              ))}
            </div>
            <div className="flex h-28 items-end gap-2 rounded-2xl bg-muted/50 p-3" aria-hidden="true">
              {bars.map((height, i) => (
                <div
                  key={i}
                  className={`flex-1 rounded-t-md ${i === bars.length - 2 ? "bg-gold" : "bg-tech"}`}
                  style={{ height: `${height}%` }}
                />
              ))}
            </div>
            <ul className="space-y-2">
              {rows.map((row) => (
                <li
                  key={row.label}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 text-sm"
                >
                  <span className="text-foreground">{row.label}</span>
                  <span className="shrink-0 text-xs font-semibold text-tech">{row.state}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <div className="absolute -top-4 end-2 flex items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2 shadow-brand sm:-end-4">
        <ClipboardCheck className="size-5 text-tech" aria-hidden="true" />
        <span className="text-xs font-bold text-foreground">نسبة الحضور اليوم</span>
      </div>
      <div className="absolute top-1/3 -start-2 flex items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2 shadow-brand sm:-start-6">
        <BookOpenCheck className="size-5 text-gold" aria-hidden="true" />
        <span className="text-xs font-bold text-foreground">واجب جديد</span>
      </div>
      <div className="absolute -bottom-4 end-4 flex items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2 shadow-brand">
        <BellRing className="size-5 text-primary" aria-hidden="true" />
        <span className="text-xs font-bold text-foreground">رسالة لولي أمر</span>
      </div>
    </div>
  );
}

function SectionHeading({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <div className="mx-auto mb-10 max-w-2xl text-center">
      <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-secondary px-4 py-1 text-sm font-semibold text-secondary-foreground">
        <Sparkles className="size-4" aria-hidden="true" />
        {eyebrow}
      </p>
      <h2 className="text-3xl font-black leading-snug text-foreground sm:text-4xl">{title}</h2>
      {text && <p className="mt-3 leading-8 text-muted-foreground">{text}</p>}
    </div>
  );
}

function ContactForm() {
  const [name, setName] = useState("");
  const [school, setSchool] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");

  function compose() {
    const lines = [
      "السلام عليكم، أرغب في الاشتراك في منصة السلطان المدرسية (اشتراك موحد سنوي 500 ريال سنويًا).",
      name && `الاسم: ${name}`,
      school && `المدرسة: ${school}`,
      phone && `رقم الجوال: ${phone}`,
      message && `رسالة: ${message}`,
    ].filter(Boolean);
    return lines.join("\n");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    window.open(`${WHATSAPP}?text=${encodeURIComponent(compose())}`, "_blank", "noopener,noreferrer");
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-3xl border border-border bg-card p-6 shadow-brand sm:p-8">
      <h3 className="text-xl font-black text-foreground">طلب اشتراك أو عرض تجريبي</h3>
      <p className="text-sm leading-7 text-muted-foreground">
        املأ البيانات واضغط الإرسال، وسيُفتح واتساب برسالة جاهزة لنا مباشرة.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-2 text-sm font-semibold text-foreground">
          الاسم
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="اسمك الكريم" autoComplete="name" />
        </label>
        <label className="space-y-2 text-sm font-semibold text-foreground">
          المدرسة
          <Input value={school} onChange={(e) => setSchool(e.target.value)} placeholder="اسم المدرسة" autoComplete="organization" />
        </label>
      </div>
      <label className="block space-y-2 text-sm font-semibold text-foreground">
        رقم الجوال
        <Input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="05xxxxxxxx"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          className="text-left"
        />
      </label>
      <label className="block space-y-2 text-sm font-semibold text-foreground">
        رسالتك
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="اكتب ما تحتاجه مدرستك…"
          rows={4}
          className="w-full rounded-[var(--radius-field)] border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring"
        />
      </label>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="gold" size="lg" className="h-12 flex-1 text-base font-bold">
          <MessageCircle aria-hidden="true" />
          إرسال عبر واتساب
        </Button>
        <Button asChild variant="outline" size="lg" className="h-12 text-base font-bold">
          <a href={`mailto:${EMAIL}?subject=${encodeURIComponent("طلب اشتراك في منصة السلطان المدرسية")}&body=${encodeURIComponent(compose())}`}>
            <Mail aria-hidden="true" />
            إرسال بالبريد
          </a>
        </Button>
      </div>
    </form>
  );
}

export function LandingPage() {
  const navigate = useNavigate();

  // المستخدم المسجّل دخوله ينتقل مباشرة إلى لوحة التحكم.
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) void navigate({ to: "/dashboard", replace: true });
    });
  }, [navigate]);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground" dir="rtl">
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href="#top" className="w-32 shrink-0 sm:w-40" aria-label="منصة السلطان المدرسية — الرئيسية">
            <Logo />
          </a>
          <nav className="hidden items-center gap-6 text-sm font-semibold text-muted-foreground lg:flex" aria-label="أقسام الصفحة">
            {navLinks.map((link) => (
              <a key={link.href} href={link.href} className="transition-colors hover:text-primary">
                {link.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <AppearanceSwitch />
            <Button asChild variant="gold" className="h-11 px-4 font-bold sm:px-6">
              <Link to="/login">دخول المنصة</Link>
            </Button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* القسم الرئيسي */}
        <section className="relative overflow-hidden bg-hero text-hero-foreground">
          <div
            className="pointer-events-none absolute inset-0 opacity-25"
            aria-hidden="true"
            style={{
              background:
                "radial-gradient(600px 300px at 85% 10%, var(--accent-tech), transparent 60%), radial-gradient(500px 260px at 10% 90%, var(--accent-gold), transparent 60%)",
            }}
          />
          <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-2 lg:pb-24 lg:pt-20">
            <div className="text-center lg:text-start">
              <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-sm font-semibold text-hero-muted">
                <ShieldCheck className="size-4 text-gold" aria-hidden="true" />
                منصة مدرسية متكاملة للإدارة والمعلم وولي الأمر
              </p>
              <h1 className="text-4xl font-black leading-tight sm:text-5xl lg:text-6xl">
                مدرستك كاملة…
                <span className="block text-gold">في منصة واحدة</span>
              </h1>
              <p className="mx-auto mt-5 max-w-xl text-lg leading-9 text-hero-muted lg:mx-0">
                إدارة الحضور والانضباط، الواجبات والاختبارات والتصحيح، الجدول المدرسي والتعاميم،
                والتواصل المباشر مع أولياء الأمور — كلها في مكان واحد سهل على الجوال والحاسوب.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start">
                <Button asChild variant="gold" size="lg" className="h-13 px-8 py-3 text-base font-black">
                  <a href="#contact">اطلب اشتراكًا — 500 ريال سنويًا</a>
                </Button>
                <Button
                  asChild
                  size="lg"
                  className="h-13 border border-white/30 bg-white/10 px-8 py-3 text-base font-bold text-on-brand shadow-none hover:bg-white/20"
                >
                  <Link to="/login">دخول المنصة</Link>
                </Button>
              </div>
              <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-semibold text-hero-muted lg:justify-start">
                <li className="inline-flex items-center gap-1.5">
                  <Check className="size-4 text-gold" aria-hidden="true" /> اشتراك موحد سنوي
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <Check className="size-4 text-gold" aria-hidden="true" /> يعمل على الجوال والحاسوب
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <Check className="size-4 text-gold" aria-hidden="true" /> روابط خاصة لأولياء الأمور
                </li>
              </ul>
            </div>
            <div className="px-2 pb-6 pt-4 sm:px-6">
              <DashboardPreview />
            </div>
          </div>
          <div className="relative border-t border-white/10">
            <dl className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-4 py-8 text-center sm:px-6 lg:grid-cols-4">
              {[
                { term: "وحدات متكاملة", desc: "حضور وواجبات وجدول وتقارير" },
                { term: "ثلاثة أدوار", desc: "إدارة ومعلم وطالب-ولي أمر" },
                { term: "تواصل مباشر", desc: "تعاميم ورسائل واستبيانات" },
                { term: "500 ريال سنويًا", desc: "اشتراك موحد بلا تعقيد" },
              ].map((stat) => (
                <div key={stat.term}>
                  <dt className="text-xl font-black text-gold sm:text-2xl">{stat.term}</dt>
                  <dd className="mt-1 text-sm text-hero-muted">{stat.desc}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* المميزات */}
        <section id="features" className="scroll-mt-24 px-4 py-16 sm:px-6 lg:py-24">
          <div className="mx-auto max-w-7xl">
            <SectionHeading
              eyebrow="المميزات"
              title="ماذا تقدم المنصة لمدرستك؟"
              text="وحدات حقيقية تعمل داخل المنصة اليوم، مصممة لاحتياجات المدارس السعودية اليومية."
            />
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {features.map((feature) => (
                <article
                  key={feature.title}
                  className="rounded-3xl border border-border bg-card p-6 shadow-brand transition-transform hover:-translate-y-1"
                >
                  <span className="mb-4 inline-flex size-12 items-center justify-center rounded-2xl bg-tech-soft text-tech">
                    <feature.icon className="size-6" aria-hidden="true" />
                  </span>
                  <h3 className="mb-2 text-lg font-black text-foreground">{feature.title}</h3>
                  <p className="text-sm leading-7 text-muted-foreground">{feature.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* الأدوار */}
        <section id="roles" className="scroll-mt-24 bg-muted/50 px-4 py-16 sm:px-6 lg:py-24">
          <div className="mx-auto max-w-7xl">
            <SectionHeading
              eyebrow="للأدوار"
              title="تجربة مصممة لكل دور في المدرسة"
              text="كل مستخدم يرى ما يهمه فقط، بصلاحيات واضحة وتجربة بسيطة."
            />
            <div className="grid gap-5 lg:grid-cols-3">
              {roles.map((role) => (
                <article key={role.title} className="rounded-3xl border border-border bg-card p-7 shadow-brand">
                  <span className="mb-4 inline-flex size-14 items-center justify-center rounded-2xl bg-secondary text-primary">
                    <role.icon className="size-7" aria-hidden="true" />
                  </span>
                  <h3 className="mb-4 text-xl font-black text-foreground">{role.title}</h3>
                  <ul className="space-y-3">
                    {role.points.map((point) => (
                      <li key={point} className="flex items-start gap-2 text-sm leading-7 text-muted-foreground">
                        <Check className="mt-1 size-4 shrink-0 text-tech" aria-hidden="true" />
                        {point}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
            <div className="mt-8 text-center">
              <Button asChild size="lg" className="h-12 px-8 text-base font-bold">
                <Link to="/login">دخول المنصة حسب دورك</Link>
              </Button>
            </div>
          </div>
        </section>

        {/* الاشتراك */}
        <section id="pricing" className="scroll-mt-24 px-4 py-16 sm:px-6 lg:py-24">
          <div className="mx-auto max-w-7xl">
            <SectionHeading
              eyebrow="الاشتراك"
              title="اشتراك موحد سنوي بلا تعقيد"
              text="سعر واحد واضح يشمل كل وحدات المنصة، دون باقات متدرجة أو رسوم خفية."
            />
            <div className="mx-auto max-w-lg overflow-hidden rounded-3xl border-2 border-gold bg-card shadow-brand">
              <div className="bg-hero px-8 py-8 text-center text-hero-foreground">
                <p className="text-sm font-bold text-hero-muted">اشتراك موحد سنوي</p>
                <p className="mt-2 text-5xl font-black">
                  500 <span className="text-2xl font-bold">ريال سنويًا</span>
                </p>
                <p className="mt-2 text-sm text-hero-muted">كل وحدات المنصة لمدرستك</p>
              </div>
              <ul className="space-y-3 px-8 py-7">
                {planIncludes.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm leading-7 text-foreground">
                    <Check className="mt-1 size-4 shrink-0 text-tech" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <div className="px-8 pb-8">
                <Button asChild variant="gold" size="lg" className="h-13 w-full py-3 text-base font-black">
                  <a
                    href={`${WHATSAPP}?text=${encodeURIComponent("السلام عليكم، أرغب في الاشتراك في منصة السلطان المدرسية (اشتراك موحد سنوي 500 ريال سنويًا).")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle aria-hidden="true" />
                    اشترك الآن عبر واتساب
                  </a>
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* الأسئلة الشائعة */}
        <section id="faq" className="scroll-mt-24 bg-muted/50 px-4 py-16 sm:px-6 lg:py-24">
          <div className="mx-auto max-w-3xl">
            <SectionHeading eyebrow="الأسئلة الشائعة" title="أسئلة تتكرر عن المنصة" />
            <div className="space-y-3">
              {faqs.map((faq) => (
                <details key={faq.q} className="group rounded-2xl border border-border bg-card px-6 py-4 shadow-brand">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-black text-foreground [&::-webkit-details-marker]:hidden">
                    {faq.q}
                    <ChevronDown className="size-5 shrink-0 text-tech transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <p className="mt-3 leading-8 text-muted-foreground">{faq.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* التواصل */}
        <section id="contact" className="scroll-mt-24 px-4 py-16 sm:px-6 lg:py-24">
          <div className="mx-auto grid max-w-7xl items-start gap-10 lg:grid-cols-2">
            <div>
              <SectionHeading
                eyebrow="تواصل معنا"
                title="جاهز تطوّر إدارة مدرستك؟"
                text="اطلب الاشتراك الموحد السنوي (500 ريال سنويًا) أو عرضًا تجريبيًا، وسنتواصل معك مباشرة."
              />
              <ul className="mx-auto max-w-md space-y-3">
                <li>
                  <a
                    href={WHATSAPP}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 rounded-2xl border border-border bg-card px-5 py-4 font-bold text-foreground shadow-brand transition-colors hover:border-tech"
                  >
                    <span className="inline-flex size-11 items-center justify-center rounded-xl bg-tech-soft text-tech">
                      <MessageCircle className="size-5" aria-hidden="true" />
                    </span>
                    واتساب
                    <span dir="ltr" className="ms-auto text-muted-foreground">{PHONE_DISPLAY}</span>
                  </a>
                </li>
                <li>
                  <a
                    href={PHONE_TEL}
                    className="flex items-center gap-3 rounded-2xl border border-border bg-card px-5 py-4 font-bold text-foreground shadow-brand transition-colors hover:border-tech"
                  >
                    <span className="inline-flex size-11 items-center justify-center rounded-xl bg-secondary text-primary">
                      <Phone className="size-5" aria-hidden="true" />
                    </span>
                    اتصال
                    <span dir="ltr" className="ms-auto text-muted-foreground">{PHONE_DISPLAY}</span>
                  </a>
                </li>
                <li>
                  <a
                    href={`mailto:${EMAIL}`}
                    className="flex items-center gap-3 rounded-2xl border border-border bg-card px-5 py-4 font-bold text-foreground shadow-brand transition-colors hover:border-tech"
                  >
                    <span className="inline-flex size-11 items-center justify-center rounded-xl bg-gold-soft text-gold">
                      <Mail className="size-5" aria-hidden="true" />
                    </span>
                    البريد الإلكتروني
                    <span dir="ltr" className="ms-auto break-all text-sm text-muted-foreground">{EMAIL}</span>
                  </a>
                </li>
              </ul>
              <p className="mx-auto mt-6 flex max-w-md items-start gap-2 text-sm leading-7 text-muted-foreground">
                <Gamepad2 className="mt-1 size-4 shrink-0 text-tech" aria-hidden="true" />
                عندك حساب بالفعل؟ ادخل من زر «دخول المنصة» في الأعلى، واختر دورك: إدارة أو معلم، أما الطالب وولي الأمر فيدخلان عبر الرابط الخاص من المدرسة.
              </p>
            </div>
            <ContactForm />
          </div>
        </section>
      </main>

      <footer className="bg-hero text-hero-foreground">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-3">
          <div>
            <div className="w-44">
              <Logo onBrand />
            </div>
            <p className="mt-4 max-w-xs text-sm leading-7 text-hero-muted">
              منصة قيادية متكاملة لإدارة الشؤون التعليمية: حضور وواجبات واختبارات وتواصل وتقارير في مكان واحد.
            </p>
          </div>
          <nav aria-label="روابط سريعة">
            <h3 className="mb-4 font-black">روابط سريعة</h3>
            <ul className="space-y-2 text-sm text-hero-muted">
              {navLinks.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="transition-colors hover:text-gold">
                    {link.label}
                  </a>
                </li>
              ))}
              <li>
                <Link to="/login" className="transition-colors hover:text-gold">
                  دخول المنصة
                </Link>
              </li>
            </ul>
          </nav>
          <div>
            <h3 className="mb-4 font-black">تواصل معنا</h3>
            <ul className="space-y-2 text-sm text-hero-muted">
              <li>
                <a href={PHONE_TEL} className="transition-colors hover:text-gold">
                  الجوال وواتساب: <span dir="ltr">{PHONE_DISPLAY}</span>
                </a>
              </li>
              <li>
                <a href={`mailto:${EMAIL}`} className="transition-colors hover:text-gold">
                  البريد: <span dir="ltr">{EMAIL}</span>
                </a>
              </li>
              <li>الاشتراك الموحد السنوي: 500 ريال سنويًا</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10 px-4 py-5 text-center text-sm text-hero-muted">
          منصة السلطان المدرسية — مدرستك كاملة في منصة واحدة
        </div>
      </footer>

      <a
        href={WHATSAPP}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="تواصل عبر واتساب"
        className="fixed bottom-5 end-5 z-40 inline-flex size-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-brand transition-transform hover:scale-105 lg:hidden"
      >
        <MessageCircle className="size-7" aria-hidden="true" />
      </a>
    </div>
  );
}
