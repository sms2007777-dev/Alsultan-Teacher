ALTER TABLE public.teacher_lateness ADD COLUMN followup_source text;
ALTER TABLE public.staff_lateness ADD COLUMN followup_source text;
CREATE UNIQUE INDEX teacher_lateness_followup_source ON public.teacher_lateness(followup_source) WHERE followup_source IS NOT NULL;
CREATE UNIQUE INDEX staff_lateness_followup_source ON public.staff_lateness(followup_source) WHERE followup_source IS NOT NULL;
CREATE FUNCTION public.link_period_followup_lateness() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE source text;
BEGIN
 source:='period:'||CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END::text;
 IF TG_OP='DELETE' THEN DELETE FROM public.teacher_lateness WHERE followup_source=source; RETURN OLD; END IF;
 INSERT INTO public.teacher_lateness(teacher_id,late_date,kind,minutes,excused,note,followup_source) VALUES(NEW.teacher_id,NEW.followup_date,NEW.violation,NEW.minutes,false,'متابعة الحصص — '||coalesce(NEW.notes,''),source)
 ON CONFLICT(followup_source) WHERE followup_source IS NOT NULL DO UPDATE SET teacher_id=excluded.teacher_id,late_date=excluded.late_date,kind=excluded.kind,minutes=excluded.minutes,note=excluded.note;
 RETURN NEW;
END;
$f$;
CREATE TRIGGER period_followup_lateness AFTER INSERT OR UPDATE OR DELETE ON public.period_followups FOR EACH ROW EXECUTE FUNCTION public.link_period_followup_lateness();
CREATE FUNCTION public.record_missed_duty(_date date,_minutes integer,_note text DEFAULT '',_remove boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE r public.duty_roster; source text; existing uuid;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 SELECT * INTO r FROM public.duty_roster WHERE duty_date=_date FOR UPDATE;
 IF r.id IS NULL THEN RAISE EXCEPTION 'لا توجد مناوبة مسندة لهذا التاريخ'; END IF;
 IF _date>current_date THEN RAISE EXCEPTION 'لا يمكن تسجيل عدم الحضور لتاريخ مستقبلي'; END IF;
 IF NOT _remove AND (_minutes IS NULL OR _minutes<1 OR _minutes>1440) THEN RAISE EXCEPTION 'أدخل دقائق صحيحة من ١ إلى ١٤٤٠'; END IF;
 source:='duty:'||_date::text||':'||r.person_id::text;
 IF r.is_staff THEN
  IF _remove THEN DELETE FROM public.staff_lateness WHERE followup_source=source;
  ELSE
   SELECT id INTO existing FROM public.staff_lateness WHERE teacher_id=r.person_id AND late_date=_date AND kind='missed_duty' AND followup_source IS NULL AND note='مناوبة نهاية الدوام' AND minutes=0 ORDER BY created_at LIMIT 1 FOR UPDATE;
   IF existing IS NOT NULL THEN UPDATE public.staff_lateness SET followup_source=source,minutes=_minutes,note=_note WHERE id=existing;
   ELSE INSERT INTO public.staff_lateness(teacher_id,late_date,kind,minutes,excused,note,followup_source) VALUES(r.person_id,_date,'missed_duty',_minutes,false,_note,source) ON CONFLICT(followup_source) WHERE followup_source IS NOT NULL DO UPDATE SET minutes=excluded.minutes,note=excluded.note; END IF;
  END IF;
 ELSE
  IF _remove THEN DELETE FROM public.teacher_lateness WHERE followup_source=source;
  ELSE
   SELECT id INTO existing FROM public.teacher_lateness WHERE teacher_id=r.person_id AND late_date=_date AND kind='missed_duty' AND followup_source IS NULL AND note='مناوبة نهاية الدوام' AND minutes=0 ORDER BY created_at LIMIT 1 FOR UPDATE;
   IF existing IS NOT NULL THEN UPDATE public.teacher_lateness SET followup_source=source,minutes=_minutes,note=_note WHERE id=existing;
   ELSE INSERT INTO public.teacher_lateness(teacher_id,late_date,kind,minutes,excused,note,followup_source) VALUES(r.person_id,_date,'missed_duty',_minutes,false,_note,source) ON CONFLICT(followup_source) WHERE followup_source IS NOT NULL DO UPDATE SET minutes=excluded.minutes,note=excluded.note; END IF;
  END IF;
 END IF;
 UPDATE public.duty_roster SET status=CASE WHEN _remove THEN 'done' ELSE 'inactive' END WHERE id=r.id;
END;
$f$;
REVOKE ALL ON FUNCTION public.record_missed_duty(date,integer,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_missed_duty(date,integer,text,boolean) TO authenticated,service_role;
COMMENT ON COLUMN public.teacher_lateness.followup_source IS 'Stable source links; legacy rows retain NULL and saved minutes. Period edits preserve excused flags; deletion removes only the matching linked source.';