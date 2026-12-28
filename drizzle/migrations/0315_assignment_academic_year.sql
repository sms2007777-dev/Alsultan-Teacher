ALTER TABLE public.assignments
  ADD COLUMN academic_year integer NOT NULL DEFAULT 1448,
  ADD COLUMN expires_on date;

COMMENT ON COLUMN public.assignments.expires_on IS 'Effective expiry: end_date when set, otherwise the end of academic_year in the school calendar. end_date stays as written in the decision.';

UPDATE public.assignments SET expires_on = coalesce(end_date, DATE '2027-06-24');

CREATE INDEX assignments_academic_year_idx ON public.assignments (academic_year);

CREATE OR REPLACE FUNCTION public.assignment_expiry_sync() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.end_date IS NOT NULL THEN NEW.expires_on := NEW.end_date; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER assignments_expiry_sync BEFORE INSERT OR UPDATE ON public.assignments
FOR EACH ROW EXECUTE FUNCTION public.assignment_expiry_sync();

CREATE OR REPLACE FUNCTION public.my_assignment_titles()
 RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT COALESCE(array_agg(DISTINCT t), '{}') FROM (
    SELECT unnest(ARRAY[a.task, a.category]) t FROM assignments a
    WHERE trim(a.person_name) = ANY(public.my_person_names()) AND (a.expires_on IS NULL OR a.expires_on >= current_date)
  ) x WHERE coalesce(trim(t),'') <> ''
$function$;

CREATE OR REPLACE FUNCTION public.can_manage_community()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT public.has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.assignments a WHERE trim(a.person_name)=ANY(public.my_person_names()) AND (a.start_date IS NULL OR a.start_date<=current_date) AND (a.expires_on IS NULL OR a.expires_on>=current_date) AND (trim(a.task) IN ('رائد الشراكة المجتمعية','منسق الشراكة المجتمعية','مسؤول الشراكة المجتمعية','الشراكة المجتمعية') OR trim(a.category) IN ('رائد الشراكة المجتمعية','منسق الشراكة المجتمعية','مسؤول الشراكة المجتمعية','الشراكة المجتمعية'))) $function$;

CREATE OR REPLACE FUNCTION public.school_performance_people()
 RETURNS TABLE(person_key text, user_id uuid, full_name text, job_title text, is_teacher boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 WITH people AS (
 SELECT 'staff:'||s.id::text k,s.user_id uid,s.full_name n,
 s.position||' '||coalesce((SELECT string_agg(a.category||' '||a.task,' ') FROM public.assignments a WHERE public.circ_norm(a.person_name)=public.circ_norm(s.full_name) AND (a.start_date IS NULL OR a.start_date<=current_date) AND (a.expires_on IS NULL OR a.expires_on>=current_date)),'') j,
 EXISTS(SELECT 1 FROM public.teachers t WHERE t.user_id=s.user_id OR (t.user_id IS NULL AND public.circ_norm(t.full_name)=public.circ_norm(s.full_name))) ist
 FROM public.staff s WHERE s.is_active IS TRUE
 UNION ALL
 SELECT 'teacher:'||t.id::text,t.user_id,t.full_name,'معلم '||coalesce((SELECT string_agg(a.category||' '||a.task,' ') FROM public.assignments a WHERE public.circ_norm(a.person_name)=public.circ_norm(t.full_name) AND (a.start_date IS NULL OR a.start_date<=current_date) AND (a.expires_on IS NULL OR a.expires_on>=current_date)),''),true
 FROM public.teachers t WHERE NOT EXISTS(SELECT 1 FROM public.staff s WHERE s.is_active IS TRUE AND ((s.user_id IS NOT NULL AND s.user_id=t.user_id) OR public.circ_norm(s.full_name)=public.circ_norm(t.full_name)))
 ) SELECT k,uid,n,j,ist FROM people WHERE auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin') OR uid=auth.uid()) ORDER BY n;
$function$;

CREATE OR REPLACE FUNCTION public.assignment_propagate()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _uid uuid; _role record;
BEGIN
 IF (NEW.expires_on IS NOT NULL AND NEW.expires_on < current_date) OR (NEW.start_date IS NOT NULL AND NEW.start_date > current_date) THEN RETURN NEW; END IF;
 SELECT user_id INTO _uid FROM (
 SELECT user_id FROM teachers WHERE trim(full_name)=trim(NEW.person_name) AND user_id IS NOT NULL
 UNION ALL SELECT user_id FROM staff WHERE trim(full_name)=trim(NEW.person_name) AND user_id IS NOT NULL
 ) x LIMIT 1;
 IF _uid IS NULL THEN RETURN NEW; END IF;
 FOR _role IN SELECT id FROM eval_roles WHERE public.eval_assignment_role_match(name,NEW.task) OR public.eval_assignment_role_match(name,NEW.category) LOOP
  INSERT INTO eval_role_members(role_id,user_id,name) SELECT _role.id,_uid,trim(NEW.person_name)
  WHERE NOT EXISTS(SELECT 1 FROM eval_role_members WHERE role_id=_role.id AND user_id=_uid);
  INSERT INTO eval_assignees(req_id,user_id,name,is_primary)
  SELECT q.id,_uid,trim(NEW.person_name),NOT EXISTS(SELECT 1 FROM eval_assignees z WHERE z.req_id=q.id AND z.is_primary)
  FROM eval_requirements q WHERE q.role_id=_role.id AND NOT q.archived
  AND NOT EXISTS(SELECT 1 FROM eval_assignees z WHERE z.req_id=q.id AND z.user_id=_uid);
 END LOOP;
 RETURN NEW;
END;
$function$;