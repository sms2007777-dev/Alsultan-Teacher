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
    const { data: isStaff } = isAdmin || isTeacher ? { data: false } : await supabase.rpc("has_role", { _user_id: data.user.id, _role: "staff" });
    if (!isAdmin && !isTeacher && !isStaff) {
      await supabase.auth.signOut();
      throw redirect({ to: "/" });
    }
    return { user: data.user, isAdmin: Boolean(isAdmin), isTeacher: Boolean(isTeacher) };
  },
  component: () => <Outlet />,
});