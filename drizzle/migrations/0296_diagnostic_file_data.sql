CREATE OR REPLACE FUNCTION public.diagnostic_file_data(_year integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE all_ok boolean:=public.diag_manage_all(); res jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING ERRCODE='42501'; END IF;
 WITH st AS MATERIALIZED (
  SELECT a.id test_id,t.list_id,a.grade::int grade,s.section,s.student_id,s.name,at.created_at,
   (SELECT coalesce(sum((at.scores->>(q->>'id'))::numeric),0) FROM jsonb_array_elements(a.questions) q WHERE jsonb_typeof(at.scores->(q->>'id'))='number') earned,
   (SELECT coalesce(sum((q->>'marks')::numeric),0) FROM jsonb_array_elements(a.questions) q WHERE jsonb_typeof(at.scores->(q->>'id'))='number') possible
  FROM public.diagnostic_applications a JOIN public.diagnostic_tests t ON t.id=a.id
  JOIN public.diagnostic_application_students s ON s.application_id=a.id
  JOIN public.diagnostic_attempts at ON at.application_id=a.id AND at.student_id=s.student_id
  WHERE a.academic_year=_year AND (all_ok OR public.diag_section_access(t.list_id,t.grade::int,s.section)))
 SELECT jsonb_build_object('manage',all_ok,
  'tests',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'kind',t.kind,'occasion',coalesce(t.occasion,''),'subject',a.subject,'grade',a.grade::int,'date',d.date,
     'maximum',(SELECT coalesce(sum((q->>'marks')::numeric),0) FROM jsonb_array_elements(a.questions) q),
     'questions',(SELECT coalesce(jsonb_agg(jsonb_build_object('text',x.q->>'text','marks',(x.q->>'marks')::numeric,
        'outcomes',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',o->>'id','prior',(o->>'prior')::boolean)),'[]'::jsonb) FROM jsonb_array_elements(x.q->'outcomes') o)) ORDER BY x.ord),'[]'::jsonb)
       FROM jsonb_array_elements(a.questions) WITH ORDINALITY x(q,ord))) ORDER BY d.date,a.title),'[]'::jsonb)
    FROM public.diagnostic_applications a JOIN public.diagnostic_tests t ON t.id=a.id
    JOIN (SELECT test_id,to_char(min(created_at) AT TIME ZONE 'Asia/Riyadh','YYYY-MM-DD') date FROM st WHERE possible>0 GROUP BY 1) d ON d.test_id=a.id),
  'sections',(SELECT coalesce(jsonb_agg(jsonb_build_object('test_id',x.test_id,'section',x.section,'teachers',
     (SELECT coalesce(jsonb_agg(DISTINCT te.full_name),'[]'::jsonb) FROM public.teacher_assignments ta JOIN public.teachers te ON te.id=ta.teacher_id JOIN public.learning_outcome_lists l ON l.id=x.list_id
      WHERE public.diag_subject_match(ta.subject,l.subject) AND public.diag_grade_no(ta.grade)=x.grade AND public.diag_section_key(ta.section)=x.section))),'[]'::jsonb)
    FROM (SELECT DISTINCT test_id,list_id,grade,section FROM st WHERE possible>0) x),
  'students',(SELECT coalesce(jsonb_agg(jsonb_build_object('test_id',test_id,'section',section,'id',student_id,'name',name,'earned',earned,'possible',possible) ORDER BY name,student_id),'[]'::jsonb) FROM st WHERE possible>0)
 ) INTO res;
 RETURN res;
END $$;
REVOKE EXECUTE ON FUNCTION public.diagnostic_file_data(integer) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.diagnostic_file_data(integer) TO authenticated,service_role;