CREATE OR REPLACE FUNCTION public.correct_hadouri_record(_date date, _person_id uuid, _is_staff boolean, _status text, _arrival text, _excused boolean, _note text, _expected jsonb, _expected_note text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE nm text; nid text; tids uuid[]; sids uuid[]; current_note text; s public.attendance_settings%ROWTYPE; season_value text; start_value text; mins integer; arrival_value text; status_value text; old_entry public.attendance_import_entries%ROWTYPE; absent_count integer;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 IF _date IS NULL OR _date > (now() AT TIME ZONE 'Asia/Riyadh')::date THEN RAISE EXCEPTION 'تاريخ غير صالح'; END IF;
 IF public.school_day_off_label(_date) IS NOT NULL THEN RAISE EXCEPTION 'لا يمكن تعديل الدوام في يوم إجازة'; END IF;
 IF _status IS NULL OR _status NOT IN ('keep','present','absent') OR _note IS NULL OR length(_note)>2000 OR _excused IS NULL THEN RAISE EXCEPTION 'بيانات التعديل غير صالحة'; END IF;
 LOCK TABLE public.teacher_absences,public.staff_absences,public.teacher_lateness,public.staff_lateness,public.attendance_import_entries,public.attendance_settings,public.teachers,public.staff IN SHARE ROW EXCLUSIVE MODE;
 IF public.hadouri_day_state(_date) IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغير سجل اليوم؛ حدّث السجل قبل التعديل'; END IF;
 IF _is_staff THEN SELECT full_name,national_id INTO nm,nid FROM public.staff WHERE id=_person_id AND is_active; ELSE SELECT full_name,national_id INTO nm,nid FROM public.teachers WHERE id=_person_id; END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'المنسوب غير موجود'; END IF;
 IF _is_staff AND _person_id='174ade90-bdd5-4fb2-9558-c0e3ee950f96'::uuid THEN RAISE EXCEPTION 'المنسوب مستبعد من سجل الدوام'; END IF;
 SELECT COALESCE(array_agg(id),'{}'::uuid[]) INTO tids FROM public.teachers WHERE (NOT _is_staff AND id=_person_id) OR (NULLIF(btrim(nid),'') IS NOT NULL AND btrim(national_id)=btrim(nid));
 SELECT COALESCE(array_agg(id),'{}'::uuid[]) INTO sids FROM public.staff WHERE (_is_staff AND id=_person_id) OR (NULLIF(btrim(nid),'') IS NOT NULL AND btrim(national_id)=btrim(nid));
 IF cardinality(tids)>1 OR cardinality(sids)>1 OR (_is_staff AND cardinality(tids)>0) THEN RAISE EXCEPTION 'هوية مكررة؛ استخدم السجل الموحد'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('attendance-note:'||_date::text||':'||_person_id::text||':'||_is_staff::text,0));
 SELECT note INTO current_note FROM public.attendance_daily_notes WHERE attendance_date=_date AND person_id=_person_id AND is_staff=_is_staff FOR UPDATE;
 IF COALESCE(current_note,'') IS DISTINCT FROM _expected_note THEN RAISE EXCEPTION 'تغيرت الملاحظة؛ حدّث السجل'; END IF;
 SELECT * INTO old_entry FROM public.attendance_import_entries WHERE attendance_date=_date AND ((NOT is_staff AND person_id=ANY(tids)) OR (is_staff AND person_id=ANY(sids))) ORDER BY is_staff LIMIT 1;
 SELECT count(*) INTO absent_count FROM (SELECT id FROM public.teacher_absences WHERE absence_date=_date AND teacher_id=ANY(tids) UNION ALL SELECT id FROM public.staff_absences WHERE absence_date=_date AND teacher_id=ANY(sids)) a;
 status_value:=CASE WHEN _status='keep' THEN CASE WHEN absent_count>0 OR old_entry.status='absent' THEN 'absent' ELSE 'present' END ELSE _status END;
 IF status_value='present' AND EXISTS(SELECT 1 FROM (SELECT leave_uploaded FROM public.teacher_absences WHERE absence_date=_date AND teacher_id=ANY(tids) UNION ALL SELECT leave_uploaded FROM public.staff_absences WHERE absence_date=_date AND teacher_id=ANY(sids)) a WHERE leave_uploaded) THEN RAISE EXCEPTION 'توجد إجازة مرفوعة؛ راجع سجل الإجازات قبل تحويله إلى حاضر'; END IF;
 SELECT * INTO s FROM public.attendance_settings WHERE id=1;
 IF NOT FOUND THEN RAISE EXCEPTION 'احفظ إعدادات بداية الدوام أولًا'; END IF;
 season_value:=s.active_season;
 IF s.summer_from IS NOT NULL AND s.winter_from IS NOT NULL THEN
 IF s.summer_from<s.winter_from THEN season_value:=CASE WHEN _date>=s.summer_from AND _date<s.winter_from THEN 'summer' ELSE 'winter' END; ELSE season_value:=CASE WHEN _date>=s.winter_from AND _date<s.summer_from THEN 'winter' ELSE 'summer' END; END IF; END IF;
 start_value:=CASE WHEN season_value='summer' THEN s.summer_start ELSE s.winter_start END;
 arrival_value:=NULLIF(_arrival,'');
 IF arrival_value IS NOT NULL AND arrival_value !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'وقت الحضور غير صالح'; END IF;
 IF status_value='absent' THEN arrival_value:=NULL; END IF;
 IF _status='keep' THEN
 UPDATE public.teacher_absences SET excused=_excused WHERE absence_date=_date AND teacher_id=ANY(tids);
 UPDATE public.staff_absences SET excused=_excused WHERE absence_date=_date AND teacher_id=ANY(sids);
 UPDATE public.teacher_lateness SET excused=_excused WHERE late_date=_date AND kind='morning' AND teacher_id=ANY(tids);
 UPDATE public.staff_lateness SET excused=_excused WHERE late_date=_date AND kind='morning' AND teacher_id=ANY(sids);
 ELSE
 IF status_value='present' THEN
 DELETE FROM public.teacher_absences WHERE absence_date=_date AND teacher_id=ANY(tids);
 DELETE FROM public.staff_absences WHERE absence_date=_date AND teacher_id=ANY(sids);
 ELSE
 DELETE FROM public.teacher_lateness WHERE late_date=_date AND kind='morning' AND teacher_id=ANY(tids);
 DELETE FROM public.staff_lateness WHERE late_date=_date AND kind='morning' AND teacher_id=ANY(sids);
 IF absent_count=0 THEN IF _is_staff THEN INSERT INTO public.staff_absences(teacher_id,absence_date,excused) VALUES(_person_id,_date,_excused); ELSE INSERT INTO public.teacher_absences(teacher_id,absence_date,excused) VALUES(_person_id,_date,_excused); END IF; ELSE
 UPDATE public.teacher_absences SET excused=_excused WHERE absence_date=_date AND teacher_id=ANY(tids);
 UPDATE public.staff_absences SET excused=_excused WHERE absence_date=_date AND teacher_id=ANY(sids); END IF;
 END IF;
 mins:=CASE WHEN arrival_value IS NULL THEN 0 ELSE greatest(0,(split_part(arrival_value,':',1)::integer*60+split_part(arrival_value,':',2)::integer)-(split_part(start_value,':',1)::integer*60+split_part(start_value,':',2)::integer)) END;
 IF status_value='present' THEN
 IF mins=0 THEN
 DELETE FROM public.teacher_lateness WHERE late_date=_date AND kind='morning' AND teacher_id=ANY(tids);
 DELETE FROM public.staff_lateness WHERE late_date=_date AND kind='morning' AND teacher_id=ANY(sids);
 ELSE
 UPDATE public.teacher_lateness SET minutes=mins,event_time=arrival_value,excused=_excused WHERE late_date=_date AND kind='morning' AND teacher_id=ANY(tids);
 UPDATE public.staff_lateness SET minutes=mins,event_time=arrival_value,excused=_excused WHERE late_date=_date AND kind='morning' AND teacher_id=ANY(sids);
 IF NOT EXISTS(SELECT 1 FROM public.teacher_lateness WHERE late_date=_date AND kind='morning' AND teacher_id=ANY(tids) UNION ALL SELECT 1 FROM public.staff_lateness WHERE late_date=_date AND kind='morning' AND teacher_id=ANY(sids)) THEN
 IF _is_staff THEN INSERT INTO public.staff_lateness(teacher_id,late_date,minutes,event_time,season,shift_time,excused) VALUES(_person_id,_date,mins,arrival_value,season_value,start_value,_excused); ELSE INSERT INTO public.teacher_lateness(teacher_id,late_date,minutes,event_time,season,shift_time,excused) VALUES(_person_id,_date,mins,arrival_value,season_value,start_value,_excused); END IF; END IF;
 END IF; END IF;
 UPDATE public.attendance_import_entries SET status=status_value,arrival_time=arrival_value,minutes=mins WHERE attendance_date=_date AND ((NOT is_staff AND person_id=ANY(tids)) OR (is_staff AND person_id=ANY(sids)));
 IF NOT FOUND THEN INSERT INTO public.attendance_import_entries(attendance_date,person_id,is_staff,person_name,status,arrival_time,minutes,season,shift_start,source_name,source_hash,imported_by) VALUES(_date,_person_id,_is_staff,nm,status_value,arrival_value,mins,season_value,start_value,'تعديل يدوي',repeat('0',64),auth.uid()); END IF;
 END IF;
 INSERT INTO public.attendance_daily_notes(attendance_date,person_id,is_staff,note) VALUES(_date,_person_id,_is_staff,btrim(_note)) ON CONFLICT(attendance_date,person_id,is_staff) DO UPDATE SET note=excluded.note,updated_at=now();
 RETURN public.hadouri_day_state(_date);
END $$;
REVOKE ALL ON FUNCTION public.correct_hadouri_record(date,uuid,boolean,text,text,boolean,text,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.correct_hadouri_record(date,uuid,boolean,text,text,boolean,text,jsonb,text) TO authenticated,service_role;