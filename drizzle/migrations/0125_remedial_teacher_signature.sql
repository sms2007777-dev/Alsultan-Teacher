ALTER TABLE public.remedial_plan_approvals ADD COLUMN IF NOT EXISTS signature text;
CREATE OR REPLACE FUNCTION public.save_remedial_steps(_analysis_id uuid,_plan_id text,_official jsonb,_approve boolean,_signature text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.result_analyses; p jsonb; idx int; tid uuid; tname text; adm boolean;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'يلزم تسجيل الدخول'; END IF;
 adm := public.has_role(auth.uid(),'admin');
 SELECT * INTO r FROM public.result_analyses WHERE id=_analysis_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'الخطة غير متاحة'; END IF;
 SELECT id,full_name INTO tid,tname FROM public.teachers WHERE user_id=auth.uid() AND id=ANY(r.teacher_ids) LIMIT 1;
 IF NOT adm AND (tid IS NULL OR NOT public.has_role(auth.uid(),'teacher')) THEN RAISE EXCEPTION 'الخطة غير مسندة لك'; END IF;
 IF _approve AND (tid IS NULL OR NOT public.has_role(auth.uid(),'teacher')) THEN RAISE EXCEPTION 'الاعتماد للمعلم المسند فقط'; END IF;
 IF jsonb_typeof(_official) IS DISTINCT FROM 'object' OR octet_length(_official::text)>100000 THEN RAISE EXCEPTION 'بيانات غير صالحة'; END IF;
 SELECT value,(ordinality-1)::int INTO p,idx FROM jsonb_array_elements(coalesce(r.wizard->'plans','[]'::jsonb)) WITH ORDINALITY WHERE value->>'id'=_plan_id;
 IF p IS NULL OR p->>'type'<>'rem' THEN RAISE EXCEPTION 'الخطة العلاجية غير موجودة'; END IF;
 IF _approve AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_official->'steps')='array' THEN _official->'steps' ELSE '[]'::jsonb END) s WHERE length(trim(coalesce(s->>'action','')))>0) THEN RAISE EXCEPTION 'اكتب خطوة علاجية واحدة على الأقل'; END IF;
 IF _approve AND (coalesce(_signature,'') NOT LIKE 'data:image/png;base64,%' OR length(_signature)>400000) THEN RAISE EXCEPTION 'التوقيع اليدوي مطلوب'; END IF;
 IF _approve THEN
 IF nullif(trim(r.subject),'') IS NULL OR _official->>'subjectReviewed' IS DISTINCT FROM r.subject THEN RAISE EXCEPTION 'راجع ارتباط المهارات والأهداف بالمادة'; END IF;
 IF jsonb_typeof(_official->'goals') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'أضف أهدافًا قابلة للقياس'; END IF;
 IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_official->'goals') g WHERE length(trim(coalesce(g->>'skill','')))>0) OR EXISTS (SELECT 1 FROM jsonb_array_elements(_official->'goals') g WHERE length(trim(coalesce(g->>'skill','')))>0 AND (length(trim(coalesce(g->>'current','')))=0 OR length(trim(coalesce(g->>'target','')))=0)) THEN RAISE EXCEPTION 'أكمل المهارات ومستوياتها الحالية والمستهدفة'; END IF;
 END IF;
 p := jsonb_set(p,'{official}',_official);
 UPDATE public.result_analyses SET wizard=jsonb_set(r.wizard,ARRAY['plans',idx::text],p) WHERE id=r.id;
 IF _approve THEN
 INSERT INTO public.remedial_plan_approvals(analysis_id,plan_id,teacher_user_id,teacher_name,signature,snapshot,approved_at) VALUES(r.id,_plan_id,auth.uid(),tname,_signature,public.remedial_plan_snapshot(p),now()) ON CONFLICT(analysis_id,plan_id) DO UPDATE SET teacher_user_id=excluded.teacher_user_id,teacher_name=excluded.teacher_name,signature=excluded.signature,snapshot=excluded.snapshot,approved_at=excluded.approved_at;
 END IF;
 RETURN p;
END $$;
REVOKE ALL ON FUNCTION public.save_remedial_steps(uuid,text,jsonb,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_remedial_steps(uuid,text,jsonb,boolean,text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.save_remedial_steps(uuid,text,jsonb,boolean) FROM authenticated;