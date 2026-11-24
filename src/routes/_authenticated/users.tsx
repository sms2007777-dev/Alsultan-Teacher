import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { IconClasses, IconStaff, IconTeachers, IconUsers } from "@/components/sultan-icons";

export const Route = createFileRoute("/_authenticated/users")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "إدارة المستخدمين | منصة السلطان المدرسية" },
      { name: "description", content: "إدارة المستخدمين في منصة السلطان المدرسية: المعلمون والهيئة الإدارية والفصول." },
      { property: "og:title", content: "إدارة المستخدمين | منصة السلطان المدرسية" },
      { property: "og:description", content: "المعلمون والهيئة الإدارية والفصول في مكان واحد." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: UsersPage,
});

const items = [
  { title: "المعلمون", description: "أعضاء الهيئة التعليمية", icon: IconTeachers },
  { title: "الهيئة الإدارية", description: "الكادر الإداري بالمدرسة", icon: IconStaff },
  { title: "الفصول", description: "الفصول والشعب الدراسية", icon: IconClasses },
] as const;

function UsersPage() {
  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5 sm:px-8">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="العودة إلى الرئيسية" title="الرئيسية">
            <ArrowRight className="h-5 w-5" />
          </Link>
          <div className="text-sm text-muted-foreground">الرئيسية <span className="mx-1">/</span> <span className="font-medium text-foreground">إدارة المستخدمين</span></div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-16 pt-10 sm:px-8">
        <div className="ds-rise mb-10 flex items-center gap-4">
          <div className="ds-glyph"><IconUsers className="h-6 w-6" /></div>
          <div>
            <h1 className="font-display text-3xl sm:text-4xl">إدارة المستخدمين</h1>
            <p className="mt-2 text-sm text-muted-foreground">المستخدمون والصلاحيات</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {items.map((it, i) => {
            const Icon = it.icon;
            const cls = `section-nav-card ds-rise group ${i === 0 ? "section-nav-featured sm:col-span-2" : ""}`;
            const st = { animationDelay: `${120 + i * 70}ms` };
            const body = (<>
                <div className="section-nav-glyph"><Icon className="h-8 w-8" /></div>
                <div>
                  <h2 className="font-display text-xl font-extrabold">{it.title}</h2>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{it.description}</p>
                </div>
            </>);
            const to = it.title === "المعلمون" ? "/users/teachers" : it.title === "الهيئة الإدارية" ? "/users/staff" : "/users/classes";
            return <Link key={it.title} to={to} className={cls} style={st}>{body}</Link>;
          })}
        </div>
      </main>
    </div>
  );
}
