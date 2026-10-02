DROP POLICY "Member reads committee members" ON public.committee_members;
CREATE OR REPLACE FUNCTION public.my_committee_codes()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(DISTINCT committee_code), '{}') FROM committee_members WHERE trim(person_name) = ANY (public.my_person_names())
$$;
GRANT EXECUTE ON FUNCTION public.my_committee_codes() TO authenticated;
CREATE POLICY "Member reads committee members" ON public.committee_members FOR SELECT TO authenticated USING (committee_code = ANY (public.my_committee_codes()));