CREATE TABLE public.timetable_notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 title text NOT NULL,
 body text NOT NULL DEFAULT '',
 is_read boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.timetable_notifications TO authenticated;
GRANT ALL ON public.timetable_notifications TO service_role;
ALTER TABLE public.timetable_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own timetable notifications" ON public.timetable_notifications FOR SELECT TO authenticated USING (user_id=(select auth.uid()));
CREATE POLICY "Users mark own timetable notifications read" ON public.timetable_notifications FOR UPDATE TO authenticated USING (user_id=(select auth.uid())) WITH CHECK (user_id=(select auth.uid()));
CREATE INDEX timetable_notifications_user_created ON public.timetable_notifications(user_id,created_at DESC);
CREATE OR REPLACE FUNCTION public.timetable_readonly_view() RETURNS TABLE(teacher_name text, day smallint, period smallint, subject text, grade text, section text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT t.full_name,s.day,s.period,s.subject,s.grade,s.section FROM public.teacher_schedule s JOIN public.teachers t ON t.id=s.teacher_id WHERE auth.uid() IS NOT NULL ORDER BY s.day,s.period,t.full_name;
$$;
REVOKE ALL ON FUNCTION public.timetable_readonly_view() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.timetable_readonly_view() TO authenticated,service_role;