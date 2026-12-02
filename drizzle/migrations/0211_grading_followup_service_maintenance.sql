CREATE OR REPLACE FUNCTION public.guard_grading_followup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p text;
BEGIN
 IF TG_OP <> 'INSERT' THEN
   IF auth.role() = 'service_role' THEN RETURN OLD; END IF;
   RAISE EXCEPTION 'لا يمكن تغيير أو حذف زيارات المتابعة السابقة';
 END IF;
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