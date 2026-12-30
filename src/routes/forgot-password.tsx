import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Mail } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { AuthShell } from '@/components/auth-shell';

export const Route = createFileRoute("/forgot-password")({
  head: () => ({ meta: [
    { title: "استعادة كلمة المرور | منصة السلطان المدرسية" },
    { name: "description", content: "استعادة آمنة لكلمة مرور منصة السلطان المدرسية." },
    { property: "og:title", content: "استعادة كلمة المرور | منصة السلطان المدرسية" },
    { property: "og:description", content: "استعادة آمنة لكلمة مرور منصة السلطان المدرسية." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: ForgotPassword,
});

function ForgotPassword() {
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [role, setRole] = useState<"admin" | "teacher">("admin");
  useEffect(() => { try { if (sessionStorage.getItem("alsultan-login-role") === "teacher") setRole("teacher"); } catch { /* يبقى الرجوع لدخول الإدارة. */ } }, []);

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
        <label htmlFor="recovery-email" className="block text-sm font-bold">البريد الإلكتروني</label>
        <div className="relative"><Mail aria-hidden="true" className="absolute right-3 top-3 h-5 w-5 text-muted-foreground" /><Input id="recovery-email" name="email" type="email" required maxLength={255} dir="ltr" className="h-12 pr-11 text-left" /></div>
        {message && <p className="text-sm leading-6 text-primary" role="status">{message}</p>}
        <Button className="h-12 w-full" loading={loading}>{loading ? "جارٍ الإرسال..." : "إرسال رابط الاستعادة"}</Button>
        <Button asChild variant="ghost" className="min-h-11 w-full"><Link to={role === "teacher" ? "/login" : "/"}><ArrowRight /> العودة إلى دخول {role === "teacher" ? "المعلمين" : "الإدارة"}</Link></Button>
        <Button asChild variant="link" className="min-h-11 w-full"><Link to={role === "teacher" ? "/" : "/login"}>دخول {role === "teacher" ? "الإدارة" : "المعلمين"}</Link></Button>
      </form>
    </AuthShell>
  );
}
