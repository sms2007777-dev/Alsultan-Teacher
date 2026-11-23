CREATE TABLE public.attendance_import_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 attendance_date date NOT NULL,
 person_id uuid NOT NULL,
 is_staff boolean NOT NULL,
 person_name text NOT NULL,
 status text NOT NULL CHECK (status IN ('present','absent')),
 arrival_time text,
 minutes integer NOT NULL DEFAULT 0 CHECK (minutes BETWEEN 0 AND 1439),
 season text NOT NULL,
 shift_start text NOT NULL,
 source_name text NOT NULL,
 source_hash text NOT NULL,
 imported_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(attendance_date,person_id,is_staff),
 CHECK ((status='absent' AND arrival_time IS NULL AND minutes=0) OR (status='present' AND arrival_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
);
GRANT SELECT ON public.attendance_import_entries TO authenticated;
GRANT ALL ON public.attendance_import_entries TO service_role;
ALTER TABLE public.attendance_import_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY attendance_import_admin_read ON public.attendance_import_entries FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE FUNCTION public.hadouri_day_state(_date date) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 RETURN jsonb_build_object(
 'teacher_absences',COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM public.teacher_absences a WHERE absence_date=_date),'[]'::jsonb),
 'staff_absences',COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM public.staff_absences a WHERE absence_date=_date),'[]'::jsonb),
 'teacher_lateness',COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id) FROM public.teacher_lateness l WHERE late_date=_date AND kind='morning'),'[]'::jsonb),
 'staff_lateness',COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id) FROM public.staff_lateness l WHERE late_date=_date AND kind='morning'),'[]'::jsonb),
 'entries',COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM public.attendance_import_entries e WHERE attendance_date=_date),'[]'::jsonb),
 'shift',(SELECT to_jsonb(s) FROM public.attendance_settings s WHERE id=1));
END; $$;
REVOKE ALL ON FUNCTION public.hadouri_day_state(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hadouri_day_state(date) TO authenticated;

CREATE FUNCTION public.import_hadouri_day(_date date,_rows jsonb,_expected jsonb,_source_name text,_source_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.attendance_settings%ROWTYPE; r jsonb; pid uuid; st boolean; nm text; status_value text; arrival text; season_value text; start_value text; mins integer; prior public.attendance_import_entries%ROWTYPE; added_abs integer:=0; added_late integer:=0; added_entries integer:=0; n integer;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 IF _date IS NULL OR _date > (now() AT TIME ZONE 'Asia/Riyadh')::date THEN RAISE EXCEPTION 'تاريخ الكشف غير صالح أو لم يحن بعد'; END IF;
 IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'بيانات الكشف غير صالحة'; END IF;
 IF length(_source_name) NOT BETWEEN 1 AND 250 OR _source_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'مصدر الكشف غير صالح'; END IF;
 LOCK TABLE public.teacher_absences,public.staff_absences,public.teacher_lateness,public.staff_lateness,public.attendance_import_entries,public.attendance_settings,public.teachers,public.staff IN SHARE ROW EXCLUSIVE MODE;
 IF public.hadouri_day_state(_date) IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغير سجل اليوم أو إعدادات الدوام؛ أعد المراجعة قبل الحفظ'; END IF;
 SELECT * INTO s FROM public.attendance_settings WHERE id=1;
 IF NOT FOUND THEN RAISE EXCEPTION 'احفظ إعدادات بداية الدوام أولًا'; END IF;
 season_value:=s.active_season;
 IF s.summer_from IS NOT NULL AND s.winter_from IS NOT NULL THEN
  IF s.summer_from < s.winter_from THEN season_value:=CASE WHEN _date>=s.summer_from AND _date<s.winter_from THEN 'summer' ELSE 'winter' END;
  ELSE season_value:=CASE WHEN _date>=s.winter_from AND _date<s.summer_from THEN 'winter' ELSE 'summer' END; END IF;
 END IF;
 start_value:=CASE WHEN season_value='summer' THEN s.summer_start ELSE s.winter_start END;
 IF start_value !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'بداية الدوام غير صالحة'; END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(_rows)) <> (SELECT count(DISTINCT (value->>'person_id') || ':' || (value->>'is_staff')) FROM jsonb_array_elements(_rows)) THEN RAISE EXCEPTION 'يوجد منسوب مكرر في الكشف'; END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(_rows) LOOP
  pid:=(r->>'person_id')::uuid; st:=(r->>'is_staff')::boolean; status_value:=r->>'status'; arrival:=NULLIF(r->>'arrival_time','');
  IF pid IS NULL OR st IS NULL OR status_value IS NULL OR status_value NOT IN ('present','absent') THEN RAISE EXCEPTION 'سطر غير صالح'; END IF;
  IF st THEN SELECT full_name INTO nm FROM public.staff WHERE id=pid AND is_active=true;
  ELSE SELECT full_name INTO nm FROM public.teachers WHERE id=pid; END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'منسوب غير موجود؛ أعد مطابقة الأسماء'; END IF;
  IF status_value='present' AND (arrival IS NULL OR arrival !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') THEN RAISE EXCEPTION 'وقت الحضور غير صالح'; END IF;
  IF status_value='absent' AND arrival IS NOT NULL THEN RAISE EXCEPTION 'غياب مع وقت حضور؛ راجع السطر'; END IF;
  mins:=CASE WHEN status_value='present' THEN GREATEST(0,(split_part(arrival,':',1)::integer*60+split_part(arrival,':',2)::integer)-(split_part(start_value,':',1)::integer*60+split_part(start_value,':',2)::integer)) ELSE 0 END;
  SELECT * INTO prior FROM public.attendance_import_entries WHERE attendance_date=_date AND person_id=pid AND is_staff=st;
  IF FOUND AND (prior.status IS DISTINCT FROM status_value OR prior.arrival_time IS DISTINCT FROM arrival OR prior.minutes IS DISTINCT FROM mins) THEN RAISE EXCEPTION 'تعارض مع كشف محفوظ؛ استبعد السطر أو راجعه دون تغيير السابق'; END IF;
  IF st THEN
   IF status_value='present' AND EXISTS(SELECT 1 FROM public.staff_absences WHERE teacher_id=pid AND absence_date=_date) THEN RAISE EXCEPTION 'تعارض حضور مع غياب محفوظ'; END IF;
   IF status_value='absent' AND EXISTS(SELECT 1 FROM public.staff_lateness WHERE teacher_id=pid AND late_date=_date AND kind='morning') THEN RAISE EXCEPTION 'تعارض غياب مع تأخر محفوظ'; END IF;
   IF status_value='present' AND ((SELECT count(*) FROM public.staff_lateness WHERE teacher_id=pid AND late_date=_date AND kind='morning')>1 OR EXISTS(SELECT 1 FROM public.staff_lateness WHERE teacher_id=pid AND late_date=_date AND kind='morning' AND (minutes<>mins OR (event_time IS NOT NULL AND left(event_time,5)<>arrival)))) THEN RAISE EXCEPTION 'تعارض دقائق أو توقيت مع التأخر المحفوظ'; END IF;
   IF status_value='absent' AND NOT EXISTS(SELECT 1 FROM public.staff_absences WHERE teacher_id=pid AND absence_date=_date) THEN INSERT INTO public.staff_absences(teacher_id,absence_date) VALUES(pid,_date); added_abs:=added_abs+1; END IF;
   IF status_value='present' AND mins>0 AND NOT EXISTS(SELECT 1 FROM public.staff_lateness WHERE teacher_id=pid AND late_date=_date AND kind='morning') THEN INSERT INTO public.staff_lateness(teacher_id,late_date,kind,minutes,event_time,season,shift_time,note) VALUES(pid,_date,'morning',mins,arrival,season_value,start_value,'كشف حضوري: '||_source_name); added_late:=added_late+1; END IF;
  ELSE
   IF status_value='present' AND EXISTS(SELECT 1 FROM public.teacher_absences WHERE teacher_id=pid AND absence_date=_date) THEN RAISE EXCEPTION 'تعارض حضور مع غياب محفوظ'; END IF;
   IF status_value='absent' AND EXISTS(SELECT 1 FROM public.teacher_lateness WHERE teacher_id=pid AND late_date=_date AND kind='morning') THEN RAISE EXCEPTION 'تعارض غياب مع تأخر محفوظ'; END IF;
   IF status_value='present' AND ((SELECT count(*) FROM public.teacher_lateness WHERE teacher_id=pid AND late_date=_date AND kind='morning')>1 OR EXISTS(SELECT 1 FROM public.teacher_lateness WHERE teacher_id=pid AND late_date=_date AND kind='morning' AND (minutes<>mins OR (event_time IS NOT NULL AND left(event_time,5)<>arrival)))) THEN RAISE EXCEPTION 'تعارض دقائق أو توقيت مع التأخر المحفوظ'; END IF;
   IF status_value='absent' AND NOT EXISTS(SELECT 1 FROM public.teacher_absences WHERE teacher_id=pid AND absence_date=_date) THEN INSERT INTO public.teacher_absences(teacher_id,absence_date) VALUES(pid,_date); added_abs:=added_abs+1; END IF;
   IF status_value='present' AND mins>0 AND NOT EXISTS(SELECT 1 FROM public.teacher_lateness WHERE teacher_id=pid AND late_date=_date AND kind='morning') THEN INSERT INTO public.teacher_lateness(teacher_id,late_date,kind,minutes,event_time,season,shift_time,note) VALUES(pid,_date,'morning',mins,arrival,season_value,start_value,'كشف حضوري: '||_source_name); added_late:=added_late+1; END IF;
  END IF;
  INSERT INTO public.attendance_import_entries(attendance_date,person_id,is_staff,person_name,status,arrival_time,minutes,season,shift_start,source_name,source_hash,imported_by) VALUES(_date,pid,st,nm,status_value,arrival,mins,season_value,start_value,_source_name,_source_hash,auth.uid()) ON CONFLICT(attendance_date,person_id,is_staff) DO NOTHING;
  GET DIAGNOSTICS n=ROW_COUNT; added_entries:=added_entries+n;
 END LOOP;
 RETURN jsonb_build_object('absences',added_abs,'lates',added_late,'entries',added_entries);
END; $$;
REVOKE ALL ON FUNCTION public.import_hadouri_day(date,jsonb,jsonb,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.import_hadouri_day(date,jsonb,jsonb,text,text) TO authenticated;