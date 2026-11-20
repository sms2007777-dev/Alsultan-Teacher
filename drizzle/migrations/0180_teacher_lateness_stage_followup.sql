CREATE TABLE public.teacher_lateness_actions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id),
 academic_year integer NOT NULL DEFAULT 1448,
 stage integer NOT NULL CHECK (stage IN (120,180,240,300,360,420,840)),
 minutes_snapshot integer NOT NULL,
 completed_at timestamptz NOT NULL DEFAULT now(),
 completed_by uuid NOT NULL,
 UNIQUE (teacher_id,academic_year,stage)
);
GRANT SELECT ON public.teacher_lateness_actions TO authenticated;
GRANT ALL ON public.teacher_lateness_actions TO service_role;
ALTER TABLE public.teacher_lateness_actions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Daily supervisors read lateness actions" ON public.teacher_lateness_actions FOR SELECT TO authenticated USING (public.can_view_daily_followup());

CREATE FUNCTION public.lateness_followup_stage(_minutes bigint) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT coalesce(max(s),0) FROM unnest(ARRAY[120,180,240,300,360,420,840]) s WHERE s<=_minutes;
$$;

CREATE FUNCTION public.teacher_lateness_followup(_year integer,_date date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE _from date; _to date;
BEGIN
 IF NOT public.can_view_daily_followup() THEN RAISE EXCEPTION 'غير مصرح' USING ERRCODE='42501'; END IF;
 IF _year IS NULL OR _year<1400 OR _year>1500 OR _date IS NULL THEN RAISE EXCEPTION 'عام أو تاريخ غير صالح'; END IF;
 SELECT (first_week_start + make_interval(years=>_year-1448))::date INTO _from FROM public.school_calendar WHERE id=1;
 _from:=coalesce(_from,(date '2026-08-23'+make_interval(years=>_year-1448))::date);
 _to:=least(_date,(_from+interval '1 year'-interval '1 day')::date,(now() AT TIME ZONE 'Asia/Riyadh')::date);
 RETURN jsonb_build_object('from',_from,'to',_to,'rows',coalesce((
 WITH totals AS (SELECT l.teacher_id,sum(greatest(l.minutes,0)) minutes FROM public.teacher_lateness l WHERE l.excused IS NOT TRUE AND l.late_date BETWEEN _from AND _to GROUP BY l.teacher_id),
 completed AS (SELECT teacher_id,max(stage) stage FROM public.teacher_lateness_actions WHERE academic_year=_year GROUP BY teacher_id)
 SELECT jsonb_agg(jsonb_build_object('teacher_id',t.id,'name',t.full_name,'minutes',x.minutes,'stage',public.lateness_followup_stage(x.minutes),'completed_stage',coalesce(c.stage,0)) ORDER BY x.minutes DESC,t.full_name)
 FROM totals x JOIN public.teachers t ON t.id=x.teacher_id LEFT JOIN completed c ON c.teacher_id=t.id
 WHERE public.lateness_followup_stage(x.minutes)>coalesce(c.stage,0)
 ),'[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.teacher_lateness_followup(integer,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.teacher_lateness_followup(integer,date) TO authenticated,service_role;

CREATE FUNCTION public.complete_teacher_lateness_action(_teacher uuid,_year integer,_date date,_stage integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _overview jsonb; _row jsonb;
BEGIN
 IF NOT public.can_view_daily_followup() THEN RAISE EXCEPTION 'غير مصرح' USING ERRCODE='42501'; END IF;
 IF _teacher IS NULL OR _stage IS NULL OR _stage NOT IN (120,180,240,300,360,420,840) THEN RAISE EXCEPTION 'مرحلة غير صالحة'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('lateness-action-'||_teacher::text||'-'||_year::text));
 _overview:=public.teacher_lateness_followup(_year,_date);
 SELECT r INTO _row FROM jsonb_array_elements(_overview->'rows') r WHERE r->>'teacher_id'=_teacher::text;
 IF _row IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.teacher_lateness_actions WHERE teacher_id=_teacher AND academic_year=_year AND stage=_stage) THEN RETURN true; END IF;
  RAISE EXCEPTION 'لم يعد لدى المعلم إجراء مستحق؛ حدّث المتابعة';
 END IF;
 IF (_row->>'stage')::integer<>_stage THEN RAISE EXCEPTION 'تغيّرت مرحلة التأخر؛ حدّث المتابعة قبل التنفيذ'; END IF;
 INSERT INTO public.teacher_lateness_actions(teacher_id,academic_year,stage,minutes_snapshot,completed_by) VALUES(_teacher,_year,_stage,(_row->>'minutes')::integer,auth.uid()) ON CONFLICT(teacher_id,academic_year,stage) DO NOTHING;
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_teacher_lateness_action(uuid,integer,date,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.complete_teacher_lateness_action(uuid,integer,date,integer) TO authenticated,service_role;