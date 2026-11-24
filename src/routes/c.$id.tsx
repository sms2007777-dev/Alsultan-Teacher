import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

// رابط مشاركة التعميم: يتحقق من الدخول ثم يوجّه إلى صفحة الاطلاع والتوقيع.
export const Route = createFileRoute("/c/$id")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "تعميم رسمي | منصة السلطان المدرسية" },
      { name: "description", content: "رابط تعميم رسمي يتطلب الدخول والتوقيع قبل الاطلاع." },
      { property: "og:title", content: "تعميم رسمي | منصة السلطان المدرسية" },
      { property: "og:description", content: "سجّل دخولك ووقّع للاطلاع على التعميم." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ShareGate,
});

function ShareGate() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  useEffect(() => {
    const target = `/circulars/${id}`;
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) void navigate({ to: "/circulars/$id", params: { id }, replace: true });
      else window.location.href = `/?redirect=${encodeURIComponent(target)}`;
    });
  }, [id, navigate]);
  return <div dir="rtl" className="grid min-h-screen place-items-center bg-background text-muted-foreground">جارٍ التحقق من الحساب…</div>;
}
