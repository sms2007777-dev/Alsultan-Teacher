CREATE OR REPLACE FUNCTION public.timetable_readonly_view() RETURNS TABLE(teacher_name text, day smallint, period smallint, subject text, grade text, section text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT t.full_name,s.day,s.period,s.subject,s.grade,s.section FROM public.teacher_schedule s JOIN public.teachers t ON t.id=s.teacher_id WHERE auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin') OR t.user_id=auth.uid()) ORDER BY s.day,s.period,t.full_name;
$$;
REVOKE ALL ON FUNCTION public.timetable_readonly_view() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.timetable_readonly_view() TO authenticated,service_role;