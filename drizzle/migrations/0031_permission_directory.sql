CREATE OR REPLACE FUNCTION public.permission_directory()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN auth.uid() IS NULL OR NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'teacher') OR has_role(auth.uid(),'staff')) THEN '{}'::jsonb ELSE jsonb_build_object(
    'people', COALESCE((SELECT jsonb_agg(x.full_name ORDER BY x.full_name) FROM (SELECT full_name FROM teachers UNION SELECT full_name FROM staff WHERE is_active) x), '[]'::jsonb),
    'classes', COALESCE((SELECT jsonb_agg(c.name ORDER BY c.grade, c.section) FROM classes c WHERE c.academic_year = '1448'), (SELECT jsonb_agg(DISTINCT c.name) FROM classes c), '[]'::jsonb)
  ) END
$$;
REVOKE ALL ON FUNCTION public.permission_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.permission_directory() TO authenticated;