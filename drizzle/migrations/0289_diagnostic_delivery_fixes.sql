CREATE OR REPLACE FUNCTION public.save_diagnostic_paper(_test uuid,_student uuid,_page int,_answers jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a record; at record; q jsonb; x jsonb; all_answers jsonb; v_scores jsonb; result uuid; i int:=0; expected int:=0; n int; v_pages int[];
BEGIN
 IF NOT public.diag_student_access(_test,_student) THEN RAISE EXCEPTION 'هذا الطالب ليس ضمن فصولك' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.diagnostic_applications WHERE id=_test FOR SHARE;
 IF NOT 'paper'=ANY(a.methods) THEN RAISE EXCEPTION 'الورقي غير مفعّل لهذا الاختبار' USING ERRCODE='22023'; END IF;
 IF _page IS NULL OR _page<0 OR jsonb_typeof(_answers)<>'array' THEN RAISE EXCEPTION 'بيانات القراءة غير صحيحة' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_test::text||_student::text,0));
 SELECT * INTO at FROM public.diagnostic_attempts WHERE application_id=_test AND student_id=_student FOR UPDATE;
 IF FOUND AND (at.method<>'paper' OR _page=ANY(at.pages)) THEN RAISE EXCEPTION 'للطالب إجابة سابقة؛ احذفها قبل إعادة الإجابة بطريقة أخرى' USING ERRCODE='23505'; END IF;
 all_answers:=coalesce(at.answers,'{}');
 FOR q IN SELECT value FROM jsonb_array_elements(a.questions) WHERE value->>'type'<>'essay' LOOP
   IF i/60=_page THEN
     expected:=expected+1;
     IF (SELECT count(*) FROM jsonb_array_elements(_answers) z WHERE z->>'id'=q->>'id')<>1 THEN RAISE EXCEPTION 'قراءة السؤال مفقودة أو مكررة' USING ERRCODE='22023'; END IF;
     SELECT value INTO x FROM jsonb_array_elements(_answers) WHERE value->>'id'=q->>'id';
     IF coalesce(x->>'state','') NOT IN ('marked','blank') THEN RAISE EXCEPTION 'توجد قراءة غير واضحة؛ راجعها قبل الحفظ' USING ERRCODE='22023'; END IF;
     all_answers:=all_answers||jsonb_build_object(q->>'id',x->'answer');
   END IF;
   i:=i+1;
 END LOOP;
 IF expected=0 OR expected<>jsonb_array_length(_answers) THEN RAISE EXCEPTION 'صفحة لا تطابق الاختبار' USING ERRCODE='22023'; END IF;
 v_scores:=public.diag_score_answers(a.questions,all_answers);
 -- الأسئلة التي لم تُمسح بعد ليست صفرًا؛ تُترك بلا درجة.
 FOR q IN SELECT value FROM jsonb_array_elements(a.questions) LOOP
   IF NOT all_answers ? (q->>'id') THEN v_scores:=jsonb_set(v_scores,ARRAY[q->>'id'],'null'); END IF;
   IF q->>'type'='essay' AND at.id IS NOT NULL THEN v_scores:=jsonb_set(v_scores,ARRAY[q->>'id'],coalesce(at.scores->(q->>'id'),'null')); END IF;
 END LOOP;
 v_pages:=array_append(coalesce(at.pages,'{}'),_page);
 IF at.id IS NULL THEN INSERT INTO public.diagnostic_attempts(application_id,student_id,method,answers,scores,pages) VALUES(_test,_student,'paper',all_answers,v_scores,v_pages) RETURNING id INTO result;
 ELSE UPDATE public.diagnostic_attempts SET answers=all_answers,scores=v_scores,pages=v_pages,version=version+1,updated_at=now() WHERE id=at.id RETURNING id INTO result; END IF;
 RETURN result;
END $$;

DROP FUNCTION public.question_bank_statistics(uuid,int);
-- إحصائية السؤال تجمع كل نسخه حتى لا تضيع بعد تعديله.
CREATE FUNCTION public.question_bank_statistics(_list uuid,_grade int) RETURNS TABLE(root_id uuid,uses bigint,answers bigint,correct bigint,rate numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH access AS (SELECT auth.uid() IS NOT NULL AND (public.diag_manage_all() OR _list=ANY(public.diag_my_list_ids())) ok),
 bank AS (SELECT b.id,b.root_id FROM public.question_bank b WHERE b.list_id=_list AND (_grade<1 OR b.grade=_grade)),
 use_counts AS (SELECT b.root_id,count(DISTINCT q.test_id) n FROM public.diagnostic_test_questions q JOIN bank b ON b.id=q.bank_id GROUP BY b.root_id),
 measured AS (SELECT b.root_id,count(*) n,count(*) FILTER(WHERE (at.scores->>(q->>'id'))::numeric=(q->>'marks')::numeric) c
 FROM public.diagnostic_applications a JOIN public.diagnostic_tests t ON t.id=a.id JOIN public.diagnostic_attempts at ON at.application_id=a.id
 CROSS JOIN LATERAL jsonb_array_elements(a.questions) q JOIN bank b ON b.id::text=q->>'bank_id'
 WHERE t.list_id=_list AND jsonb_typeof(at.scores->(q->>'id'))='number' GROUP BY b.root_id)
 SELECT r.root_id,coalesce(u.n,0),coalesce(m.n,0),coalesce(m.c,0),CASE WHEN m.n>0 THEN round(m.c*100.0/m.n,1) ELSE NULL END
 FROM (SELECT DISTINCT root_id FROM bank) r CROSS JOIN access ac LEFT JOIN use_counts u ON u.root_id=r.root_id LEFT JOIN measured m ON m.root_id=r.root_id
 WHERE ac.ok
$$;
REVOKE EXECUTE ON FUNCTION public.question_bank_statistics(uuid,int) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.question_bank_statistics(uuid,int) TO authenticated,service_role;
