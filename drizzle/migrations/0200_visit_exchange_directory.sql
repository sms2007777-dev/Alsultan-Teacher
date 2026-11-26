CREATE OR REPLACE FUNCTION public.visit_exchange_directory()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT CASE WHEN has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'teacher') THEN
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', t.id, 'full_name', t.full_name, 'specialization', COALESCE(t.specialization, ''),
      'teacher_assignments', COALESCE((SELECT jsonb_agg(jsonb_build_object('subject', a.subject, 'grade', a.grade, 'section', a.section))
        FROM teacher_assignments a WHERE a.teacher_id = t.id), '[]'::jsonb)
    ) ORDER BY t.full_name) FROM teachers t), '[]'::jsonb)
  ELSE '[]'::jsonb END
$$;
REVOKE ALL ON FUNCTION public.visit_exchange_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.visit_exchange_directory() TO authenticated;