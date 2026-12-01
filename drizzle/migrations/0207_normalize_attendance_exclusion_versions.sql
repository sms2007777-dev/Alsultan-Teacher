DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.save_attendance_exclusion(uuid,boolean,text,boolean,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF COALESCE(prior,'''') IS DISTINCT FROM _expected THEN','IF (NULLIF(prior,'''')::timestamptz) IS DISTINCT FROM (NULLIF(_expected,'''')::timestamptz) THEN');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.correct_hadouri_record(date,uuid,boolean,text,text,boolean,text,jsonb,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF _status IS NULL OR','IF public.attendance_person_excluded(_person_id,_is_staff,_date) THEN RAISE EXCEPTION ''المنسوب مستبعد من سجل الدوام''; END IF; IF _status IS NULL OR');
 EXECUTE definition;
END $$;