import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { AuthShell } from "./forgot-password";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [
    { title: "تعيين كلمة مرور جديدة | منصة السلطان" },
    { name: "description", content: "تعيين كلمة مرور جديدة لحساب منصة السلطان." },
    { property: "og:title", content: "تعيين كلمة مرور جديدة | منصة السلطان" },
    { property: "og:description", content: "تعيين كلمة مرور جديدة لحساب منصة السلطان." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }), component: ResetPassword });

function ResetPassword() {
  const navigate = useNavigate();
  const [valid, setValid] = useState(false);
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState("جاري التحقق من رابط الاستعادة...");

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const isRecovery = hash.get("type") === "recovery" || new URLSearchParams(window.location.search).has("code");
    supabase.auth.getSession().then(({ data }) => {
      const accepted = isRecovery || Boolean(data.session);
      setValid(accepted);
      setMessage(accepted ? "" : "رابط الاستعادة غير صالح أو انتهت صلاحيته.");
    });
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setMessage("استخدم 10 أحرف على الأقل تتضمن حروفًا وأرقامًا."); return;
    }
    const { error } = await supabase.auth.updateUser({ password });
    if (error) { setMessage("تعذر تحديث كلمة المرور. اطلب رابطًا جديدًا."); return; }
    await navigate({ to: "/dashboard" });
  }

  return <AuthShell title="كلمة مرور جديدة" subtitle="أنشئ كلمة مرور قوية لحماية حساب المسؤول.">
    {valid ? <form onSubmit={submit} className="space-y-5"><label className="block text-sm font-bold">كلمة المرور الجديدة</label><div className="relative"><LockKeyhole className="absolute right-3 top-3 h-5 w-5 text-muted-foreground" /><Input name="password" type={show ? "text" : "password"} required minLength={10} maxLength={128} className="h-12 px-11" /><Button type="button" variant="ghost" size="icon" className="absolute left-1.5 top-1.5" onClick={() => setShow(!show)} aria-label="إظهار كلمة المرور">{show ? <EyeOff /> : <Eye />}</Button></div>{message && <p className="text-sm text-destructive">{message}</p>}<Button className="h-12 w-full">حفظ كلمة المرور</Button></form> : <p className="text-sm text-destructive">{message}</p>}
  </AuthShell>;
}