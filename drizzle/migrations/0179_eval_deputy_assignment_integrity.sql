CREATE OR REPLACE FUNCTION public.eval_assignment_role_match(_role text, _title text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
 SELECT CASE WHEN public.asg_norm(_role) LIKE '%وكيل%' THEN
   public.asg_norm(_title) LIKE '%وكيل%' AND
   CASE WHEN public.asg_norm(_role) LIKE '%طلاب%' THEN public.asg_norm(_title) LIKE '%طلاب%'
        WHEN public.asg_norm(_role) LIKE '%تعليمي%' THEN public.asg_norm(_title) LIKE '%تعليمي%' OR public.asg_norm(_title) LIKE '%معلمين%'
        WHEN public.asg_norm(_role) LIKE '%مدرسي%' THEN public.asg_norm(_title) LIKE '%مدرسي%'
        ELSE public.asg_norm(_role) = public.asg_norm(_title) END
 ELSE public.asg_match(_role, _title) END;
$$;
CREATE OR REPLACE FUNCTION public.assignment_propagate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid; _role record;
BEGIN
 IF (NEW.end_date IS NOT NULL AND NEW.end_date < current_date) OR (NEW.start_date IS NOT NULL AND NEW.start_date > current_date) THEN RETURN NEW; END IF;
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
$$;
CREATE OR REPLACE FUNCTION public.eval_deputy_assignee_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM eval_requirements q JOIN eval_roles r ON r.id=q.role_id
 WHERE q.id=NEW.req_id AND public.asg_norm(r.name) LIKE '%وكيل%'
 AND NOT EXISTS(SELECT 1 FROM eval_role_members m WHERE m.role_id=q.role_id AND m.user_id=NEW.user_id)) THEN
  RAISE EXCEPTION 'هذا المنسوب غير مرتبط بدور الوكيل المسؤول عن السجل؛ راجع التكليف وعضوية الدور' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER eval_deputy_assignee_guard BEFORE INSERT OR UPDATE OF req_id,user_id ON public.eval_assignees FOR EACH ROW EXECUTE FUNCTION public.eval_deputy_assignee_guard();
GRANT EXECUTE ON FUNCTION public.eval_assignment_role_match(text,text) TO authenticated, service_role;