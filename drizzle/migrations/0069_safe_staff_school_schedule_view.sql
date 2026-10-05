CREATE OR REPLACE FUNCTION public.staff_school_schedule(_day smallint, _date date)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'staff') THEN '{}'::jsonb
    ELSE jsonb_build_object(
      'schedule', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', ts.id,
          'teacher_id', ts.teacher_id,
          'teacher', t.full_name,
          'period', ts.period,
          'subject', ts.subject,
          'grade', ts.grade,
          'section', ts.section
        ) ORDER BY ts.period, ts.grade, ts.section)
        FROM public.teacher_schedule ts
        JOIN public.teachers t ON t.id = ts.teacher_id
        WHERE ts.day = _day
      ), '[]'::jsonb),
      'substitutions', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'period', s.period,
          'grade', s.grade,
          'section', s.section,
          'subject', s.subject,
          'absent_teacher_id', s.absent_teacher_id,
          'absent_teacher', at.full_name,
          'substitute_teacher_id', s.substitute_teacher_id,
          'substitute_staff_id', s.substitute_staff_id,
          'substitute', COALESCE(tt.full_name, st.full_name)
        ) ORDER BY s.period, s.grade, s.section)
        FROM public.substitutions s
        JOIN public.teachers at ON at.id = s.absent_teacher_id
        LEFT JOIN public.teachers tt ON tt.id = s.substitute_teacher_id
        LEFT JOIN public.staff st ON st.id = s.substitute_staff_id
        WHERE s.sub_date = _date
      ), '[]'::jsonb)
    )
  END
$$;

GRANT EXECUTE ON FUNCTION public.staff_school_schedule(smallint, date) TO authenticated;

ALTER POLICY "Staff reads teacher directory" ON public.teachers USING (false);
ALTER POLICY "Staff reads school substitutions" ON public.substitutions USING (false);