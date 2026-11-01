CREATE TABLE public.remedial_plan_approvals (
 analysis_id uuid NOT NULL REFERENCES public.result_analyses(id) ON DELETE CASCADE,
 plan_id text NOT NULL,
 teacher_user_id uuid NOT NULL,
 teacher_name text NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT now(),
 snapshot jsonb NOT NULL,
 PRIMARY KEY (analysis_id,plan_id)
);
GRANT SELECT ON public.remedial_plan_approvals TO authenticated;
GRANT ALL ON public.remedial_plan_approvals TO service_role;
ALTER TABLE public.remedial_plan_approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY remedial_plan_approval_read ON public.remedial_plan_approvals FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.result_analyses r WHERE r.id=analysis_id));
CREATE FUNCTION public.remedial_plan_snapshot(p jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT p - ARRAY['sessions','post','parentCards','status']::text[] $$;
CREATE FUNCTION public.remedial_plan_invalidate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 DELETE FROM public.remedial_plan_approvals a WHERE a.analysis_id=NEW.id AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(NEW.wizard->'plans','[]'::jsonb)) p WHERE p->>'id'=a.plan_id AND public.remedial_plan_snapshot(p)=a.snapshot);
 RETURN NEW;
END $$;
CREATE TRIGGER remedial_plan_invalidate AFTER UPDATE OF wizard ON public.result_analyses FOR EACH ROW EXECUTE FUNCTION public.remedial_plan_invalidate();
CREATE FUNCTION public.save_remedial_steps(_analysis_id uuid,_plan_id text,_official jsonb,_approve boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
 p := jsonb_set(p,'{official}',_official);
 UPDATE public.result_analyses SET wizard=jsonb_set(r.wizard,ARRAY['plans',idx::text],p) WHERE id=r.id;
 IF _approve THEN
 INSERT INTO public.remedial_plan_approvals(analysis_id,plan_id,teacher_user_id,teacher_name,snapshot,approved_at) VALUES(r.id,_plan_id,auth.uid(),tname,public.remedial_plan_snapshot(p),now()) ON CONFLICT(analysis_id,plan_id) DO UPDATE SET teacher_user_id=excluded.teacher_user_id,teacher_name=excluded.teacher_name,snapshot=excluded.snapshot,approved_at=excluded.approved_at;
 END IF;
 RETURN p;
END $$;
REVOKE ALL ON FUNCTION public.save_remedial_steps(uuid,text,jsonb,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_remedial_steps(uuid,text,jsonb,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.remedial_plan_invalidate() FROM PUBLIC,anon,authenticated;