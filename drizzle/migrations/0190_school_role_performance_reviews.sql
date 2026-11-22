CREATE TABLE public.school_role_performance_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), person_key text NOT NULL, owner_user_id uuid,
 person_name text NOT NULL, job_title text NOT NULL, model text NOT NULL,
 academic_year text NOT NULL DEFAULT '1448', period text NOT NULL DEFAULT 'midterm' CHECK(period IN ('midterm','final')),
 elements jsonb NOT NULL DEFAULT '[]', scores jsonb NOT NULL DEFAULT '{}', notes jsonb NOT NULL DEFAULT '{}',
 source_url text NOT NULL, source_page integer NOT NULL, strengths text NOT NULL DEFAULT '', improvements text NOT NULL DEFAULT '', feedback text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved')), approved_at timestamptz, approved_by uuid,
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(person_key,model,academic_year,period)
);
GRANT SELECT ON public.school_role_performance_reviews TO authenticated;
GRANT ALL ON public.school_role_performance_reviews TO service_role;
ALTER TABLE public.school_role_performance_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY school_role_performance_read ON public.school_role_performance_reviews FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR (owner_user_id=auth.uid() AND status='approved'));
CREATE INDEX school_role_performance_owner_idx ON public.school_role_performance_reviews(owner_user_id,academic_year);
CREATE FUNCTION public.school_performance_people() RETURNS TABLE(person_key text,user_id uuid,full_name text,job_title text,is_teacher boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$
 WITH people AS (
 SELECT 'staff:'||s.id::text k,s.user_id uid,s.full_name n,
 s.position||' '||coalesce((SELECT string_agg(a.category||' '||a.task,' ') FROM public.assignments a WHERE public.circ_norm(a.person_name)=public.circ_norm(s.full_name) AND (a.start_date IS NULL OR a.start_date<=current_date) AND (a.end_date IS NULL OR a.end_date>=current_date)),'') j,
 EXISTS(SELECT 1 FROM public.teachers t WHERE t.user_id=s.user_id OR (t.user_id IS NULL AND public.circ_norm(t.full_name)=public.circ_norm(s.full_name))) ist
 FROM public.staff s WHERE s.is_active IS TRUE
 UNION ALL
 SELECT 'teacher:'||t.id::text,t.user_id,t.full_name,'معلم '||coalesce((SELECT string_agg(a.category||' '||a.task,' ') FROM public.assignments a WHERE public.circ_norm(a.person_name)=public.circ_norm(t.full_name) AND (a.start_date IS NULL OR a.start_date<=current_date) AND (a.end_date IS NULL OR a.end_date>=current_date)),''),true
 FROM public.teachers t WHERE NOT EXISTS(SELECT 1 FROM public.staff s WHERE s.is_active IS TRUE AND ((s.user_id IS NOT NULL AND s.user_id=t.user_id) OR public.circ_norm(s.full_name)=public.circ_norm(t.full_name)))
 ) SELECT k,uid,n,j,ist FROM people WHERE auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin') OR uid=auth.uid()) ORDER BY n;
$f$;
REVOKE ALL ON FUNCTION public.school_performance_people() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.school_performance_people() TO authenticated,service_role;
CREATE FUNCTION public.save_school_role_performance(_actor uuid,_row jsonb,_expected timestamptz DEFAULT NULL) RETURNS public.school_role_performance_reviews
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE r public.school_role_performance_reviews; previous public.school_role_performance_reviews; element jsonb; v numeric; total numeric:=0;
BEGIN
 IF NOT public.has_role(_actor,'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 IF _row->>'model' NOT IN ('deputy','counselor','lab','teacher_activity','teacher_health','kindergarten') THEN RAISE EXCEPTION 'النموذج غير متاح للحفظ'; END IF;
 IF jsonb_typeof(_row->'elements') IS DISTINCT FROM 'array' OR jsonb_array_length(_row->'elements')=0 THEN RAISE EXCEPTION 'بنود النموذج ناقصة'; END IF;
 FOR element IN SELECT value FROM jsonb_array_elements(_row->'elements') LOOP
  total:=total+(element->>'weight')::numeric;
  IF _row->'scores' ? (element->>'id') THEN
   v:=(_row->'scores'->>(element->>'id'))::numeric;
   IF v IS NULL OR v<1 OR v>5 OR v<>trunc(v) THEN RAISE EXCEPTION 'الدرجة خارج سلم التقييم'; END IF;
  ELSIF _row->>'status'='approved' THEN RAISE EXCEPTION 'أكمل جميع البنود قبل الاعتماد'; END IF;
 END LOOP;
 IF total<>100 THEN RAISE EXCEPTION 'أوزان النموذج غير صحيحة'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended((_row->>'person_key')||':'||(_row->>'model')||':'||(_row->>'academic_year')||':'||(_row->>'period'),0));
 SELECT * INTO previous FROM public.school_role_performance_reviews WHERE person_key=_row->>'person_key' AND model=_row->>'model' AND academic_year=_row->>'academic_year' AND period=_row->>'period' FOR UPDATE;
 IF (previous.id IS NOT NULL AND (_expected IS NULL OR previous.updated_at<>_expected)) OR (previous.id IS NULL AND _expected IS NOT NULL) THEN RAISE EXCEPTION 'تم تعديل البطاقة؛ أعد تحميلها قبل الحفظ'; END IF;
 INSERT INTO public.school_role_performance_reviews(person_key,owner_user_id,person_name,job_title,model,academic_year,period,elements,scores,notes,source_url,source_page,strengths,improvements,feedback,status,approved_at,approved_by,created_by)
 VALUES(_row->>'person_key',nullif(_row->>'owner_user_id','')::uuid,_row->>'person_name',_row->>'job_title',_row->>'model',_row->>'academic_year',_row->>'period',_row->'elements',_row->'scores',_row->'notes',_row->>'source_url',(_row->>'source_page')::integer,coalesce(_row->>'strengths',''),coalesce(_row->>'improvements',''),coalesce(_row->>'feedback',''),_row->>'status',CASE WHEN _row->>'status'='approved' THEN now() END,CASE WHEN _row->>'status'='approved' THEN _actor END,_actor)
 ON CONFLICT(person_key,model,academic_year,period) DO UPDATE SET scores=excluded.scores,notes=excluded.notes,strengths=excluded.strengths,improvements=excluded.improvements,feedback=excluded.feedback,status=excluded.status,approved_at=excluded.approved_at,approved_by=excluded.approved_by,updated_at=clock_timestamp()
 RETURNING * INTO r;
 RETURN r;
END;
$f$;
REVOKE ALL ON FUNCTION public.save_school_role_performance(uuid,jsonb,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_school_role_performance(uuid,jsonb,timestamptz) TO service_role;
COMMENT ON TABLE public.school_role_performance_reviews IS 'Additive role-specific performance snapshots; teacher and supporting staff reviews stay in their existing tables. Only role-verified server functions may write canonical official models.';