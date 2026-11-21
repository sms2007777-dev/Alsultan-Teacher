CREATE TABLE public.committee_cycles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), committee_code text NOT NULL, name text NOT NULL, academic_year integer NOT NULL DEFAULT 1448,
 starts_on date, ends_on date, required_meetings integer NOT NULL DEFAULT 0 CHECK(required_meetings>=0), cadence text NOT NULL DEFAULT 'plan' CHECK(cadence IN ('weekly','monthly','semester','plan')),
 duties text NOT NULL DEFAULT '', goals jsonb NOT NULL DEFAULT '[]', active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(committee_code,academic_year), CHECK(ends_on IS NULL OR starts_on IS NULL OR ends_on>=starts_on)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.committee_cycles TO authenticated;
GRANT ALL ON public.committee_cycles TO service_role;
ALTER TABLE public.committee_cycles ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.committee_cycle_members (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), cycle_id uuid NOT NULL REFERENCES public.committee_cycles(id) ON DELETE CASCADE,
 person_key text NOT NULL, user_id uuid, person_name text NOT NULL, job_title text NOT NULL DEFAULT '', member_role text NOT NULL DEFAULT 'member' CHECK(member_role IN ('chair','rapporteur','member')),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(cycle_id,person_key)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.committee_cycle_members TO authenticated;
GRANT ALL ON public.committee_cycle_members TO service_role;
ALTER TABLE public.committee_cycle_members ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX committee_one_cycle_chair ON public.committee_cycle_members(cycle_id) WHERE member_role='chair';
CREATE TABLE public.committee_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), cycle_id uuid NOT NULL REFERENCES public.committee_cycles(id) ON DELETE CASCADE,
 meeting_no integer NOT NULL DEFAULT 1, title text NOT NULL, starts_at timestamptz NOT NULL, duration_minutes integer NOT NULL DEFAULT 60 CHECK(duration_minutes>0),
 agenda text NOT NULL DEFAULT '', minutes text NOT NULL DEFAULT '', decisions text NOT NULL DEFAULT '', attendees jsonb NOT NULL DEFAULT '[]', files jsonb NOT NULL DEFAULT '[]',
 status text NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','done','cancelled')), legacy_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(cycle_id,meeting_no), UNIQUE(legacy_id)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.committee_sessions TO authenticated;
GRANT ALL ON public.committee_sessions TO service_role;
ALTER TABLE public.committee_sessions ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.committee_actions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), cycle_id uuid NOT NULL REFERENCES public.committee_cycles(id) ON DELETE CASCADE,
 session_id uuid REFERENCES public.committee_sessions(id) ON DELETE RESTRICT, title text NOT NULL, person_key text NOT NULL, owner_id uuid, owner_name text NOT NULL, due_date date NOT NULL,
 status text NOT NULL DEFAULT 'not_started' CHECK(status IN ('not_started','in_progress','done')), report text NOT NULL DEFAULT '', link text NOT NULL DEFAULT '', files jsonb NOT NULL DEFAULT '[]',
 completed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.committee_actions TO authenticated;
GRANT ALL ON public.committee_actions TO service_role;
ALTER TABLE public.committee_actions ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.committee_closing_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), cycle_id uuid NOT NULL REFERENCES public.committee_cycles(id) ON DELETE RESTRICT,
 title text NOT NULL, snapshot jsonb NOT NULL, created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.committee_closing_reports TO authenticated;
GRANT ALL ON public.committee_closing_reports TO service_role;
ALTER TABLE public.committee_closing_reports ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.can_manage_committee_cycle(_cycle uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin') OR EXISTS(SELECT 1 FROM public.committee_cycle_members WHERE cycle_id=_cycle AND user_id=auth.uid() AND member_role='chair'));
$$;
CREATE OR REPLACE FUNCTION public.can_read_committee_cycle(_cycle uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.can_manage_committee_cycle(_cycle) OR EXISTS(SELECT 1 FROM public.committee_cycle_members WHERE cycle_id=_cycle AND user_id=auth.uid());
$$;
REVOKE ALL ON FUNCTION public.can_manage_committee_cycle(uuid),public.can_read_committee_cycle(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_manage_committee_cycle(uuid),public.can_read_committee_cycle(uuid) TO authenticated,service_role;
CREATE POLICY cycle_read ON public.committee_cycles FOR SELECT TO authenticated USING(public.can_read_committee_cycle(id));
CREATE POLICY cycle_insert ON public.committee_cycles FOR INSERT TO authenticated WITH CHECK(public.has_role(auth.uid(),'admin'));
CREATE POLICY cycle_update ON public.committee_cycles FOR UPDATE TO authenticated USING(public.can_manage_committee_cycle(id)) WITH CHECK(public.can_manage_committee_cycle(id));
CREATE POLICY cycle_delete ON public.committee_cycles FOR DELETE TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE POLICY roster_read ON public.committee_cycle_members FOR SELECT TO authenticated USING(public.can_read_committee_cycle(cycle_id));
CREATE POLICY roster_admin ON public.committee_cycle_members FOR ALL TO authenticated USING(public.has_role(auth.uid(),'admin')) WITH CHECK(public.has_role(auth.uid(),'admin'));
CREATE POLICY session_manage ON public.committee_sessions FOR ALL TO authenticated USING(public.can_manage_committee_cycle(cycle_id)) WITH CHECK(public.can_manage_committee_cycle(cycle_id));
CREATE POLICY action_read ON public.committee_actions FOR SELECT TO authenticated USING(public.can_manage_committee_cycle(cycle_id) OR owner_id=auth.uid());
CREATE POLICY action_insert ON public.committee_actions FOR INSERT TO authenticated WITH CHECK(public.can_manage_committee_cycle(cycle_id));
CREATE POLICY action_update ON public.committee_actions FOR UPDATE TO authenticated USING(public.can_manage_committee_cycle(cycle_id) OR owner_id=auth.uid()) WITH CHECK(public.can_manage_committee_cycle(cycle_id) OR owner_id=auth.uid());
CREATE POLICY action_delete ON public.committee_actions FOR DELETE TO authenticated USING(public.can_manage_committee_cycle(cycle_id));
CREATE POLICY closing_read ON public.committee_closing_reports FOR SELECT TO authenticated USING(public.can_manage_committee_cycle(cycle_id));
CREATE OR REPLACE FUNCTION public.committee_write_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_TABLE_NAME='committee_cycles' AND TG_OP='UPDATE' AND NOT public.has_role(auth.uid(),'admin') AND (NEW.id,NEW.committee_code,NEW.academic_year) IS DISTINCT FROM (OLD.id,OLD.committee_code,OLD.academic_year) THEN RAISE EXCEPTION 'لا يمكن تغيير هوية اللجنة'; END IF;
 IF TG_TABLE_NAME='committee_sessions' THEN
  IF TG_OP='UPDATE' AND (NEW.id,NEW.cycle_id) IS DISTINCT FROM (OLD.id,OLD.cycle_id) THEN RAISE EXCEPTION 'لا يمكن نقل الاجتماع'; END IF;
  IF NEW.status='done' AND (btrim(NEW.minutes)='' OR NOT EXISTS(SELECT 1 FROM public.committee_actions WHERE session_id=NEW.id)) THEN RAISE EXCEPTION 'يلزم محضر وتوصية مسندة قبل إتمام الاجتماع'; END IF;
 END IF;
 IF TG_TABLE_NAME='committee_actions' THEN
  IF TG_OP='UPDATE' AND (NEW.id,NEW.cycle_id) IS DISTINCT FROM (OLD.id,OLD.cycle_id) THEN RAISE EXCEPTION 'لا يمكن نقل التكليف'; END IF;
  IF TG_OP='UPDATE' AND NOT public.can_manage_committee_cycle(OLD.cycle_id) AND (NEW.session_id,NEW.title,NEW.person_key,NEW.owner_id,NEW.owner_name,NEW.due_date) IS DISTINCT FROM (OLD.session_id,OLD.title,OLD.person_key,OLD.owner_id,OLD.owner_name,OLD.due_date) THEN RAISE EXCEPTION 'يمكنك تحديث التنفيذ والشواهد فقط'; END IF;
  IF btrim(NEW.title)='' OR btrim(NEW.owner_name)='' OR btrim(NEW.person_key)='' THEN RAISE EXCEPTION 'يلزم عنوان ومسؤول وموعد'; END IF;
  IF NEW.session_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.committee_sessions WHERE id=NEW.session_id AND cycle_id=NEW.cycle_id) THEN RAISE EXCEPTION 'الاجتماع لا يتبع اللجنة'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.committee_cycle_members WHERE cycle_id=NEW.cycle_id AND person_key=NEW.person_key AND user_id IS NOT DISTINCT FROM NEW.owner_id AND person_name=NEW.owner_name) THEN RAISE EXCEPTION 'المسؤول غير موجود في تشكيل اللجنة'; END IF;
  IF NEW.status='done' AND btrim(NEW.report)='' AND btrim(NEW.link)='' AND jsonb_array_length(NEW.files)=0 THEN RAISE EXCEPTION 'يلزم شاهد تنفيذ أو رابط أو تقرير'; END IF;
  IF NEW.status='done' THEN NEW.completed_at=coalesce(CASE WHEN TG_OP='UPDATE' THEN OLD.completed_at END,now()); ELSE NEW.completed_at=NULL; END IF;
 END IF;
 NEW.updated_at=now(); RETURN NEW;
END; $$;
CREATE TRIGGER committee_cycle_guard BEFORE UPDATE ON public.committee_cycles FOR EACH ROW EXECUTE FUNCTION public.committee_write_guard();
CREATE TRIGGER committee_session_guard BEFORE INSERT OR UPDATE ON public.committee_sessions FOR EACH ROW EXECUTE FUNCTION public.committee_write_guard();
CREATE TRIGGER committee_action_guard BEFORE INSERT OR UPDATE ON public.committee_actions FOR EACH ROW EXECUTE FUNCTION public.committee_write_guard();
CREATE OR REPLACE FUNCTION public.committee_preserve_completed_meeting() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF OLD.session_id IS NOT NULL AND (TG_OP='DELETE' OR NEW.session_id IS DISTINCT FROM OLD.session_id) AND EXISTS(SELECT 1 FROM public.committee_sessions WHERE id=OLD.session_id AND status='done') AND NOT EXISTS(SELECT 1 FROM public.committee_actions WHERE session_id=OLD.session_id AND id<>OLD.id) THEN RAISE EXCEPTION 'أعد فتح الاجتماع قبل إزالة توصيته الأخيرة'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END; $$;
CREATE TRIGGER committee_keep_recommendation BEFORE DELETE OR UPDATE ON public.committee_actions FOR EACH ROW EXECUTE FUNCTION public.committee_preserve_completed_meeting();
CREATE OR REPLACE FUNCTION public.committee_cycle_directory(_cycle uuid) RETURNS TABLE(person_key text,user_id uuid,full_name text,job_title text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF public.has_role(auth.uid(),'admin') THEN RETURN QUERY SELECT * FROM public.platform_people_directory(NULL); RETURN; END IF;
 IF NOT public.can_read_committee_cycle(_cycle) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 RETURN QUERY SELECT m.person_key,m.user_id,m.person_name,m.job_title FROM public.committee_cycle_members m WHERE m.cycle_id=_cycle;
END; $$;
REVOKE ALL ON FUNCTION public.committee_cycle_directory(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.committee_cycle_directory(uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.save_committee_closing_report(_cycle uuid,_title text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result uuid; payload jsonb;
BEGIN
 IF NOT public.can_manage_committee_cycle(_cycle) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 PERFORM 1 FROM public.committee_cycles WHERE id=_cycle FOR UPDATE;
 SELECT jsonb_build_object('cycle',to_jsonb(c),'members',coalesce((SELECT jsonb_agg(m ORDER BY m.created_at) FROM public.committee_cycle_members m WHERE m.cycle_id=c.id),'[]'::jsonb),'meetings',coalesce((SELECT jsonb_agg(m ORDER BY m.meeting_no) FROM public.committee_sessions m WHERE m.cycle_id=c.id),'[]'::jsonb),'actions',coalesce((SELECT jsonb_agg(a ORDER BY a.due_date) FROM public.committee_actions a WHERE a.cycle_id=c.id),'[]'::jsonb),'as_of',now(),'principal',(SELECT principal_name FROM public.school_profile WHERE id=1)) INTO payload FROM public.committee_cycles c WHERE c.id=_cycle;
 IF payload IS NULL THEN RAISE EXCEPTION 'اللجنة غير موجودة'; END IF;
 INSERT INTO public.committee_closing_reports(cycle_id,title,snapshot) VALUES(_cycle,coalesce(nullif(btrim(_title),''),'التقرير الختامي'),payload) RETURNING id INTO result; RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.save_committee_closing_report(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_committee_closing_report(uuid,text) TO authenticated,service_role;
-- Additive formation/duties backfill only: old meetings remain untouched and unclassified.
INSERT INTO public.committee_cycles(committee_code,name,duties)
 SELECT x.code,coalesce(cc.name,CASE x.code WHEN 'admin' THEN 'اللجنة الإدارية' WHEN 'guidance' THEN 'لجنة التوجيه والإرشاد' WHEN 'achievement' THEN 'لجنة التحصيل الدراسي' WHEN 'excellence' THEN 'لجنة التميز' WHEN 'fund' THEN 'فريق الصندوق المدرسي' WHEN 'safety' THEN 'فريق الأمن والسلامة المدرسية' ELSE x.code END),coalesce((SELECT string_agg(t.title,E'\n' ORDER BY t.created_at) FROM public.committee_tasks t WHERE t.committee_code=x.code),'')
 FROM (SELECT committee_code code FROM public.committee_members UNION SELECT committee_code FROM public.committee_tasks UNION SELECT committee_code FROM public.committee_meetings UNION SELECT code FROM public.custom_committees)x LEFT JOIN public.custom_committees cc ON cc.code=x.code;
INSERT INTO public.committee_cycle_members(cycle_id,person_key,user_id,person_name,job_title,member_role)
 SELECT c.id,coalesce(d.k,'legacy:'||m.id::text),d.uid,m.person_name,coalesce(d.j,''),m.member_role FROM public.committee_members m JOIN public.committee_cycles c ON c.committee_code=m.committee_code
 LEFT JOIN LATERAL (SELECT min(q.k) k,(array_agg(q.uid))[1] uid,min(q.j) j FROM (
 SELECT 'user:'||t.user_id::text k,t.user_id uid,'معلم' j FROM public.teachers t WHERE t.user_id IS NOT NULL AND public.circ_norm(t.full_name)=public.circ_norm(m.person_name)
 UNION SELECT 'user:'||s.user_id::text,s.user_id,s.position FROM public.staff s WHERE s.user_id IS NOT NULL AND public.circ_norm(s.full_name)=public.circ_norm(m.person_name)
 UNION SELECT 'user:'||p.user_id::text,p.user_id,p.job_title FROM public.profiles p WHERE public.circ_norm(p.display_name)=public.circ_norm(m.person_name)
 )q HAVING count(DISTINCT q.uid)=1)d ON true ON CONFLICT(cycle_id,person_key) DO NOTHING;
CREATE OR REPLACE FUNCTION public.committee_file_access(_name text,_write boolean) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE parts text[]; c uuid; r uuid;
BEGIN
 parts=string_to_array(_name,'/'); IF cardinality(parts)<>4 OR auth.uid() IS NULL THEN RETURN false; END IF;
 BEGIN c=parts[1]::uuid; r=parts[3]::uuid; EXCEPTION WHEN invalid_text_representation THEN RETURN false; END;
 IF parts[2]='meeting' THEN RETURN public.can_manage_committee_cycle(c) AND EXISTS(SELECT 1 FROM public.committee_sessions WHERE id=r AND cycle_id=c); END IF;
 IF parts[2]='action' THEN RETURN EXISTS(SELECT 1 FROM public.committee_actions WHERE id=r AND cycle_id=c AND (public.can_manage_committee_cycle(c) OR owner_id=auth.uid())); END IF;
 RETURN false;
END; $$;
REVOKE ALL ON FUNCTION public.committee_file_access(text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.committee_file_access(text,boolean) TO authenticated,service_role;
CREATE POLICY committee_files_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='school-committees' AND public.committee_file_access(name,false));
CREATE POLICY committee_files_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='school-committees' AND public.committee_file_access(name,true));
CREATE POLICY committee_files_delete ON storage.objects FOR DELETE TO authenticated USING(bucket_id='school-committees' AND public.committee_file_access(name,true));