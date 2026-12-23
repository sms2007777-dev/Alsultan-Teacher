
-- إعادة القياس تستهدف الطلاب أنفسهم، وتقيس الناتج بمستوى الصف السابق إن كان الخلل فيه.
ALTER TABLE public.diagnostic_tests ADD COLUMN target_students uuid[];
COMMENT ON COLUMN public.diagnostic_tests.target_students IS 'طلاب اختبار إعادة القياس؛ NULL = كل طلاب الفصول المستهدفة';
CREATE OR REPLACE FUNCTION public.save_diagnostic_test(_id uuid, _expected integer, _data jsonb, _approve boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; all_ok boolean := public.diag_manage_all(); me uuid := auth.uid();
  v_list uuid; v_grade int; v_kind text; v_occ text; v_title text; v_secs text[]; v_lessons uuid[]; v_prev boolean;
  q record; lk record; qid uuid; tid uuid; n_q int := 0; n_l int; v_text text; v_marks numeric; v_ver int; v_year int; v_qt text; v_bank uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING ERRCODE = '42501'; END IF;
  IF _data IS NULL OR jsonb_typeof(_data) <> 'object' THEN RAISE EXCEPTION 'بيانات الاختبار غير صحيحة' USING ERRCODE = '22023'; END IF;
  IF coalesce(_data->>'list_id', '') !~ '^[0-9a-fA-F-]{36}$' THEN RAISE EXCEPTION 'اختر المادة' USING ERRCODE = '22023'; END IF;
  IF coalesce(_data->>'grade', '') !~ '^[1-6]$' THEN RAISE EXCEPTION 'اختر الصف' USING ERRCODE = '22023'; END IF;
  v_list := (_data->>'list_id')::uuid; v_grade := (_data->>'grade')::int;
  v_kind := coalesce(_data->>'kind', ''); v_occ := coalesce(_data->>'occasion', '');
  v_title := regexp_replace(btrim(coalesce(_data->>'title', '')), '\s+', ' ', 'g');
  IF coalesce(_data->>'academic_year', '1448') !~ '^14[4-9][0-9]$' THEN RAISE EXCEPTION 'العام الدراسي غير صحيح' USING ERRCODE = '22023'; END IF;
  v_year := coalesce(_data->>'academic_year', '1448')::int;
  IF v_kind NOT IN ('diagnostic', 'judgment', 'remeasure') THEN RAISE EXCEPTION 'اختر نوع الاختبار' USING ERRCODE = '22023'; END IF;
  IF NOT ((v_kind = 'diagnostic' AND v_occ IN ('', 'term_start', 'unit_start')) OR (v_kind = 'judgment' AND v_occ IN ('', 'unit_end', 'period_end')) OR (v_kind = 'remeasure' AND v_occ = '')) THEN
    RAISE EXCEPTION 'توقيت الاختبار لا يناسب نوعه' USING ERRCODE = '22023';
  END IF;
  IF v_title = '' OR length(v_title) > 200 THEN RAISE EXCEPTION 'اكتب عنوان الاختبار (حتى ٢٠٠ حرف)' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(coalesce(_data->'sections', 'null')) <> 'array' OR jsonb_typeof(coalesce(_data->'lessons', 'null')) <> 'array' OR jsonb_typeof(coalesce(_data->'questions', 'null')) <> 'array' THEN
    RAISE EXCEPTION 'بيانات الاختبار غير صحيحة' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(array_agg(DISTINCT btrim(x) ORDER BY btrim(x)), '{}') INTO v_secs FROM jsonb_array_elements_text(_data->'sections') x WHERE btrim(x) <> '';
  IF cardinality(v_secs) = 0 OR cardinality(v_secs) > 30 THEN RAISE EXCEPTION 'اختر الفصول المستهدفة' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM public.learning_outcome_lists WHERE id = v_list AND approved_at IS NOT NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'لا توجد قائمة نواتج معتمدة لهذه المادة' USING ERRCODE = 'P0002'; END IF;
  IF all_ok THEN
    IF EXISTS (SELECT 1 FROM unnest(v_secs) s WHERE NOT EXISTS (SELECT 1 FROM public.classes c WHERE public.diag_grade_no(c.grade) = v_grade AND btrim(c.section) = s)) THEN
      RAISE EXCEPTION 'فصل غير موجود في هذا الصف' USING ERRCODE = '22023';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM unnest(v_secs) s WHERE NOT EXISTS (SELECT 1 FROM public.diag_my_scopes() m WHERE m.list_id = v_list AND m.grade = v_grade AND m.section = s)) THEN
    RAISE EXCEPTION 'تنشئ الاختبار لمادتك وفصولك فقط' USING ERRCODE = '42501';
  END IF;

  IF _id IS NOT NULL THEN
    SELECT * INTO t FROM public.diagnostic_tests WHERE id = _id FOR UPDATE;
    IF NOT FOUND OR NOT (all_ok OR t.created_by = me) THEN RAISE EXCEPTION 'الاختبار غير موجود أو لا يحق لك تعديله' USING ERRCODE = '42501'; END IF;
    IF t.status = 'approved' THEN RAISE EXCEPTION 'الاختبار معتمد؛ أعده إلى المسودة قبل التعديل' USING ERRCODE = '22023'; END IF;
    IF t.version <> coalesce(_expected, 0) THEN RAISE EXCEPTION 'تغيّر هذا الاختبار من جهاز آخر؛ حدّث الصفحة ثم أعد التعديل' USING ERRCODE='PT409'; END IF;
    tid := _id;
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(_data->'lessons') x WHERE x !~ '^[0-9a-fA-F-]{36}$') THEN RAISE EXCEPTION 'قائمة الدروس غير صحيحة' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(array_agg(DISTINCT x::uuid), '{}') INTO v_lessons FROM jsonb_array_elements_text(_data->'lessons') x;
  IF cardinality(v_lessons) > 300 THEN RAISE EXCEPTION 'عدد الدروس أكبر من المسموح' USING ERRCODE = '22023'; END IF;
  SELECT count(*) INTO n_l FROM public.textbook_lessons l JOIN public.textbook_books b ON b.id = l.book_id
    WHERE l.id = ANY (v_lessons) AND b.list_id = v_list AND b.grade = v_grade
      AND (l.active OR EXISTS (SELECT 1 FROM public.diagnostic_test_lessons tl WHERE tl.test_id = tid AND tl.lesson_id = l.id));
  IF n_l <> cardinality(v_lessons) THEN RAISE EXCEPTION 'دروس الاختبار من كتاب المادة والصف نفسيهما فقط؛ لا تُخلط مواد أو صفوف مختلفة' USING ERRCODE = '22023'; END IF;
  v_prev := v_kind IN ('diagnostic', 'remeasure') AND v_grade > 1 AND coalesce(_data->>'include_previous', '') = 'true';
  IF jsonb_array_length(_data->'questions') > 200 THEN RAISE EXCEPTION 'عدد الأسئلة أكبر من المسموح' USING ERRCODE = '22023'; END IF;
  IF _approve AND (cardinality(v_lessons) = 0 OR jsonb_array_length(_data->'questions') = 0) THEN
    RAISE EXCEPTION 'لا يُعتمد الاختبار دون دروس وأسئلة' USING ERRCODE = '22023';
  END IF;

  IF tid IS NULL THEN
    INSERT INTO public.diagnostic_tests (list_id, grade, sections, kind, occasion, title, include_previous, created_by, academic_year)
      VALUES (v_list, v_grade, v_secs, v_kind, v_occ, v_title, v_prev, me, v_year) RETURNING id, version INTO tid, v_ver;
  ELSE
    DELETE FROM public.diagnostic_test_questions WHERE test_id = tid;
    DELETE FROM public.diagnostic_test_lessons WHERE test_id = tid;
    UPDATE public.diagnostic_tests SET list_id = v_list, grade = v_grade, sections = v_secs, kind = v_kind, occasion = v_occ, title = v_title,
      include_previous = v_prev, academic_year = v_year, version = version + 1, updated_at = now() WHERE id = tid RETURNING version INTO v_ver;
  END IF;
  INSERT INTO public.diagnostic_test_lessons (test_id, lesson_id) SELECT tid, x FROM unnest(v_lessons) x;

  FOR q IN SELECT ord::int AS ord, x FROM jsonb_array_elements(_data->'questions') WITH ORDINALITY e(x, ord) ORDER BY ord LOOP
    n_q := n_q + 1;
    v_text := btrim(coalesce(q.x->>'text', ''));
    IF v_text = '' OR length(v_text) > 4000 THEN RAISE EXCEPTION 'اكتب نص السؤال % (حتى ٤٠٠٠ حرف)', n_q USING ERRCODE = '22023'; END IF;
    IF coalesce(q.x->>'marks', '') !~ '^\d{1,4}(\.\d{1,2})?$' OR (q.x->>'marks')::numeric <= 0 THEN RAISE EXCEPTION 'حدد درجة صحيحة للسؤال %', n_q USING ERRCODE = '22023'; END IF;
    v_marks := (q.x->>'marks')::numeric;
    IF jsonb_typeof(coalesce(q.x->'outcomes', 'null')) <> 'array' OR jsonb_array_length(q.x->'outcomes') > 30 THEN RAISE EXCEPTION 'روابط السؤال % غير صحيحة', n_q USING ERRCODE = '22023'; END IF;
    IF _approve AND jsonb_array_length(q.x->'outcomes') = 0 THEN RAISE EXCEPTION 'لا يُعتمد الاختبار: السؤال % غير مربوط بناتج', n_q USING ERRCODE = '22023'; END IF;
    v_qt := coalesce(q.x->>'qtype', '');
    IF v_qt NOT IN ('', 'choice', 'truefalse', 'complete', 'short', 'essay', 'match', 'order') THEN RAISE EXCEPTION 'نوع السؤال % غير صحيح', n_q USING ERRCODE = '22023'; END IF;
    v_bank := NULL;
    IF coalesce(q.x->>'bank_id', '') <> '' THEN
      IF (q.x->>'bank_id') !~ '^[0-9a-fA-F-]{36}$' OR NOT EXISTS (SELECT 1 FROM public.question_bank k WHERE k.id = (q.x->>'bank_id')::uuid AND k.list_id = v_list AND k.grade = v_grade) THEN
        RAISE EXCEPTION 'السؤال % ليس من بنك أسئلة هذه المادة والصف', n_q USING ERRCODE = '22023';
      END IF;
      v_bank := (q.x->>'bank_id')::uuid;
    END IF;
    INSERT INTO public.diagnostic_test_questions (test_id, sort, text, marks, qtype, bank_id) VALUES (tid, q.ord, v_text, v_marks, v_qt, v_bank) RETURNING id INTO qid;
    FOR lk IN SELECT DISTINCT o->>'id' AS id, coalesce(o->>'prior', '') = 'true' AS prior FROM jsonb_array_elements(q.x->'outcomes') o LOOP
      IF coalesce(lk.id, '') !~ '^[0-9a-fA-F-]{36}$' OR NOT EXISTS (
           SELECT 1 FROM public.learning_outcomes o JOIN public.learning_outcome_lessons ol ON ol.outcome_id = o.id
           WHERE o.id = lk.id::uuid AND o.list_id = v_list AND o.active AND ol.lesson_id = ANY (v_lessons))
         OR (lk.prior AND NOT (v_prev AND EXISTS (SELECT 1 FROM public.learning_outcome_grades g WHERE g.outcome_id = lk.id::uuid AND g.grade = v_grade - 1))) THEN
        RAISE EXCEPTION 'السؤال % مربوط بناتج غير ظاهر لهذا الاختبار', n_q USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.diagnostic_question_outcomes (question_id, outcome_id, prior) VALUES (qid, lk.id::uuid, lk.prior);
    END LOOP;
  END LOOP;

  IF _approve THEN
    UPDATE public.diagnostic_tests SET status = 'approved', approved_by = me, approved_at = now() WHERE id = tid;
  END IF;
  PERFORM public.diag_bank_sync(tid);
  RETURN jsonb_build_object('id', tid, 'version', v_ver, 'status', CASE WHEN _approve THEN 'approved' ELSE 'draft' END);
END $$;
CREATE OR REPLACE FUNCTION public.prepare_diagnostic_application(_test uuid,_methods text[],_config jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t record; q record; cfg jsonb; qs jsonb:='[]'; opts jsonb; correct int; typ text; os jsonb; n int;
BEGIN
 IF NOT public.diag_can_apply(_test) THEN RAISE EXCEPTION 'لا يحق لك تطبيق هذا الاختبار' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM public.diagnostic_tests WHERE id=_test FOR UPDATE;
 IF t.status<>'approved' THEN RAISE EXCEPTION 'اعتمد الاختبار أولًا' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.diagnostic_applications WHERE id=_test) THEN RAISE EXCEPTION 'التطبيق جاهز بالفعل؛ لا تُغيّر الأسئلة بعد بدء الإجابات' USING ERRCODE='PT409'; END IF;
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
 AND k.section IN (SELECT public.diag_section_key(x) FROM unnest(t.sections) x)
 AND (t.target_students IS NULL OR c.id=ANY(t.target_students));
 IF NOT EXISTS(SELECT 1 FROM public.diagnostic_application_students WHERE application_id=_test) THEN RAISE EXCEPTION 'لا يوجد طلاب للفصول المستهدفة في إدارة الطلاب' USING ERRCODE='22023'; END IF;
 RETURN _test;
END $$;

CREATE TABLE public.diagnostic_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL REFERENCES public.diagnostic_applications(id) ON DELETE RESTRICT,
  section text NOT NULL,
  outcome_id uuid NOT NULL REFERENCES public.learning_outcomes(id) ON DELETE RESTRICT,
  prior boolean NOT NULL DEFAULT false,
  kind text NOT NULL CHECK (kind IN ('reteach','group','individual')),
  students jsonb NOT NULL,
  rate numeric,
  threshold smallint NOT NULL,
  responsible text NOT NULL CHECK (btrim(responsible) <> ''),
  start_date date NOT NULL,
  remeasure_date date NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','done')),
  remeasure_test_id uuid REFERENCES public.diagnostic_tests(id) ON DELETE SET NULL,
  plans jsonb NOT NULL DEFAULT '{}',
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (remeasure_date >= start_date)
);
CREATE INDEX diagnostic_actions_test_idx ON public.diagnostic_actions(test_id, section, outcome_id);
ALTER TABLE public.diagnostic_actions ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.diagnostic_actions TO service_role;

CREATE OR REPLACE FUNCTION public.diag_section_access(_list uuid,_grade integer,_section text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND (public.diag_manage_all() OR EXISTS (SELECT 1 FROM public.diag_my_scopes() m WHERE m.list_id=_list AND m.grade=_grade AND public.diag_section_key(m.section)=_section))
$$;
REVOKE EXECUTE ON FUNCTION public.diag_section_access(uuid,integer,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.diag_section_access(uuid,integer,text) TO authenticated,service_role;

-- نصيب كل طالب في كل ناتج؛ تُستدعى من الدوال المحمية فقط.
CREATE OR REPLACE FUNCTION public.diag_outcome_scores(_year integer) RETURNS TABLE(test_id uuid,student_id uuid,outcome_id uuid,prior boolean,earned numeric,possible numeric,first_at timestamptz)
LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT a.id,at.student_id,(o->>'id')::uuid,(o->>'prior')::boolean,
  sum((at.scores->>(q->>'id'))::numeric/jsonb_array_length(q->'outcomes')),sum((q->>'marks')::numeric/jsonb_array_length(q->'outcomes')),min(at.created_at)
 FROM public.diagnostic_applications a JOIN public.diagnostic_attempts at ON at.application_id=a.id
 CROSS JOIN LATERAL jsonb_array_elements(a.questions) q CROSS JOIN LATERAL jsonb_array_elements(q->'outcomes') o
 WHERE a.academic_year=_year AND jsonb_typeof(at.scores->(q->>'id'))='number'
 GROUP BY 1,2,3,4 HAVING sum((q->>'marks')::numeric/jsonb_array_length(q->'outcomes'))>0
$$;
REVOKE EXECUTE ON FUNCTION public.diag_outcome_scores(integer) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.diag_outcome_scores(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.save_diagnostic_action(_id uuid,_expected integer,_data jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE x record; a record; t record; th int; v_kind text; v_resp text; v_start date; v_re date; v_status text; ids uuid[]; studs jsonb; v_rate numeric; v_sec text; v_out uuid; v_prior boolean; v_plans jsonb:='{}'; rid uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING ERRCODE='42501'; END IF;
 IF _data IS NULL OR jsonb_typeof(_data)<>'object' THEN RAISE EXCEPTION 'بيانات الإجراء غير صحيحة' USING ERRCODE='22023'; END IF;
 v_resp:=regexp_replace(btrim(coalesce(_data->>'responsible','')),'\s+',' ','g');
 IF v_resp='' OR length(v_resp)>120 THEN RAISE EXCEPTION 'اكتب اسم المسؤول' USING ERRCODE='22023'; END IF;
 IF coalesce(_data->>'start_date','') !~ '^\d{4}-\d{2}-\d{2}$' OR coalesce(_data->>'remeasure_date','') !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'حدد تاريخ البدء وتاريخ إعادة القياس' USING ERRCODE='22023'; END IF;
 v_start:=(_data->>'start_date')::date; v_re:=(_data->>'remeasure_date')::date;
 IF v_re<v_start THEN RAISE EXCEPTION 'تاريخ إعادة القياس بعد تاريخ البدء' USING ERRCODE='22023'; END IF;
 v_status:=coalesce(_data->>'status','pending');
 IF v_status NOT IN ('pending','active','done') THEN RAISE EXCEPTION 'حالة الإجراء غير صحيحة' USING ERRCODE='22023'; END IF;
 IF _id IS NOT NULL THEN
   SELECT * INTO x FROM public.diagnostic_actions WHERE id=_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'الإجراء غير موجود' USING ERRCODE='P0002'; END IF;
   SELECT list_id,grade INTO t FROM public.diagnostic_tests WHERE id=x.test_id;
   IF NOT public.diag_section_access(t.list_id,t.grade::int,x.section) THEN RAISE EXCEPTION 'الإجراء لفصل ليس من فصولك' USING ERRCODE='42501'; END IF;
   IF x.version<>coalesce(_expected,0) THEN RAISE EXCEPTION 'تغيّر هذا الإجراء من جهاز آخر؛ حدّث الصفحة ثم أعد التعديل' USING ERRCODE='PT409'; END IF;
   UPDATE public.diagnostic_actions SET responsible=v_resp,start_date=v_start,remeasure_date=v_re,status=v_status,version=version+1,updated_at=now() WHERE id=_id;
   RETURN _id;
 END IF;
 IF coalesce(_data->>'test_id','') !~ '^[0-9a-fA-F-]{36}$' OR coalesce(_data->>'outcome_id','') !~ '^[0-9a-fA-F-]{36}$' THEN RAISE EXCEPTION 'بيانات الإجراء غير صحيحة' USING ERRCODE='22023'; END IF;
 v_sec:=coalesce(_data->>'section',''); v_out:=(_data->>'outcome_id')::uuid; v_prior:=coalesce(_data->>'prior','')='true'; v_kind:=coalesce(_data->>'kind','');
 IF v_kind NOT IN ('reteach','group','individual') THEN RAISE EXCEPTION 'اختر نوع الإجراء' USING ERRCODE='22023'; END IF;
 SELECT * INTO a FROM public.diagnostic_applications WHERE id=(_data->>'test_id')::uuid;
 IF NOT FOUND THEN RAISE EXCEPTION 'الاختبار غير مرصود' USING ERRCODE='P0002'; END IF;
 SELECT list_id,grade INTO t FROM public.diagnostic_tests WHERE id=a.id;
 IF NOT public.diag_section_access(t.list_id,t.grade::int,v_sec) THEN RAISE EXCEPTION 'تنشئ الإجراء لفصولك وموادك فقط' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(a.questions) q CROSS JOIN LATERAL jsonb_array_elements(q->'outcomes') o WHERE (o->>'id')::uuid=v_out AND (o->>'prior')::boolean=v_prior) THEN RAISE EXCEPTION 'الناتج ليس من نواتج هذا الاختبار' USING ERRCODE='22023'; END IF;
 IF jsonb_typeof(coalesce(_data->'students','null'))<>'array' OR jsonb_array_length(_data->'students') NOT BETWEEN 1 AND 300 OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(_data->'students') s WHERE s !~ '^[0-9a-fA-F-]{36}$') THEN RAISE EXCEPTION 'اختر طلاب الإجراء' USING ERRCODE='22023'; END IF;
 SELECT array_agg(DISTINCT s::uuid) INTO ids FROM jsonb_array_elements_text(_data->'students') s;
 IF EXISTS (SELECT 1 FROM unnest(ids) i WHERE NOT EXISTS (SELECT 1 FROM public.diagnostic_application_students s WHERE s.application_id=a.id AND s.student_id=i AND s.section=v_sec)) THEN RAISE EXCEPTION 'طالب ليس من طلاب هذا الفصل في الاختبار' USING ERRCODE='22023'; END IF;
 SELECT mastery_threshold INTO th FROM public.diagnostic_settings;
 SELECT jsonb_agg(jsonb_build_object('id',s.student_id,'name',s.name,'rate',round(r.earned*100/r.possible,1)) ORDER BY s.name,s.student_id),
        (SELECT round(sum(r2.earned)*100/sum(r2.possible),1) FROM public.diag_outcome_scores(a.academic_year) r2 JOIN public.diagnostic_application_students s2 ON s2.application_id=a.id AND s2.student_id=r2.student_id AND s2.section=v_sec WHERE r2.test_id=a.id AND r2.outcome_id=v_out AND r2.prior=v_prior)
  INTO studs,v_rate
  FROM public.diagnostic_application_students s LEFT JOIN public.diag_outcome_scores(a.academic_year) r ON r.test_id=a.id AND r.student_id=s.student_id AND r.outcome_id=v_out AND r.prior=v_prior
  WHERE s.application_id=a.id AND s.student_id=ANY(ids);
 IF v_kind='individual' THEN
   v_plans:=coalesce(_data->'plans','{}'::jsonb);
   IF jsonb_typeof(v_plans)<>'object' OR pg_column_size(v_plans)>400000 OR EXISTS (SELECT 1 FROM jsonb_each(v_plans) p WHERE p.key !~ '^[0-9a-fA-F-]{36}$' OR NOT (p.key::uuid=ANY(ids)) OR jsonb_typeof(p.value)<>'object') THEN RAISE EXCEPTION 'بيانات الخطة العلاجية غير صحيحة' USING ERRCODE='22023'; END IF;
 END IF;
 INSERT INTO public.diagnostic_actions(test_id,section,outcome_id,prior,kind,students,rate,threshold,responsible,start_date,remeasure_date,status,plans,created_by)
 VALUES(a.id,v_sec,v_out,v_prior,v_kind,studs,v_rate,th,v_resp,v_start,v_re,v_status,v_plans,auth.uid()) RETURNING id INTO rid;
 RETURN rid;
END $$;

CREATE OR REPLACE FUNCTION public.save_diagnostic_plan(_action uuid,_student uuid,_expected integer,_plan jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE x record; t record; v int;
BEGIN
 SELECT * INTO x FROM public.diagnostic_actions WHERE id=_action FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'الإجراء غير موجود' USING ERRCODE='P0002'; END IF;
 SELECT list_id,grade INTO t FROM public.diagnostic_tests WHERE id=x.test_id;
 IF NOT public.diag_section_access(t.list_id,t.grade::int,x.section) THEN RAISE EXCEPTION 'الخطة لفصل ليس من فصولك' USING ERRCODE='42501'; END IF;
 IF x.version<>coalesce(_expected,0) THEN RAISE EXCEPTION 'تغيّرت هذه الخطة من جهاز آخر؛ حدّث الصفحة ثم أعد التعديل' USING ERRCODE='PT409'; END IF;
 IF x.kind<>'individual' OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(x.students) s WHERE s->>'id'=_student::text) OR jsonb_typeof(_plan)<>'object' OR pg_column_size(_plan)>200000 THEN RAISE EXCEPTION 'بيانات الخطة العلاجية غير صحيحة' USING ERRCODE='22023'; END IF;
 UPDATE public.diagnostic_actions SET plans=jsonb_set(plans,ARRAY[_student::text],_plan,true),version=version+1,updated_at=now() WHERE id=_action RETURNING version INTO v;
 RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.delete_diagnostic_action(_id uuid,_expected integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE x record; t record;
BEGIN
 SELECT * INTO x FROM public.diagnostic_actions WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT list_id,grade INTO t FROM public.diagnostic_tests WHERE id=x.test_id;
 IF NOT public.diag_section_access(t.list_id,t.grade::int,x.section) THEN RAISE EXCEPTION 'الإجراء لفصل ليس من فصولك' USING ERRCODE='42501'; END IF;
 IF x.version<>coalesce(_expected,0) THEN RAISE EXCEPTION 'تغيّر هذا الإجراء من جهاز آخر؛ حدّث الصفحة' USING ERRCODE='PT409'; END IF;
 IF EXISTS (SELECT 1 FROM public.diagnostic_applications WHERE id=x.remeasure_test_id) THEN RAISE EXCEPTION 'طُبّق اختبار إعادة القياس لهذا الإجراء؛ لا يُحذف حتى تبقى المقارنة' USING ERRCODE='22023'; END IF;
 DELETE FROM public.diagnostic_actions WHERE id=_id;
END $$;

-- اختبار إعادة قياس: الناتج نفسه والطلاب أنفسهم، مسودة فيها أسئلة مقترحة من بنك الأسئلة يراجعها المعلم ثم يعتمدها.
CREATE OR REPLACE FUNCTION public.create_remeasure_test(_action uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE x record; t record; lo record; a record; lessons uuid[]; secs text[]; ids uuid[]; tid uuid; qid uuid; k record; n int:=0; v_prev boolean;
BEGIN
 SELECT * INTO x FROM public.diagnostic_actions WHERE id=_action FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'الإجراء غير موجود' USING ERRCODE='P0002'; END IF;
 SELECT * INTO t FROM public.diagnostic_tests WHERE id=x.test_id;
 IF NOT public.diag_section_access(t.list_id,t.grade::int,x.section) THEN RAISE EXCEPTION 'الإجراء لفصل ليس من فصولك' USING ERRCODE='42501'; END IF;
 IF x.remeasure_test_id IS NOT NULL THEN RETURN jsonb_build_object('id',x.remeasure_test_id,'questions',0,'existing',true); END IF;
 SELECT * INTO lo FROM public.learning_outcomes WHERE id=x.outcome_id;
 SELECT * INTO a FROM public.diagnostic_applications WHERE id=x.test_id;
 SELECT coalesce(array_agg(DISTINCT tl.lesson_id),'{}') INTO lessons FROM public.diagnostic_test_lessons tl JOIN public.learning_outcome_lessons ol ON ol.lesson_id=tl.lesson_id AND ol.outcome_id=x.outcome_id WHERE tl.test_id=x.test_id;
 IF cardinality(lessons)=0 THEN RAISE EXCEPTION 'لم يعد الناتج مرتبطًا بدرس من دروس الاختبار؛ اربطه من «دروس الكتب» أولًا' USING ERRCODE='22023'; END IF;
 SELECT coalesce(array_agg(s),ARRAY[x.section]) INTO secs FROM unnest(t.sections) s WHERE public.diag_section_key(s)=x.section;
 SELECT array_agg((s->>'id')::uuid) INTO ids FROM jsonb_array_elements(x.students) s;
 v_prev:=x.prior AND t.grade>1 AND EXISTS (SELECT 1 FROM public.learning_outcome_grades g WHERE g.outcome_id=x.outcome_id AND g.grade=t.grade-1);
 INSERT INTO public.diagnostic_tests(list_id,grade,sections,kind,occasion,title,include_previous,created_by,academic_year,target_students)
 VALUES(t.list_id,t.grade,secs,'remeasure','',left('إعادة قياس: '||lo.number||' — '||a.title,200),v_prev,auth.uid(),t.academic_year,ids) RETURNING id INTO tid;
 INSERT INTO public.diagnostic_test_lessons(test_id,lesson_id) SELECT tid,l FROM unnest(lessons) l;
 FOR k IN SELECT b.* FROM public.question_bank b WHERE b.list_id=t.list_id AND b.grade=t.grade AND b.current
   AND EXISTS (SELECT 1 FROM public.question_bank_outcomes bo WHERE bo.bank_id=b.id AND bo.outcome_id=x.outcome_id)
   ORDER BY EXISTS (SELECT 1 FROM public.diagnostic_test_questions q JOIN public.question_bank b2 ON b2.id=q.bank_id WHERE q.test_id=x.test_id AND b2.root_id=b.root_id),b.created_at,b.id LIMIT 5 LOOP
   n:=n+1;
   INSERT INTO public.diagnostic_test_questions(test_id,sort,text,marks,qtype,bank_id) VALUES(tid,n,k.text,k.marks,k.qtype,k.id) RETURNING id INTO qid;
   INSERT INTO public.diagnostic_question_outcomes(question_id,outcome_id,prior) VALUES(qid,x.outcome_id,v_prev);
 END LOOP;
 UPDATE public.diagnostic_actions SET remeasure_test_id=tid,version=version+1,updated_at=now() WHERE id=_action;
 RETURN jsonb_build_object('id',tid,'questions',n,'existing',false);
END $$;

-- متابعة العلاج: النواتج التي فيها خلل والإجراءات ونتائج بعد العلاج؛ الوكيل ولجنة التحصيل والمدير للكل والمعلم لفصوله ومواده.
CREATE OR REPLACE FUNCTION public.diagnostic_followup(_year integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE th int; all_ok boolean:=public.diag_manage_all(); res jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING ERRCODE='42501'; END IF;
 SELECT mastery_threshold INTO th FROM public.diagnostic_settings;
 WITH sc AS MATERIALIZED (SELECT * FROM public.diag_outcome_scores(_year)),
 st AS (SELECT a.id test_id,a.title,a.subject,a.grade::int grade,t.list_id,s.section,s.student_id,s.name,sc.outcome_id,sc.prior,sc.earned,sc.possible,sc.first_at,round(sc.earned*100/sc.possible,1) rate
   FROM public.diagnostic_applications a JOIN public.diagnostic_tests t ON t.id=a.id AND t.kind<>'remeasure'
   JOIN public.diagnostic_application_students s ON s.application_id=a.id JOIN sc ON sc.test_id=a.id AND sc.student_id=s.student_id
   WHERE a.academic_year=_year AND (all_ok OR public.diag_section_access(t.list_id,t.grade::int,s.section))),
 gaps AS (SELECT test_id,title,subject,grade,list_id,section,outcome_id,prior,round(sum(earned)*100/sum(possible),1) rate,count(*) measured,count(*) FILTER (WHERE rate<th) weak,min(first_at) first_at,
   jsonb_agg(jsonb_build_object('id',student_id,'name',name,'rate',rate) ORDER BY name,student_id) FILTER (WHERE rate<th) students
   FROM st GROUP BY 1,2,3,4,5,6,7,8 HAVING count(*) FILTER (WHERE rate<th)>0)
 SELECT jsonb_build_object('threshold',th,'manage',all_ok,
  'gaps',(SELECT coalesce(jsonb_agg(to_jsonb(g)||jsonb_build_object('number',lo.number,'text',lo.text,'teachers',
     (SELECT coalesce(jsonb_agg(DISTINCT te.full_name),'[]'::jsonb) FROM public.teacher_assignments ta JOIN public.teachers te ON te.id=ta.teacher_id JOIN public.learning_outcome_lists l ON l.id=g.list_id
      WHERE public.diag_subject_match(ta.subject,l.subject) AND public.diag_grade_no(ta.grade)=g.grade AND public.diag_section_key(ta.section)=g.section))),'[]'::jsonb)
    FROM gaps g JOIN public.learning_outcomes lo ON lo.id=g.outcome_id),
  'actions',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'test_id',x.test_id,'title',a.title,'subject',a.subject,'grade',a.grade,'section',x.section,'outcome_id',x.outcome_id,'prior',x.prior,'number',lo.number,'text',lo.text,
     'kind',x.kind,'students',x.students,'rate',x.rate,'threshold',x.threshold,'responsible',x.responsible,'start_date',x.start_date,'remeasure_date',x.remeasure_date,'status',x.status,'version',x.version,'created_at',x.created_at,'plans',x.plans,
     'remeasure',(SELECT jsonb_build_object('id',rt.id,'title',rt.title,'status',rt.status,'applied',EXISTS (SELECT 1 FROM public.diagnostic_applications ra WHERE ra.id=rt.id)) FROM public.diagnostic_tests rt WHERE rt.id=x.remeasure_test_id),
     'after',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.student_id,'rate',r.rate)) FROM (SELECT sc.student_id,round(sum(sc.earned)*100/sum(sc.possible),1) rate FROM sc WHERE sc.test_id=x.remeasure_test_id AND sc.outcome_id=x.outcome_id GROUP BY 1) r),'[]'::jsonb)) ORDER BY x.created_at DESC),'[]'::jsonb)
    FROM public.diagnostic_actions x JOIN public.diagnostic_applications a ON a.id=x.test_id JOIN public.diagnostic_tests t ON t.id=a.id JOIN public.learning_outcomes lo ON lo.id=x.outcome_id
    WHERE a.academic_year=_year AND (all_ok OR public.diag_section_access(t.list_id,t.grade::int,x.section)))) INTO res;
 RETURN res;
END $$;

REVOKE EXECUTE ON FUNCTION public.save_diagnostic_action(uuid,integer,jsonb),public.save_diagnostic_plan(uuid,uuid,integer,jsonb),public.delete_diagnostic_action(uuid,integer),public.create_remeasure_test(uuid),public.diagnostic_followup(integer) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.save_diagnostic_action(uuid,integer,jsonb),public.save_diagnostic_plan(uuid,uuid,integer,jsonb),public.delete_diagnostic_action(uuid,integer),public.create_remeasure_test(uuid),public.diagnostic_followup(integer) TO authenticated,service_role;
