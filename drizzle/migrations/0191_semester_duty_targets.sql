ALTER TABLE public.duty_roster ADD COLUMN assignment_mode text NOT NULL DEFAULT 'manual' CHECK(assignment_mode IN ('manual','auto'));
CREATE TABLE public.duty_semester_settings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),academic_year text NOT NULL DEFAULT '1448',semester integer NOT NULL DEFAULT 2 CHECK(semester=2),targets jsonb NOT NULL DEFAULT '{}',updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(academic_year,semester));
GRANT SELECT ON public.duty_semester_settings TO authenticated;
GRANT ALL ON public.duty_semester_settings TO service_role;
ALTER TABLE public.duty_semester_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY duty_settings_admin_read ON public.duty_semester_settings FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE FUNCTION public.save_duty_semester(_actor uuid,_year text,_days jsonb,_rows jsonb,_targets jsonb,_expected_rows jsonb,_expected_settings timestamptz DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE actual jsonb; saved timestamptz; r jsonb;
BEGIN
 IF NOT public.has_role(_actor,'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('duty-semester:'||_year,0));
 PERFORM 1 FROM public.duty_roster WHERE duty_date IN(SELECT value::date FROM jsonb_array_elements_text(_days)) FOR UPDATE;
 SELECT coalesce(jsonb_agg(jsonb_build_object('duty_date',duty_date,'person_id',person_id,'person_name',person_name,'is_staff',is_staff,'status',status,'assignment_mode',assignment_mode) ORDER BY duty_date),'[]') INTO actual FROM public.duty_roster WHERE duty_date IN(SELECT value::date FROM jsonb_array_elements_text(_days));
 IF actual IS DISTINCT FROM _expected_rows THEN RAISE EXCEPTION 'تغير جدول المناوبة؛ أعد التحميل قبل الحفظ'; END IF;
 SELECT updated_at INTO saved FROM public.duty_semester_settings WHERE academic_year=_year AND semester=2 FOR UPDATE;
 IF saved IS DISTINCT FROM _expected_settings THEN RAISE EXCEPTION 'تغيرت الأعداد؛ أعد التحميل قبل الحفظ'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(_rows) x WHERE NOT (_days ? (x->>'duty_date'))) THEN RAISE EXCEPTION 'تاريخ خارج الفصل الثاني'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each_text(_targets) x WHERE x.value::numeric<0 OR x.value::numeric<>trunc(x.value::numeric)) THEN RAISE EXCEPTION 'عدد غير صحيح'; END IF;
 DELETE FROM public.duty_roster WHERE duty_date IN(SELECT value::date FROM jsonb_array_elements_text(_days)) AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_rows) x WHERE (x->>'duty_date')::date=duty_date);
 FOR r IN SELECT value FROM jsonb_array_elements(_rows) LOOP
  INSERT INTO public.duty_roster(duty_date,person_id,person_name,is_staff,status,assignment_mode) VALUES((r->>'duty_date')::date,(r->>'person_id')::uuid,r->>'person_name',(r->>'is_staff')::boolean,r->>'status',r->>'assignment_mode')
  ON CONFLICT(duty_date) DO UPDATE SET person_id=excluded.person_id,person_name=excluded.person_name,is_staff=excluded.is_staff,status=excluded.status,assignment_mode=excluded.assignment_mode;
 END LOOP;
 INSERT INTO public.duty_semester_settings(academic_year,semester,targets) VALUES(_year,2,_targets) ON CONFLICT(academic_year,semester) DO UPDATE SET targets=excluded.targets,updated_at=clock_timestamp();
END;
$f$;
REVOKE ALL ON FUNCTION public.save_duty_semester(uuid,text,jsonb,jsonb,jsonb,jsonb,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_duty_semester(uuid,text,jsonb,jsonb,jsonb,jsonb,timestamptz) TO service_role;
COMMENT ON COLUMN public.duty_roster.assignment_mode IS 'Existing rows remain manual; semester allocator only replaces auto rows and keeps manually assigned dates.';