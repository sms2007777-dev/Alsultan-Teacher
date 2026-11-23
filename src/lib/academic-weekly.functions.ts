import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { calendarForYear, weeklyPlanCounts } from './weekly-plan-counts';
import { isoDate, parseDate, type SchoolCalendar } from './school-weeks';

export const loadWeeklyPlanCounts = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string().uuid(), role: z.enum(['academic', 'school']), year: z.number().int().min(1400).max(1500), start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
  .handler(async ({ data, context }) => {
    // The user's category-scoped plan read authorizes this aggregate-only cross-school projection.
    const access = await context.supabase.from('school_plans').select('id').eq('id', data.planId).eq('category', data.role).maybeSingle();
    if (access.error || !access.data) throw new Error('غير مصرح بالوصول لهذه الخطة');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const end = parseDate(data.start); end.setDate(end.getDate() + 4); const to = isoDate(end);
    const [c, a, l, s] = await Promise.all([
      context.supabase.from('school_calendar').select('first_week_start,total_weeks,holidays,second_semester_start,week_overrides').eq('id', 1).single(),
      supabaseAdmin.from('teacher_absences').select('teacher_id,absence_date,excused,excuse_note').gte('absence_date', data.start).lte('absence_date', to),
      supabaseAdmin.from('teacher_lateness').select('teacher_id,late_date,kind,minutes').eq('kind', 'morning').gte('late_date', data.start).lte('late_date', to),
      supabaseAdmin.from('substitutions').select('absent_teacher_id,sub_date,period,substitute_teacher_id,subject').gte('sub_date', data.start).lte('sub_date', to),
    ]);
    if (c.error || !c.data || a.error || l.error || s.error) throw new Error('تعذر تحميل أعداد الأسبوع؛ لم تُغير الأعداد المحفوظة');
    const calendar = calendarForYear({ ...c.data, holidays: c.data.holidays as unknown as SchoolCalendar['holidays'], week_overrides: (c.data.week_overrides ?? {}) as unknown as Record<string, { number?: number; note?: string }> }, data.year);
    return { start: data.start, year: data.year, days: weeklyPlanCounts(data.start, calendar, a.data ?? [], l.data ?? [], s.data ?? []) };
  });

export const generateAcademicWeeklyWork = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ role: z.enum(["academic", "school"]).default("academic"), planId: z.string().uuid(), week: z.string().max(100), tasks: z.array(z.string().max(1000)).max(100), existing: z.array(z.array(z.string().max(2000))).max(5), notes: z.string().max(5000) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: plan, error } = await context.supabase.from("school_plans").select("id,category").eq("id", data.planId).eq("category", data.role).maybeSingle();
    if (error || !plan) return { error: "غير مصرح بالوصول لهذه الخطة.", days: null };
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) return { error: "خدمة التوليد الذكي غير مهيأة حاليًا.", days: null };
    const { proposeWeeklyWork } = await import("@/lib/ai/academic-weekly.server");
    return proposeWeeklyWork(apiKey, data.role, JSON.stringify({ week: data.week, dailyTasks: data.tasks, existing: data.existing, notes: data.notes }));
  });