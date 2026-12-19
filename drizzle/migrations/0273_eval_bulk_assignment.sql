CREATE OR REPLACE FUNCTION public.eval_set_assignments(_items jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE item jsonb; q public.eval_requirements; current_asg jsonb; primary_id uuid; helper_id uuid; wanted uuid[]; person record; count_changed integer := 0;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'غير مصرح' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(_items) IS DISTINCT FROM 'array' OR jsonb_array_length(_items)=0 OR jsonb_array_length(_items)>500 THEN RAISE EXCEPTION 'اختر متطلبات صالحة'; END IF;
 IF (SELECT count(DISTINCT x->>'req_id') FROM jsonb_array_elements(_items) x) <> jsonb_array_length(_items) THEN RAISE EXCEPTION 'متطلب مكرر'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(_items) ORDER BY value->>'req_id' LOOP
  SELECT * INTO q FROM public.eval_requirements WHERE id=(item->>'req_id')::uuid FOR UPDATE;
  IF NOT FOUND OR q.archived THEN RAISE EXCEPTION 'متطلب غير متاح؛ حدّث الصفحة'; END IF;
  IF q.updated_at IS DISTINCT FROM (item->>'updated_at')::timestamptz THEN RAISE EXCEPTION 'تغير المتطلب منذ المعاينة؛ حدّث الصفحة'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'user_id',a.user_id,'is_primary',a.is_primary) ORDER BY a.id),'[]'::jsonb) INTO current_asg FROM public.eval_assignees a WHERE a.req_id=q.id;
  IF current_asg IS DISTINCT FROM item->'expected' THEN RAISE EXCEPTION 'تغير الإسناد منذ المعاينة؛ حدّث الصفحة'; END IF;
  primary_id := (item->>'primary')::uuid;
  IF primary_id IS NULL OR jsonb_typeof(item->'helpers') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'حدد المسؤول الأساسي والمساعدين'; END IF;
  wanted := ARRAY[primary_id];
  FOR helper_id IN SELECT value::uuid FROM jsonb_array_elements_text(item->'helpers') LOOP
   IF helper_id IS NULL OR helper_id=ANY(wanted) THEN RAISE EXCEPTION 'المسؤول الأساسي والمساعدون يجب ألا يتكرروا'; END IF;
   wanted := array_append(wanted,helper_id);
  END LOOP;
  IF (SELECT count(*) FROM public.platform_people_directory() d WHERE d.user_id=ANY(wanted)) <> cardinality(wanted) THEN RAISE EXCEPTION 'أحد المسؤولين ليس حسابًا مرتبطًا بالمنصة'; END IF;
  IF EXISTS(SELECT 1 FROM public.eval_roles r WHERE r.id=q.role_id AND public.asg_norm(r.name) LIKE '%وكيل%') AND EXISTS(SELECT 1 FROM unnest(wanted) u WHERE NOT EXISTS(SELECT 1 FROM public.eval_role_members m WHERE m.role_id=q.role_id AND m.user_id=u)) THEN RAISE EXCEPTION 'أحد المختارين غير مرتبط بدور الوكيل المسؤول؛ راجع عضوية الدور' USING ERRCODE='42501'; END IF;
  DELETE FROM public.eval_assignees a WHERE a.req_id=q.id AND (NOT a.user_id=ANY(wanted) OR a.is_primary IS DISTINCT FROM (a.user_id=primary_id));
  FOR person IN SELECT d.user_id,d.full_name FROM public.platform_people_directory() d WHERE d.user_id=ANY(wanted) LOOP
   INSERT INTO public.eval_assignees(req_id,user_id,name,is_primary) SELECT q.id,person.user_id,person.full_name,person.user_id=primary_id WHERE NOT EXISTS(SELECT 1 FROM public.eval_assignees a WHERE a.req_id=q.id AND a.user_id=person.user_id);
  END LOOP;
  count_changed := count_changed+1;
 END LOOP;
 RETURN count_changed;
END;
$$;
REVOKE ALL ON FUNCTION public.eval_set_assignments(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.eval_set_assignments(jsonb) TO authenticated, service_role;