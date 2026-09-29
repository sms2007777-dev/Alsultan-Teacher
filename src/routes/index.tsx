import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Crown, Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { ensureAdminAccount } from "@/lib/admin-bootstrap.functions";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "تسجيل الدخول | منصة السلطان الذكية" },
    { name: "description", content: "الدخول الآمن إلى منصة السلطان الذكية لإدارة الشؤون التعليمية." },
    { property: "og:title", content: "تسجيل الدخول | منصة السلطان الذكية" },
    { property: "og:description", content: "الدخول الآمن إلى منصة السلطان الذكية لإدارة الشؤون التعليمية." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }), component: Login,
});

function Login() {
  const navigate = useNavigate();
  const prepareAdminAccount = useServerFn(ensureAdminAccount);
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { supabase.auth.getUser().then(({ data }) => { if (data.user) void navigate({ to: "/dashboard", replace: true }); }); }, [navigate]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoading(true); setError("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const password = String(form.get("password") ?? "");
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 6 || password.length > 128) { setError("تحقق من البريد الإلكتروني وكلمة المرور."); setLoading(false); return; }
    try {
      await prepareAdminAccount();
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) { setError("بيانات الدخول غير صحيحة."); return; }
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) { setError("تعذر التحقق من الحساب."); return; }
      const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userData.user.id, _role: "admin" });
      if (!isAdmin) { await supabase.auth.signOut(); setError("هذا الحساب غير مخول للدخول."); return; }
      await navigate({ to: "/dashboard", replace: true });
    } catch { setError("تعذر الاتصال بخدمة الدخول الآن. حاول مجددًا."); }
    finally { setLoading(false); }
  }

  return <main className="min-h-screen bg-hero text-hero-foreground"><div className="hero-grid fixed inset-0" aria-hidden="true" /><div className="relative grid min-h-screen lg:grid-cols-[1.1fr_0.9fr]">
    <section className="hidden flex-col justify-between p-12 lg:flex xl:p-20"><div className="flex items-center gap-4"><div className="brand-mark"><Crown className="h-5 w-5" /></div><div><div className="text-xl font-extrabold">منصة السلطان</div><div className="mt-1 text-xs text-header-muted">وكيل الشؤون التعليمية</div></div></div><div className="max-w-2xl"><div className="mb-7 h-px w-16 bg-gold" /><h1 className="text-5xl font-black leading-[1.45] xl:text-6xl">قيادة تعليمية<br /><span className="text-gold">برؤية أكثر ذكاءً</span></h1><p className="mt-6 max-w-lg text-base leading-8 text-hero-muted">بوابتك الآمنة إلى منظومة متكاملة للتنظيم والجودة والتميّز.</p></div><p className="text-xs text-header-muted">منظومة القيادة التعليمية · ٢٠٢٦</p></section>
    <section className="flex items-center justify-center bg-auth-surface px-5 py-10 text-foreground sm:px-10"><div className="w-full max-w-md"><div className="mb-10 flex items-center gap-3 lg:hidden"><div className="brand-mark"><Crown className="h-5 w-5" /></div><div className="text-xl font-extrabold text-hero-foreground">منصة السلطان</div></div><div className="mb-9"><div className="mb-3 text-xs font-extrabold text-primary">بوابة المسؤول</div><h2 className="text-3xl font-black">مرحبًا بعودتك</h2><p className="mt-3 text-sm text-muted-foreground">سجّل الدخول للوصول إلى لوحة القيادة التعليمية.</p></div><form onSubmit={submit} className="space-y-5"><div><label className="mb-2 block text-sm font-bold">البريد الإلكتروني</label><div className="relative"><Mail className="absolute right-3.5 top-3.5 h-5 w-5 text-muted-foreground" /><Input name="email" type="email" defaultValue="s.m.s.2007777@gmail.com" required maxLength={255} dir="ltr" className="h-12 pr-11 text-left" autoComplete="email" /></div></div><div><div className="mb-2 flex items-center justify-between"><label className="text-sm font-bold">كلمة المرور</label><Link to="/forgot-password" className="text-xs font-bold text-primary hover:underline">نسيت كلمة المرور؟</Link></div><div className="relative"><LockKeyhole className="absolute right-3.5 top-3.5 h-5 w-5 text-muted-foreground" /><Input name="password" type={show ? "text" : "password"} required minLength={6} maxLength={128} className="h-12 px-11" autoComplete="current-password" /><Button type="button" variant="ghost" size="icon" className="absolute left-1.5 top-1.5" onClick={() => setShow(!show)} aria-label="إظهار كلمة المرور">{show ? <EyeOff /> : <Eye />}</Button></div></div>{error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{error}</p>}<Button className="h-12 w-full text-base" disabled={loading}>{loading ? "جارٍ التحقق..." : "دخول المنصة"}</Button></form><div className="mt-8 flex items-center justify-center gap-2 text-xs text-muted-foreground"><LockKeyhole className="h-4 w-4" /> اتصال آمن ومشفّر</div></div></section>
  </div></main>;
}