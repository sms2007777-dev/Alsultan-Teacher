CREATE OR REPLACE FUNCTION public.my_staff_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM staff WHERE user_id = auth.uid() LIMIT 1
$$;
GRANT EXECUTE ON FUNCTION public.my_staff_id() TO authenticated;
CREATE POLICY "Staff reads own absences" ON public.staff_absences FOR SELECT TO authenticated USING (teacher_id = public.my_staff_id());
CREATE POLICY "Person reads own accountability" ON public.accountability_records FOR SELECT TO authenticated USING ((is_staff = false AND person_id = public.my_teacher_id()) OR (is_staff = true AND person_id = public.my_staff_id()));