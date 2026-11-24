import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import sultanLogo from "@/assets/sultan-platform-logo.png.asset.json";

type OAuthApi = {
  getAuthorizationDetails: (id: string) => Promise<{ data: any; error: any }>;
  approveAuthorization: (id: string) => Promise<{ data: any; error: any }>;
  denyAuthorization: (id: string) => Promise<{ data: any; error: any }>;
};
const oauth = () => (supabase.auth as unknown as { oauth: OAuthApi }).oauth;

export const Route = createFileRoute("/.lovable/oauth/consent")({
  ssr: false,
  head: () => ({ meta: [
    { title: "تأكيد الدخول | منصة السلطان المدرسية" },
    { name: "description", content: "تأكيد الدخول إلى منصة مرتبطة بحساب منصة السلطان المدرسية." },
    { property: "og:title", content: "تأكيد الدخول | منصة السلطان المدرسية" },
    { property: "og:description", content: "تأكيد الدخول إلى منصة مرتبطة بحساب منصة السلطان المدرسية." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Consent,
  errorComponent: () => <Shell><p className="text-sm">تعذر تحميل طلب الدخول. أعد المحاولة من المنصة الأخرى.</p></Shell>,
});

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5" dir="rtl">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-7 text-center shadow-lg">
        <img src={sultanLogo.url} alt="منصة السلطان المدرسية" className="mx-auto mb-5 w-24" />
        {children}
      </div>
    </main>
  );
}

function Consent() {
  const navigate = useNavigate();
  const [state, setState] = useState<"loading" | "ready" | "error" | "busy">("loading");
  const [details, setDetails] = useState<any>(null);
  const [email, setEmail] = useState("");
  const id = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("authorization_id") : null;

  useEffect(() => {
    (async () => {
      if (!id) return setState("error");
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) {
        const next = window.location.pathname + window.location.search;
        void navigate({ to: "/login", search: { redirect: next } as never, replace: true });
        return;
      }
      setEmail(u.user.email ?? "");
      const { data, error } = await oauth().getAuthorizationDetails(id);
      if (error) return setState("error");
      const r = data?.redirect_url ?? data?.redirect_to;
      if (r && !data?.client) { window.location.href = r; return; }
      // المنصة الأخرى موثوقة: موافقة تلقائية دون سؤال المعلم.
      const uri = String(data?.redirect_uri ?? data?.client?.redirect_uris?.[0] ?? "");
      if (/^https:\/\/(www\.)?sultan-smart\.shop\//.test(uri)) {
        const { data: ok, error: e2 } = await oauth().approveAuthorization(id);
        const r2 = ok?.redirect_url ?? ok?.redirect_to;
        if (!e2 && r2) { window.location.href = r2; return; }
      }
      setDetails(data); setState("ready");
    })().catch(() => setState("error"));
  }, [id, navigate]);

  async function decide(approve: boolean) {
    if (!id) return;
    setState("busy");
    const { data, error } = approve ? await oauth().approveAuthorization(id) : await oauth().denyAuthorization(id);
    if (error) return setState("error");
    const r = data?.redirect_url ?? data?.redirect_to;
    if (r) window.location.href = r;
  }

  if (state === "loading") return <Shell><p className="text-sm text-muted-foreground">جارٍ التحقق...</p></Shell>;
  if (state === "error") return <Shell><p className="text-sm">طلب الدخول غير صالح أو انتهت صلاحيته. ارجع للمنصة الأخرى وحاول مجددًا.</p></Shell>;
  const name = details?.client?.name ?? details?.client?.client_name ?? "المنصة الأخرى";
  return (
    <Shell>
      <h1 className="font-display text-2xl font-extrabold">الدخول إلى {name}</h1>
      <p className="mt-3 text-sm leading-7 text-muted-foreground">
        تطلب «{name}» الدخول بحسابك في منصة السلطان المدرسية، وستحصل على اسمك وبريدك الإلكتروني فقط.
      </p>
      {email && <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-xs" dir="ltr">{email}</p>}
      <div className="mt-6 flex gap-3">
        <Button className="flex-1" disabled={state === "busy"} onClick={() => decide(true)}>موافقة والدخول</Button>
        <Button variant="outline" className="flex-1" disabled={state === "busy"} onClick={() => decide(false)}>إلغاء</Button>
      </div>
    </Shell>
  );
}
