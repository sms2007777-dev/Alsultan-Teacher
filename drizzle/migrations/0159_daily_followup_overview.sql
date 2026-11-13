CREATE OR REPLACE FUNCTION public.can_view_daily_followup()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM staff s WHERE s.user_id = auth.uid() AND s.is_active IS NOT FALSE AND s.position ILIKE '%وكيل%')
    OR EXISTS (SELECT 1 FROM unnest(public.my_assignment_titles()) t WHERE t ILIKE '%وكيل%')
  )
$$;
REVOKE ALL ON FUNCTION public.can_view_daily_followup() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_view_daily_followup() TO authenticated;

CREATE OR REPLACE FUNCTION public.daily_followup_overview(_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _dow int := extract(dow FROM _date)::int;
BEGIN
  IF NOT public.can_view_daily_followup() THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'absences', COALESCE((SELECT jsonb_agg(x ORDER BY x->>'name') FROM (
        SELECT jsonb_build_object('name', t.full_name, 'kind', 'teacher', 'excused', a.excused, 'note', a.excuse_note) x
          FROM teacher_absences a JOIN teachers t ON t.id = a.teacher_id WHERE a.absence_date = _date
        UNION ALL
        SELECT jsonb_build_object('name', s.full_name, 'kind', 'staff', 'excused', a.excused, 'note', a.excuse_note)
          FROM staff_absences a JOIN staff s ON s.id = a.teacher_id WHERE a.absence_date = _date) q), '[]'::jsonb),
    'lateness', COALESCE((SELECT jsonb_agg(x ORDER BY x->>'name') FROM (
        SELECT jsonb_build_object('name', t.full_name, 'kind', l.kind, 'minutes', l.minutes, 'excused', l.excused) x
          FROM teacher_lateness l JOIN teachers t ON t.id = l.teacher_id WHERE l.late_date = _date
        UNION ALL
        SELECT jsonb_build_object('name', s.full_name, 'kind', l.kind, 'minutes', l.minutes, 'excused', l.excused)
          FROM staff_lateness l JOIN staff s ON s.id = l.teacher_id WHERE l.late_date = _date) q), '[]'::jsonb),
    'substitutions', CASE WHEN _dow > 4 THEN '[]'::jsonb ELSE COALESCE((
      SELECT jsonb_agg(jsonb_build_object('period', ts.period, 'teacher', t.full_name, 'grade', ts.grade, 'section', ts.section, 'subject', ts.subject,
          'substitute', (SELECT COALESCE(tt.full_name, st.full_name) FROM substitutions sb LEFT JOIN teachers tt ON tt.id = sb.substitute_teacher_id LEFT JOIN staff st ON st.id = sb.substitute_staff_id
                          WHERE sb.sub_date = _date AND sb.absent_teacher_id = ts.teacher_id AND sb.period = ts.period LIMIT 1))
        ORDER BY ts.period, t.full_name)
      FROM teacher_absences a JOIN teacher_schedule ts ON ts.teacher_id = a.teacher_id AND ts.day = _dow JOIN teachers t ON t.id = a.teacher_id
      WHERE a.absence_date = _date AND NOT EXISTS (SELECT 1 FROM substitution_exclusions e WHERE e.absent_teacher_id = a.teacher_id AND e.exclusion_date = _date AND e.period = ts.period)
    ), '[]'::jsonb) END,
    'circulars', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'date', c.circular_date, 'total', r.total, 'signed', r.signed, 'pending', r.pending) ORDER BY c.circular_date DESC)
      FROM circulars c CROSS JOIN LATERAL (
        SELECT count(*) total,
               count(*) FILTER (WHERE EXISTS (SELECT 1 FROM circular_events e WHERE e.circular_id = c.id AND e.user_id = cr.user_id AND e.event = 'signed')) signed,
               COALESCE(jsonb_agg(cr.person_name ORDER BY cr.person_name) FILTER (WHERE NOT EXISTS (SELECT 1 FROM circular_events e WHERE e.circular_id = c.id AND e.user_id = cr.user_id AND e.event = 'signed')), '[]'::jsonb) pending
        FROM circular_recipients cr WHERE cr.circular_id = c.id) r
      WHERE c.circular_date >= _date - 60 AND r.total > r.signed), '[]'::jsonb),
    'overdue_plan_items', COALESCE((SELECT jsonb_agg(jsonb_build_object('plan', p.title, 'text', i->>'text', 'due', i->>'due', 'owner', i->>'owner') ORDER BY i->>'due')
      FROM school_plans p CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p.items) = 'array' THEN p.items ELSE '[]'::jsonb END) i
      WHERE COALESCE(i->>'status', '') <> 'done' AND (i->>'due') ~ '^\d{4}-\d{2}-\d{2}$' AND (i->>'due')::date < _date), '[]'::jsonb),
    'open_actions', COALESCE((SELECT jsonb_agg(jsonb_build_object('teacher', t.full_name, 'title', COALESCE(NULLIF(n.title, ''), n.details), 'due', n.due_date, 'kind', n.kind) ORDER BY n.due_date NULLS LAST)
      FROM teacher_performance_notes n JOIN teachers t ON t.id = n.teacher_id
      WHERE n.kind IN ('action', 'plan') AND n.status = 'open'), '[]'::jsonb)
  );
END $$;
REVOKE ALL ON FUNCTION public.daily_followup_overview(date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.daily_followup_overview(date) TO authenticated;