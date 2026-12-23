-- فصول الطلاب تُكتب بالحروف (أ، ب) وفصول الجدول بالأرقام (1، 2)؛ يوحَّد الاثنان إلى رقم الفصل.
CREATE OR REPLACE FUNCTION public.diag_section_key(_t text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE x WHEN 'ا' THEN '1' WHEN 'ب' THEN '2' WHEN 'ج' THEN '3' WHEN 'د' THEN '4' WHEN 'ه' THEN '5' WHEN 'هـ' THEN '5' WHEN 'و' THEN '6' ELSE x END
 FROM (SELECT translate(btrim(coalesce(_t,'')),'٠١٢٣٤٥٦٧٨٩أإآ','0123456789ااا') x) v
$$;
CREATE OR REPLACE FUNCTION public.diag_student_class(_label text) RETURNS TABLE(grade integer,section text)
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE WHEN l ~ '(متوسط|ثانوي)' THEN NULL WHEN l ~ '(أول|اول)' THEN 1 WHEN l ~ 'ثاني' THEN 2 WHEN l ~ 'ثالث' THEN 3 WHEN l ~ 'رابع' THEN 4 WHEN l ~ 'خامس' THEN 5 WHEN l ~ 'سادس' THEN 6 END,
  public.diag_section_key((regexp_match(l,'([^\s/\-]+)\s*$'))[1])
 FROM (SELECT btrim(coalesce(_label,'')) l) v
$$;
CREATE OR REPLACE FUNCTION public.prepare_diagnostic_application(_test uuid,_methods text[],_config jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t record; q record; cfg jsonb; qs jsonb:='[]'; opts jsonb; correct int; typ text; os jsonb; n int;
BEGIN
 IF NOT public.diag_can_apply(_test) THEN RAISE EXCEPTION 'لا يحق لك تطبيق هذا الاختبار' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM public.diagnostic_tests WHERE id=_test FOR UPDATE;
 IF t.status<>'approved' THEN RAISE EXCEPTION 'اعتمد الاختبار أولًا' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.diagnostic_applications WHERE id=_test) THEN RAISE EXCEPTION 'التطبيق جاهز بالفعل؛ لا تُغيّر الأسئلة بعد بدء الإجابات' USING ERRCODE='40001'; END IF;
 IF _methods IS NULL OR cardinality(_methods)=0 OR EXISTS(SELECT 1 FROM unnest(_methods) m WHERE m NOT IN ('paper','electronic','manual')) THEN RAISE EXCEPTION 'اختر طرق الإجابة' USING ERRCODE='22023'; END IF;
 IF jsonb_typeof(_config)<>'array' THEN RAISE EXCEPTION 'إعداد الأسئلة غير صحيح' USING ERRCODE='22023'; END IF;
 FOR q IN SELECT * FROM public.diagnostic_test_questions WHERE test_id=_test ORDER BY sort,id LOOP
   SELECT value INTO cfg FROM jsonb_array_elements(_config) WHERE value->>'id'=q.id::text;
   typ:=coalesce(cfg->>'type','essay');
   IF typ NOT IN ('choice','truefalse','essay') THEN RAISE EXCEPTION 'اختر طريقة تصحيح كل سؤال' USING ERRCODE='22023'; END IF;
   opts:=CASE WHEN typ='essay' THEN '[]'::jsonb ELSE cfg->'options' END;
   correct:=NULL;
   IF typ<>'essay' THEN
     IF jsonb_typeof(opts)<>'array' OR jsonb_array_length(opts)<2 OR jsonb_array_length(opts)>5 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(opts) o WHERE btrim(o)='' OR length(o)>500) THEN RAISE EXCEPTION 'الموضوعي يحتاج خيارين إلى خمسة خيارات' USING ERRCODE='22023'; END IF;
     IF coalesce(cfg->>'correct','') !~ '^[0-4]$' THEN RAISE EXCEPTION 'حدد الإجابة الصحيحة لكل سؤال موضوعي' USING ERRCODE='22023'; END IF;
     correct:=(cfg->>'correct')::int;
     IF correct>=jsonb_array_length(opts) THEN RAISE EXCEPTION 'الإجابة الصحيحة ليست ضمن الخيارات' USING ERRCODE='22023'; END IF;
   END IF;
   SELECT jsonb_agg(jsonb_build_object('id',o.outcome_id,'prior',o.prior,'number',lo.number,'text',lo.text) ORDER BY o.outcome_id,o.prior) INTO os FROM public.diagnostic_question_outcomes o JOIN public.learning_outcomes lo ON lo.id=o.outcome_id WHERE o.question_id=q.id;
   IF os IS NULL THEN RAISE EXCEPTION 'سؤال غير مربوط بناتج' USING ERRCODE='22023'; END IF;
   qs:=qs||jsonb_build_array(jsonb_build_object('id',q.id,'text',q.text,'marks',q.marks,'type',typ,'options',opts,'correct',correct,'bank_id',q.bank_id,'outcomes',os));
 END LOOP;
 IF jsonb_array_length(qs)=0 THEN RAISE EXCEPTION 'الاختبار بلا أسئلة' USING ERRCODE='22023'; END IF;
 SELECT count(*) INTO n FROM jsonb_array_elements(qs) v WHERE v->>'type'<>'essay';
 IF 'paper'=ANY(_methods) AND n>60 THEN RAISE EXCEPTION 'OMR يدعم حتى ٦٠ سؤالًا موضوعيًا؛ اختر الإلكتروني أو اليدوي لهذا الاختبار' USING ERRCODE='22023'; END IF;
 INSERT INTO public.diagnostic_applications(id,created_by,title,subject,grade,academic_year,methods,questions)
 VALUES(_test,auth.uid(),t.title,(SELECT subject FROM public.learning_outcome_lists WHERE id=t.list_id),t.grade,t.academic_year,_methods,qs);
 INSERT INTO public.diagnostic_application_students(application_id,student_id,name,section)
 SELECT _test,c.id,c.student_name,k.section FROM public.communication_contacts c CROSS JOIN LATERAL public.diag_student_class(c.grade) k
 WHERE c.category='parent' AND btrim(coalesce(c.student_name,''))<>'' AND k.grade=t.grade
 AND k.section IN (SELECT public.diag_section_key(x) FROM unnest(t.sections) x);
 IF NOT EXISTS(SELECT 1 FROM public.diagnostic_application_students WHERE application_id=_test) THEN RAISE EXCEPTION 'لا يوجد طلاب للفصول المستهدفة في إدارة الطلاب' USING ERRCODE='22023'; END IF;
 RETURN _test;
END $$;

CREATE OR REPLACE FUNCTION public.diag_student_access(_test uuid,_student uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.diagnostic_application_students s JOIN public.diagnostic_tests t ON t.id=s.application_id
 WHERE s.application_id=_test AND s.student_id=_student AND (public.diag_manage_all() OR EXISTS
 (SELECT 1 FROM public.diag_my_scopes() m WHERE m.list_id=t.list_id AND m.grade=t.grade AND public.diag_section_key(m.section)=s.section)))
$$;
