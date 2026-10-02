CREATE OR REPLACE FUNCTION public.my_visit_plan_ids()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(DISTINCT e.plan_id), '{}'::uuid[])
  FROM class_visit_plan_entries e JOIN class_visit_plans p ON p.id = e.plan_id
  WHERE e.teacher_id = public.my_teacher_id() AND p.is_approved
$$;
REVOKE ALL ON FUNCTION public.my_visit_plan_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_visit_plan_ids() TO authenticated;

CREATE POLICY "Teacher reads own approved plan entries" ON public.class_visit_plan_entries FOR SELECT TO authenticated
  USING (teacher_id = public.my_teacher_id() AND plan_id = ANY(public.my_visit_plan_ids()));
CREATE POLICY "Teacher reads own approved plans" ON public.class_visit_plans FOR SELECT TO authenticated
  USING (id = ANY(public.my_visit_plan_ids()));
CREATE POLICY "Teacher reads own visits" ON public.class_visits FOR SELECT TO authenticated
  USING (teacher_id = public.my_teacher_id());

CREATE OR REPLACE FUNCTION public.recognition_log()
RETURNS TABLE(id uuid, rec_date date, reason text, kind text, notes text, teacher_name text, is_mine boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id, r.rec_date, r.reason, r.kind, r.notes, t.full_name, (r.teacher_id = public.my_teacher_id())
  FROM recognitions r JOIN teachers t ON t.id = r.teacher_id
  WHERE public.has_role(auth.uid(), 'teacher') OR public.has_role(auth.uid(), 'staff') OR public.has_role(auth.uid(), 'admin')
  ORDER BY r.rec_date DESC
$$;
REVOKE ALL ON FUNCTION public.recognition_log() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recognition_log() TO authenticated;