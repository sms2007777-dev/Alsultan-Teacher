-- تعارض التعديل يُعاد فورًا برسالة واضحة بدل إعادة المحاولة تلقائيًا.
CREATE OR REPLACE FUNCTION public.approve_learning_outcomes(_list uuid, _expected integer, _items jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l record; d record; it record; o record; k text; keys text[] := '{}';
  n_add int := 0; n_chg int := 0; n_del int := 0; n_stop int := 0; n_res int := 0;
BEGIN
  IF NOT public.can_manage_learning_outcomes() THEN RAISE EXCEPTION 'الاعتماد للمدير والوكيل فقط' USING ERRCODE = '42501'; END IF;
  SELECT * INTO l FROM public.learning_outcome_lists WHERE id = _list FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'القائمة غير موجودة' USING ERRCODE = 'P0002'; END IF;
  IF l.version <> _expected THEN RAISE EXCEPTION 'تغيّرت القائمة من جهاز آخر؛ حدّث الصفحة ثم راجع الفروق' USING ERRCODE='PT409'; END IF;
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 OR jsonb_array_length(_items) > 1500 THEN
    RAISE EXCEPTION 'قائمة النواتج فارغة أو أكبر من المسموح' USING ERRCODE = '22023';
  END IF;
  FOR it IN SELECT ord::int AS ord, btrim(coalesce(x->>'number', '')) AS number, btrim(coalesce(x->>'text', '')) AS text, btrim(coalesce(x->>'domain', '')) AS domain
            FROM jsonb_array_elements(_items) WITH ORDINALITY t(x, ord) ORDER BY ord LOOP
    IF it.number = '' OR it.text = '' THEN RAISE EXCEPTION 'لكل ناتج رقم ونص' USING ERRCODE = '22023'; END IF;
    IF length(it.number) > 40 OR length(it.text) > 2000 OR length(it.domain) > 200 THEN RAISE EXCEPTION 'نص الناتج % أطول من المسموح', it.number USING ERRCODE = '22023'; END IF;
    k := public.learning_outcome_key(it.number);
    IF k = ANY (keys) THEN RAISE EXCEPTION 'رقم الناتج % مكرر', it.number USING ERRCODE = '22023'; END IF;
    keys := keys || k;
    SELECT * INTO o FROM public.learning_outcomes WHERE list_id = _list AND number_key = k;
    IF NOT FOUND THEN
      INSERT INTO public.learning_outcomes (list_id, number, number_key, text, domain, sort) VALUES (_list, it.number, k, it.text, it.domain, it.ord);
      n_add := n_add + 1;
    ELSE
      IF NOT o.active THEN n_res := n_res + 1;
      ELSIF o.text <> it.text OR o.domain <> it.domain THEN n_chg := n_chg + 1; END IF;
      IF NOT o.active OR o.text <> it.text OR o.domain <> it.domain OR o.number <> it.number OR o.sort <> it.ord THEN
        UPDATE public.learning_outcomes SET number = it.number, text = it.text, domain = it.domain, sort = it.ord, active = true, stopped_at = NULL, updated_at = now() WHERE id = o.id;
      END IF;
    END IF;
  END LOOP;
  FOR o IN SELECT id, active FROM public.learning_outcomes WHERE list_id = _list AND NOT (number_key = ANY (keys)) LOOP
    IF public.learning_outcome_in_use(o.id) THEN
      IF o.active THEN
        UPDATE public.learning_outcomes SET active = false, stopped_at = now(), updated_at = now() WHERE id = o.id;
        n_stop := n_stop + 1;
      END IF;
    ELSE
      DELETE FROM public.learning_outcomes WHERE id = o.id;
      IF o.active THEN n_del := n_del + 1; END IF;
    END IF;
  END LOOP;
  SELECT * INTO d FROM public.learning_outcome_drafts WHERE list_id = _list;
  UPDATE public.learning_outcome_lists SET version = version + 1, approved_at = now(), approved_by = auth.uid(), updated_at = now(),
    file_path = coalesce(d.file_path, file_path), file_name = CASE WHEN d.file_path IS NOT NULL THEN d.file_name ELSE file_name END
  WHERE id = _list;
  DELETE FROM public.learning_outcome_drafts WHERE list_id = _list;
  RETURN jsonb_build_object('added', n_add, 'changed', n_chg, 'deleted', n_del, 'stopped', n_stop, 'restored', n_res, 'version', l.version + 1);
END $$;

CREATE OR REPLACE FUNCTION public.save_textbook_lessons(_list uuid, _grade integer, _expected integer, _items jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b record; it record; o record; ids uuid[] := '{}'; keys text[] := '{}'; k text; lid uuid;
  n_add int := 0; n_del int := 0; n_stop int := 0;
BEGIN
  IF NOT public.can_manage_learning_outcomes() THEN RAISE EXCEPTION 'حفظ دروس الكتب للمدير والوكيل فقط' USING ERRCODE = '42501'; END IF;
  IF _grade IS NULL OR _grade NOT BETWEEN 1 AND 6 THEN RAISE EXCEPTION 'الصف غير صحيح' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM public.learning_outcome_lists WHERE id = _list FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'المادة غير موجودة' USING ERRCODE = 'P0002'; END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) > 600 THEN
    RAISE EXCEPTION 'قائمة الدروس غير صحيحة أو أكبر من المسموح' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.textbook_books (list_id, grade) VALUES (_list, _grade) ON CONFLICT (list_id, grade) DO NOTHING;
  SELECT * INTO b FROM public.textbook_books WHERE list_id = _list AND grade = _grade FOR UPDATE;
  IF b.version <> coalesce(_expected, 0) THEN RAISE EXCEPTION 'تغيّرت دروس هذا الكتاب من جهاز آخر؛ حدّث الصفحة ثم أعد التعديل' USING ERRCODE='PT409'; END IF;
  SELECT coalesce(array_agg((x->>'id')::uuid), '{}') INTO ids FROM jsonb_array_elements(_items) x WHERE nullif(x->>'id', '') IS NOT NULL;
  IF (SELECT count(*) FROM public.textbook_lessons WHERE book_id = b.id AND id = ANY (ids)) <> cardinality(ids) THEN
    RAISE EXCEPTION 'درس غير موجود في هذا الكتاب أو مكرر' USING ERRCODE = '22023';
  END IF;
  FOR it IN SELECT ord::int AS ord, nullif(x->>'id', '')::uuid AS id,
              regexp_replace(btrim(coalesce(x->>'unit', '')), '\s+', ' ', 'g') AS unit,
              regexp_replace(btrim(coalesce(x->>'title', '')), '\s+', ' ', 'g') AS title
            FROM jsonb_array_elements(_items) WITH ORDINALITY t(x, ord) ORDER BY ord LOOP
    IF it.title = '' THEN RAISE EXCEPTION 'لكل درس عنوان' USING ERRCODE = '22023'; END IF;
    IF length(it.unit) > 200 OR length(it.title) > 300 THEN RAISE EXCEPTION 'عنوان الدرس «%» أطول من المسموح', left(it.title, 40) USING ERRCODE = '22023'; END IF;
    k := lower(it.unit) || '|' || lower(it.title);
    IF k = ANY (keys) THEN RAISE EXCEPTION 'الدرس «%» مكرر في الوحدة نفسها', it.title USING ERRCODE = '22023'; END IF;
    keys := keys || k;
    lid := it.id;
    IF lid IS NULL THEN
      SELECT id INTO lid FROM public.textbook_lessons
        WHERE book_id = b.id AND NOT (id = ANY (ids)) AND lower(unit) = lower(it.unit) AND lower(title) = lower(it.title)
        ORDER BY active DESC, sort LIMIT 1;
      IF lid IS NOT NULL THEN ids := ids || lid; END IF;
    END IF;
    IF lid IS NULL THEN
      INSERT INTO public.textbook_lessons (book_id, unit, title, sort) VALUES (b.id, it.unit, it.title, it.ord) RETURNING id INTO lid;
      ids := ids || lid;
      n_add := n_add + 1;
    ELSE
      UPDATE public.textbook_lessons SET unit = it.unit, title = it.title, sort = it.ord, active = true, stopped_at = NULL, updated_at = now() WHERE id = lid;
    END IF;
  END LOOP;
  FOR o IN SELECT id, active FROM public.textbook_lessons WHERE book_id = b.id AND NOT (id = ANY (ids)) LOOP
    IF public.textbook_lesson_in_use(o.id) THEN
      IF o.active THEN
        UPDATE public.textbook_lessons SET active = false, stopped_at = now(), updated_at = now() WHERE id = o.id;
        n_stop := n_stop + 1;
      END IF;
    ELSE
      DELETE FROM public.textbook_lessons WHERE id = o.id;
      IF o.active THEN n_del := n_del + 1; END IF;
    END IF;
  END LOOP;
  UPDATE public.textbook_books SET version = version + 1, updated_at = now(), updated_by = auth.uid() WHERE id = b.id;
  RETURN jsonb_build_object('added', n_add, 'deleted', n_del, 'stopped', n_stop, 'version', b.version + 1);
END $$;

CREATE OR REPLACE FUNCTION public.save_outcome_journey(_outcome uuid, _expected timestamptz, _lessons uuid[], _grades jsonb) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o record; need int[]; got int[]; stamp timestamptz;
BEGIN
  IF NOT public.can_manage_learning_outcomes() THEN RAISE EXCEPTION 'ربط النواتج بالدروس للمدير والوكيل فقط' USING ERRCODE = '42501'; END IF;
  SELECT * INTO o FROM public.learning_outcomes WHERE id = _outcome FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الناتج غير موجود' USING ERRCODE = 'P0002'; END IF;
  IF NOT o.active THEN RAISE EXCEPTION 'الناتج موقوف ولا يُربط بدروس' USING ERRCODE = '22023'; END IF;
  IF o.updated_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغيّر هذا الناتج من جهاز آخر؛ حدّث الصفحة ثم أعد الربط' USING ERRCODE='PT409'; END IF;
  _lessons := coalesce(_lessons, '{}');
  IF cardinality(_lessons) > 200 OR (SELECT count(DISTINCT x) FROM unnest(_lessons) x) <> cardinality(_lessons) THEN
    RAISE EXCEPTION 'قائمة الدروس غير صحيحة' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(_lessons) x WHERE NOT EXISTS (
       SELECT 1 FROM public.textbook_lessons l JOIN public.textbook_books b ON b.id = l.book_id
       WHERE l.id = x AND b.list_id = o.list_id
         AND (l.active OR EXISTS (SELECT 1 FROM public.learning_outcome_lessons ol WHERE ol.outcome_id = _outcome AND ol.lesson_id = x)))) THEN
    RAISE EXCEPTION 'درس غير متاح للربط بهذا الناتج' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(array_agg(DISTINCT b.grade::int ORDER BY b.grade::int), '{}') INTO need
    FROM public.textbook_lessons l JOIN public.textbook_books b ON b.id = l.book_id WHERE l.id = ANY (_lessons);
  IF _grades IS NULL OR jsonb_typeof(_grades) <> 'array' THEN RAISE EXCEPTION 'مستويات العمق غير صحيحة' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_grades) x
             WHERE coalesce(x->>'grade', '') !~ '^[1-6]$' OR coalesce(x->>'depth', '') NOT IN ('intro', 'expand', 'deepen') OR length(coalesce(x->>'note', '')) > 500) THEN
    RAISE EXCEPTION 'حدد مستوى العمق (تمهيدي أو توسّع أو تعمّق) لكل صف، والوصف لا يتجاوز ٥٠٠ حرف' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(array_agg((x->>'grade')::int ORDER BY (x->>'grade')::int), '{}') INTO got FROM jsonb_array_elements(_grades) x;
  IF got <> need THEN RAISE EXCEPTION 'حدد مستوى العمق لكل صف مرتبط بالناتج، ولا شيء لغيره' USING ERRCODE = '22023'; END IF;
  DELETE FROM public.learning_outcome_lessons WHERE outcome_id = _outcome AND NOT (lesson_id = ANY (_lessons));
  INSERT INTO public.learning_outcome_lessons (outcome_id, lesson_id) SELECT _outcome, x FROM unnest(_lessons) x ON CONFLICT DO NOTHING;
  DELETE FROM public.learning_outcome_grades WHERE outcome_id = _outcome AND NOT (grade = ANY (need));
  INSERT INTO public.learning_outcome_grades (outcome_id, grade, depth, note)
    SELECT _outcome, (x->>'grade')::int, x->>'depth', regexp_replace(btrim(coalesce(x->>'note', '')), '\s+', ' ', 'g') FROM jsonb_array_elements(_grades) x
    ON CONFLICT (outcome_id, grade) DO UPDATE SET depth = excluded.depth, note = excluded.note, updated_at = now();
  UPDATE public.learning_outcomes SET updated_at = now() WHERE id = _outcome RETURNING updated_at INTO stamp;
  RETURN stamp;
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

CREATE OR REPLACE FUNCTION public.reopen_diagnostic_test(_id uuid, _expected integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; v int;
BEGIN
  SELECT * INTO t FROM public.diagnostic_tests WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT (public.diag_manage_all() OR t.created_by = auth.uid()) THEN RAISE EXCEPTION 'الاختبار غير موجود أو لا يحق لك تعديله' USING ERRCODE = '42501'; END IF;
  IF t.version <> coalesce(_expected, 0) THEN RAISE EXCEPTION 'تغيّر هذا الاختبار من جهاز آخر؛ حدّث الصفحة' USING ERRCODE='PT409'; END IF;
  IF t.status <> 'approved' THEN RAISE EXCEPTION 'الاختبار ليس معتمدًا' USING ERRCODE = '22023'; END IF;
  UPDATE public.diagnostic_tests SET status = 'draft', approved_by = NULL, approved_at = NULL, version = version + 1, updated_at = now() WHERE id = _id RETURNING version INTO v;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.edit_bank_question(_id uuid, _text text, _marks numeric, _qtype text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b record; me uuid := auth.uid(); nid uuid := gen_random_uuid(); v_text text := btrim(coalesce(_text, '')); v_qt text := coalesce(_qtype, '');
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING ERRCODE = '42501'; END IF;
  SELECT * INTO b FROM public.question_bank WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR NOT (b.owner_id = me OR public.can_manage_learning_outcomes()) THEN RAISE EXCEPTION 'يعدّل السؤال صاحبه أو الوكيل فقط' USING ERRCODE = '42501'; END IF;
  IF NOT b.current THEN RAISE EXCEPTION 'عُدّل هذا السؤال من جهاز آخر؛ حدّث الصفحة' USING ERRCODE='PT409'; END IF;
  IF v_text = '' OR length(v_text) > 4000 THEN RAISE EXCEPTION 'اكتب نص السؤال (حتى ٤٠٠٠ حرف)' USING ERRCODE = '22023'; END IF;
  IF _marks IS NULL OR _marks <= 0 OR _marks > 9999.99 OR _marks <> round(_marks, 2) THEN RAISE EXCEPTION 'حدد درجة صحيحة للسؤال' USING ERRCODE = '22023'; END IF;
  IF v_qt NOT IN ('', 'choice', 'truefalse', 'complete', 'short', 'essay', 'match', 'order') THEN RAISE EXCEPTION 'نوع السؤال غير صحيح' USING ERRCODE = '22023'; END IF;
  IF b.text = v_text AND b.marks = _marks AND b.qtype = v_qt THEN RETURN b.id; END IF;
  UPDATE public.question_bank SET current = false WHERE id = b.id;
  INSERT INTO public.question_bank (id, root_id, version, list_id, grade, text, marks, qtype, owner_id, owner_name, academic_year, edited_by)
    VALUES (nid, b.root_id, b.version + 1, b.list_id, b.grade, v_text, _marks, v_qt, b.owner_id, b.owner_name, b.academic_year, me);
  INSERT INTO public.question_bank_outcomes (bank_id, outcome_id, prior) SELECT nid, outcome_id, prior FROM public.question_bank_outcomes WHERE bank_id = b.id;
  INSERT INTO public.question_bank_lessons (bank_id, lesson_id) SELECT nid, lesson_id FROM public.question_bank_lessons WHERE bank_id = b.id;
  RETURN nid;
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
 AND k.section IN (SELECT public.diag_section_key(x) FROM unnest(t.sections) x);
 IF NOT EXISTS(SELECT 1 FROM public.diagnostic_application_students WHERE application_id=_test) THEN RAISE EXCEPTION 'لا يوجد طلاب للفصول المستهدفة في إدارة الطلاب' USING ERRCODE='22023'; END IF;
 RETURN _test;
END $$;

CREATE OR REPLACE FUNCTION public.save_diagnostic_marks(_test uuid,_student uuid,_expected int,_scores jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a record; at record; q jsonb; n numeric; v_scores jsonb:='{}'; result uuid;
BEGIN
 IF NOT public.diag_student_access(_test,_student) THEN RAISE EXCEPTION 'هذا الطالب ليس ضمن فصولك' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.diagnostic_applications WHERE id=_test FOR SHARE;
 PERFORM pg_advisory_xact_lock(hashtextextended(_test::text||_student::text,0));
 SELECT * INTO at FROM public.diagnostic_attempts WHERE application_id=_test AND student_id=_student FOR UPDATE;
 IF FOUND AND (at.version<>coalesce(_expected,0)) THEN RAISE EXCEPTION 'لهذا الطالب إجابة سابقة؛ افتحها أو احذفها قبل رصد إجابة أخرى' USING ERRCODE='PT409'; END IF;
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

CREATE OR REPLACE FUNCTION public.delete_diagnostic_attempt(_test uuid,_student uuid,_expected int) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE at record;
BEGIN
 IF NOT public.diag_student_access(_test,_student) THEN RAISE EXCEPTION 'هذا الطالب ليس ضمن فصولك' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_test::text||_student::text,0));
 SELECT * INTO at FROM public.diagnostic_attempts WHERE application_id=_test AND student_id=_student FOR UPDATE;
 IF NOT FOUND OR at.version<>coalesce(_expected,0) THEN RAISE EXCEPTION 'تغيّرت الإجابة؛ حدّث الصفحة' USING ERRCODE='PT409'; END IF;
 DELETE FROM public.diagnostic_attempts WHERE id=at.id;
END $$;
