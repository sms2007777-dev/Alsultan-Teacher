import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AuthShell } from '@/components/auth-shell';

// العودة من المنصة الأخرى: يفتح حساب الشخص نفسه، وإن كان المتصفح مسجّلًا بحساب آخر يُخرجه ويطلب دخول صاحب البريد.
export const Route = createFileRoute("/return")({
  ssr: false,
  head: () => ({ meta: [
    { title: "العودة إلى منصة السلطان المدرسية" },
    { name: "description", content: "الانتقال من المنصة الأخرى إلى حسابك في منصة السلطان المدرسية." },
    { property: "og:title", content: "العودة إلى منصة السلطان المدرسية" },
    { property: "og:description", content: "الانتقال من المنصة الأخرى إلى حسابك في منصة السلطان المدرسية." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: ReturnPage,
});

function ReturnPage() {
  const [msg, setMsg] = useState("جارٍ فتح حسابك…");
  useEffect(() => {
    (async () => {
      const raw = new URLSearchParams(window.location.search).get("email")?.trim().toLowerCase() ?? "";
      const email = /^\S+@\S+\.\S+$/.test(raw) ? raw : "";
      const { data } = await supabase.auth.getUser();
      const current = data.user?.email?.toLowerCase() ?? "";
      if (data.user && (!email || current === email)) { window.location.replace("/dashboard"); return; }
      if (data.user) { setMsg("المتصفح مسجّل بحساب آخر، جارٍ تبديل الحساب…"); await supabase.auth.signOut(); }
      window.location.replace(email ? `/login?email=${encodeURIComponent(email)}` : "/login");
    })();
  }, []);
  return <AuthShell title="العودة إلى منصة السلطان المدرسية"><p role="status" className="text-center font-bold">{msg}</p></AuthShell>;
}
