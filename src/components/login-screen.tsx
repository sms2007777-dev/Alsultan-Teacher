import { Link, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { AuthShell } from '@/components/auth-shell';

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
    <AuthShell title="مرحبًا بك في منصة السلطان المدرسية" subtitle={staff ? "دخول المعلمين والإداريين" : "دخول المسؤول"}>
              <form onSubmit={submit} className="space-y-5">
                <div>
                  <label htmlFor="login-email" className="mb-2 block text-sm font-bold">البريد الإلكتروني</label>
                  <div className="relative"><Mail aria-hidden="true" className="absolute right-4 top-4 h-5 w-5 text-muted-foreground" /><Input id="login-email" name="email" type="email" defaultValue={hintEmail() ?? (staff ? "" : "s.m.s.2007777@gmail.com")} placeholder="example@email.com" required maxLength={255} dir="ltr" className="auth-input h-13 pr-12 text-left" autoComplete="email" aria-invalid={Boolean(error)} aria-describedby={error ? 'login-error' : undefined} /></div>
                </div>
                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><label htmlFor="login-password" className="text-sm font-bold">كلمة المرور</label><Button asChild variant="link" className="h-auto p-0 text-xs"><Link to="/forgot-password">نسيت كلمة المرور؟</Link></Button></div>
                  <div className="relative"><LockKeyhole aria-hidden="true" className="absolute right-4 top-4 h-5 w-5 text-muted-foreground" /><Input id="login-password" name="password" type={show ? "text" : "password"} required minLength={6} maxLength={128} className="auth-input h-13 px-12" autoComplete="current-password" aria-invalid={Boolean(error)} aria-describedby={error ? 'login-error' : undefined} /><Button type="button" variant="ghost" size="icon" className="absolute left-2 top-2 text-muted-foreground" onClick={() => setShow(!show)} aria-label={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} title={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}>{show ? <EyeOff /> : <Eye />}</Button></div>
                </div>
                {error && <p id="login-error" className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{error}</p>}
                <Button className="h-13 w-full text-base font-bold" loading={loading}>{loading ? "جارٍ التحقق..." : "دخول المنصة"}</Button>
              </form>
              {!staff && <Button asChild variant="link" className="mt-4 w-full"><Link to="/login">دخول المعلمين والإداريين</Link></Button>}
              <div className="mt-7 flex items-center justify-center gap-2 text-xs text-auth-muted"><LockKeyhole className="h-4 w-4 text-tech" /> اتصال آمن ومشفّر</div>
    </AuthShell>
  );
}