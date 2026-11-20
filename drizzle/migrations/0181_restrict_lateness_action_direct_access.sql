REVOKE ALL ON public.teacher_lateness_actions FROM anon,authenticated;
GRANT SELECT ON public.teacher_lateness_actions TO authenticated;
GRANT ALL ON public.teacher_lateness_actions TO service_role;