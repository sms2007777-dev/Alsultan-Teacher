CREATE OR REPLACE FUNCTION public.staff_performance_eligible(_staff uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.staff WHERE id=_staff AND is_active AND position !~ '(مدير|وكيل|موجه|موجّه|رائد|معلم|محضر|مصادر)' AND position ~ '(إداري|اداري|سكرتير|كاتب|ناسخ|مسجل|حارس|خدمات)');
$$;
REVOKE ALL ON FUNCTION public.staff_performance_eligible(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_performance_eligible(uuid) TO authenticated,service_role;
CREATE TABLE public.staff_performance_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 staff_id uuid NOT NULL REFERENCES public.staff(id),
 academic_year text NOT NULL DEFAULT '1448',
 period text NOT NULL DEFAULT 'midterm' CHECK(period IN ('midterm','final')),
 job_title text NOT NULL DEFAULT '',
 goals jsonb NOT NULL DEFAULT '[]'::jsonb,
 competencies jsonb NOT NULL DEFAULT '[]'::jsonb,
 growth jsonb NOT NULL DEFAULT '[]'::jsonb,
 objectives_share numeric CHECK(objectives_share BETWEEN 0 AND 100),
 strengths text NOT NULL DEFAULT '', improvements text NOT NULL DEFAULT '', feedback text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved')),
 approved_at timestamptz, approved_by uuid,
 acknowledged_at timestamptz, employee_comment text NOT NULL DEFAULT '',
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(staff_id,academic_year,period)
);
GRANT SELECT ON public.staff_performance_reviews TO authenticated;
GRANT ALL ON public.staff_performance_reviews TO service_role;
ALTER TABLE public.staff_performance_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_performance_admin_read ON public.staff_performance_reviews FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE POLICY staff_performance_own_approved ON public.staff_performance_reviews FOR SELECT TO authenticated USING(status='approved' AND EXISTS(SELECT 1 FROM public.staff s WHERE s.id=staff_id AND s.user_id=auth.uid() AND s.is_active));
CREATE OR REPLACE FUNCTION public.save_staff_performance(_id uuid,_expected timestamptz,_data jsonb,_approve boolean DEFAULT false)
RETURNS public.staff_performance_reviews LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.staff_performance_reviews; g jsonb; c jsonb; item jsonb; total numeric; sid uuid; yr text; pr text;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 sid:=(_data->>'staff_id')::uuid; yr:=_data->>'academic_year'; pr:=_data->>'period';
 IF NOT public.staff_performance_eligible(sid) THEN RAISE EXCEPTION 'اختر موظفاً من الهيئة الإدارية المساندة'; END IF;
 IF yr IS NULL OR yr !~ '^14[0-9]{2}$' OR pr IS NULL OR pr NOT IN ('midterm','final') THEN RAISE EXCEPTION 'تحقق من العام والفترة'; END IF;
 IF _id IS NOT NULL THEN
  SELECT * INTO r FROM public.staff_performance_reviews WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR _expected IS NULL OR r.updated_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغيرت البطاقة؛ أعد فتحها قبل الحفظ'; END IF;
  IF r.staff_id<>sid OR r.academic_year<>yr OR r.period<>pr THEN RAISE EXCEPTION 'لا يمكن تغيير نطاق بطاقة محفوظة'; END IF;
 END IF;
 g:=coalesce(_data->'goals','[]'::jsonb); c:=coalesce(_data->'competencies','[]'::jsonb);
 IF jsonb_typeof(g)<>'array' OR jsonb_typeof(c)<>'array' OR jsonb_typeof(coalesce(_data->'growth','[]'::jsonb))<>'array' THEN RAISE EXCEPTION 'بيانات غير صالحة'; END IF;
 FOREACH item IN ARRAY ARRAY(SELECT value FROM jsonb_array_elements(g||c)) LOOP
  IF coalesce(item->>'id','')='' OR coalesce(trim(item->>'title'),'')='' OR jsonb_typeof(item->'weight') IS DISTINCT FROM 'number' OR (item->>'weight')::numeric<0 OR (item->>'weight')::numeric>100 THEN RAISE EXCEPTION 'تحقق من العناوين والأوزان'; END IF;
  IF item->'score' IS NOT NULL AND item->'score'<>'null'::jsonb AND (jsonb_typeof(item->'score') IS DISTINCT FROM 'number' OR (item->>'score')::numeric NOT IN(1,2,3,4,5)) THEN RAISE EXCEPTION 'الدرجة من ١ إلى ٥'; END IF;
 END LOOP;
 IF (SELECT count(*) FROM jsonb_array_elements(g))<>(SELECT count(DISTINCT value->>'id') FROM jsonb_array_elements(g)) THEN RAISE EXCEPTION 'الهدف مكرر'; END IF;
 IF _approve THEN
  IF jsonb_array_length(g)=0 OR jsonb_array_length(c)=0 THEN RAISE EXCEPTION 'أكمل الأهداف والجدارات'; END IF;
  SELECT sum((value->>'weight')::numeric) INTO total FROM jsonb_array_elements(g);
  IF abs(total-100)>0.001 THEN RAISE EXCEPTION 'مجموع أوزان الأهداف يجب أن يكون ١٠٠'; END IF;
  SELECT sum((value->>'weight')::numeric) INTO total FROM jsonb_array_elements(c);
  IF abs(total-100)>0.001 THEN RAISE EXCEPTION 'مجموع أوزان الجدارات يجب أن يكون ١٠٠'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(g||c) WHERE coalesce(value->>'score','')='' OR (value->>'weight')::numeric<=0) THEN RAISE EXCEPTION 'أكمل جميع الدرجات والأوزان'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(g) WHERE coalesce(trim(value->>'target'),'')='' OR coalesce(trim(value->>'criterion'),'')='' OR coalesce(value->>'due_date','')='' OR coalesce(trim(value->>'evidence'),'')='') THEN RAISE EXCEPTION 'أكمل المستهدف ومعيار القياس والموعد والشاهد لكل هدف'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(c) WHERE coalesce(trim(value->>'evidence'),'')='') THEN RAISE EXCEPTION 'أكمل شواهد الجدارات'; END IF;
 END IF;
 INSERT INTO public.staff_performance_reviews(id,staff_id,academic_year,period,job_title,goals,competencies,growth,objectives_share,strengths,improvements,feedback,status,approved_at,approved_by,updated_at)
 VALUES(coalesce(_id,gen_random_uuid()),sid,yr,pr,coalesce(_data->>'job_title',''),g,c,coalesce(_data->'growth','[]'::jsonb),nullif(_data->>'objectives_share','')::numeric,coalesce(_data->>'strengths',''),coalesce(_data->>'improvements',''),coalesce(_data->>'feedback',''),CASE WHEN _approve THEN 'approved' ELSE 'draft' END,CASE WHEN _approve THEN clock_timestamp() END,CASE WHEN _approve THEN auth.uid() END,clock_timestamp())
 ON CONFLICT(id) DO UPDATE SET job_title=excluded.job_title,goals=excluded.goals,competencies=excluded.competencies,growth=excluded.growth,objectives_share=excluded.objectives_share,strengths=excluded.strengths,improvements=excluded.improvements,feedback=excluded.feedback,status=excluded.status,approved_at=excluded.approved_at,approved_by=excluded.approved_by,acknowledged_at=NULL,employee_comment='',updated_at=excluded.updated_at RETURNING * INTO r;
 RETURN r;
END;
$$;
REVOKE ALL ON FUNCTION public.save_staff_performance(uuid,timestamptz,jsonb,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_staff_performance(uuid,timestamptz,jsonb,boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.acknowledge_staff_performance(_id uuid,_comment text DEFAULT '')
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE stamp timestamptz;
BEGIN
 UPDATE public.staff_performance_reviews r SET acknowledged_at=coalesce(r.acknowledged_at,clock_timestamp()),employee_comment=left(coalesce(_comment,''),3000)
 WHERE r.id=_id AND r.status='approved' AND EXISTS(SELECT 1 FROM public.staff s WHERE s.id=r.staff_id AND s.user_id=auth.uid() AND s.is_active)
 RETURNING acknowledged_at INTO stamp;
 IF NOT FOUND THEN RAISE EXCEPTION 'لا توجد بطاقة معتمدة تخصك'; END IF;
 RETURN stamp;
END;
$$;
REVOKE ALL ON FUNCTION public.acknowledge_staff_performance(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.acknowledge_staff_performance(uuid,text) TO authenticated;
COMMENT ON TABLE public.staff_performance_reviews IS 'Independent supporting administrative staff cards; objectives and competencies are separately weighted, combined share is manual and nullable. Official guide references describe duties, not official evaluation weights.';