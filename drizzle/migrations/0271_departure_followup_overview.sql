CREATE OR REPLACE FUNCTION public.departure_followup(_date date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE d date; r jsonb;
BEGIN
  IF NOT public.can_view_daily_followup() THEN RETURN NULL; END IF;
  SELECT max(attendance_date) INTO d FROM attendance_import_entries WHERE attendance_date < _date AND departure_time IS NOT NULL;
  IF d IS NULL THEN RETURN jsonb_build_object('date', NULL, 'missing', '[]'::jsonb, 'invalid', '[]'::jsonb); END IF;
  WITH p AS (
    SELECT person_id, is_staff, min(person_name) AS name,
           min(arrival_time) FILTER (WHERE status = 'present' AND arrival_time ~ '^\d{2}:\d{2}') AS arrival,
           min(departure_time) FILTER (WHERE departure_time ~ '^\d{2}:\d{2}') AS dep,
           bool_or(departure_time IS NOT NULL) AS has_dep,
           max(departure_date) FILTER (WHERE departure_time IS NOT NULL) AS dep_date
    FROM attendance_import_entries WHERE attendance_date = d
    GROUP BY person_id, is_staff HAVING bool_or(status = 'present')
  )
  SELECT jsonb_build_object(
    'date', d,
    'missing', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', name, 'staff', is_staff) ORDER BY name) FROM p WHERE NOT has_dep), '[]'::jsonb),
    'invalid', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', name, 'staff', is_staff, 'time', left(dep, 5)) ORDER BY name) FROM p
        WHERE has_dep AND dep IS NOT NULL AND arrival IS NOT NULL AND (dep_date IS NULL OR dep_date <= d)
          AND left(dep, 5)::time < left(arrival, 5)::time + interval '30 minutes'), '[]'::jsonb)
  ) INTO r;
  RETURN r;
END
$function$;
REVOKE ALL ON FUNCTION public.departure_followup(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.departure_followup(date) TO authenticated, service_role;