import '@/lib/number-format';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorRouteComponent,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { supabase } from "@/integrations/supabase/client";
import { Toaster } from "@/components/ui/sonner";
import { AppearanceProvider } from '@/components/appearance-switch';
import { AuthShell, PublicPageShell } from '@/components/auth-shell';
import { Button } from '@/components/ui/button';
import { CommunicationPageShare } from '@/components/communication-page-share';
import { PlatformVisitTracker } from '@/components/platform-visit-tracker';
import { ArrowRight, RotateCw } from 'lucide-react';

function NotFoundComponent() {
  return (
    <AuthShell title="الصفحة غير موجودة" subtitle="الصفحة المطلوبة غير موجودة أو تم نقلها.">
      <p className="mb-7 text-center text-7xl font-bold text-primary" aria-label="خطأ 404">404</p>
      <Button asChild className="h-12 w-full"><Link to="/"><ArrowRight /> الرئيسية</Link></Button>
    </AuthShell>
  );
}

const RELOAD_KEY = "sultan-auto-reload-at";
/** أخطاء مؤقتة: ملفات نسخة قديمة بعد النشر أو انقطاع شبكة لحظي — تُعالج بإعادة تحميل تلقائية مرة واحدة */
function isTransient(error: unknown) {
  const m = String((error as Error)?.message ?? error ?? "");
  return /dynamically imported module|Importing a module script failed|Failed to fetch|Load failed|NetworkError|ChunkLoadError|Loading chunk|error loading dynamically|Unable to preload CSS/i.test(m);
}
function tryAutoReload() {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < 20000) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch { /* ignore */ }
  window.location.reload();
  return true;
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  const transient = isTransient(error);
  useEffect(() => {
    if (transient && tryAutoReload()) return;
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error, transient]);

  return (
    <AuthShell title={transient ? "جارٍ تحديث المنصة…" : "تعذّر تحميل الصفحة"} subtitle={transient ? "صدر تحديث جديد للمنصة أو انقطع الاتصال لحظيًا. اضغط «إعادة المحاولة»." : "حدث خطأ غير متوقع. اضغط «إعادة المحاولة» أو ارجع للرئيسية."}>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            onClick={() => {
              if (transient) { window.location.reload(); return; }
              router.invalidate();
              reset();
            }}
          >
            <RotateCw /> إعادة المحاولة
          </Button>
          <Button asChild variant="outline"><a href="/dashboard"><ArrowRight /> الرئيسية</a></Button>
        </div>
    </AuthShell>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "منصة السلطان المدرسية" },
      { name: "description", content: "منصة قيادية متكاملة لإدارة الشؤون التعليمية" },
      { name: "author", content: "منصة السلطان" },
      { property: "og:title", content: "منصة السلطان المدرسية" },
      { property: "og:description", content: "منصة قيادية متكاملة لإدارة الشؤون التعليمية" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: 'preload', href: '/fonts/thmanyahsans-Regular.woff2', as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent as unknown as ErrorRouteComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const pathname = useRouterState({ select: state => state.location.pathname });
  const publicContent = /^\/(?:student-level|community-survey|doc-request|parent-followup|parent-partnership-survey|participate|play|q|survey)(?:\/|$)/.test(pathname);

  useEffect(() => {
    const onPreload = (e: Event) => { e.preventDefault(); tryAutoReload(); };
    window.addEventListener("vite:preloadError", onPreload);
    return () => window.removeEventListener("vite:preloadError", onPreload);
  }, []);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      void router.invalidate();
      if (session) void queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient, router]);

  return (
    <QueryClientProvider client={queryClient}>
      <AppearanceProvider>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      {publicContent ? <PublicPageShell><Outlet /></PublicPageShell> : <Outlet />}
      <PlatformVisitTracker />
      <CommunicationPageShare />
      <Toaster position="top-center" richColors />
      </AppearanceProvider>
    </QueryClientProvider>
  );
}
