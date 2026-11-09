CREATE OR REPLACE FUNCTION public.eval_can_approve() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT coalesce(auth.uid() = 'a77e60f2-b013-4b94-ad5d-66f9cc178959'::uuid AND public.has_role(auth.uid(), 'admin'), false) $$;
REVOKE ALL ON FUNCTION public.eval_can_approve() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.eval_can_approve() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.eval_approval_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'completed' AND (TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status) AND NOT public.eval_can_approve() THEN
    RAISE EXCEPTION 'اعتماد شواهد التقويم متاح لصاحب المنصة فقط' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.eval_approval_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER eval_approval_guard_t BEFORE INSERT OR UPDATE OF status ON public.eval_requirements FOR EACH ROW EXECUTE FUNCTION public.eval_approval_guard();

CREATE OR REPLACE FUNCTION public.eval_set_status(_id uuid, _status text, _note text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.eval_requirements; rev boolean := public.eval_is_reviewer(); mine boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'غير مصرح' USING ERRCODE='42501'; END IF;
  IF _status='completed' AND NOT public.eval_can_approve() THEN RAISE EXCEPTION 'اعتماد شواهد التقويم متاح لصاحب المنصة فقط' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM public.eval_requirements WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'غير موجود'; END IF;
  mine := EXISTS (SELECT 1 FROM public.eval_assignees WHERE req_id=_id AND user_id=auth.uid());
  IF _status IN ('in_progress','submitted') THEN
    IF NOT (mine OR rev) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
    IF _status='submitted' AND NOT EXISTS (SELECT 1 FROM public.eval_evidence WHERE req_id=_id AND NOT superseded) THEN RAISE EXCEPTION 'ارفع شاهدًا واحدًا على الأقل قبل الإرسال للمراجعة'; END IF;
  ELSIF _status IN ('completed','needs_completion','not_started') THEN
    IF NOT rev THEN RAISE EXCEPTION 'الاعتماد والإعادة للمراجع فقط'; END IF;
    IF _status='needs_completion' AND coalesce(trim(_note),'')='' THEN RAISE EXCEPTION 'اكتب ملاحظة الاستكمال'; END IF;
  ELSE RAISE EXCEPTION 'حالة غير صحيحة'; END IF;
  UPDATE public.eval_requirements SET status=_status, review_notes=CASE WHEN _status IN ('needs_completion','completed') THEN coalesce(_note,'') ELSE review_notes END WHERE id=_id;
  IF coalesce(trim(_note),'')<>'' THEN PERFORM public.eval_log(_id,'ملاحظة',_note); END IF;
  IF _status IN ('needs_completion','completed') THEN
    INSERT INTO public.eval_notifications(user_id,req_id,title,body) SELECT user_id,_id, CASE WHEN _status='completed' THEN 'اعتُمد المتطلب' ELSE 'أُعيد المتطلب للاستكمال' END, r.title||CASE WHEN coalesce(_note,'')<>'' THEN ' — '||_note ELSE '' END FROM public.eval_assignees WHERE req_id=_id;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.eval_set_status(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.eval_set_status(uuid,text,text) TO authenticated, service_role;