import { Link, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { ensureAdminAccount } from "@/lib/admin-bootstrap.functions";
import sultanLogo from "@/assets/sultan-platform-logo.png.asset.json";

// يسمح فقط بالعودة إلى صفحة تأكيد الدخول داخل المنصة نفسها.
function safeRedirect(): string | null {
  if (typeof window === "undefined") return null;
  const r = new URLSearchParams(window.location.search).get("redirect");
  if (!r || r.startsWith("//") || !(r.startsWith("/.lovable/oauth/consent") || /^\/circulars\/[0-9a-f-]{36}$/.test(r))) return null;
  return r;
}

function hintEmail(): string | null {
  if (typeof window === "undefined") return null;
  const e = new URLSearchParams(window.location.search).get("email");
  return e && /^\S+@\S+\.\S+$/.test(e) ? e.slice(0, 255) : null;
}

export function LoginScreen({ staff = false }: { staff?: boolean }) {
  const navigate = useNavigate();
  const prepareAdminAccount = useServerFn(ensureAdminAccount);
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { supabase.auth.getUser().then(({ data }) => { if (!data.user) return; const next = safeRedirect(); if (next) window.location.href = next; else void navigate({ to: "/dashboard", replace: true }); }); }, [navigate]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoading(true); setError("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const password = String(form.get("password") ?? "");
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 6 || password.length > 128) { setError("تحقق من البريد الإلكتروني وكلمة المرور."); setLoading(false); return; }
    try {
      if (!staff) await prepareAdminAccount().catch(() => undefined);
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) { setError("بيانات الدخول غير صحيحة."); return; }
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) { setError("تعذر التحقق من الحساب."); return; }
      const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userData.user.id, _role: "admin" });
      const { data: isTeacher } = isAdmin ? { data: false } : await supabase.rpc("has_role", { _user_id: userData.user.id, _role: "teacher" });
    const { data: isStaff } = isAdmin || isTeacher ? { data: false } : await supabase.rpc("has_role", { _user_id: userData.user.id, _role: "staff" });
      if (!isAdmin && !isTeacher && !isStaff) { await supabase.auth.signOut(); setError("هذا الحساب غير مخول للدخول."); return; }
      const next = safeRedirect();
      if (next) { window.location.href = next; return; }
      await navigate({ to: "/dashboard", replace: true });
    } catch { setError("تعذر الاتصال بخدمة الدخول الآن. حاول مجددًا."); }
    finally { setLoading(false); }
  }

  return (
    <main className="auth-shell min-h-screen overflow-hidden text-auth-foreground">
      <div className="auth-grid fixed inset-0" aria-hidden="true" />
      <div className="auth-halo auth-halo-top" aria-hidden="true" />
      <div className="auth-halo auth-halo-bottom" aria-hidden="true" />
      <div className="relative mx-auto flex min-h-screen w-full max-w-7xl items-center justify-center px-5 py-8 sm:px-8 lg:py-12">
        <section className="auth-stage grid w-full overflow-hidden border border-auth-border lg:grid-cols-[0.92fr_1.08fr]">
          <div className="auth-form-panel order-2 flex items-center justify-center p-6 sm:p-10 lg:order-1 lg:p-14">
            <div className="w-full max-w-md">
              <div className="mb-8">
                <div className="mb-3 flex items-center gap-3 text-xs font-bold text-primary"><span className="h-px w-8 bg-gold" />{staff ? "بوابة المعلمين والإداريين" : "بوابة المسؤول"}</div>
                <h1 className="font-display text-3xl font-black leading-relaxed sm:text-4xl">مرحبًا بعودتك</h1>
                <p className="mt-2 text-sm leading-7 text-auth-muted">{staff ? "ادخل ببريدك الإلكتروني وكلمة المرور التي زوّدك بها وكيل المدرسة." : "سجّل الدخول للوصول إلى مساحة القيادة التعليمية."}</p>
              </div>
              <form onSubmit={submit} className="space-y-5">
                <div>
                  <label className="mb-2 block text-xs font-bold text-primary">البريد الإلكتروني</label>
                  <div className="relative"><Mail className="absolute right-4 top-4 h-5 w-5 text-auth-muted" /><Input name="email" type="email" defaultValue={hintEmail() ?? (staff ? "" : "s.m.s.2007777@gmail.com")} placeholder="example@email.com" required maxLength={255} dir="ltr" className="auth-input h-13 pr-12 text-left" autoComplete="email" /></div>
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between"><label className="text-xs font-bold text-primary">كلمة المرور</label><Link to="/forgot-password" className="text-xs text-auth-muted transition-colors hover:text-primary">نسيت كلمة المرور؟</Link></div>
                  <div className="relative"><LockKeyhole className="absolute right-4 top-4 h-5 w-5 text-auth-muted" /><Input name="password" type={show ? "text" : "password"} required minLength={6} maxLength={128} className="auth-input h-13 px-12" autoComplete="current-password" /><Button type="button" variant="ghost" size="icon" className="absolute left-2 top-2 text-auth-muted hover:bg-auth-raised hover:text-gold" onClick={() => setShow(!show)} aria-label={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}>{show ? <EyeOff /> : <Eye />}</Button></div>
                </div>
                {error && <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-auth-foreground" role="alert">{error}</p>}
                <Button className="auth-submit h-13 w-full text-base font-black" disabled={loading}>{loading ? "جارٍ التحقق..." : "دخول المنصة"}</Button>
              </form>
              {!staff && <Link to="/login" className="mt-5 block text-center text-sm font-bold text-primary underline-offset-4 hover:underline">دخول المعلمين والإداريين</Link>}
              <div className="mt-7 flex items-center justify-center gap-2 text-xs text-auth-muted"><LockKeyhole className="h-4 w-4 text-gold" /> اتصال آمن ومشفّر</div>
            </div>
          </div>

          <div className="auth-brand-panel order-1 flex min-h-[360px] flex-col items-center justify-center p-7 text-center sm:p-10 lg:order-2 lg:min-h-[720px] lg:p-14">
            <div className="auth-logo-frame ds-rise">
              <img src={sultanLogo.url} alt="منصة السلطان الذكية" className="h-auto w-40 sm:w-48" />
            </div>
            <div className="my-9 max-w-xl ds-rise">
              <div className="mx-auto mb-6 h-px w-14 bg-gold" />
              <h2 className="font-display text-4xl font-black leading-[1.55] sm:text-5xl">قيادة تعليمية<br /><span className="text-gold">برؤية أكثر ذكاءً</span></h2>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}