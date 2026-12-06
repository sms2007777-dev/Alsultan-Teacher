ALTER TABLE public.tt_versions ADD COLUMN assignments jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE OR REPLACE FUNCTION public.tt_save_editor_full(_year uuid,_expected jsonb,_slots jsonb,_logs jsonb,_expected_cards jsonb,_assignments jsonb) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE actual jsonb; expected jsonb;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 PERFORM id FROM public.tt_academic_years WHERE id=_year FOR UPDATE;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',id,'tt_teacher_id',tt_teacher_id) ORDER BY id),'[]'::jsonb) INTO actual FROM public.tt_lesson_cards WHERE year_id=_year;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',x.id,'tt_teacher_id',x.tt_teacher_id) ORDER BY x.id),'[]'::jsonb) INTO expected FROM jsonb_to_recordset(_expected_cards) AS x(id uuid,tt_teacher_id uuid);
 IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'تغير إسناد البطاقات؛ أعد فتح النسخة الحالية قبل الحفظ'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each_text(_assignments) x WHERE NOT EXISTS(SELECT 1 FROM public.tt_lesson_cards c WHERE c.id=x.key::uuid AND c.year_id=_year) OR NOT EXISTS(SELECT 1 FROM public.tt_teachers t WHERE t.id=x.value::uuid AND t.year_id=_year)) THEN RAISE EXCEPTION 'معلم أو بطاقة خارج العام'; END IF;
 PERFORM public.tt_save_editor(_year,_expected,_slots,_logs);
 UPDATE public.tt_lesson_cards c SET tt_teacher_id=x.value::uuid FROM jsonb_each_text(_assignments) x WHERE c.id=x.key::uuid AND c.year_id=_year;
END $$;
REVOKE EXECUTE ON FUNCTION public.tt_save_editor_full(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.tt_save_editor_full(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) TO authenticated,service_role;