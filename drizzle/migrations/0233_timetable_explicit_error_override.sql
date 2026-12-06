CREATE OR REPLACE FUNCTION public.save_school_schedule_override(_rows jsonb, _delete_ids uuid[], _expected jsonb, _confirmation text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'غير مصرح بتعديل الجدول'; END IF;
 IF _confirmation IS DISTINCT FROM 'اعتماد رغم الأخطاء' THEN RAISE EXCEPTION 'يلزم تأكيد صريح للاعتماد رغم الأخطاء'; END IF;
 LOCK TABLE public.teacher_schedule IN SHARE ROW EXCLUSIVE MODE;
 IF (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]'::jsonb) FROM (SELECT id,teacher_id,day,period,subject,grade,section FROM public.teacher_schedule) x) IS DISTINCT FROM (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]'::jsonb) FROM jsonb_to_recordset(_expected) AS x(id uuid,teacher_id uuid,day smallint,period smallint,subject text,grade text,section text)) THEN RAISE EXCEPTION 'تغير الجدول منذ فتحه؛ حدث الصفحة ثم أعد المحاولة'; END IF;
 IF jsonb_typeof(_rows) <> 'array' OR jsonb_array_length(_rows)>2000 THEN RAISE EXCEPTION 'بيانات الجدول غير صالحة'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(_rows) AS r(teacher_id uuid,day int,period int,subject text,grade text,section text) WHERE teacher_id IS NULL OR day IS NULL OR day NOT BETWEEN 0 AND 4 OR period IS NULL OR period NOT BETWEEN 1 AND 7 OR coalesce(trim(subject),'')='' OR coalesce(trim(grade),'')='' OR coalesce(trim(section),'')='') THEN RAISE EXCEPTION 'أكمل المعلم والمادة والصف والفصل لكل حصة'; END IF;
 DELETE FROM public.teacher_schedule WHERE id=ANY(coalesce(_delete_ids,'{}'::uuid[]));
 INSERT INTO public.teacher_schedule(id,teacher_id,day,period,subject,grade,section) SELECT coalesce(id,gen_random_uuid()),teacher_id,day,period,trim(subject),trim(grade),trim(section) FROM jsonb_to_recordset(_rows) AS r(id uuid,teacher_id uuid,day smallint,period smallint,subject text,grade text,section text);
END $$;
REVOKE ALL ON FUNCTION public.save_school_schedule_override(jsonb,uuid[],jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_school_schedule_override(jsonb,uuid[],jsonb,text) TO authenticated,service_role;