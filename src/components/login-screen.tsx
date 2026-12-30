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

const REMEMBER_KEY = "alsultan-login-remember";
const EMAIL_KEY = "alsultan-login-email";
const ROLE_KEY = "alsultan-login-role";

type Audience = "admin" | "teacher" | "family";

export function LoginScreen({ staff = false }: { staff?: boolean }) {
  const navigate = useNavigate();
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [audience, setAudience] = useState<Audience>(staff ? "teacher" : "admin");
  const [email, setEmail] = useState(() => hintEmail() ?? "");
  const [remember, setRemember] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  // البريد المحفوظ لا يظهر إلا إذا فعّل المستخدم «تذكّر بريدي» بنفسه من قبل.
  useEffect(() => {
    try {
      if (localStorage.getItem(REMEMBER_KEY) === "1") {
        setRemember(true);
        setEmail((current) => current || localStorage.getItem(EMAIL_KEY) || "");
      }
    } catch { /* التخزين المحلي غير متاح، يبقى الحقل فارغًا. */ }
  }, []);

  function toggleRemember(next: boolean) {
    setRemember(next);
    try {
      if (next) { localStorage.setItem(REMEMBER_KEY, "1"); if (email) localStorage.setItem(EMAIL_KEY, email); }
      else { localStorage.removeItem(REMEMBER_KEY); localStorage.removeItem(EMAIL_KEY); }
    } catch { /* تجاهل تعذر التخزين المحلي. */ }
  }

  useEffect(() => { supabase.auth.getUser().then(({ data }) => { if (!data.user) return; const next = safeRedirect(); if (next) window.location.href = next; else void navigate({ to: "/dashboard", replace: true }); }); }, [navigate]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoading(true); setError("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    try {
      if (remember) { localStorage.setItem(REMEMBER_KEY, "1"); localStorage.setItem(EMAIL_KEY, email); }
      else { localStorage.removeItem(REMEMBER_KEY); localStorage.removeItem(EMAIL_KEY); }
    } catch { /* تجاهل تعذر التخزين المحلي. */ }
    const password = String(form.get("password") ?? "");
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 6 || password.length > 128) { setError("تحقق من البريد الإلكتروني وكلمة المرور."); setLoading(false); return; }
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
        const m = signInError.message ?? "";
        setError(/rate|too many/i.test(m) ? "محاولات دخول كثيرة، انتظر قليلًا ثم حاول مجددًا."
          : /not confirmed|confirm/i.test(m) ? "هذا الحساب غير مفعّل بعد، تواصل مع إدارة المدرسة لتفعيله."
          : "البريد الإلكتروني أو كلمة المرور غير صحيحة، تحقق منهما وحاول مجددًا.");
        return;
      }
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

  const tabClass = (active: boolean) =>
    `flex min-h-11 items-center justify-center rounded-lg px-2 text-sm font-bold transition-colors ${active ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`;

  return (
    <AuthShell title="مرحبًا بك في منصة السلطان المدرسية" subtitle={audience === "family" ? "دخول الطلاب وأولياء الأمور" : audience === "teacher" ? "دخول المعلمين" : "دخول الإدارة"}>
              <nav aria-label="نوع الدخول" className="mb-6 grid grid-cols-3 gap-1 rounded-xl border border-border bg-muted/50 p-1">
                <Link to="/" aria-current={audience === "admin" ? "page" : undefined} onClick={() => setAudience("admin")} className={tabClass(audience === "admin")}>إدارة</Link>
                <Link to="/login" aria-current={audience === "teacher" ? "page" : undefined} onClick={() => setAudience("teacher")} className={tabClass(audience === "teacher")}>معلم</Link>
                <button type="button" aria-pressed={audience === "family"} onClick={() => setAudience("family")} className={tabClass(audience === "family")}>طالب / ولي أمر</button>
              </nav>
              {audience === "family" ? (
                <div className="space-y-4 text-center">
                  <p className="rounded-lg border border-border bg-muted/40 px-4 py-4 text-sm leading-7">
                    دخول الطلاب وأولياء الأمور يكون عبر الرابط الخاص الذي ترسله المدرسة، ولا يحتاج إلى كلمة مرور هنا.
                    إذا لم يصلك الرابط أو فقدته، اطلب رابطًا جديدًا من إدارة المدرسة.
                  </p>
                  <Button asChild variant="link" className="min-h-11 w-full"><Link to={staff ? "/login" : "/"} onClick={() => setAudience(staff ? "teacher" : "admin")}>العودة إلى دخول {staff ? "المعلمين" : "الإدارة"}</Link></Button>
                </div>
              ) : (
              <form onSubmit={submit} className="space-y-5">
                <div>
                  <label htmlFor="login-email" className="mb-2 block text-sm font-bold">البريد الإلكتروني</label>
                  <div className="relative"><Mail aria-hidden="true" className="absolute right-4 top-4 h-5 w-5 text-muted-foreground" /><Input id="login-email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="example@email.com" required maxLength={255} dir="ltr" className="auth-input h-13 pr-12 text-left" autoComplete="email" aria-invalid={Boolean(error)} aria-describedby={error ? 'login-error' : undefined} /></div>
                  <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                    <input type="checkbox" checked={remember} onChange={(e) => toggleRemember(e.target.checked)} className="h-5 w-5 accent-primary" />
                    تذكّر بريدي على هذا الجهاز
                  </label>
                </div>
                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><label htmlFor="login-password" className="text-sm font-bold">كلمة المرور</label><Button asChild variant="link" className="min-h-11 px-2 text-sm"><Link to="/forgot-password" onClick={() => { try { sessionStorage.setItem(ROLE_KEY, staff ? "teacher" : "admin"); } catch { /* تجاهل */ } }}>نسيت كلمة المرور؟</Link></Button></div>
                  <div className="relative"><LockKeyhole aria-hidden="true" className="absolute right-4 top-4 h-5 w-5 text-muted-foreground" /><Input id="login-password" name="password" type={show ? "text" : "password"} required minLength={6} maxLength={128} className="auth-input h-13 px-12" autoComplete="current-password" aria-invalid={Boolean(error)} aria-describedby={error ? 'login-error' : capsLock ? 'caps-lock-hint' : undefined} onKeyUp={(e) => setCapsLock(e.getModifierState?.("CapsLock") ?? false)} onKeyDown={(e) => setCapsLock(e.getModifierState?.("CapsLock") ?? false)} /><Button type="button" variant="ghost" size="icon" className="absolute left-1 top-1 h-11 w-11 text-muted-foreground" onClick={() => setShow(!show)} aria-label={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} title={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}>{show ? <EyeOff /> : <Eye />}</Button></div>
                  {capsLock && <p id="caps-lock-hint" className="mt-2 text-sm text-destructive" role="status">تنبيه: زر الحروف الكبيرة (Caps Lock) مفعّل.</p>}
                </div>
                {error && <p id="login-error" className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{error}</p>}
                <Button className="h-13 w-full text-base font-bold" loading={loading}>{loading ? "جارٍ التحقق..." : "دخول المنصة"}</Button>
              </form>
              )}
              <div className="mt-7 flex items-center justify-center gap-2 text-xs text-auth-muted"><LockKeyhole className="h-4 w-4 text-tech" /> اتصال آمن ومشفّر</div>
    </AuthShell>
  );
}
