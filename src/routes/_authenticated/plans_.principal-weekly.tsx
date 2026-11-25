import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowRight, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PrincipalWeekly } from "@/components/principal-weekly";

export const Route = createFileRoute("/_authenticated/plans_/principal-weekly")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin) throw redirect({ to: "/plans" });
  },
  head: () => ({ meta: [
    { title: "التقرير الأسبوعي للمدير | منصة السلطان المدرسية" },
    { name: "description", content: "الأرشيف الأسبوعي وملخصات المتابعة المحفوظة لمدير المدرسة." },
    { property: "og:title", content: "التقرير الأسبوعي للمدير | منصة السلطان المدرسية" },
    { property: "og:description", content: "تقارير مدير المدرسة الأسبوعية المحفوظة وملخصات المتابعة." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: PrincipalWeeklyPage,
});

function PrincipalWeeklyPage() {
  return <div dir="rtl" className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
    <header className="weekly-screen mb-6 flex items-center gap-3">
      <Button asChild variant="outline" size="icon"><Link to="/plans" aria-label="العودة إلى الخطط والمتابعة والتقارير"><ArrowRight /></Link></Button>
      <span className="section-nav-glyph"><FileText /></span>
      <div className="min-w-0"><h1 className="text-2xl font-extrabold">التقرير الأسبوعي للمدير</h1><p className="mt-1 text-xs text-muted-foreground">الأرشيف الأسبوعي · ملخصات المتابعة</p></div>
    </header>
    <PrincipalWeekly standalone />
  </div>;
}