CREATE TABLE public.attendance_roster_exclusions (person_id uuid NOT NULL,is_staff boolean NOT NULL,scope text NOT NULL,excluded boolean NOT NULL DEFAULT false,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(person_id,is_staff,scope),CONSTRAINT valid_attendance_scope CHECK(scope='all' OR scope ~ '^\d{4}-\d{2}-\d{2}$'));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.attendance_roster_exclusions TO authenticated; GRANT ALL ON public.attendance_roster_exclusions TO service_role;
ALTER TABLE public.attendance_roster_exclusions ENABLE ROW LEVEL SECURITY;
CREATE POLICY attendance_exclusions_admin ON public.attendance_roster_exclusions FOR ALL TO authenticated USING((SELECT public.has_role((SELECT auth.uid()),'admin'))) WITH CHECK((SELECT public.has_role((SELECT auth.uid()),'admin')));
CREATE FUNCTION public.attendance_person_excluded(_person uuid,_staff boolean,_date date) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT (_staff AND _person='174ade90-bdd5-4fb2-9558-c0e3ee950f96'::uuid) OR EXISTS(SELECT 1 FROM public.attendance_roster_exclusions e WHERE e.excluded AND (e.scope='all' OR e.scope=_date::text) AND ((e.person_id=_person AND e.is_staff=_staff) OR EXISTS(SELECT 1 FROM (SELECT national_id FROM public.teachers WHERE NOT _staff AND id=_person UNION ALL SELECT national_id FROM public.staff WHERE _staff AND id=_person) p JOIN (SELECT id,false AS staff,national_id FROM public.teachers UNION ALL SELECT id,true AS staff,national_id FROM public.staff) q ON NULLIF(btrim(p.national_id),'')=NULLIF(btrim(q.national_id),'') WHERE q.id=e.person_id AND q.staff=e.is_staff))) $$;
REVOKE ALL ON FUNCTION public.attendance_person_excluded(uuid,boolean,date) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.attendance_person_excluded(uuid,boolean,date) TO authenticated,service_role;
CREATE FUNCTION public.save_attendance_exclusion(_person uuid,_staff boolean,_scope text,_excluded boolean,_expected text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE prior text; result text; BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 IF _scope IS NULL OR (_scope<>'all' AND (_scope !~ '^\d{4}-\d{2}-\d{2}$' OR _scope::date>(now() AT TIME ZONE 'Asia/Riyadh')::date)) THEN RAISE EXCEPTION 'نطاق الاستبعاد غير صالح'; END IF;
 IF _scope<>'all' AND public.school_day_off_label(_scope::date) IS NOT NULL THEN RAISE EXCEPTION 'لا يمكن تعديل سجل يوم إجازة'; END IF;
 IF (_staff AND NOT EXISTS(SELECT 1 FROM public.staff WHERE id=_person AND is_active)) OR (NOT _staff AND NOT EXISTS(SELECT 1 FROM public.teachers WHERE id=_person)) THEN RAISE EXCEPTION 'المنسوب غير موجود'; END IF;
 IF _staff AND _person='174ade90-bdd5-4fb2-9558-c0e3ee950f96'::uuid THEN RAISE EXCEPTION 'هذا الاستبعاد ثابت'; END IF;
 LOCK TABLE public.teacher_absences,public.staff_absences,public.teacher_lateness,public.staff_lateness,public.attendance_import_entries,public.attendance_settings,public.teachers,public.staff IN SHARE ROW EXCLUSIVE MODE;
 PERFORM pg_advisory_xact_lock(hashtextextended('attendance-exclusion:'||_person::text||':'||_staff::text||':'||_scope,0));
 SELECT updated_at::text INTO prior FROM public.attendance_roster_exclusions WHERE person_id=_person AND is_staff=_staff AND scope=_scope FOR UPDATE;
 IF COALESCE(prior,'') IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغير الاستبعاد؛ حدّث السجل'; END IF;
 INSERT INTO public.attendance_roster_exclusions(person_id,is_staff,scope,excluded) VALUES(_person,_staff,_scope,_excluded) ON CONFLICT(person_id,is_staff,scope) DO UPDATE SET excluded=EXCLUDED.excluded,updated_at=clock_timestamp() RETURNING updated_at::text INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.save_attendance_exclusion(uuid,boolean,text,boolean,text) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.save_attendance_exclusion(uuid,boolean,text,boolean,text) TO authenticated,service_role;
CREATE FUNCTION public.guard_attendance_exclusion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE pid uuid; st boolean; d date; BEGIN
 IF TG_TABLE_NAME='attendance_import_entries' THEN pid:=NEW.person_id; st:=NEW.is_staff; d:=NEW.attendance_date; ELSE pid:=NEW.teacher_id; st:=TG_TABLE_NAME LIKE 'staff_%'; IF TG_TABLE_NAME LIKE '%absences' THEN d:=NEW.absence_date; ELSE d:=NEW.late_date; END IF; END IF;
 IF public.attendance_person_excluded(pid,st,d) THEN RAISE EXCEPTION 'المنسوب مستبعد من سجل الدوام لهذا اليوم'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER guard_roster_exclusion BEFORE INSERT OR UPDATE ON public.attendance_import_entries FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_exclusion();
CREATE TRIGGER guard_roster_exclusion BEFORE INSERT OR UPDATE ON public.teacher_absences FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_exclusion();
CREATE TRIGGER guard_roster_exclusion BEFORE INSERT OR UPDATE ON public.staff_absences FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_exclusion();
CREATE TRIGGER guard_roster_exclusion BEFORE INSERT OR UPDATE ON public.teacher_lateness FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_exclusion();
CREATE TRIGGER guard_roster_exclusion BEFORE INSERT OR UPDATE ON public.staff_lateness FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_exclusion();