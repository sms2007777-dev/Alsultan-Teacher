ALTER TABLE public.attendance_import_entries ADD COLUMN departure_corrected_at timestamptz;
COMMENT ON COLUMN public.attendance_import_entries.departure_corrected_at IS 'Manual departure correction: retains the read-day marker even when all departures are cleared.';
CREATE OR REPLACE FUNCTION public.correct_hadouri_departure(_date date, _person_id uuid, _is_staff boolean, _mode text, _expected jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE nid text; tids uuid[]; sids uuid[]; dep text; n integer;
BEGIN
 IF public.has_role(auth.uid(),'admin') IS DISTINCT FROM true THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 IF _date IS NULL OR _date > (now() AT TIME ZONE 'Asia/Riyadh')::date THEN RAISE EXCEPTION 'تاريخ غير صالح'; END IF;
 IF _mode IS NULL OR _mode NOT IN ('next','missing') OR _is_staff IS NULL OR _person_id IS NULL THEN RAISE EXCEPTION 'اختر تصحيح الانصراف'; END IF;
 IF public.school_day_off_label(_date) IS NOT NULL THEN RAISE EXCEPTION 'لا يمكن تعديل الدوام في يوم إجازة'; END IF;
 IF public.attendance_person_excluded(_person_id,_is_staff,_date) THEN RAISE EXCEPTION 'المنسوب مستبعد من سجل الدوام'; END IF;
 LOCK TABLE public.teacher_absences,public.staff_absences,public.teacher_lateness,public.staff_lateness,public.attendance_import_entries,public.attendance_settings,public.teachers,public.staff IN SHARE ROW EXCLUSIVE MODE;
 IF public.hadouri_day_state(_date) IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغير سجل اليوم؛ حدّث السجل قبل التعديل'; END IF;
 IF _is_staff THEN SELECT national_id INTO nid FROM public.staff WHERE id=_person_id AND is_active; ELSE SELECT national_id INTO nid FROM public.teachers WHERE id=_person_id; END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'المنسوب غير موجود'; END IF;
 SELECT COALESCE(array_agg(id),'{}'::uuid[]) INTO tids FROM public.teachers WHERE (NOT _is_staff AND id=_person_id) OR (NULLIF(btrim(nid),'') IS NOT NULL AND btrim(national_id)=btrim(nid));
 SELECT COALESCE(array_agg(id),'{}'::uuid[]) INTO sids FROM public.staff WHERE (_is_staff AND id=_person_id) OR (NULLIF(btrim(nid),'') IS NOT NULL AND btrim(national_id)=btrim(nid));
 IF cardinality(tids)>1 OR cardinality(sids)>1 OR (_is_staff AND cardinality(tids)>0) THEN RAISE EXCEPTION 'هوية مكررة؛ استخدم السجل الموحد'; END IF;
 SELECT count(*), min(departure_time) INTO n,dep FROM public.attendance_import_entries WHERE attendance_date=_date AND ((NOT is_staff AND person_id=ANY(tids)) OR (is_staff AND person_id=ANY(sids)));
 IF n=0 THEN RAISE EXCEPTION 'لا يوجد سجل محفوظ لهذا المنسوب في اليوم المحدد'; END IF;
 IF _mode='next' THEN
  IF dep IS NULL OR dep !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'لا يوجد وقت انصراف محفوظ لتحويله لليوم التالي'; END IF;
  IF (SELECT count(DISTINCT departure_time) FROM public.attendance_import_entries WHERE attendance_date=_date AND ((NOT is_staff AND person_id=ANY(tids)) OR (is_staff AND person_id=ANY(sids))))>1 THEN RAISE EXCEPTION 'توجد أوقات انصراف متعارضة؛ راجع السجل'; END IF;
 END IF;
 UPDATE public.attendance_import_entries SET
  departure_time=CASE WHEN _mode='missing' THEN NULL ELSE departure_time END,
  departure_date=CASE WHEN _mode='missing' OR departure_time IS NULL THEN NULL ELSE _date+1 END,
  departure_corrected_at=now()
 WHERE attendance_date=_date AND ((NOT is_staff AND person_id=ANY(tids)) OR (is_staff AND person_id=ANY(sids)));
 RETURN public.hadouri_day_state(_date);
END $$;
REVOKE ALL ON FUNCTION public.correct_hadouri_departure(date,uuid,boolean,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.correct_hadouri_departure(date,uuid,boolean,text,jsonb) TO authenticated;
-- Preserve manually reviewed days for the dashboard when the last departure is cleared.
CREATE OR REPLACE FUNCTION public.departure_followup(_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE d date; r jsonb;
BEGIN
 IF NOT public.can_view_daily_followup() THEN RETURN NULL; END IF;
 SELECT max(attendance_date) INTO d FROM attendance_import_entries WHERE attendance_date < _date AND (departure_time IS NOT NULL OR departure_corrected_at IS NOT NULL);
 IF d IS NULL THEN RETURN jsonb_build_object('date', NULL, 'missing', '[]'::jsonb, 'invalid', '[]'::jsonb); END IF;
 WITH p AS (
  SELECT person_id,is_staff,min(person_name) AS name,
   min(arrival_time) FILTER (WHERE status='present' AND arrival_time ~ '^\d{2}:\d{2}') AS arrival,
   min(departure_time) FILTER (WHERE departure_time ~ '^\d{2}:\d{2}') AS dep,
   bool_or(departure_time IS NOT NULL) AS has_dep,
   max(departure_date) FILTER (WHERE departure_time IS NOT NULL) AS dep_date
  FROM attendance_import_entries WHERE attendance_date=d GROUP BY person_id,is_staff HAVING bool_or(status='present')
 ) SELECT jsonb_build_object('date',d,
  'missing',COALESCE((SELECT jsonb_agg(jsonb_build_object('name',name,'staff',is_staff) ORDER BY name) FROM p WHERE NOT has_dep),'[]'::jsonb),
  'invalid',COALESCE((SELECT jsonb_agg(jsonb_build_object('name',name,'staff',is_staff,'time',left(dep,5)) ORDER BY name) FROM p WHERE has_dep AND dep IS NOT NULL AND arrival IS NOT NULL AND (dep_date IS NULL OR dep_date<=d) AND left(dep,5)::time < left(arrival,5)::time + interval '30 minutes'),'[]'::jsonb)
 ) INTO r;
 RETURN r;
END $$;
