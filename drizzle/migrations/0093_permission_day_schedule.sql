CREATE OR REPLACE FUNCTION public.permission_day_schedule(_day smallint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN auth.uid() IS NULL OR NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'teacher') OR has_role(auth.uid(),'staff')) THEN '{}'::jsonb ELSE jsonb_build_object(
    'teachers', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'name', full_name) ORDER BY full_name) FROM teachers), '[]'::jsonb),
    'schedule', COALESCE((SELECT jsonb_agg(jsonb_build_object('teacher_id', teacher_id, 'period', period, 'subject', subject, 'grade', grade, 'section', section) ORDER BY period) FROM teacher_schedule WHERE day = _day), '[]'::jsonb)
  ) END
$$;
REVOKE ALL ON FUNCTION public.permission_day_schedule(smallint) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.permission_day_schedule(smallint) TO authenticated;