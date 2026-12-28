DO $$
DECLARE def text; old_part text := 'IF NEW.status=''done'' AND (btrim(NEW.minutes)='''' OR NOT EXISTS(SELECT 1 FROM public.committee_actions WHERE session_id=NEW.id)) THEN'; new_part text := 'IF NEW.status=''done'' AND NEW.legacy_id IS NULL AND (btrim(NEW.minutes)='''' OR NOT EXISTS(SELECT 1 FROM public.committee_actions WHERE session_id=NEW.id)) THEN';
BEGIN
 SELECT pg_get_functiondef('public.committee_write_guard()'::regprocedure) INTO def;
 IF position(old_part in def)=0 THEN RAISE EXCEPTION 'committee_write_guard: expected session rule not found'; END IF;
 EXECUTE replace(def, old_part, new_part);
END $$;

CREATE OR REPLACE FUNCTION public.committee_legacy_link_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.legacy_id IS DISTINCT FROM OLD.legacy_id THEN RAISE EXCEPTION 'لا يمكن تغيير مصدر الاجتماع المنقول'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER committee_session_legacy_link BEFORE UPDATE ON public.committee_sessions FOR EACH ROW EXECUTE FUNCTION public.committee_legacy_link_guard();

DROP POLICY "Admins manage committee meetings" ON public.committee_meetings;
DROP POLICY "Admins manage committee members" ON public.committee_members;
DROP POLICY "Admins manage committee tasks" ON public.committee_tasks;
DROP POLICY "Admins manage custom committees" ON public.custom_committees;
CREATE POLICY "Admins read archived committee meetings" ON public.committee_meetings FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins read archived committee members" ON public.committee_members FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins read archived committee tasks" ON public.committee_tasks FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
REVOKE INSERT, UPDATE, DELETE ON public.committee_meetings, public.committee_members, public.committee_tasks, public.custom_committees FROM authenticated, anon;
COMMENT ON TABLE public.committee_meetings IS 'ARCHIVE (read-only): replaced by committee_sessions; rows are linked through committee_sessions.legacy_id';
COMMENT ON TABLE public.committee_members IS 'ARCHIVE (read-only): replaced by committee_cycle_members';
COMMENT ON TABLE public.committee_tasks IS 'ARCHIVE (read-only): replaced by committee_cycles.duties';
COMMENT ON TABLE public.custom_committees IS 'ARCHIVE (read-only): replaced by committee_cycles';

CREATE OR REPLACE FUNCTION public.my_committee_codes() RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT COALESCE(array_agg(DISTINCT x.code), '{}') FROM (
  SELECT committee_code code FROM committee_members WHERE trim(person_name) = ANY (public.my_person_names())
  UNION
  SELECT c.committee_code FROM committee_cycle_members m JOIN committee_cycles c ON c.id=m.cycle_id WHERE c.active AND (m.user_id=auth.uid() OR trim(m.person_name) = ANY (public.my_person_names()))
 ) x
$$;