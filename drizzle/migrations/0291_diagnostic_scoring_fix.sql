CREATE OR REPLACE FUNCTION public.diag_score_answers(_questions jsonb,_answers jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE q jsonb; ans jsonb; scores jsonb:='{}'; n int;
BEGIN
 IF jsonb_typeof(_answers)<>'object' THEN RAISE EXCEPTION 'الإجابات غير صحيحة' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(_answers) k WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_questions) e WHERE e->>'id'=k)) THEN RAISE EXCEPTION 'إجابة لسؤال غير موجود' USING ERRCODE='22023'; END IF;
 FOR q IN SELECT value FROM jsonb_array_elements(_questions) LOOP
   ans:=_answers->(q->>'id');
   IF q->>'type'='essay' THEN
     IF ans IS NOT NULL AND jsonb_typeof(ans)<>'null' AND (jsonb_typeof(ans)<>'string' OR length(ans#>>'{}')>4000) THEN RAISE EXCEPTION 'إجابة المقالي غير صحيحة' USING ERRCODE='22023'; END IF;
     scores:=scores||jsonb_build_object(q->>'id',NULL);
   ELSE
     IF ans IS NULL OR jsonb_typeof(ans)='null' THEN scores:=scores||jsonb_build_object(q->>'id',0);
     ELSE
       IF jsonb_typeof(ans)<>'number' OR (ans#>>'{}')!~'^[0-4]$' THEN RAISE EXCEPTION 'اختيار غير صحيح' USING ERRCODE='22023'; END IF;
       n:=(ans#>>'{}')::int;
       IF n>=jsonb_array_length(q->'options') THEN RAISE EXCEPTION 'الخيار غير موجود' USING ERRCODE='22023'; END IF;
       scores:=scores||jsonb_build_object(q->>'id',CASE WHEN n=(q->>'correct')::int THEN (q->>'marks')::numeric ELSE 0 END);
     END IF;
   END IF;
 END LOOP;
 RETURN scores;
END $$;

CREATE OR REPLACE FUNCTION public.save_diagnostic_marks(_test uuid,_student uuid,_expected int,_scores jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a record; at record; q jsonb; n numeric; v_scores jsonb:='{}'; result uuid;
BEGIN
 IF NOT public.diag_student_access(_test,_student) THEN RAISE EXCEPTION 'هذا الطالب ليس ضمن فصولك' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.diagnostic_applications WHERE id=_test FOR SHARE;
 PERFORM pg_advisory_xact_lock(hashtextextended(_test::text||_student::text,0));
 SELECT * INTO at FROM public.diagnostic_attempts WHERE application_id=_test AND student_id=_student FOR UPDATE;
 IF FOUND AND (at.version<>coalesce(_expected,0)) THEN RAISE EXCEPTION 'لهذا الطالب إجابة سابقة؛ افتحها أو احذفها قبل رصد إجابة أخرى' USING ERRCODE='40001'; END IF;
 IF at.id IS NULL AND NOT 'manual'=ANY(a.methods) THEN RAISE EXCEPTION 'الرصد اليدوي غير مفعّل لهذا الاختبار' USING ERRCODE='22023'; END IF;
 IF jsonb_typeof(_scores)<>'object' THEN RAISE EXCEPTION 'الدرجات غير صحيحة' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(_scores) k WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(a.questions) e WHERE e->>'id'=k)) THEN RAISE EXCEPTION 'درجة لسؤال غير موجود' USING ERRCODE='22023'; END IF;
 FOR q IN SELECT value FROM jsonb_array_elements(a.questions) LOOP
   IF _scores->(q->>'id') IS NULL OR jsonb_typeof(_scores->(q->>'id'))='null' THEN n:=NULL;
   ELSE
     IF jsonb_typeof(_scores->(q->>'id'))<>'number' THEN RAISE EXCEPTION 'الدرجة غير صحيحة' USING ERRCODE='22023'; END IF;
     n:=(_scores->>(q->>'id'))::numeric;
     IF n<0 OR n>(q->>'marks')::numeric OR n<>round(n,2) THEN RAISE EXCEPTION 'الدرجة يجب أن تكون بين صفر ودرجة السؤال' USING ERRCODE='22023'; END IF;
   END IF;
   v_scores:=v_scores||jsonb_build_object(q->>'id',n);
 END LOOP;
 IF at.id IS NULL THEN
 INSERT INTO public.diagnostic_attempts(application_id,student_id,method,scores) VALUES(_test,_student,'manual',v_scores) RETURNING id INTO result;
 ELSE
 UPDATE public.diagnostic_attempts SET scores=v_scores,version=version+1,updated_at=now() WHERE id=at.id RETURNING id INTO result;
 END IF;
 RETURN result;
END $$;
