CREATE OR REPLACE FUNCTION public.asg_norm(_t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT regexp_replace(regexp_replace(translate(coalesce(_t,''), 'أإآةىج', 'اااهيج'), '(^|\s)ال', '\1', 'g'), '[^ء-ي]', '', 'g')
$$;

CREATE OR REPLACE FUNCTION public.asg_match(_a text, _b text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT length(public.asg_norm(_a)) >= 4 AND length(public.asg_norm(_b)) >= 4
    AND (position(public.asg_norm(_a) in public.asg_norm(_b)) > 0 OR position(public.asg_norm(_b) in public.asg_norm(_a)) > 0)
$$;

CREATE OR REPLACE FUNCTION public.my_assignment_titles() RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE(array_agg(DISTINCT t), '{}') FROM (
    SELECT unnest(ARRAY[a.task, a.category]) t FROM assignments a
    WHERE trim(a.person_name) = ANY(public.my_person_names()) AND (a.end_date IS NULL OR a.end_date >= current_date)
  ) x WHERE coalesce(trim(t),'') <> ''
$$;

CREATE OR REPLACE FUNCTION public.my_plan_categories() RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE(array_agg(DISTINCT c), '{}'::text[]) FROM (
    SELECT unnest(ARRAY[
      CASE WHEN p LIKE '%مدير%' THEN 'principal' END,
      CASE WHEN p LIKE '%مدير%' THEN 'operational' END,
      CASE WHEN p LIKE '%وكيل%' AND p NOT LIKE '%الطلاب%' AND p NOT LIKE '%المدرسية%' THEN 'academic' END,
      CASE WHEN p LIKE '%وكيل%' THEN 'operational' END,
      CASE WHEN p LIKE '%وكيل%' AND p NOT LIKE '%التعليمية%' AND p NOT LIKE '%المدرسية%' THEN 'students' END,
      CASE WHEN p LIKE '%موجه%' AND p NOT LIKE '%صحي%' AND p NOT LIKE '%صجي%' THEN 'counselor' END,
      CASE WHEN p LIKE '%رائد%' THEN 'activity' END,
      CASE WHEN p LIKE '%صحي%' OR p LIKE '%صجي%' THEN 'health' END,
      CASE WHEN p LIKE '%أمن%' OR p LIKE '%سلامة%' THEN 'safety' END
    ]) AS c
    FROM (
      SELECT s.position p FROM public.staff s WHERE s.user_id = auth.uid() AND s.is_active
      UNION ALL SELECT unnest(public.my_assignment_titles())
    ) src WHERE auth.uid() IS NOT NULL
  ) x WHERE c IS NOT NULL
$$;

CREATE OR REPLACE FUNCTION public.my_followup_codes() RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE(array_agg(DISTINCT r.code), '{}') FROM admin_followup_roles r
  WHERE auth.uid() IS NOT NULL AND (EXISTS (
    SELECT 1 FROM unnest(regexp_split_to_array(r.person_name, '[،,]')) n
    WHERE trim(n) <> '' AND trim(n) = ANY(public.my_person_names()))
    OR EXISTS (SELECT 1 FROM unnest(public.my_assignment_titles()) t WHERE public.asg_match(t, r.code)))
$$;

CREATE OR REPLACE FUNCTION public.assignment_propagate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _uid uuid; _role record;
BEGIN
  IF NEW.end_date IS NOT NULL AND NEW.end_date < current_date THEN RETURN NEW; END IF;
  SELECT user_id INTO _uid FROM (
    SELECT user_id FROM teachers WHERE trim(full_name) = trim(NEW.person_name) AND user_id IS NOT NULL
    UNION ALL SELECT user_id FROM staff WHERE trim(full_name) = trim(NEW.person_name) AND user_id IS NOT NULL
  ) x LIMIT 1;
  IF _uid IS NULL THEN RETURN NEW; END IF;
  FOR _role IN SELECT id FROM eval_roles WHERE public.asg_match(name, NEW.task) OR public.asg_match(name, NEW.category) LOOP
    IF NOT EXISTS (SELECT 1 FROM eval_role_members WHERE role_id = _role.id AND user_id = _uid) THEN
      INSERT INTO eval_role_members(role_id, user_id, name) VALUES (_role.id, _uid, trim(NEW.person_name));
    END IF;
    INSERT INTO eval_assignees(req_id, user_id, name, is_primary)
    SELECT q.id, _uid, trim(NEW.person_name), NOT EXISTS (SELECT 1 FROM eval_assignees z WHERE z.req_id = q.id AND z.is_primary)
    FROM eval_requirements q
    WHERE q.role_id = _role.id AND NOT q.archived
      AND NOT EXISTS (SELECT 1 FROM eval_assignees z WHERE z.req_id = q.id AND z.user_id = _uid);
  END LOOP;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS assignments_propagate ON public.assignments;
CREATE TRIGGER assignments_propagate AFTER INSERT OR UPDATE OF person_name, task, category, end_date ON public.assignments
FOR EACH ROW EXECUTE FUNCTION public.assignment_propagate();

UPDATE public.assignments SET task = task WHERE end_date IS NULL OR end_date >= current_date;