GRANT INSERT ON public.timetable_notifications TO authenticated;
CREATE POLICY "Admins create timetable notifications" ON public.timetable_notifications FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()),'admin'));
REVOKE UPDATE ON public.timetable_notifications FROM authenticated;
GRANT UPDATE(is_read) ON public.timetable_notifications TO authenticated;