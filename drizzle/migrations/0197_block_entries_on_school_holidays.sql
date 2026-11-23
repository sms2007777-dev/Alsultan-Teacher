CREATE OR REPLACE FUNCTION public.school_day_off_label(_d date) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT COALESCE(NULLIF(x->>'label',''),'إجازة') FROM school_calendar c, jsonb_array_elements(c.holidays) x
      WHERE c.id = 1 AND x ? 'end' AND _d BETWEEN (x->>'start')::date AND (x->>'end')::date LIMIT 1),
    CASE WHEN extract(dow FROM _d) IN (5,6) THEN 'عطلة نهاية الأسبوع' END)
$$;

CREATE OR REPLACE FUNCTION public.block_school_day_off() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _d date; _old date; _label text;
BEGIN
  _d := (to_jsonb(NEW) ->> TG_ARGV[0])::date;
  IF TG_OP = 'UPDATE' THEN
    _old := (to_jsonb(OLD) ->> TG_ARGV[0])::date;
    IF _old IS NOT DISTINCT FROM _d THEN RETURN NEW; END IF;
  END IF;
  _label := public.school_day_off_label(_d);
  IF _label IS NOT NULL THEN
    RAISE EXCEPTION 'لا يمكن الإدخال في يوم إجازة (%): %', _label, _d USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT * FROM (VALUES ('duty_roster','duty_date'),('duty_reports','duty_date'),('substitutions','sub_date'),('morning_assembly','assembly_date'),('staff_assembly','assembly_date'),('period_followups','followup_date'),('teacher_lateness','late_date'),('staff_lateness','late_date'),('teacher_absences','absence_date'),('staff_absences','absence_date')) v(t,c) LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS block_day_off ON public.%I', r.t);
    EXECUTE format('CREATE TRIGGER block_day_off BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.block_school_day_off(%L)', r.t, r.c);
  END LOOP;
END $$;