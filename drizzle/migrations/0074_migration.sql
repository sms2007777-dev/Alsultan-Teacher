CREATE OR REPLACE FUNCTION public.my_followup_codes()
 RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT COALESCE(array_agg(DISTINCT r.code), '{}') FROM admin_followup_roles r
  WHERE auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM unnest(regexp_split_to_array(r.person_name, '[،,]')) n
    WHERE trim(n) <> '' AND trim(n) = ANY(public.my_person_names()))
$$;