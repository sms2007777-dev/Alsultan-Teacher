CREATE OR REPLACE FUNCTION public.my_followup_codes() RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(code), '{}') FROM admin_followup_roles
  WHERE auth.uid() IS NOT NULL AND trim(person_name) <> '' AND trim(person_name) = ANY(public.my_person_names())
$$;
GRANT EXECUTE ON FUNCTION public.my_followup_codes() TO authenticated;
GRANT SELECT ON public.admin_followup_roles, public.admin_followup_marks TO authenticated;
CREATE POLICY "Owner reads own followup role" ON public.admin_followup_roles FOR SELECT TO authenticated USING (code = ANY(public.my_followup_codes()));
CREATE POLICY "Owner reads own followup marks" ON public.admin_followup_marks FOR SELECT TO authenticated USING (role_code = ANY(public.my_followup_codes()));