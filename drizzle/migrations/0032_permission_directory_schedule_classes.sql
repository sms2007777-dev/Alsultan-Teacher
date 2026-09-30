CREATE OR REPLACE FUNCTION public.permission_directory()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH src AS (
    SELECT grade, section FROM teacher_schedule UNION SELECT grade, section FROM teacher_assignments
  ), n AS (
    SELECT DISTINCT regexp_replace(trim(regexp_replace(grade, '(ال)?ابتدائي', '', 'g')), '^ال', '') g, trim(section) s FROM src WHERE trim(section) <> ''
  )
  SELECT CASE WHEN auth.uid() IS NULL OR NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'teacher') OR has_role(auth.uid(),'staff')) THEN '{}'::jsonb ELSE jsonb_build_object(
    'people', COALESCE((SELECT jsonb_agg(x.full_name ORDER BY x.full_name) FROM (SELECT full_name FROM teachers UNION SELECT full_name FROM staff WHERE is_active) x), '[]'::jsonb),
    'classes', COALESCE((SELECT jsonb_agg(g || ' ' || s ORDER BY COALESCE(array_position(ARRAY['أول','ثاني','ثالث','رابع','خامس','سادس'], g), 99), g, s) FROM n WHERE g <> ''), '[]'::jsonb)
  ) END
$function$;