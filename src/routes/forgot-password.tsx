import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Crown, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({ meta: [
    { title: "استعادة كلمة المرور | منصة السلطان" },
    { name: "description", content: "استعادة آمنة لكلمة مرور منصة السلطان المدرسية." },
    { property: "og:title", content: "استعادة كلمة المرور | منصة السلطان" },
    { property: "og:description", content: "استعادة آمنة لكلمة مرور منصة السلطان المدرسية." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: ForgotPassword,
});

function ForgotPassword() {
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim().toLowerCase();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setMessage(error ? (/rate|seconds/i.test(error.message) ? "طلبات كثيرة، انتظر دقيقة ثم حاول مجددًا." : "تعذر إرسال الرابط، تحقق من البريد وحاول مجددًا.") : "إذا كان البريد مسجلًا في المنصة فستصلك رسالة فيها رابط تغيير كلمة المرور (تحقق من البريد غير الهام أيضًا).");
    setLoading(false);
  }

  return (
    <AuthShell title="استعادة كلمة المرور" subtitle="اكتب بريدك المسجل في المنصة وسنرسل إليه رابطًا آمنًا لتغيير كلمة المرور.">
      <form onSubmit={submit} className="space-y-5">
        <label className="block text-sm font-bold">البريد الإلكتروني</label>
        <div className="relative"><Mail className="absolute right-3 top-3 h-5 w-5 text-muted-foreground" /><Input name="email" type="email" required maxLength={255} dir="ltr" className="h-12 pr-11 text-left" /></div>
        {message && <p className="text-sm leading-6 text-primary" role="status">{message}</p>}
        <Button className="h-12 w-full" disabled={loading}>{loading ? "جارٍ الإرسال..." : "إرسال رابط الاستعادة"}</Button>
        <Button asChild variant="ghost" className="w-full"><Link to="/"><ArrowRight /> العودة لتسجيل الدخول</Link></Button>
      </form>
    </AuthShell>
  );
}

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return <main className="auth-page min-h-screen bg-hero px-5 py-10 text-hero-foreground">
    <div className="hero-grid fixed inset-0" />
    <div className="relative mx-auto flex min-h-[calc(100vh-5rem)] max-w-md flex-col justify-center">
      <div className="mb-8 flex items-center justify-center gap-3"><div className="brand-mark"><Crown className="h-5 w-5" /></div><div><div className="text-xl font-extrabold">منصة السلطان</div><div className="text-xs text-header-muted">وكيل الشؤون التعليمية</div></div></div>
      <section className="auth-panel rounded-lg border border-header-border bg-background p-6 text-foreground shadow-2xl sm:p-8">
        <h1 className="text-2xl font-black">{title}</h1><p className="mb-7 mt-2 text-sm leading-7 text-muted-foreground">{subtitle}</p>{children}
      </section>
    </div>
  </main>;
}