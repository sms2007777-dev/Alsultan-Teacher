CREATE OR REPLACE FUNCTION public.my_plan_categories()
RETURNS text[]
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT COALESCE(array_agg(DISTINCT c), '{}'::text[]) FROM (
    SELECT unnest(ARRAY[
      CASE WHEN s.position LIKE '%مدير%' THEN 'principal' END,
      CASE WHEN s.position LIKE '%مدير%' THEN 'operational' END,
      CASE WHEN s.position LIKE '%وكيل%' AND s.position NOT LIKE '%الطلاب%' AND s.position NOT LIKE '%المدرسية%' THEN 'academic' END,
      CASE WHEN s.position LIKE '%وكيل%' THEN 'operational' END,
      CASE WHEN s.position LIKE '%وكيل%' AND s.position NOT LIKE '%التعليمية%' AND s.position NOT LIKE '%المدرسية%' THEN 'students' END,
      CASE WHEN s.position LIKE '%موجه%' AND s.position NOT LIKE '%صحي%' THEN 'counselor' END,
      CASE WHEN s.position LIKE '%رائد%' THEN 'activity' END,
      CASE WHEN s.position LIKE '%صحي%' THEN 'health' END,
      CASE WHEN s.position LIKE '%أمن%' OR s.position LIKE '%سلامة%' THEN 'safety' END
    ]) AS c
    FROM public.staff s
    WHERE s.user_id = auth.uid() AND auth.uid() IS NOT NULL AND s.is_active
  ) x WHERE c IS NOT NULL
$function$;
GRANT EXECUTE ON FUNCTION public.my_plan_categories() TO authenticated;