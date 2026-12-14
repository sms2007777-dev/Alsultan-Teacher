DO $$
DECLARE definition text; before_text text; after_text text; table_name text;
BEGIN
 SELECT pg_get_functiondef('public.correct_hadouri_record(date,uuid,boolean,text,text,boolean,text,jsonb,text)'::regprocedure) INTO definition;
 FOREACH table_name IN ARRAY ARRAY['teacher_lateness','staff_lateness'] LOOP
  before_text := 'INSERT INTO public.' || table_name || '(teacher_id,late_date,minutes,event_time,season,shift_time,excused) VALUES(_person_id,_date,mins,arrival_value,season_value,start_value,_excused)';
  after_text := 'INSERT INTO public.' || table_name || '(teacher_id,late_date,kind,minutes,event_time,season,shift_time,excused) VALUES(_person_id,_date,''morning'',mins,arrival_value,season_value,start_value,_excused)';
  IF strpos(definition,before_text)=0 THEN RAISE EXCEPTION 'Expected correction insert not found for %',table_name; END IF;
  definition := replace(definition,before_text,after_text);
 END LOOP;
 EXECUTE definition;
END $$;