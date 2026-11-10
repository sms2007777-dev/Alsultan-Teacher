import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getPdAnnualOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("غير مصرح");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [teachers, staff, programs, meetings] = await Promise.all([
      supabaseAdmin.from("teachers").select("id, full_name, national_id, user_id").order("full_name"),
      supabaseAdmin.from("staff").select("id, full_name, national_id, position").eq("is_active", true),
      supabaseAdmin.from("pd_programs").select("id, teacher_id, name, provider, date_from, duration, duration_unit, year").limit(10000),
      supabaseAdmin.from("plc_meetings").select("id, title, leader_id, member_ids, meeting_date, completed_at, status").eq("status", "done"),
    ]);

    const error = teachers.error ?? staff.error ?? programs.error ?? meetings.error;
    if (error) throw new Error("تعذر تحميل متابعة الإنجاز السنوي");

    return {
      teachers: teachers.data ?? [],
      staff: staff.data ?? [],
      programs: programs.data ?? [],
      meetings: meetings.data ?? [],
    };
  });