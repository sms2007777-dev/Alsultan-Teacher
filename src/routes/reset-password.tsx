import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { AuthShell } from '@/components/auth-shell';

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [
    { title: "تعيين كلمة مرور جديدة | منصة السلطان المدرسية" },
    { name: "description", content: "تعيين كلمة مرور جديدة لحساب منصة السلطان المدرسية." },
    { property: "og:title", content: "تعيين كلمة مرور جديدة | منصة السلطان المدرسية" },
    { property: "og:description", content: "تعيين كلمة مرور جديدة لحساب منصة السلطان المدرسية." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }), component: ResetPassword });

function ResetPassword() {
  const navigate = useNavigate();
  const [valid, setValid] = useState(false);
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("جاري التحقق من رابط الاستعادة...");

  useEffect(() => {
    let done = false;
    const accept = () => { done = true; setValid(true); setMessage(""); };
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN" || event === "INITIAL_SESSION")) accept();
    });
    const params = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const hashError = hash.get("error_description") || params.get("error_description");
    (async () => {
      const code = params.get("code");
      if (code) await supabase.auth.exchangeCodeForSession(code).catch(() => undefined);
      const { data } = await supabase.auth.getSession();
      if (data.session) accept();
    })();
    const t = setTimeout(() => { if (!done) setMessage(hashError ? "رابط الاستعادة غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا." : "رابط الاستعادة غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا."); }, 4000);
    return () => { sub.subscription.unsubscribe(); clearTimeout(t); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirm = String(form.get("confirm") ?? "");
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setMessage("استخدم 8 أحرف على الأقل تتضمن حروفًا إنجليزية وأرقامًا."); return;
    }
    if (password !== confirm) { setMessage("كلمتا المرور غير متطابقتين."); return; }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) { setMessage(/weak|pwned|leaked/i.test(error.message) ? "كلمة المرور ضعيفة أو مسرّبة، اختر كلمة أقوى." : /same|different/i.test(error.message) ? "اختر كلمة مرور مختلفة عن السابقة." : "تعذر تحديث كلمة المرور. اطلب رابطًا جديدًا."); return; }
    setMessage("");
    await navigate({ to: "/dashboard" });
  }

  return <AuthShell title="كلمة مرور جديدة" subtitle="أنشئ كلمة مرور قوية لحماية حسابك.">
    {valid ? <form onSubmit={submit} className="space-y-5"><label className="block text-sm font-bold">كلمة المرور الجديدة</label><div className="relative"><LockKeyhole className="absolute right-3 top-3 h-5 w-5 text-muted-foreground" /><Input name="password" type={show ? "text" : "password"} required minLength={8} maxLength={128} autoComplete="new-password" className="h-12 px-11" /><Button type="button" variant="ghost" size="icon" className="absolute left-1.5 top-1.5" onClick={() => setShow(!show)} aria-label="إظهار كلمة المرور">{show ? <EyeOff /> : <Eye />}</Button></div><label className="block text-sm font-bold">تأكيد كلمة المرور</label><Input name="confirm" type={show ? "text" : "password"} required minLength={8} maxLength={128} autoComplete="new-password" className="h-12 px-4" />{message && <p className="text-sm text-destructive">{message}</p>}<Button className="h-12 w-full" disabled={saving}>{saving ? "جارٍ الحفظ..." : "حفظ كلمة المرور"}</Button></form> : <div className="space-y-4"><p className="text-sm text-destructive">{message}</p><Button asChild variant="outline" className="w-full"><Link to="/forgot-password">طلب رابط جديد</Link></Button></div>}
  </AuthShell>;
}