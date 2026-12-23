CREATE OR REPLACE FUNCTION public.diag_bank_sync(_test uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; q record; b record; has boolean; me uuid := auth.uid(); mgr boolean := public.can_manage_learning_outcomes();
  sig text; nid uuid; v_root uuid; v_ver int; v_owner uuid; v_name text;
BEGIN
  SELECT * INTO t FROM public.diagnostic_tests WHERE id = _test;
  FOR q IN SELECT * FROM public.diagnostic_test_questions WHERE test_id = _test ORDER BY sort, id LOOP
    IF NOT EXISTS (SELECT 1 FROM public.diagnostic_question_outcomes x WHERE x.question_id = q.id) THEN CONTINUE; END IF;
    sig := (SELECT coalesce(string_agg(x.outcome_id::text || CASE WHEN x.prior THEN ':p' ELSE ':c' END, ',' ORDER BY x.outcome_id, x.prior), '') FROM public.diagnostic_question_outcomes x WHERE x.question_id = q.id);
    SELECT k.* INTO b FROM public.question_bank k WHERE k.id = q.bank_id FOR UPDATE;
    has := FOUND;
    IF has AND b.text = q.text AND b.marks = q.marks AND b.qtype = q.qtype AND (SELECT coalesce(string_agg(x.outcome_id::text || CASE WHEN x.prior THEN ':p' ELSE ':c' END, ',' ORDER BY x.outcome_id, x.prior), '') FROM public.question_bank_outcomes x WHERE x.bank_id = b.id) = sig THEN CONTINUE; END IF;
    nid := NULL;
    IF has AND b.current AND (b.owner_id = me OR mgr) THEN
      UPDATE public.question_bank SET current = false WHERE id = b.id;
      v_root := b.root_id; v_ver := b.version + 1; v_owner := b.owner_id; v_name := b.owner_name;
    ELSE
      SELECT k.id INTO nid FROM public.question_bank k
        WHERE k.current AND k.list_id = t.list_id AND k.grade = t.grade AND k.text = q.text AND k.marks = q.marks AND k.qtype = q.qtype AND (SELECT coalesce(string_agg(x.outcome_id::text || CASE WHEN x.prior THEN ':p' ELSE ':c' END, ',' ORDER BY x.outcome_id, x.prior), '') FROM public.question_bank_outcomes x WHERE x.bank_id = k.id) = sig
        ORDER BY k.created_at, k.id LIMIT 1;
      v_root := NULL; v_ver := 1; v_owner := t.created_by;
      v_name := coalesce((SELECT p.display_name FROM public.profiles p WHERE p.user_id = t.created_by LIMIT 1), '');
    END IF;
    IF nid IS NULL THEN
      nid := gen_random_uuid();
      INSERT INTO public.question_bank (id, root_id, version, list_id, grade, text, marks, qtype, owner_id, owner_name, academic_year, edited_by)
        VALUES (nid, coalesce(v_root, nid), v_ver, t.list_id, t.grade, q.text, q.marks, q.qtype, v_owner, v_name, t.academic_year, me);
      INSERT INTO public.question_bank_outcomes (bank_id, outcome_id, prior) SELECT nid, x.outcome_id, x.prior FROM public.diagnostic_question_outcomes x WHERE x.question_id = q.id;
      INSERT INTO public.question_bank_lessons (bank_id, lesson_id) SELECT nid, tl.lesson_id FROM public.diagnostic_test_lessons tl
        WHERE tl.test_id = _test AND EXISTS (SELECT 1 FROM public.learning_outcome_lessons ol JOIN public.diagnostic_question_outcomes x ON x.outcome_id = ol.outcome_id WHERE ol.lesson_id = tl.lesson_id AND x.question_id = q.id);
    END IF;
    UPDATE public.diagnostic_test_questions SET bank_id = nid WHERE id = q.id;
  END LOOP;
END $$;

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
    IF t.version <> coalesce(_expected, 0) THEN RAISE EXCEPTION 'تغيّر هذا الاختبار من جهاز آخر؛ حدّث الصفحة ثم أعد التعديل' USING ERRCODE = '40001'; END IF;
    tid := _id;
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(_data->'lessons') x WHERE x !~ '^[0-9a-fA-F-]{36}$') THEN RAISE EXCEPTION 'قائمة الدروس غير صحيحة' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(array_agg(DISTINCT x::uuid), '{}') INTO v_lessons FROM jsonb_array_elements_text(_data->'lessons') x;
  IF cardinality(v_lessons) > 300 THEN RAISE EXCEPTION 'عدد الدروس أكبر من المسموح' USING ERRCODE = '22023'; END IF;
  SELECT count(*) INTO n_l FROM public.textbook_lessons l JOIN public.textbook_books b ON b.id = l.book_id
    WHERE l.id = ANY (v_lessons) AND b.list_id = v_list AND b.grade = v_grade
      AND (l.active OR EXISTS (SELECT 1 FROM public.diagnostic_test_lessons tl WHERE tl.test_id = tid AND tl.lesson_id = l.id));
  IF n_l <> cardinality(v_lessons) THEN RAISE EXCEPTION 'دروس الاختبار من كتاب المادة والصف نفسيهما فقط؛ لا تُخلط مواد أو صفوف مختلفة' USING ERRCODE = '22023'; END IF;
  v_prev := v_kind = 'diagnostic' AND v_grade > 1 AND coalesce(_data->>'include_previous', '') = 'true';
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

CREATE OR REPLACE FUNCTION public.copy_diagnostic_test(_id uuid, _year integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; me uuid := auth.uid(); all_ok boolean := public.diag_manage_all(); v_secs text[]; tid uuid; q record; qid uuid; v_prev boolean;
  n_lost int := 0; n_links int; n_kept int; ok boolean;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING ERRCODE = '42501'; END IF;
  IF _year IS NULL OR _year NOT BETWEEN 1440 AND 1499 THEN RAISE EXCEPTION 'العام الدراسي غير صحيح' USING ERRCODE = '22023'; END IF;
  SELECT * INTO t FROM public.diagnostic_tests WHERE id = _id FOR SHARE;
  IF NOT FOUND OR NOT (all_ok OR t.created_by = me OR (t.status = 'approved' AND _id = ANY (public.diag_my_test_ids()))) THEN
    RAISE EXCEPTION 'الاختبار غير موجود أو لا يظهر لك' USING ERRCODE = 'P0002';
  END IF;
  IF all_ok THEN
    SELECT coalesce(array_agg(s ORDER BY s), '{}') INTO v_secs FROM unnest(t.sections) s
      WHERE EXISTS (SELECT 1 FROM public.classes c WHERE public.diag_grade_no(c.grade) = t.grade AND btrim(c.section) = s);
  ELSE
    SELECT coalesce(array_agg(s ORDER BY s), '{}') INTO v_secs FROM unnest(t.sections) s
      WHERE EXISTS (SELECT 1 FROM public.diag_my_scopes() m WHERE m.list_id = t.list_id AND m.grade = t.grade AND m.section = s);
    IF cardinality(v_secs) = 0 THEN
      SELECT coalesce(array_agg(DISTINCT m.section ORDER BY m.section), '{}') INTO v_secs FROM public.diag_my_scopes() m WHERE m.list_id = t.list_id AND m.grade = t.grade;
    END IF;
  END IF;
  IF cardinality(v_secs) = 0 THEN RAISE EXCEPTION 'لا توجد فصول لهذا الصف في المادة هذا العام' USING ERRCODE = '22023'; END IF;
  v_prev := t.include_previous AND t.kind = 'diagnostic' AND t.grade > 1;
  INSERT INTO public.diagnostic_tests (list_id, grade, sections, kind, occasion, title, include_previous, created_by, academic_year, copied_from)
    VALUES (t.list_id, t.grade, v_secs, t.kind, t.occasion, t.title, v_prev, me, _year, t.id) RETURNING id INTO tid;
  INSERT INTO public.diagnostic_test_lessons (test_id, lesson_id)
    SELECT tid, tl.lesson_id FROM public.diagnostic_test_lessons tl WHERE tl.test_id = _id;
  ok := t.status = 'approved' AND EXISTS (SELECT 1 FROM public.diagnostic_test_lessons WHERE test_id = tid) AND EXISTS (SELECT 1 FROM public.diagnostic_test_questions WHERE test_id = _id);
  FOR q IN SELECT * FROM public.diagnostic_test_questions WHERE test_id = _id ORDER BY sort, id LOOP
    INSERT INTO public.diagnostic_test_questions (test_id, sort, text, marks, qtype, bank_id) VALUES (tid, q.sort, q.text, q.marks, q.qtype, q.bank_id) RETURNING id INTO qid;
    SELECT count(*) INTO n_links FROM public.diagnostic_question_outcomes WHERE question_id = q.id;
    INSERT INTO public.diagnostic_question_outcomes (question_id, outcome_id, prior)
      SELECT qid, x.outcome_id, x.prior FROM public.diagnostic_question_outcomes x WHERE x.question_id = q.id;
    SELECT count(*) INTO n_kept FROM public.diagnostic_question_outcomes x JOIN public.learning_outcomes o ON o.id = x.outcome_id
      WHERE x.question_id = qid AND o.active
        AND EXISTS (SELECT 1 FROM public.learning_outcome_lessons ol JOIN public.diagnostic_test_lessons tl ON tl.lesson_id = ol.lesson_id JOIN public.textbook_lessons l ON l.id = tl.lesson_id WHERE tl.test_id = tid AND l.active AND ol.outcome_id = x.outcome_id)
        AND (NOT x.prior OR (v_prev AND EXISTS (SELECT 1 FROM public.learning_outcome_grades g WHERE g.outcome_id = x.outcome_id AND g.grade = t.grade - 1)));
    n_lost := n_lost + n_links - n_kept;
    IF n_kept = 0 OR n_kept <> n_links THEN ok := false; END IF;
  END LOOP;
  IF ok THEN
    UPDATE public.diagnostic_tests SET status = 'approved', approved_by = me, approved_at = now() WHERE id = tid;
    PERFORM public.diag_bank_sync(tid);
  END IF;
  RETURN jsonb_build_object('id', tid, 'status', CASE WHEN ok THEN 'approved' ELSE 'draft' END, 'lost_links', n_lost);
END $$;

CREATE OR REPLACE FUNCTION public.question_bank_outcome_counts(_list uuid, _grade integer) RETURNS TABLE (outcome_id uuid, questions bigint)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT o.outcome_id, count(DISTINCT b.root_id) FROM public.question_bank b JOIN public.question_bank_outcomes o ON o.bank_id = b.id
  WHERE b.current AND b.list_id = _list AND b.grade = _grade GROUP BY o.outcome_id
$$;