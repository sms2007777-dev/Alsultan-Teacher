CREATE OR REPLACE FUNCTION public.my_person_names()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(DISTINCT trim(n)), '{}') FROM (
    SELECT full_name AS n FROM teachers WHERE user_id = auth.uid()
    UNION SELECT full_name FROM staff WHERE user_id = auth.uid()
  ) x WHERE auth.uid() IS NOT NULL
$$;
GRANT EXECUTE ON FUNCTION public.my_person_names() TO authenticated;

CREATE POLICY "User reads own assignments" ON public.assignments FOR SELECT TO authenticated USING (trim(person_name) = ANY (public.my_person_names()));
CREATE POLICY "User reads own committee rows" ON public.committee_members FOR SELECT TO authenticated USING (trim(person_name) = ANY (public.my_person_names()));
CREATE POLICY "Member reads committee members" ON public.committee_members FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.committee_members m WHERE m.committee_code = committee_members.committee_code AND trim(m.person_name) = ANY (public.my_person_names())));
CREATE POLICY "Signed in reads custom committees" ON public.custom_committees FOR SELECT TO authenticated USING (true);
CREATE POLICY "Signed in reads school profile" ON public.school_profile FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff read periods" ON public.school_periods FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'staff'));
CREATE POLICY "Staff reads own substitutions" ON public.substitutions FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.staff s WHERE s.id = substitutions.substitute_staff_id AND s.user_id = auth.uid()));