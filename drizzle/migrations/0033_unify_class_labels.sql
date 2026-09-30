CREATE OR REPLACE FUNCTION public.permission_directory()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH src AS (
    SELECT grade, section FROM teacher_schedule UNION SELECT grade, section FROM teacher_assignments
  ), normed AS (
    SELECT
      regexp_replace(trim(regexp_replace(grade, '(ال)?ابتدائي', '', 'g')), '^ال', '') AS g,
      CASE trim(section)
        WHEN 'أ' THEN '١' WHEN 'ا' THEN '١'
        WHEN 'ب' THEN '٢' WHEN 'ج' THEN '٣' WHEN 'د' THEN '٤'
        WHEN 'ه' THEN '٥' WHEN 'هـ' THEN '٥'
        WHEN 'و' THEN '٦' WHEN 'ز' THEN '٧' WHEN 'ح' THEN '٨'
        WHEN 'ط' THEN '٩' WHEN 'ي' THEN '١٠' WHEN 'ى' THEN '١٠'
        ELSE translate(trim(section), '0123456789', '٠١٢٣٤٥٦٧٨٩')
      END AS s
    FROM src WHERE trim(section) <> ''
  ), d AS (
    SELECT DISTINCT g, s FROM normed WHERE g <> '' AND s <> ''
  ), labels AS (
    SELECT g || ' ' || s AS lbl,
      COALESCE(array_position(ARRAY['أول','ثاني','ثالث','رابع','خامس','سادس'], g), 99) AS go,
      (CASE WHEN s ~ '^[٠-٩]+$' THEN (translate(s, '٠١٢٣٤٥٦٧٨٩', '0123456789'))::int ELSE 99 END) AS num,
      s
    FROM d
  )
  SELECT CASE WHEN auth.uid() IS NULL OR NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'teacher') OR has_role(auth.uid(),'staff')) THEN '{}'::jsonb ELSE jsonb_build_object(
    'people', COALESCE((SELECT jsonb_agg(x.full_name ORDER BY x.full_name) FROM (SELECT full_name FROM teachers UNION SELECT full_name FROM staff WHERE is_active) x), '[]'::jsonb),
    'classes', COALESCE((SELECT to_jsonb(string_to_array(string_agg(lbl, E'\n' ORDER BY go, num, lbl), E'\n')) FROM labels), '[]'::jsonb)
  ) END
$function$;