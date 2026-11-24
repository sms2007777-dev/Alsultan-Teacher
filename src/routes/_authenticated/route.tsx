import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/" });

    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: data.user.id,
      _role: "admin",
    });
    const { data: isTeacher } = isAdmin ? { data: false } : await supabase.rpc("has_role", {
      _user_id: data.user.id,
      _role: "teacher",
    });
    // الشخص الواحد قد يكون معلمًا وعضوًا في الهيئة الإدارية معًا بنفس الحساب
    const { data: isStaff } = isAdmin ? { data: false } : await supabase.rpc("has_role", { _user_id: data.user.id, _role: "staff" });
    if (!isAdmin && !isTeacher && !isStaff) {
      await supabase.auth.signOut();
      throw redirect({ to: "/" });
    }
    return { user: data.user, isAdmin: Boolean(isAdmin), isTeacher: Boolean(isTeacher), isStaff: Boolean(isStaff) };
  },
  component: () => <div className="internal-layout" dir="rtl"><Outlet /></div>,
});