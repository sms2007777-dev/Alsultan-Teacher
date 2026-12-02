ALTER POLICY "grading read" ON public.grading_followups USING ((select public.can_view_daily_followup()) OR teacher_id IN (select unnest(public.my_teacher_ids())));
ALTER POLICY "grading insert" ON public.grading_followups WITH CHECK ((select public.can_view_daily_followup()) AND observer_id = (select auth.uid()));
ALTER POLICY "grading photos insert" ON storage.objects WITH CHECK (bucket_id = 'grading-followups' AND (select public.can_view_daily_followup()) AND (storage.foldername(name))[2] = (select auth.uid())::text);
ALTER POLICY "grading photos read" ON storage.objects USING (bucket_id = 'grading-followups' AND ((select public.can_view_daily_followup()) OR (storage.foldername(name))[1] IN (select unnest(public.my_teacher_ids())::text)));
CREATE POLICY "grading unattached cleanup" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'grading-followups' AND (select public.can_view_daily_followup()) AND (storage.foldername(name))[2] = (select auth.uid())::text AND NOT EXISTS (SELECT 1 FROM public.grading_followups g WHERE g.photos ? name));

CREATE FUNCTION public.grading_followup_context() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE nm text; people jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(public.can_view_daily_followup(),false) THEN RAISE EXCEPTION 'غير مصرح' USING ERRCODE='42501'; END IF;
 SELECT coalesce((SELECT nullif(btrim(full_name),'') FROM staff WHERE user_id=auth.uid() AND is_active IS NOT FALSE LIMIT 1),(SELECT nullif(btrim(full_name),'') FROM teachers WHERE user_id=auth.uid() LIMIT 1),(SELECT nullif(btrim(display_name),'') FROM profiles WHERE user_id=auth.uid() LIMIT 1),'القائم بالمتابعة') INTO nm;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'full_name',t.full_name,'specialization',t.specialization,'subjects',coalesce((SELECT jsonb_agg(x.subject ORDER BY x.subject) FROM (SELECT DISTINCT subject FROM teacher_schedule WHERE teacher_id=t.id AND nullif(btrim(subject),'') IS NOT NULL) x),'[]'::jsonb),'grades',coalesce((SELECT jsonb_agg(x.grade ORDER BY x.grade) FROM (SELECT DISTINCT grade FROM teacher_schedule WHERE teacher_id=t.id AND nullif(btrim(grade),'') IS NOT NULL) x),'[]'::jsonb)) ORDER BY t.full_name),'[]'::jsonb) INTO people FROM teachers t;
 RETURN jsonb_build_object('observer_name',nm,'teachers',people);
END $$;
REVOKE EXECUTE ON FUNCTION public.grading_followup_context() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.grading_followup_context() TO authenticated, service_role;

CREATE FUNCTION public.guard_grading_followup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'لا يمكن تغيير أو حذف زيارات المتابعة السابقة'; END IF;
 IF auth.uid() IS NULL OR NOT coalesce(public.can_view_daily_followup(),false) THEN RAISE EXCEPTION 'غير مصرح' USING ERRCODE='42501'; END IF;
 IF NEW.visit_date > (now() AT TIME ZONE 'Asia/Riyadh')::date THEN RAISE EXCEPTION 'لا يمكن تسجيل زيارة مستقبلية'; END IF;
 IF public.school_day_off_label(NEW.visit_date) IS NOT NULL THEN RAISE EXCEPTION 'لا يمكن تسجيل زيارة في يوم إجازة'; END IF;
 IF jsonb_typeof(NEW.photos) IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.photos)>12 THEN RAISE EXCEPTION 'صور غير صالحة'; END IF;
 FOR p IN SELECT jsonb_array_elements_text(NEW.photos) LOOP
 IF split_part(p,'/',1) <> NEW.teacher_id::text OR split_part(p,'/',2) <> auth.uid()::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='grading-followups' AND name=p) THEN RAISE EXCEPTION 'الصورة غير مرتبطة بهذه الزيارة'; END IF;
 END LOOP;
 IF length(NEW.notes)>5000 OR length(NEW.feedback)>5000 THEN RAISE EXCEPTION 'الملاحظات طويلة جدًا'; END IF;
 NEW.observer_id:=auth.uid();
 NEW.observer_name:=public.grading_followup_context()->>'observer_name';
 NEW.created_at:=now();
 RETURN NEW;
END $$;
CREATE TRIGGER grading_followup_guard BEFORE INSERT OR UPDATE OR DELETE ON public.grading_followups FOR EACH ROW EXECUTE FUNCTION public.guard_grading_followup();
CREATE INDEX grading_followups_photos_idx ON public.grading_followups USING gin(photos);