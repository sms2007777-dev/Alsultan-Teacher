CREATE OR REPLACE FUNCTION public.my_growth_overview()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH ids AS (
    SELECT id FROM public.teachers WHERE user_id = auth.uid()
    UNION
    SELECT id FROM public.staff WHERE user_id = auth.uid()
  ), programs AS (
    SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY COALESCE(p.date_from, make_date(p.year, 1, 1)) DESC, p.created_at DESC), '[]'::jsonb) value
    FROM public.pd_programs p WHERE p.teacher_id IN (SELECT id FROM ids)
  ), communities AS (
    SELECT COALESCE(jsonb_agg(to_jsonb(m) ORDER BY m.meeting_date DESC NULLS LAST), '[]'::jsonb) value
    FROM public.plc_meetings m
    WHERE m.leader_id IN (SELECT id FROM ids) OR m.member_ids && ARRAY(SELECT id FROM ids)
  )
  SELECT CASE
    WHEN auth.uid() IS NULL OR NOT (public.has_role(auth.uid(), 'teacher') OR public.has_role(auth.uid(), 'staff')) THEN '{}'::jsonb
    ELSE jsonb_build_object(
      'person_ids', COALESCE((SELECT jsonb_agg(id) FROM ids), '[]'::jsonb),
      'programs', (SELECT value FROM programs),
      'communities', (SELECT value FROM communities),
      'plan', COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.sort) FROM public.pd_plan_items p), '[]'::jsonb)
    )
  END
$$;
GRANT EXECUTE ON FUNCTION public.my_growth_overview() TO authenticated;

CREATE OR REPLACE FUNCTION public.recognition_log()
RETURNS TABLE(id uuid, rec_date date, reason text, kind text, notes text, teacher_name text, is_mine boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH mine AS (
    SELECT id FROM public.teachers WHERE user_id = auth.uid()
    UNION
    SELECT id FROM public.staff WHERE user_id = auth.uid()
  )
  SELECT r.id, r.rec_date, r.reason, r.kind, r.notes, t.full_name, (r.teacher_id IN (SELECT id FROM mine))
  FROM public.recognitions r
  JOIN public.teachers t ON t.id = r.teacher_id
  WHERE public.has_role(auth.uid(), 'admin') OR r.teacher_id IN (SELECT id FROM mine)
  ORDER BY r.rec_date DESC
$$;
GRANT EXECUTE ON FUNCTION public.recognition_log() TO authenticated;