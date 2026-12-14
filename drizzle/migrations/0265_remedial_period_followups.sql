CREATE OR REPLACE FUNCTION public.remedial_plan_snapshot(p jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT p - ARRAY['sessions','post','parentCards','status','periodFollowups','continuityKey','originAnalysisId','continuedFromPeriod','closureDecision']::text[]
$$;

CREATE FUNCTION public.save_remedial_steps(_analysis_id uuid,_plan_id text,_official jsonb,_approve boolean,_signature text,_period_followup jsonb DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 r public.result_analyses;
 p jsonb;
 idx int;
 tid uuid;
 tname text;
 adm boolean;
 origin_text text;
 approved_id uuid;
 is_locked boolean;
 current_period text;
 student_name text;
 score_key text;
 score_matches int;
 computed_score numeric;
 computed_max numeric;
 merged_followup jsonb;
 remaining_followups jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'يلزم تسجيل الدخول'; END IF;
 adm := public.has_role(auth.uid(),'admin');
 SELECT * INTO r FROM public.result_analyses WHERE id=_analysis_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'الخطة غير متاحة'; END IF;
 SELECT id,full_name INTO tid,tname FROM public.teachers WHERE user_id=auth.uid() AND id=ANY(r.teacher_ids) LIMIT 1;
 IF NOT adm AND (tid IS NULL OR NOT public.has_role(auth.uid(),'teacher')) THEN RAISE EXCEPTION 'الخطة غير مسندة لك'; END IF;
 IF _approve AND (tid IS NULL OR NOT public.has_role(auth.uid(),'teacher')) THEN RAISE EXCEPTION 'الاعتماد للمعلم المسند فقط'; END IF;
 IF jsonb_typeof(_official) IS DISTINCT FROM 'object' OR octet_length(_official::text)>100000 THEN RAISE EXCEPTION 'بيانات غير صالحة'; END IF;
 IF _period_followup IS NOT NULL AND (jsonb_typeof(_period_followup) IS DISTINCT FROM 'object' OR octet_length(_period_followup::text)>50000) THEN RAISE EXCEPTION 'متابعة الفترة غير صالحة'; END IF;
 SELECT value,(ordinality-1)::int INTO p,idx FROM jsonb_array_elements(coalesce(r.wizard->'plans','[]'::jsonb)) WITH ORDINALITY WHERE value->>'id'=_plan_id;
 IF p IS NULL OR p->>'type'<>'rem' THEN RAISE EXCEPTION 'الخطة العلاجية غير موجودة'; END IF;
 origin_text := coalesce(nullif(p->>'originAnalysisId',''),r.id::text);
 SELECT a.analysis_id INTO approved_id FROM public.remedial_plan_approvals a WHERE a.analysis_id::text=origin_text AND a.plan_id=_plan_id LIMIT 1;
 is_locked := approved_id IS NOT NULL OR (nullif(p->>'continuedFromPeriod','') IS NOT NULL) OR (nullif(p->>'originAnalysisId','') IS NOT NULL AND p->>'originAnalysisId'<>r.id::text);
 IF _approve AND is_locked THEN RAISE EXCEPTION 'الخطة المعتمدة أو المستمرة مقفلة؛ تُضاف متابعة الفترة فقط'; END IF;
 IF is_locked AND (p ? 'official') AND _official IS DISTINCT FROM p->'official' THEN RAISE EXCEPTION 'التشخيص والأهداف في الخطة المعتمدة أو المستمرة مقفلة'; END IF;
 IF _approve AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_official->'steps')='array' THEN _official->'steps' ELSE '[]'::jsonb END) s WHERE length(trim(coalesce(s->>'action','')))>0) THEN RAISE EXCEPTION 'اكتب إجراءً علاجيًا واحدًا على الأقل'; END IF;
 IF _approve AND (coalesce(_signature,'') NOT LIKE 'data:image/png;base64,%' OR length(_signature)>400000) THEN RAISE EXCEPTION 'التوقيع اليدوي مطلوب'; END IF;
 IF _approve THEN
  IF nullif(trim(r.subject),'') IS NULL OR _official->>'subjectReviewed' IS DISTINCT FROM r.subject THEN RAISE EXCEPTION 'راجع ارتباط المهارات والأهداف بالمادة'; END IF;
  IF jsonb_typeof(_official->'goals') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'أضف أهدافًا قابلة للقياس'; END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_official->'goals') g WHERE length(trim(coalesce(g->>'skill','')))>0) OR EXISTS (SELECT 1 FROM jsonb_array_elements(_official->'goals') g WHERE length(trim(coalesce(g->>'skill','')))>0 AND (length(trim(coalesce(g->>'current','')))=0 OR length(trim(coalesce(g->>'target','')))=0)) THEN RAISE EXCEPTION 'أكمل المهارات ومستوياتها الحالية والمستهدفة'; END IF;
 END IF;
 IF NOT is_locked THEN p := jsonb_set(p,'{official}',_official); END IF;
 IF _period_followup IS NOT NULL THEN
  current_period := coalesce(r.wizard->'info'->>'period','');
  IF current_period NOT IN ('p1','p2','final') OR _period_followup->>'period' IS DISTINCT FROM current_period THEN RAISE EXCEPTION 'متابعة الفترة لا تطابق التحليل الحالي'; END IF;
  student_name := coalesce(p->'students'->>0,'');
  score_key := CASE WHEN r.wizard->'set'->>'mode'='compare' THEN 'b' ELSE 'a' END;
  SELECT count(*),max(CASE WHEN jsonb_typeof(st.value->score_key)='number' THEN (st.value->>score_key)::numeric END)
   INTO score_matches,computed_score
   FROM jsonb_array_elements(coalesce(r.wizard->'classes','[]'::jsonb)) WITH ORDINALITY cls
   CROSS JOIN LATERAL jsonb_array_elements(coalesce(cls.value->'st','[]'::jsonb)) st
   WHERE cls.ordinality<=coalesce(nullif(r.wizard->'set'->>'count','')::int,2147483647)
    AND regexp_replace(btrim(coalesce(st.value->>'n','')),'\s+',' ','g')=regexp_replace(btrim(student_name),'\s+',' ','g');
  IF score_matches=0 THEN
   SELECT count(*),max(CASE WHEN jsonb_typeof(st.value)='number' THEN (st.value)::numeric END)
    INTO score_matches,computed_score
    FROM jsonb_array_elements(coalesce(r.students,'[]'::jsonb)) st
    WHERE regexp_replace(btrim(coalesce(st.value->>'name','')),'\s+',' ','g')=regexp_replace(btrim(student_name),'\s+',' ','g');
   computed_max := coalesce(nullif(r.wizard->'set'->>'max','')::numeric,r.max_score);
  ELSE
   computed_max := coalesce(nullif(r.wizard->'set'->>'max','')::numeric,r.max_score);
  END IF;
  IF score_matches<>1 THEN RAISE EXCEPTION 'تعذر تحديد درجة الطالب بسبب غياب الاسم أو تكراره'; END IF;
  IF computed_score IS NOT NULL AND (computed_score<0 OR computed_score>computed_max) THEN RAISE EXCEPTION 'درجة الطالب في التحليل غير صالحة'; END IF;
  SELECT f.value INTO merged_followup FROM jsonb_array_elements(coalesce(p->'periodFollowups','[]'::jsonb)) f WHERE f.value->>'period'=current_period LIMIT 1;
  merged_followup := coalesce(merged_followup,'{}'::jsonb) || _period_followup || jsonb_build_object('analysisId',r.id::text,'period',current_period,'score',computed_score,'max',computed_max);
  SELECT jsonb_agg(f.value) INTO remaining_followups FROM jsonb_array_elements(coalesce(p->'periodFollowups','[]'::jsonb)) f WHERE f.value->>'period' IS DISTINCT FROM current_period;
  p := jsonb_set(p,'{periodFollowups}',coalesce(remaining_followups,'[]'::jsonb) || jsonb_build_array(merged_followup),true);
  IF merged_followup->>'decision'='تحققت الأهداف' THEN
   p := jsonb_set(jsonb_set(p,'{status}','"done"'::jsonb,true),'{closureDecision}','"تحققت الأهداف"'::jsonb,true);
  END IF;
 END IF;
 UPDATE public.result_analyses SET wizard=jsonb_set(r.wizard,ARRAY['plans',idx::text],p) WHERE id=r.id;
 IF _approve THEN
  INSERT INTO public.remedial_plan_approvals(analysis_id,plan_id,teacher_user_id,teacher_name,signature,snapshot,approved_at) VALUES(r.id,_plan_id,auth.uid(),tname,_signature,public.remedial_plan_snapshot(p),now()) ON CONFLICT(analysis_id,plan_id) DO NOTHING;
 END IF;
 RETURN p;
END $$;
REVOKE ALL ON FUNCTION public.save_remedial_steps(uuid,text,jsonb,boolean,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_remedial_steps(uuid,text,jsonb,boolean,text,jsonb) TO authenticated;
