import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { IconPlans } from "@/components/sultan-icons";
import { ExternalEval } from "@/components/external-eval";

export const Route = createFileRoute("/_authenticated/external-eval")({
  head: () => ({
    meta: [
      { title: "التقويم الخارجي | منصة السلطان المدرسية" },
      { name: "description", content: "التقويم المدرسي الخارجي والذاتي: المؤشرات والشواهد ونقاط القوة وفرص التحسين وخطط المتابعة." },
      { property: "og:title", content: "التقويم الخارجي | منصة السلطان المدرسية" },
      { property: "og:description", content: "متابعة الجاهزية والتقويم الذاتي للمدرسة وخطة التحسين وتقرير المؤشرات والشواهد." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  const { isAdmin, user } = Route.useRouteContext();
  return (
    <div className="min-h-screen bg-background font-sans text-foreground" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all duration-300 hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="العودة إلى الرئيسية"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الرئيسية <span className="mx-1">/</span> <span className="font-medium text-foreground">التقويم الخارجي</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
        <div className="ds-rise mb-8 flex items-center gap-4">
          <div className="ds-glyph"><IconPlans className="h-6 w-6" /></div>
          <div><h1 className="font-display text-3xl sm:text-4xl">التقويم الخارجي</h1><p className="mt-2 text-sm text-muted-foreground">المتطلبات والمسؤوليات والشواهد والجاهزية</p></div>
        </div>
        <ExternalEval isAdmin={isAdmin} userId={user.id} />
      </main>
    </div>
  );
}
