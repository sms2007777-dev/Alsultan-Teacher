CREATE OR REPLACE FUNCTION public.tt_copy_year_extra() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF NEW.source_year_id IS NOT NULL THEN
  SELECT school_name, principal_name, logo_url, semester, school_type, stage_label, week_days, max_class_daily INTO NEW.school_name, NEW.principal_name, NEW.logo_url, NEW.semester, NEW.school_type, NEW.stage_label, NEW.week_days, NEW.max_class_daily FROM tt_academic_years WHERE id = NEW.source_year_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER tt_copy_year_extra BEFORE INSERT ON public.tt_academic_years FOR EACH ROW EXECUTE FUNCTION public.tt_copy_year_extra();
CREATE OR REPLACE FUNCTION public.tt_copy_year_periods() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN RETURN NEW; END $$;
DO $$ DECLARE src text; BEGIN
 SELECT pg_get_functiondef('public.tt_copy_year(uuid,text)'::regprocedure) INTO src;
 src := replace(src, 'INSERT INTO tt_periods(year_id,period_no,start_time,end_time) SELECT y,period_no,start_time,end_time FROM tt_periods WHERE year_id=_src;', 'INSERT INTO tt_periods(year_id,period_no,start_time,end_time,name,kind,sort,stage_id) SELECT y,period_no,start_time,end_time,name,kind,sort,(SELECT n FROM tt_map WHERE o=p.stage_id) FROM tt_periods p WHERE year_id=_src;');
 src := replace(src, 'INSERT INTO tt_days(year_id,day_index,name,active)', 'INSERT INTO tt_days(year_id,day_index,name,active)');
 EXECUTE src;
END $$;
DROP FUNCTION public.tt_copy_year_periods();