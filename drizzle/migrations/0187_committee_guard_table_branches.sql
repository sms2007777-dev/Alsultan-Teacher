CREATE OR REPLACE FUNCTION public.committee_write_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_TABLE_NAME='committee_cycles' THEN
  IF TG_OP='UPDATE' THEN
   IF NOT public.has_role(auth.uid(),'admin') AND (NEW.id,NEW.committee_code,NEW.academic_year) IS DISTINCT FROM (OLD.id,OLD.committee_code,OLD.academic_year) THEN RAISE EXCEPTION 'لا يمكن تغيير هوية اللجنة'; END IF;
  END IF;
 ELSIF TG_TABLE_NAME='committee_sessions' THEN
  IF TG_OP='UPDATE' THEN IF (NEW.id,NEW.cycle_id) IS DISTINCT FROM (OLD.id,OLD.cycle_id) THEN RAISE EXCEPTION 'لا يمكن نقل الاجتماع'; END IF; END IF;
  IF NEW.status='done' AND (btrim(NEW.minutes)='' OR NOT EXISTS(SELECT 1 FROM public.committee_actions WHERE session_id=NEW.id)) THEN RAISE EXCEPTION 'يلزم محضر وتوصية مسندة قبل إتمام الاجتماع'; END IF;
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