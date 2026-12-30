import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";

type AuthContext = {
  user: User;
  isAdmin: boolean;
  isTeacher: boolean;
  isStaff: boolean;
};

// beforeLoad يعمل عند كل تنقل بين الأقسام؛ بلا تخزين كان كل فتح قسم ينتظر
// getUser (شبكة) + فحوص has_role متسلسلة. الجلسة محلية، والأدوار تُخزّن ٥ دقائق
// (الصلاحية الفعلية للبيانات تفرضها RLS في القاعدة، هذا للواجهة والتوجيه فقط).
const TTL = 5 * 60_000;
let cache: { uid: string; at: number; value: AuthContext } | null = null;
let inflight: Promise<AuthContext> | null = null;

async function loadAuthContext(): Promise<AuthContext> {
  const { data: sessionData } = await supabase.auth.getSession();
  let user = sessionData.session?.user ?? null;
  if (!user) {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/" });
    user = data.user;
  }
  if (cache && cache.uid === user.id && Date.now() - cache.at < TTL) return cache.value;
  const [admin, teacher, staff] = await Promise.all([
    supabase.rpc("has_role", { _user_id: user.id, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: user.id, _role: "teacher" }),
    supabase.rpc("has_role", { _user_id: user.id, _role: "staff" }),
  ]);
  const value: AuthContext = {
    user,
    isAdmin: Boolean(admin.data),
    // الشخص الواحد قد يكون معلمًا وعضوًا في الهيئة الإدارية معًا بنفس الحساب
    isTeacher: !admin.data && Boolean(teacher.data),
    isStaff: !admin.data && Boolean(staff.data),
  };
  if (!value.isAdmin && !value.isTeacher && !value.isStaff) {
    cache = null;
    await supabase.auth.signOut();
    throw redirect({ to: "/" });
  }
  cache = { uid: user.id, at: Date.now(), value };
  return value;
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    inflight ??= loadAuthContext().finally(() => { inflight = null; });
    return inflight;
  },
  component: () => <div className="internal-layout" dir="rtl"><Outlet /></div>,
});
