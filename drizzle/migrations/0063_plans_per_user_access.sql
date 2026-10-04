CREATE OR REPLACE FUNCTION public.my_plan_categories()
RETURNS text[]
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(array_agg(DISTINCT c), '{}'::text[]) FROM (
    SELECT unnest(ARRAY[
      CASE WHEN s.position LIKE '%مدير%' THEN 'principal' END,
      CASE WHEN s.position LIKE '%وكيل%' AND s.position NOT LIKE '%الطلاب%' AND s.position NOT LIKE '%المدرسية%' THEN 'academic' END,
      CASE WHEN s.position LIKE '%وكيل%' AND s.position NOT LIKE '%التعليمية%' AND s.position NOT LIKE '%المدرسية%' THEN 'students' END,
      CASE WHEN s.position LIKE '%موجه%' AND s.position NOT LIKE '%صحي%' THEN 'counselor' END,
      CASE WHEN s.position LIKE '%رائد%' THEN 'activity' END,
      CASE WHEN s.position LIKE '%صحي%' THEN 'health' END,
      CASE WHEN s.position LIKE '%أمن%' OR s.position LIKE '%سلامة%' THEN 'safety' END
    ]) AS c
    FROM public.staff s
    WHERE s.user_id = auth.uid() AND auth.uid() IS NOT NULL AND s.is_active
  ) x WHERE c IS NOT NULL
$$;
GRANT EXECUTE ON FUNCTION public.my_plan_categories() TO authenticated;

CREATE POLICY "Staff read own category plans" ON public.school_plans FOR SELECT TO authenticated
  USING (category = ANY (public.my_plan_categories()));
CREATE POLICY "Staff add own category plans" ON public.school_plans FOR INSERT TO authenticated
  WITH CHECK (category = ANY (public.my_plan_categories()));
CREATE POLICY "Staff update own category plans" ON public.school_plans FOR UPDATE TO authenticated
  USING (category = ANY (public.my_plan_categories()))
  WITH CHECK (category = ANY (public.my_plan_categories()));

CREATE OR REPLACE FUNCTION public.can_access_plan_file(_name text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.school_plans p
    WHERE p.id::text = split_part(_name, '/', 1) AND p.category = ANY (public.my_plan_categories())
  )
$$;
GRANT EXECUTE ON FUNCTION public.can_access_plan_file(text) TO authenticated;

CREATE POLICY "Staff read own plan files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'school-plans' AND public.can_access_plan_file(name));
CREATE POLICY "Staff upload own plan files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'school-plans' AND public.can_access_plan_file(name));
CREATE POLICY "Staff update own plan files" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'school-plans' AND public.can_access_plan_file(name));
CREATE POLICY "Staff delete own plan files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'school-plans' AND public.can_access_plan_file(name));