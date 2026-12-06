ALTER TABLE public.tt_timetable_slots ADD COLUMN tt_teacher_id uuid NULL REFERENCES public.tt_teachers(id) ON DELETE SET NULL;
CREATE INDEX tt_timetable_slots_room_idx ON public.tt_timetable_slots(room_id);
CREATE INDEX tt_timetable_slots_teacher_idx ON public.tt_timetable_slots(tt_teacher_id);
CREATE OR REPLACE FUNCTION public.tt_save_editor(_year uuid, _expected jsonb, _slots jsonb, _logs jsonb) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE actual jsonb; expected jsonb;
BEGIN
 IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 PERFORM id FROM public.tt_academic_years WHERE id = _year FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'العام غير موجود'; END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('card_id',card_id,'day',day,'period',period,'locked',locked,'room_id',room_id,'tt_teacher_id',tt_teacher_id) ORDER BY card_id,day,period,id),'[]'::jsonb) INTO actual FROM public.tt_timetable_slots WHERE year_id=_year;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('card_id',x.card_id,'day',x.day,'period',x.period,'locked',COALESCE(x.locked,false),'room_id',x.room_id,'tt_teacher_id',x.tt_teacher_id) ORDER BY x.card_id,x.day,x.period,x.id),'[]'::jsonb) INTO expected FROM jsonb_to_recordset(_expected) AS x(id uuid,card_id uuid,day integer,period integer,locked boolean,room_id uuid,tt_teacher_id uuid);
 IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'تغير الجدول منذ فتحه؛ احتفظ بتعديلاتك وأعد فتح أحدث نسخة قبل الحفظ'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_to_recordset(_slots) AS x(card_id uuid,day integer,period integer,room_id uuid,tt_teacher_id uuid) WHERE NOT EXISTS(SELECT 1 FROM public.tt_lesson_cards c WHERE c.id=x.card_id AND c.year_id=_year) OR NOT EXISTS(SELECT 1 FROM public.tt_days d WHERE d.year_id=_year AND d.active AND d.day_index=x.day) OR NOT EXISTS(SELECT 1 FROM public.tt_periods p WHERE p.year_id=_year AND p.stage_id IS NULL AND p.kind='teaching' AND p.period_no=x.period) OR (x.room_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.tt_rooms r WHERE r.id=x.room_id AND r.year_id=_year)) OR (x.tt_teacher_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.tt_teachers t WHERE t.id=x.tt_teacher_id AND t.year_id=_year))) THEN RAISE EXCEPTION 'حصة أو معلم أو قاعة خارج العام الدراسي'; END IF;
 DELETE FROM public.tt_timetable_slots WHERE year_id=_year;
 INSERT INTO public.tt_timetable_slots(year_id,card_id,day,period,locked,room_id,tt_teacher_id) SELECT _year,x.card_id,x.day,x.period,COALESCE(x.locked,false),x.room_id,x.tt_teacher_id FROM jsonb_to_recordset(_slots) AS x(card_id uuid,day integer,period integer,locked boolean,room_id uuid,tt_teacher_id uuid);
 UPDATE public.tt_academic_years SET tested_at=NULL WHERE id=_year;
 INSERT INTO public.tt_timetable_edit_logs(year_id,user_id,action,details) SELECT _year,auth.uid(),x.action,COALESCE(x.details,'{}'::jsonb) FROM jsonb_to_recordset(_logs) AS x(action text,details jsonb);
END $$;
REVOKE EXECUTE ON FUNCTION public.tt_save_editor(uuid,jsonb,jsonb,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.tt_save_editor(uuid,jsonb,jsonb,jsonb) TO authenticated,service_role;