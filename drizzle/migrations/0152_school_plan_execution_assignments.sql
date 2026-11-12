ALTER TABLE public.school_plans ADD COLUMN uploaded_plan boolean NOT NULL DEFAULT false;
CREATE FUNCTION public.plan_execution_directory(_category text) RETURNS TABLE(user_id uuid,full_name text,job_title text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT DISTINCT p.user_id,coalesce(nullif(s.full_name,''),nullif(t.full_name,''),p.display_name),coalesce(nullif(s.position,''),CASE WHEN t.id IS NOT NULL THEN 'معلم' ELSE p.job_title END) FROM public.profiles p LEFT JOIN public.teachers t ON t.user_id=p.user_id LEFT JOIN public.staff s ON s.user_id=p.user_id AND s.is_active WHERE auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin') OR _category=ANY(public.my_plan_categories())) AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.user_id AND r.role IN ('admin','teacher','staff')); $$;
REVOKE ALL ON FUNCTION public.plan_execution_directory(text) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.plan_execution_directory(text) TO authenticated;
CREATE FUNCTION public.my_plan_execution_tasks() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT coalesce(jsonb_agg(jsonb_build_object('plan_id',p.id,'title',p.title,'category',p.category,'item',i)),'[]'::jsonb) FROM public.school_plans p CROSS JOIN LATERAL jsonb_array_elements(p.items) i WHERE auth.uid() IS NOT NULL AND i->>'assignee_id'=auth.uid()::text; $$;
REVOKE ALL ON FUNCTION public.my_plan_execution_tasks() FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.my_plan_execution_tasks() TO authenticated;
CREATE FUNCTION public.plan_execution_file_access(_name text,_write boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.school_plans p CROSS JOIN LATERAL jsonb_array_elements(p.items) i WHERE p.id::text=split_part(_name,'/',1) AND split_part(_name,'/',2)='execution' AND i->>'id'=split_part(_name,'/',3) AND (public.has_role(auth.uid(),'admin') OR p.category=ANY(public.my_plan_categories()) OR i->>'assignee_id'=auth.uid()::text) AND CASE WHEN _write THEN split_part(_name,'/',4)=auth.uid()::text ELSE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(i->'attachments','[]'::jsonb)) a WHERE a->>'path'=_name) END); $$;
REVOKE ALL ON FUNCTION public.plan_execution_file_access(text,boolean) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.plan_execution_file_access(text,boolean) TO authenticated;
CREATE POLICY "Assigned plan evidence read" ON storage.objects FOR SELECT TO authenticated USING(bucket_id='school-plans' AND public.plan_execution_file_access(name,false));
CREATE POLICY "Assigned plan evidence upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='school-plans' AND public.plan_execution_file_access(name,true));
CREATE POLICY "Assigned plan evidence cleanup" ON storage.objects FOR DELETE TO authenticated USING(bucket_id='school-plans' AND public.plan_execution_file_access(name,true));
CREATE FUNCTION public.save_plan_execution(_plan uuid,_item text,_expected jsonb,_patch jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.school_plans; old jsonb; result_item jsonb; a jsonb;
BEGIN
 SELECT * INTO p FROM public.school_plans WHERE id=_plan FOR UPDATE;
 SELECT value INTO old FROM jsonb_array_elements(p.items) WHERE value->>'id'=_item;
 IF auth.uid() IS NULL OR old IS NULL OR NOT(public.has_role(auth.uid(),'admin') OR p.category=ANY(public.my_plan_categories()) OR coalesce(old->>'assignee_id','')=auth.uid()::text) THEN RAISE EXCEPTION 'غير مصرح بتسجيل تنفيذ هذا البند'; END IF;
 IF old IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغير البند؛ أعد تحميله قبل الحفظ'; END IF;
 IF _patch - ARRAY['status','progress','done_on','evidence','note','attachments'] <> '{}'::jsonb THEN RAISE EXCEPTION 'لا يمكن تعديل مسؤولية البند أو نصه'; END IF;
 IF _patch->>'status' IS NOT NULL AND _patch->>'status' NOT IN ('done','progress','not') THEN RAISE EXCEPTION 'حالة غير صالحة'; END IF;
 IF (_patch->>'progress')::numeric NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'نسبة غير صالحة'; END IF;
 IF coalesce(_patch->>'done_on','')<>'' THEN PERFORM (_patch->>'done_on')::date; END IF;
 IF length(coalesce(_patch->>'note',''))>2000 OR length(coalesce(_patch->>'evidence',''))>1000 OR jsonb_typeof(coalesce(_patch->'attachments','[]'::jsonb))<>'array' THEN RAISE EXCEPTION 'بيانات غير صالحة'; END IF;
 FOR a IN SELECT value FROM jsonb_array_elements(coalesce(_patch->'attachments','[]'::jsonb)) LOOP
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(old->'attachments','[]'::jsonb)) x WHERE x=a) THEN
 IF split_part(a->>'path','/',1)<>_plan::text OR split_part(a->>'path','/',2)<>'execution' OR split_part(a->>'path','/',3)<>_item OR split_part(a->>'path','/',4)<>auth.uid()::text OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='school-plans' AND o.name=a->>'path') THEN RAISE EXCEPTION 'شاهد غير صالح'; END IF;
 END IF; END LOOP;
 result_item=old||_patch;
 UPDATE public.school_plans SET items=(SELECT jsonb_agg(CASE WHEN value->>'id'=_item THEN result_item ELSE value END ORDER BY ord) FROM jsonb_array_elements(p.items) WITH ORDINALITY x(value,ord)),updated_at=clock_timestamp() WHERE id=_plan;
 RETURN result_item;
END; $$;
REVOKE ALL ON FUNCTION public.save_plan_execution(uuid,text,jsonb,jsonb) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.save_plan_execution(uuid,text,jsonb,jsonb) TO authenticated;
CREATE FUNCTION public.save_school_plan_items(_plan uuid,_expected timestamptz,_title text,_items jsonb,_file_path text,_file_name text,_uploaded boolean) RETURNS public.school_plans LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.school_plans; i jsonb;
BEGIN
 SELECT * INTO p FROM public.school_plans WHERE id=_plan FOR UPDATE;
 IF auth.uid() IS NULL OR p.id IS NULL OR NOT(public.has_role(auth.uid(),'admin') OR p.category=ANY(public.my_plan_categories())) THEN RAISE EXCEPTION 'غير مصرح بحفظ الخطة'; END IF;
 IF p.updated_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغيرت متابعة الخطة؛ أعد فتحها قبل الحفظ حتى لا تضيع التعديلات'; END IF;
 IF jsonb_typeof(_items)<>'array' OR length(trim(_title))=0 THEN RAISE EXCEPTION 'بيانات الخطة غير صالحة'; END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(_items))<>(SELECT count(DISTINCT value->>'id') FROM jsonb_array_elements(_items)) THEN RAISE EXCEPTION 'معرفات البنود غير صالحة'; END IF;
 FOR i IN SELECT value FROM jsonb_array_elements(_items) LOOP
 IF length(coalesce(i->>'text',''))=0 THEN RAISE EXCEPTION 'نص البند مطلوب'; END IF;
 IF coalesce(i->>'assignee_id','')<>'' AND NOT EXISTS(SELECT 1 FROM public.plan_execution_directory(p.category) d WHERE d.user_id::text=i->>'assignee_id') THEN RAISE EXCEPTION 'اختر مسؤولًا من حسابات المنصة'; END IF;
 END LOOP;
 UPDATE public.school_plans SET title=trim(_title),items=_items,file_path=_file_path,file_name=_file_name,uploaded_plan=p.uploaded_plan OR _uploaded,updated_at=clock_timestamp() WHERE id=_plan RETURNING * INTO p; RETURN p;
END; $$;
REVOKE ALL ON FUNCTION public.save_school_plan_items(uuid,timestamptz,text,jsonb,text,text,boolean) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.save_school_plan_items(uuid,timestamptz,text,jsonb,text,text,boolean) TO authenticated;