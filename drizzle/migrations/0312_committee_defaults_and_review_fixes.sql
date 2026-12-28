CREATE OR REPLACE FUNCTION public.committee_write_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_TABLE_NAME='committee_cycles' THEN
  IF TG_OP='UPDATE' THEN
   IF NOT public.has_role(auth.uid(),'admin') AND (NEW.id,NEW.committee_code,NEW.academic_year) IS DISTINCT FROM (OLD.id,OLD.committee_code,OLD.academic_year) THEN RAISE EXCEPTION 'لا يمكن تغيير هوية اللجنة'; END IF;
  END IF;
 ELSIF TG_TABLE_NAME='committee_sessions' THEN
  IF TG_OP='UPDATE' THEN IF (NEW.id,NEW.cycle_id) IS DISTINCT FROM (OLD.id,OLD.cycle_id) THEN RAISE EXCEPTION 'لا يمكن نقل الاجتماع'; END IF; END IF;
  IF NEW.status='done' AND NOT (NEW.legacy_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.committee_meetings WHERE id=NEW.legacy_id)) AND (btrim(NEW.minutes)='' OR NOT EXISTS(SELECT 1 FROM public.committee_actions WHERE session_id=NEW.id)) THEN RAISE EXCEPTION 'يلزم محضر وتوصية مسندة قبل إتمام الاجتماع'; END IF;
 ELSIF TG_TABLE_NAME='committee_actions' THEN
  IF TG_OP='UPDATE' THEN
   IF (NEW.id,NEW.cycle_id) IS DISTINCT FROM (OLD.id,OLD.cycle_id) THEN RAISE EXCEPTION 'لا يمكن نقل التكليف'; END IF;
   IF NOT public.can_manage_committee_cycle(OLD.cycle_id) AND (NEW.session_id,NEW.title,NEW.person_key,NEW.owner_id,NEW.owner_name,NEW.due_date) IS DISTINCT FROM (OLD.session_id,OLD.title,OLD.person_key,OLD.owner_id,OLD.owner_name,OLD.due_date) THEN RAISE EXCEPTION 'يمكنك تحديث التنفيذ والشواهد فقط'; END IF;
  END IF;
  IF btrim(NEW.title)='' OR btrim(NEW.owner_name)='' OR btrim(NEW.person_key)='' THEN RAISE EXCEPTION 'يلزم عنوان ومسؤول وموعد'; END IF;
  IF NEW.session_id IS NOT NULL THEN
   IF NOT EXISTS(SELECT 1 FROM public.committee_sessions WHERE id=NEW.session_id AND cycle_id=NEW.cycle_id) THEN RAISE EXCEPTION 'الاجتماع لا يتبع اللجنة'; END IF;
  END IF;
  IF TG_OP='INSERT' THEN
   IF NOT EXISTS(SELECT 1 FROM public.committee_cycle_members WHERE cycle_id=NEW.cycle_id AND person_key=NEW.person_key AND user_id IS NOT DISTINCT FROM NEW.owner_id AND person_name=NEW.owner_name) THEN RAISE EXCEPTION 'المسؤول غير موجود في تشكيل اللجنة'; END IF;
  ELSIF (NEW.person_key,NEW.owner_id,NEW.owner_name) IS DISTINCT FROM (OLD.person_key,OLD.owner_id,OLD.owner_name) THEN
   IF NOT EXISTS(SELECT 1 FROM public.committee_cycle_members WHERE cycle_id=NEW.cycle_id AND person_key=NEW.person_key AND user_id IS NOT DISTINCT FROM NEW.owner_id AND person_name=NEW.owner_name) THEN RAISE EXCEPTION 'المسؤول غير موجود في تشكيل اللجنة'; END IF;
  END IF;
  IF NEW.status='done' AND btrim(NEW.report)='' AND btrim(NEW.link)='' AND jsonb_array_length(NEW.files)=0 THEN RAISE EXCEPTION 'يلزم شاهد تنفيذ أو رابط أو تقرير'; END IF;
  IF NEW.status='done' THEN IF TG_OP='UPDATE' THEN NEW.completed_at=coalesce(OLD.completed_at,now()); ELSE NEW.completed_at=now(); END IF; ELSE NEW.completed_at=NULL; END IF;
 END IF;
 NEW.updated_at=now(); RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.can_read_committee_cycle(_cycle uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.can_manage_committee_cycle(_cycle) OR EXISTS(SELECT 1 FROM public.committee_cycle_members WHERE cycle_id=_cycle AND user_id=auth.uid())
  OR EXISTS(SELECT 1 FROM public.committee_cycle_members WHERE cycle_id=_cycle AND user_id IS NULL AND btrim(person_name)=ANY(public.my_person_names()));
$$;

INSERT INTO public.committee_sessions(cycle_id, meeting_no, title, starts_at, agenda, decisions, attendees, status, legacy_id, created_at)
SELECT c.id,
 coalesce((SELECT max(s.meeting_no) FROM public.committee_sessions s WHERE s.cycle_id=c.id),0) + row_number() OVER (PARTITION BY c.id ORDER BY m.meeting_date, m.created_at),
 coalesce(nullif(btrim(m.title),''),'اجتماع'), (m.meeting_date::text||' 12:00:00+03')::timestamptz, coalesce(m.agenda,''), coalesce(m.decisions,''), coalesce(m.attendees,'[]'::jsonb), 'done', m.id, m.created_at
FROM public.committee_meetings m
JOIN LATERAL (SELECT coalesce((SELECT cc.name FROM public.custom_committees cc WHERE cc.code=m.committee_code), CASE m.committee_code WHEN 'admin' THEN 'اللجنة الإدارية' WHEN 'guidance' THEN 'لجنة التوجيه والإرشاد' WHEN 'achievement' THEN 'لجنة التحصيل الدراسي' WHEN 'excellence' THEN 'لجنة التميز' WHEN 'fund' THEN 'فريق الصندوق المدرسي' WHEN 'safety' THEN 'فريق الأمن والسلامة المدرسية' END) AS name) n ON true
JOIN public.committee_cycles c ON c.academic_year=1448 AND btrim(c.name)=btrim(n.name)
WHERE NOT EXISTS (SELECT 1 FROM public.committee_sessions s WHERE s.legacy_id=m.id);

ALTER TABLE public.committee_cycles ALTER COLUMN cadence SET DEFAULT 'monthly';
UPDATE public.committee_cycles SET cadence='monthly' WHERE cadence='plan' AND starts_on IS NULL AND ends_on IS NULL AND required_meetings=0;