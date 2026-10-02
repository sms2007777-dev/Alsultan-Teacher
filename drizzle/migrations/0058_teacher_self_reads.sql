CREATE OR REPLACE FUNCTION public.my_teacher_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM teachers WHERE user_id = auth.uid() LIMIT 1
$$;
GRANT EXECUTE ON FUNCTION public.my_teacher_id() TO authenticated;

DROP POLICY IF EXISTS "authenticated can read madrasati records" ON public.madrasati_records;
CREATE POLICY "Teacher reads own madrasati records" ON public.madrasati_records FOR SELECT TO authenticated USING (teacher_id = public.my_teacher_id());
CREATE POLICY "Teacher reads own madrasati rows" ON public.madrasati_report_rows FOR SELECT TO authenticated USING (teacher_id = public.my_teacher_id());
CREATE POLICY "Teacher reads own work records" ON public.teacher_work_records FOR SELECT TO authenticated USING (teacher_id = public.my_teacher_id());
CREATE POLICY "Signed in reads work settings" ON public.teacher_work_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "Signed in reads pd plan" ON public.pd_plan_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Teacher reads own plc" ON public.plc_meetings FOR SELECT TO authenticated USING (leader_id = public.my_teacher_id() OR public.my_teacher_id() = ANY (member_ids));
CREATE POLICY "Teacher reads own pd programs" ON public.pd_programs FOR SELECT TO authenticated USING (teacher_id = public.my_teacher_id());
CREATE POLICY "Teacher reads own pd analysis" ON public.pd_program_analyses FOR SELECT TO authenticated USING (teacher_id = public.my_teacher_id());

CREATE OR REPLACE FUNCTION public.substitution_fairness(_from date, _to date)
RETURNS TABLE(name text, cnt bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(t.full_name, s.full_name) AS name, count(*) AS cnt
  FROM substitutions x
  LEFT JOIN teachers t ON t.id = x.substitute_teacher_id
  LEFT JOIN staff s ON s.id = x.substitute_staff_id
  WHERE auth.uid() IS NOT NULL AND (x.substitute_teacher_id IS NOT NULL OR x.substitute_staff_id IS NOT NULL)
    AND x.sub_date BETWEEN _from AND _to
  GROUP BY 1 ORDER BY 2 DESC, 1
$$;
GRANT EXECUTE ON FUNCTION public.substitution_fairness(date, date) TO authenticated;